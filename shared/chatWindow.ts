// When a job chat stops taking new messages (app ChatScreen, website
// conversation). Marking the job complete no longer closes it: people often
// settle up on the day or need to sort a last detail. It stays open until
// payment has been marked received and then CHAT_DAYS_AFTER_PAYMENT more days
// (counted from completion instead when payment was marked first).
// A cancelled job closes at once (the database refuses new messages then).
//
// The database (can_post_message) still accepts messages on any completed job
// between the requester and the accepted provider, so this window is the
// product rule and lives here only.
export const CHAT_DAYS_AFTER_PAYMENT = 14
const DAY_MS = 24 * 60 * 60 * 1000

export type JobChatState = {status?: string | null; paymentReceivedAt?: string | Date | null; completedAt?: string | Date | null}

// The moment the chat closes, or null while it has no end yet.
export function jobChatClosesAt({status, paymentReceivedAt, completedAt}: JobChatState): Date | null {
  if (status !== 'completed' || !paymentReceivedAt) return null
  const paid = new Date(paymentReceivedAt).getTime()
  if (!Number.isFinite(paid)) return null
  const done = completedAt ? new Date(completedAt).getTime() : NaN
  const from = Number.isFinite(done) ? Math.max(paid, done) : paid
  return new Date(from + CHAT_DAYS_AFTER_PAYMENT * DAY_MS)
}

export function jobChatClosed(state: JobChatState, now: Date = new Date()): boolean {
  if (state.status === 'cancelled') return true
  const closesAt = jobChatClosesAt(state)
  return !!closesAt && now.getTime() >= closesAt.getTime()
}

export const CHAT_CLOSED_TEXT = 'This job finished a while ago, so the chat is now read-only.'

// Bookings follow the same window (same CHAT_DAYS_AFTER_PAYMENT). Their payment
// marker is the provider's "Payment received" (bookings.payment_received_at,
// 20261225090000), as on jobs; before that existed, the requester's "I've paid"
// (bookings.requester_paid_at), still used when there's no provider mark. A
// booking that ended without going ahead (cancelled / withdrawn / declined)
// closes at once.
export type BookingPaymentMarks = {payment_received_at?: string | null; requester_paid_at?: string | null}
export function bookingPaymentMarkedAt(b: BookingPaymentMarks | null | undefined): string | null {
  return b?.payment_received_at || b?.requester_paid_at || null
}
const BOOKING_ENDED = ['cancelled', 'withdrawn', 'declined']
export function bookingChatClosed(state: JobChatState, now: Date = new Date()): boolean {
  if (state.status && BOOKING_ENDED.includes(state.status)) return true
  const closesAt = jobChatClosesAt(state)
  return !!closesAt && now.getTime() >= closesAt.getTime()
}
export const BOOKING_CHAT_CLOSED_TEXT = 'This booking finished a while ago, so the chat is now read-only.'

// Job ids among these notifications whose chat is closed right now. Read when
// the list is shown (not when the notice was sent), so "Reply in chat" turns
// into "View job" only once the chat really is read-only. Message notices are
// only ever sent between the two people on the job, who may read all three.
type Client = {from:(table:string)=>any}
const metaId = (n: Notice, key: 'job_id' | 'booking_id') => {
  const meta = n.metadata && typeof n.metadata === 'object' ? n.metadata as Record<string, unknown> : {}
  return typeof meta[key] === 'string' ? meta[key] as string : null
}
type Notice = {type?:string|null;metadata?:unknown}
export async function closedJobChatIds(client:Client, notices:readonly Notice[], now:Date = new Date()):Promise<Set<string>> {
  const ids = [...new Set(notices.filter(n => n.type === 'new_message').map(n => {
    const meta = n.metadata && typeof n.metadata === 'object' ? n.metadata as {job_id?:unknown} : {}
    return typeof meta.job_id === 'string' ? meta.job_id : null
  }).filter((id): id is string => !!id))]
  if (!ids.length) return new Set()
  try {
    const [jobs, bids, base] = await Promise.all([
      client.from('jobs_public').select('id,status').in('id', ids),
      client.from('bids').select('job_id,payment_sorted_at').in('job_id', ids).eq('status', 'accepted'),
      client.from('jobs').select('id,completed_at').in('id', ids),
    ])
    const paid = new Map((bids.data || []).map((b:{job_id:string;payment_sorted_at:string|null}) => [b.job_id, b.payment_sorted_at]))
    const done = new Map((base.data || []).map((j:{id:string;completed_at:string|null}) => [j.id, j.completed_at]))
    return new Set((jobs.data || []).filter((j:{id:string;status:string}) =>
      jobChatClosed({status: j.status, paymentReceivedAt: paid.get(j.id) as string | null, completedAt: done.get(j.id) as string | null}, now))
      .map((j:{id:string}) => j.id))
  } catch {
    return new Set()   // unknown: keep the usual "Reply in chat"
  }
}

// Booking ids among these notifications whose chat is closed right now (as
// closedJobChatIds). Both people on a booking can read its row.
export async function closedBookingChatIds(client:Client, notices:readonly Notice[], now:Date = new Date()):Promise<Set<string>> {
  const ids = [...new Set(notices.filter(n => n.type === 'new_message').map(n => metaId(n, 'booking_id')).filter((id): id is string => !!id))]
  if (!ids.length) return new Set()
  try {
    const {data} = await client.from('bookings').select('id,status,requester_paid_at,payment_received_at,completed_at').in('id', ids)
    return new Set((data || []).filter((b:{id:string;status:string;requester_paid_at:string|null;payment_received_at:string|null;completed_at:string|null}) =>
      bookingChatClosed({status: b.status, paymentReceivedAt: bookingPaymentMarkedAt(b), completedAt: b.completed_at}, now))
      .map((b:{id:string}) => b.id))
  } catch {
    return new Set()
  }
}

// Which closed chat a message notice belongs to, for its hint and where it opens:
// 'job' / 'booking', or null while the chat is open (or for any other notice).
export async function closedChatKinds(client:Client, notices:readonly Notice[], now:Date = new Date()):Promise<(n:Notice)=>'job'|'booking'|null> {
  const [jobs, bookings] = await Promise.all([closedJobChatIds(client, notices, now), closedBookingChatIds(client, notices, now)])
  return n => {
    if (n.type !== 'new_message') return null
    const booking = metaId(n, 'booking_id'), job = metaId(n, 'job_id')
    if (booking) return bookings.has(booking) ? 'booking' : null
    return job && jobs.has(job) ? 'job' : null
  }
}
