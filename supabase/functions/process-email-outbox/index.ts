// Delivers due rows from email_outbox through Resend.
//
// Invoke every five minutes from Supabase Cron. The caller must send
// `x-email-secret` matching EMAIL_FUNCTION_SECRET. RESEND_API_KEY and the
// service-role credentials are read only from Edge Function secrets.
//
// Deploy: supabase functions deploy process-email-outbox --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { emailHtml } from '../../../shared/emailHtml.js'
import { postFollowupEmail } from './post-followup.ts'

const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const FROM = 'Rural Connections <notifications@updates.ruralconnections.nz>'
const REPLY_TO = 'support@ruralconnections.nz'
const MAX_ATTEMPTS = 5
const BATCH_SIZE = 50

const SUBJECTS: Record<string, string> = {
  new_bid:                         'You have a new offer',
  bid_withdrawn:                   'An offer was withdrawn',
  new_booking:                     'You have a new booking request',
  new_job_invite:                  'You have a new job invitation',
  new_question:                    'A provider asked a question',
  question_answered:               'Your question has been answered',
  bid_accepted:                    'Your offer was accepted',
  job_cancelled:                   'Job cancelled',
  job_ready:                       'A job is ready to confirm',
  job_completed:                   'Job completed',
  service_quote_sent:              'You received a service quote',
  service_quote_accepted:          'Your quote was accepted',
  booking_confirmed:               'Booking confirmed',
  booking_declined:                'Booking update',
  booking_cancelled:               'Booking cancelled',
  service_booking_withdrawn:       'Booking request withdrawn',
  booking_ready:                   'Work is ready to confirm',
  booking_completed:               'Booking completed',
  booking_cancellation_requested:  'Cancellation requested',
  new_message:                     'You have an unread message',
  opportunity_match:               'A strong job match is nearby',
  opportunity_digest:              'Jobs matching your capabilities',
  saved_interest_match:            'A new job matches your saved search',
  saved_interest_digest:           'New jobs match your saved search',
  booking_payment_requested:       'Payment details for your booking',
  booking_payment_sent:            'Your customer says they have paid',
}

