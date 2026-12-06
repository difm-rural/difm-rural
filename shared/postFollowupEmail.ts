// "Morning-after" thank-you + tips email for jobs and listings posted the day
// before (queued by queue_post_followup_emails, sent by process-email-outbox).
// Pure: the sender gathers the items, this builds subject/text/html.
//
// Links are ordinary https pages on the public website (or the member console
// for private items), not app deep links — see the note in emailHtml.js about
// why custom-scheme links can't be used in email.

import { emailShell, escapeHtml } from './emailHtml.js'
import type { FeedbackItem } from './postFeedback.ts'

export type FollowupItem = {
  kind: 'job' | 'service'
  title: string
  url: string
  offers?: number // jobs only
  views?: number // job: provider views; service: members who opened it
  tips: Pick<FeedbackItem, 'key' | 'title' | 'detail'>[]
}

export const MAX_TIPS = 3
export const POST_FOLLOWUP_FOOTER = "You're getting this because you posted yesterday. Turn off tips on my posts in the app under Account > Notifications."

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

export function followupStatusLine(item: FollowupItem): string {
  const offers = Number(item.offers) || 0
  const views = Number(item.views) || 0
  if (item.kind === 'job') {
    if (offers > 0) return `${plural(offers, 'offer')} so far`
    if (views > 0) return `${plural(views, 'provider')} ${views === 1 ? 'has' : 'have'} viewed it`
    return ''
  }
  return views > 0 ? `Seen by ${plural(views, 'member')}` : ''
}

// Tips to show (at most three), or the encouragement line when there are none.
export function followupAdvice(item: FollowupItem): { tips: FollowupItem['tips']; note: string } {
  const tips = item.tips.slice(0, MAX_TIPS)
  if (tips.length) return { tips, note: '' }
  return { tips, note: (Number(item.offers) || 0) > 0 ? "You're off to a good start." : 'The key details are in place.' }
}

export function postFollowupSubject(items: FollowupItem[]): string {
  return items.length === 1
    ? `Thanks for posting "${items[0].title}" on Rural Connections`
    : 'Thanks for posting on Rural Connections'
}

export function buildPostFollowupEmail({ name, items, logoUrl = '' }: { name?: string | null; items: FollowupItem[]; logoUrl?: string }) {
  if (!items.length) return null
  const greeting = `Kia ora${name ? ' ' + name : ''}, thanks for using Rural Connections.`
  const button = (item: FollowupItem) => item.kind === 'job' ? 'View your job' : 'View your offering'

  // Plain text version.
  const textBlocks = items.map(item => {
    const status = followupStatusLine(item)
    const { tips, note } = followupAdvice(item)
    return [
      item.title,
      status,
      ...(tips.length ? tips.map(t => `- ${t.title}: ${t.detail}`) : [note]),
      `${button(item)}: ${item.url}`,
    ].filter(Boolean).join('\n')
  })
  const intro = items.length === 1 ? 'A few ideas to help it get noticed:' : 'A few ideas to help them get noticed:'
  const text = [greeting, intro, ...textBlocks, POST_FOLLOWUP_FOOTER].join('\n\n')

  // HTML version: every value escaped; only our own tags are added.
  const blocks = items.map(item => {
    const status = followupStatusLine(item)
    const { tips, note } = followupAdvice(item)
    const advice = tips.length
      ? `<ul style="margin:8px 0 14px;padding-left:20px;font-size:15px;line-height:1.5">${tips.map(t => `<li style="margin:0 0 6px"><strong>${escapeHtml(t.title)}</strong> – ${escapeHtml(t.detail)}</li>`).join('')}</ul>`
      : `<p style="margin:8px 0 14px;font-size:15px;line-height:1.5;color:#2d6a4f;font-weight:700">${escapeHtml(note)}</p>`
    return `<div style="border-top:1px solid #e1e5e2;padding:18px 0 4px">
          <p style="margin:0;font-size:17px;font-weight:700;line-height:1.4">${escapeHtml(item.title)}</p>
          ${status ? `<p style="margin:4px 0 0;font-size:14px;color:#66736b">${escapeHtml(status)}</p>` : ''}
          ${advice}
          <p style="margin:0 0 14px"><a href="${escapeHtml(item.url)}" style="display:inline-block;background:#2d6a4f;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:11px 18px;border-radius:10px">${button(item)}</a></p>
        </div>`
  }).join('\n')
  const inner = `<p style="font-size:17px;line-height:1.55;margin:0 0 8px">${escapeHtml(greeting)}</p>
        <p style="font-size:15px;line-height:1.5;color:#66736b;margin:0 0 6px">${escapeHtml(intro)}</p>
        ${blocks}`

  return { subject: postFollowupSubject(items), text, html: emailShell({ inner, footer: POST_FOLLOWUP_FOOTER, logoUrl }) }
}

// Link for an item: the public page with campaign tags when it's public,
// otherwise the owner's page in the member console.
export function followupUrl({ kind, id, isPublic, publicBase, consoleBase }: { kind: 'job' | 'service'; id: string; isPublic: boolean; publicBase?: string | null; consoleBase: string }): string {
  const utm = 'utm_source=email&utm_campaign=post_followup'
  const trim = (base: string) => base.replace(/\/+$/, '')
  if (isPublic && publicBase) return `${trim(publicBase)}/${kind === 'job' ? 'jobs' : 'listings'}/${id}?${utm}`
  return `${trim(consoleBase)}/${kind === 'job' ? 'jobs' : 'listings'}/${id}?${utm}`
}
