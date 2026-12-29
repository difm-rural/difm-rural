import { formatMoney } from './formatting.js'

type Settlement = {
  total?: number | string | null
  detailsSentAt?: string | null
  customerPaidAt?: string | null
  received: boolean
  provider: boolean
}

// Only pass an agreed amount (never a listing estimate, hourly rate or budget).
export function settlementSummary({total, detailsSentAt, customerPaidAt, received, provider}: Settlement) {
  const amount = formatMoney(total)
  const free = amount !== '—' && Number(total) === 0
  const price = amount === '—' ? '' : 'Agreed total · ' + amount
  if (received) return {price, status:'', next:'', free}
  if (free) return {price, status:'No payment needed', next:'', free}
  if (customerPaidAt) return {price, free,
    status: provider ? 'Customer marked payment sent' : 'You marked payment sent',
    next: provider ? 'Check that the money arrived before confirming receipt.' : 'Waiting for the provider to confirm receipt. Check with them before paying again.'}
  const status = detailsSentAt ? 'Payment details sent · receipt unconfirmed' : 'Receipt not confirmed'
  if (!price) return {price, status, free, next:'Check the final amount together in messages before settling up.'}
  return {price, status, free, next:provider ? paymentAcknowledgement.providerReminder : paymentAcknowledgement.reminder}
}

// "Payment received": the provider records that they've been paid, once the job
// is complete (cash on the day is common, so it's available straight away).
// Marking and undoing each leave a job_history row, a chat line and a notice
// to the requester (20261221090000_payment_received_record.sql). Both see
// "Payment received · 10 Dec, 2:14 pm by Paul" on the job.
export const paymentAcknowledgement = {
  reminder: 'Pay the provider directly as agreed. If you’ve already paid, wait for them to confirm receipt.',
  providerReminder: "Send any payment details in messages. Once you’ve been paid, confirm receipt here.",
  sorted: 'Payment received ✓',
  mark: 'Mark payment received',
  jobPrompt: 'Have you been paid?',
  jobCheck: 'Only confirm once you have received the money. ',
  // Confirm before marking: "Mark payment received? Rita will be notified."
  markTitle: 'Mark payment received?',
  markDetail: (requesterName?: string | null) => ((requesterName || '').trim() || 'The requester') + ' will be notified.',
  markConfirm: 'Mark received',
  undo: 'Undo payment received',
  undoTitle: 'Undo payment received?',
  undoDetail: "This removes the record that you've been paid. You can mark it again later.",
  undoConfirm: 'Undo',
  removed: 'Payment received removed.',
  error: 'Could not update the payment record. Please try again.',
} as const

// "10 Dec, 2:14 pm" in New Zealand time; '' for a missing or bad value.
export function paymentReceivedStamp(at: unknown): string {
  if (at === null || at === undefined || at === '') return ''
  const date = at instanceof Date ? at : new Date(String(at))
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-NZ', {day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Pacific/Auckland'}).formatToParts(date)
  const part = (type: string) => parts.find(p => p.type === type)?.value || ''
  return part('day') + ' ' + part('month') + ', ' + part('hour') + ':' + part('minute') + ' ' + part('dayPeriod').replace(/\./g, '').toLowerCase()
}

// The status line on the job for both people: "Payment received · 10 Dec, 2:14 pm by Paul".
export function paymentReceivedLine(at: unknown, byName?: string | null): string {
  const stamp = paymentReceivedStamp(at)
  const name = (byName || '').trim()
  return 'Payment received' + (stamp ? ' · ' + stamp : '') + (name ? ' by ' + name : '')
}

export function paymentAcknowledgementActor(sortedBy?: string | null, requesterId?: string | null, providerId?: string | null) {
  if (!sortedBy) return null
  if (sortedBy === requesterId) return 'requester'
  if (sortedBy === providerId) return 'provider'
  return null
}

// Who may mark "payment received", for jobs and bookings alike. Decision
// pending (Dec 2026): provider only for now. Changing this one list (and
// public.can_mark_payment_received in the database) changes both.
export type PaymentRole = 'provider' | 'requester'
export const PAYMENT_RECEIVED_MARKERS: readonly PaymentRole[] = ['provider']

// The single rule: an allowed role, once the work is complete.
export function canMarkPaymentReceived(role: PaymentRole | null | undefined, workStatus: string | null | undefined) {
  return !!role && PAYMENT_RECEIVED_MARKERS.includes(role) && workStatus === 'completed'
}

// role: the viewer's role on the job ('provider' for the accepted provider);
// true / false are still accepted from older callers (true = provider).
// The fourth argument is accepted for older callers and ignored.
export function paymentAcknowledgementAvailable(status: string, bidStatus: string, role: PaymentRole | boolean | null | undefined, _sortedAt?: string | null) {
  const r = role === true ? 'provider' : role === false ? null : role
  return bidStatus === 'accepted' && canMarkPaymentReceived(r, status)
}

// Bookings (20261225090000): the same rule.
export function bookingPaymentAcknowledgementAvailable(status: string | null | undefined, role: PaymentRole | null | undefined) {
  return canMarkPaymentReceived(role, status)
}

export const agreedPaymentMethodLabels: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  cash: 'Cash',
  invoice: 'Invoice',
  agreed: 'Arranged directly between you',
}