type OutboxRow = {
  id: string
  user_id: string
  notification_id: string | null
  campaign_id: string | null
  email_type: string
  attempts: number
  payload: { items?: { type: 'job' | 'service'; id: string }[] } | null
  notification: {
    id: string
    read: boolean
    body: string | null
    type: string
    metadata: Record<string, unknown> | null
  } | null
  campaign: {
    id: string
    title: string
    body: string
    category: string | null
    is_active: boolean
    email_enabled: boolean
    starts_on: string
    ends_on: string
    audience: 'requester' | 'provider' | 'both'
    regions: string[]
  } | null
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

// Publicly reachable barn mark for the email header. Email clients can't read
// app bundle assets and Gmail strips base64 data URIs, so this must be a hosted
// URL — set the BRAND_LOGO_URL secret (e.g. a public Supabase Storage object).
// Falls back to the wordmark alone when unset.
const BRAND_LOGO_URL = Deno.env.get('BRAND_LOGO_URL') ?? ''

// Links in the post follow-up email: the public website (PUBLIC_WEB_URL secret,
// e.g. https://ruralconnections.nz) for public items, and the member console
// for private ones or when PUBLIC_WEB_URL isn't set.
const PUBLIC_WEB_URL = Deno.env.get('PUBLIC_WEB_URL') || null
const CONSOLE_WEB_URL = Deno.env.get('PROVIDER_WEB_URL') || null

function retryDelayMinutes(attempts: number) {
  return Math.min(5 * (2 ** attempts), 360)
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const functionSecret = Deno.env.get('EMAIL_FUNCTION_SECRET')
  if (!functionSecret || req.headers.get('x-email-secret') !== functionSecret) {
    return json({ error: 'Unauthorized' }, 401)
  }

  const apiKey = Deno.env.get('RESEND_API_KEY')
  if (!apiKey) return json({ error: 'Email service is not configured' }, 500)

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    (Deno.env.get('SB_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))!,
  )

  // A worker may stop after claiming a row but before recording the result.
  // Release claims older than ten minutes; Resend's idempotency key prevents a
  // retry from creating a duplicate delivery if the first request succeeded.
  const staleBefore = new Date(Date.now() - 10 * 60_000).toISOString()
  await supabase
    .from('email_outbox')
    .update({ status: 'pending', updated_at: new Date().toISOString() })
    .eq('status', 'processing')
    .lt('updated_at', staleBefore)

  const { data, error: loadError } = await supabase
    .from('email_outbox')
    .select('id, user_id, notification_id, campaign_id, email_type, attempts, payload, notification:notification_id(id, read, body, type, metadata), campaign:campaign_id(id, title, body, category, is_active, email_enabled, starts_on, ends_on, audience, regions)')
    .eq('status', 'pending')
    .lte('scheduled_for', new Date().toISOString())
    .order('scheduled_for', { ascending: true })
    .limit(BATCH_SIZE)

  if (loadError) {
    console.error('process-email-outbox: load failed', loadError.message)
    return json({ error: 'Could not load email queue' }, 500)
  }

  const stats = { due: data?.length ?? 0, sent: 0, cancelled: 0, retried: 0, failed: 0 }

  async function recipientFor(candidate: OutboxRow) {
    const { data: userResult, error: userError } = await supabase.auth.admin.getUserById(candidate.user_id)
    const recipient = userResult?.user?.email
    if (userError || !recipient) {
      await supabase.from('email_outbox').update({ status: 'failed', last_error: 'Recipient email is unavailable' }).eq('id', candidate.id)
      stats.failed++
      return null
    }
    return recipient
  }

  async function send(candidate: OutboxRow, recipient: string, message: { subject: string; text: string; html: string }) {
    const attempts = candidate.attempts + 1
    try {
      const response = await fetch(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `email-outbox-${candidate.id}`,
        },
        body: JSON.stringify({ from: FROM, to: [recipient], subject: message.subject, text: message.text, html: message.html, reply_to: REPLY_TO }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok) throw new Error(result?.message || `Resend returned ${response.status}`)

      await supabase.from('email_outbox').update({
        status: 'sent', attempts, sent_at: new Date().toISOString(),
        provider_message_id: result?.id ?? null, last_error: null,
        updated_at: new Date().toISOString(),
      }).eq('id', candidate.id)
      stats.sent++
      return true
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const terminal = attempts >= MAX_ATTEMPTS
      await supabase.from('email_outbox').update({
        status: terminal ? 'failed' : 'pending',
        attempts,
        scheduled_for: new Date(Date.now() + retryDelayMinutes(attempts) * 60_000).toISOString(),
        last_error: message.slice(0, 1000),
        updated_at: new Date().toISOString(),
      }).eq('id', candidate.id)
      if (terminal) stats.failed++
      else stats.retried++
      console.error('process-email-outbox: delivery failed', candidate.id, message)
      return false
    }
  }

  for (const candidate of (data ?? []) as unknown as OutboxRow[]) {
    const { data: claimed } = await supabase
      .from('email_outbox')
      .update({ status: 'processing', updated_at: new Date().toISOString() })
      .eq('id', candidate.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle()

    if (!claimed) continue // another worker claimed it

    // "Morning-after" thank-you + tips for yesterday's posts (no notification
    // or campaign; the items are in payload). Cancelled if tips are switched
    // off or every item has since closed.
    if (candidate.email_type === 'post_followup') {
      let message = null
      try {
        if (!CONSOLE_WEB_URL) throw new Error('PROVIDER_WEB_URL is not set')
        message = await postFollowupEmail(supabase, candidate, { publicBase: PUBLIC_WEB_URL, consoleBase: CONSOLE_WEB_URL, logoUrl: BRAND_LOGO_URL })
      } catch (error) {
        // Treat a read failure like a delivery failure so it is retried.
        await supabase.from('email_outbox').update({ status: 'pending', attempts: candidate.attempts + 1,
          scheduled_for: new Date(Date.now() + retryDelayMinutes(candidate.attempts + 1) * 60_000).toISOString(),
          last_error: String(error instanceof Error ? error.message : error).slice(0, 1000), updated_at: new Date().toISOString() }).eq('id', candidate.id)
        stats.retried++
        continue
      }
      if (!message) {
        await supabase.from('email_outbox').update({ status: 'cancelled', last_error: null }).eq('id', candidate.id)
        stats.cancelled++
        continue
      }
      const recipient = await recipientFor(candidate)
      if (recipient) await send(candidate, recipient, message)
      continue
    }

    const notification = candidate.notification
    const campaign = candidate.campaign
    const isSeasonal = candidate.email_type === 'seasonal_reminder'
    if (!isSeasonal && !notification) {
      await supabase.from('email_outbox').update({ status: 'cancelled', last_error: 'Notification no longer exists' }).eq('id', candidate.id)
      stats.cancelled++
      continue
    }
    if (isSeasonal && !campaign) {
      await supabase.from('email_outbox').update({ status: 'cancelled', last_error: 'Campaign no longer exists' }).eq('id', candidate.id)
      stats.cancelled++
      continue
    }

    // A delayed chat email is no longer useful after the notification is read.
    if (candidate.email_type === 'new_message' && notification?.read) {
      await supabase.from('email_outbox').update({ status: 'cancelled', last_error: null }).eq('id', candidate.id)
      stats.cancelled++
      continue
    }

    const { data: prefs } = await supabase
      .from('user_preferences')
      .select('email_transactional, email_messages, email_seasonal, opportunity_alert_mode, opportunity_email')
      .eq('user_id', candidate.user_id)
      .maybeSingle()
    const isOpportunity = candidate.email_type === 'opportunity_match'
      || candidate.email_type === 'opportunity_digest'
    const isSavedInterest = candidate.email_type === 'saved_interest_match'
      || candidate.email_type === 'saved_interest_digest'
    const expectedOpportunityMode = candidate.email_type === 'opportunity_match' ? 'instant' : 'daily'
    let allowed = isSavedInterest
      ? true
      : isOpportunity
      ? prefs?.opportunity_email === true && prefs?.opportunity_alert_mode === expectedOpportunityMode
      : candidate.email_type === 'new_message'
      ? prefs?.email_messages !== false
      : isSeasonal
        ? prefs?.email_seasonal === true
        : prefs?.email_transactional !== false

    if (isSavedInterest && notification) {
      const interestId = notification.metadata?.saved_interest_id
      const expectedFrequency = candidate.email_type === 'saved_interest_match' ? 'instant' : 'daily'
      const { data: interest } = interestId
        ? await supabase
            .from('saved_interests')
            .select('active, frequency, email_enabled')
            .eq('id', interestId)
            .eq('user_id', candidate.user_id)
            .maybeSingle()
        : { data: null }
      allowed = interest?.active === true
        && interest.frequency === expectedFrequency
        && interest.email_enabled === true
    }

    if (isSeasonal && allowed && campaign) {
      const [{ data: settings }, { data: profile }] = await Promise.all([
        supabase.from('seasonal_reminder_settings').select('email_enabled').eq('singleton', true).maybeSingle(),
        supabase.from('profiles').select('primary_role, role, region').eq('id', candidate.user_id).maybeSingle(),
      ])
      const today = new Date().toISOString().slice(0, 10)
      const role = profile?.primary_role || profile?.role || 'requester'
      const audienceMatches = campaign.audience === 'both'
        || (campaign.audience === 'requester' && ['requester', 'both'].includes(role))
        || (campaign.audience === 'provider' && ['provider', 'both'].includes(role))
      const targetRegions = campaign.regions || []
      const regionMatches = targetRegions.length === 0 || targetRegions.some(
        region => region.trim().toLowerCase() === String(profile?.region || '').trim().toLowerCase(),
      )
      allowed = settings?.email_enabled === true
        && campaign.is_active && campaign.email_enabled
        && campaign.starts_on <= today && campaign.ends_on >= today
        && audienceMatches && regionMatches
    }
    if (!allowed) {
      await supabase.from('email_outbox').update({ status: 'cancelled', last_error: null }).eq('id', candidate.id)
      stats.cancelled++
      continue
    }

    const recipient = await recipientFor(candidate)
    if (!recipient) continue

    const subject = isSeasonal && campaign
      ? campaign.title
      : SUBJECTS[candidate.email_type] ?? 'Rural Connections update'
    const body = isSeasonal && campaign
      ? campaign.body.trim()
      : notification?.body?.trim() || 'There is an update waiting for you in Rural Connections.'

    const sent = await send(candidate, recipient, {
      subject,
      text: `${body}\n\n${isSeasonal ? 'Open Rural Connections to get started.' : 'Open Rural Connections to view the details and respond.'}`,
      html: emailHtml(body, isSeasonal, BRAND_LOGO_URL),
    })
    if (sent && isSeasonal && candidate.campaign_id) {
      await supabase.from('seasonal_campaign_deliveries').upsert({
        campaign_id: candidate.campaign_id,
        user_id: candidate.user_id,
        email_sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'campaign_id,user_id' })
    }
  }

  return json(stats)
})
