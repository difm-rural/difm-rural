// Builds the "morning-after" tips email for an email_outbox row of type
// 'post_followup' (queued by queue_post_followup_emails). Re-checks everything
// at send time: the member's "Tips on my posts" setting, and that each item is
// still open (jobs) or live (listings). Items that closed are dropped; if none
// are left the caller cancels the row.

import { jobFeedback, serviceFeedback } from '../../../shared/postFeedback.ts'
import { buildPostFollowupEmail, followupUrl, type FollowupItem } from '../../../shared/postFollowupEmail.ts'

type Client = any
type PayloadItem = { type: 'job' | 'service'; id: string }

const firstName = (name: unknown) => String(name ?? '').trim().split(/\s+/)[0] || ''

// Providers this member has worked with before (completed jobs or bookings),
// for the "Invite a previous provider" tip.
async function previousProviderCount(supabase: Client, userId: string): Promise<number> {
  const { data: done } = await supabase.from('jobs').select('id').eq('requester_id', userId).eq('status', 'completed')
  const ids = (done ?? []).map((j: { id: string }) => j.id)
  const [{ data: bids }, { data: bookings }] = await Promise.all([
    ids.length ? supabase.from('bids').select('provider_id').in('job_id', ids).eq('status', 'accepted') : Promise.resolve({ data: [] }),
    supabase.from('bookings').select('provider_id').eq('requester_id', userId).eq('status', 'completed'),
  ])
  return new Set([...(bids ?? []), ...(bookings ?? [])].map((r: { provider_id: string }) => r.provider_id)).size
}

export async function postFollowupEmail(
  supabase: Client,
  row: { user_id: string; payload: { items?: PayloadItem[] } | null },
  { publicBase, consoleBase, logoUrl }: { publicBase?: string | null; consoleBase: string; logoUrl?: string },
) {
  const { data: prefs } = await supabase.from('user_preferences').select('email_post_tips').eq('user_id', row.user_id).maybeSingle()
  if (prefs?.email_post_tips === false) return null

  const wanted = (row.payload?.items ?? []).filter(i => i && (i.type === 'job' || i.type === 'service') && i.id)
  const jobIds = wanted.filter(i => i.type === 'job').map(i => i.id)
  const serviceIds = wanted.filter(i => i.type === 'service').map(i => i.id)

  const [{ data: jobs }, { data: services }, { data: profile }] = await Promise.all([
    jobIds.length ? supabase.from('jobs').select('id, title, status, visibility, photos, description, price_type, requester_id').in('id', jobIds) : Promise.resolve({ data: [] }),
    serviceIds.length ? supabase.from('services').select('id, title, kind, is_active, closed_at, photos, description, pricing_type, rate, min_charge, pricing_variants, travel_range_km, availability_enabled, lead_time_type, provider_id').in('id', serviceIds) : Promise.resolve({ data: [] }),
    supabase.from('profiles').select('full_name, display_name').eq('id', row.user_id).maybeSingle(),
  ])

  const liveJobs = (jobs ?? []).filter((j: any) => j.status === 'open' && j.requester_id === row.user_id)
  const liveServices = (services ?? []).filter((s: any) => s.is_active && !s.closed_at && s.provider_id === row.user_id)
  if (!liveJobs.length && !liveServices.length) return null

  const liveJobIds = liveJobs.map((j: any) => j.id)
  const liveServiceIds = liveServices.map((s: any) => s.id)
  const [{ data: bids }, { data: jobViews }, { data: serviceViews }, previousProviders] = await Promise.all([
    liveJobIds.length ? supabase.from('bids').select('job_id, status').in('job_id', liveJobIds) : Promise.resolve({ data: [] }),
    liveJobIds.length ? supabase.from('job_provider_views').select('job_id').in('job_id', liveJobIds) : Promise.resolve({ data: [] }),
    liveServiceIds.length ? supabase.from('service_member_views').select('service_id').in('service_id', liveServiceIds) : Promise.resolve({ data: [] }),
    liveJobIds.length ? previousProviderCount(supabase, row.user_id) : Promise.resolve(0),
  ])
  const tally = (rows: any[] | null, key: string, keep: (r: any) => boolean = () => true) => {
    const out: Record<string, number> = {}
    for (const r of rows ?? []) if (keep(r)) out[r[key]] = (out[r[key]] || 0) + 1
    return out
  }
  const offers = tally(bids, 'job_id', b => b.status !== 'withdrawn')
  const jobViewCount = tally(jobViews, 'job_id')
  const serviceViewCount = tally(serviceViews, 'service_id')

  const byId = new Map<string, FollowupItem>()
  for (const j of liveJobs) {
    const views = jobViewCount[j.id] || 0
    byId.set('job:' + j.id, {
      kind: 'job', title: j.title || 'Your job',
      url: followupUrl({ kind: 'job', id: j.id, isPublic: (j.visibility || 'public') === 'public', publicBase, consoleBase }),
      offers: offers[j.id] || 0, views,
      tips: jobFeedback(j, { previousProviders }),
    })
  }
  for (const s of liveServices) {
    byId.set('service:' + s.id, {
      kind: 'service', title: s.title || 'Your offering',
      url: followupUrl({ kind: 'service', id: s.id, isPublic: true, publicBase, consoleBase }),
      views: serviceViewCount[s.id] || 0,
      tips: serviceFeedback(s),
    })
  }
  // Keep the queued order.
  const items = wanted.map(i => byId.get(i.type + ':' + i.id)).filter(Boolean) as FollowupItem[]
  return buildPostFollowupEmail({ name: firstName(profile?.display_name || profile?.full_name), items, logoUrl })
}
