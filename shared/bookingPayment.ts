// Paid-in-advance bookings (listing payment_timing = 'upfront'), shared by the
// app and the website. Flow (supabase/migrations/20261130090000_upfront_booking_payment.sql):
//   1. provider sends how to pay  -> send_booking_payment_details (into the chat)
//   2. requester taps "I've paid" -> mark_booking_paid (optional; they can also just chat)
//   3. provider confirms with a delivery date + morning/lunch/afternoon -> confirm_upfront_booking
// The provider decides when to confirm; most wait to see the money arrive.
// Rural Connections never handles the payment itself.

export type UpfrontStage = 'send_details' | 'awaiting_payment' | 'paid'

type BookingLike = {
  status?: string | null
  payment_timing?: string | null
  pricing_snapshot?: unknown
  payment_details_sent_at?: string | null
  requester_paid_at?: string | null
  service?: { pricing_type?: string | null } | null
}

export function isUpfrontBooking(b: BookingLike | null | undefined): boolean {
  if (!b) return false
  const snapshot = (b.pricing_snapshot && typeof b.pricing_snapshot === 'object' ? b.pricing_snapshot : {}) as { payment_timing?: string | null; pricing_type?: string | null }
  const timing = snapshot.payment_timing ?? b.payment_timing
  const pricing = snapshot.pricing_type ?? b.service?.pricing_type
  return timing === 'upfront' && pricing !== 'quote_required'
}

// Where a pending paid-in-advance booking is, or null when the flow doesn't apply.
export function upfrontStage(b: BookingLike | null | undefined): UpfrontStage | null {
  if (!b || b.status !== 'pending' || !isUpfrontBooking(b)) return null
  if (!b.payment_details_sent_at) return 'send_details'
  return b.requester_paid_at ? 'paid' : 'awaiting_payment'
}

export const PAYMENT_METHODS = [
  { id: 'bank_transfer', label: 'Bank transfer' },
  { id: 'cash', label: 'Cash' },
  { id: 'other', label: 'Other' },
] as const
export type PaymentMethod = typeof PAYMENT_METHODS[number]['id']

export type PaymentForm = { method: PaymentMethod; accountName?: string; accountNumber?: string; reference?: string; note?: string }

const clean = (v: unknown, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

// The provider's note to the customer (after "Payment details for this
// booking:"): the listing is paid in advance, how to pay, and that a delivery
// day follows once payment is in. Empty fields are left out.
export const PAYMENT_INTRO = 'Thanks for your booking. This is paid in advance, so please pay using:'
export const PAYMENT_OUTRO = "Once I've received your payment I'll confirm the booking and a date."

export function paymentDetailsText(f: PaymentForm): string {
  const note = String(f.note ?? '').trim().slice(0, 500)
  const lines: string[] = [PAYMENT_INTRO]
  if (f.method === 'bank_transfer') {
    lines.push('Bank transfer')
    if (clean(f.accountName)) lines.push(`Account name: ${clean(f.accountName)}`)
    lines.push(`Account number: ${clean(f.accountNumber, 40)}`)
    if (clean(f.reference)) lines.push(`Reference: ${clean(f.reference)}`)
  } else if (f.method === 'cash') {
    lines.push('Cash')
  } else {
    lines.push('Other')
  }
  if (note) lines.push(note)
  lines.push(PAYMENT_OUTRO)
  return lines.join('\n')
}

// A problem with the form, or '' when it can be sent.
export function paymentFormError(f: PaymentForm): string {
  if (f.method === 'bank_transfer' && !clean(f.accountNumber)) return 'Add your account number.'
  if (f.method === 'other' && !String(f.note ?? '').trim()) return 'Say how you would like to be paid.'
  return ''
}

// Prefill from the provider's last payment details message (no new storage).
export function parsePaymentDetails(content: unknown): Partial<PaymentForm> {
  const text = String(content ?? '')
  const field = (label: string) => new RegExp('^' + label + ': (.*)$', 'm').exec(text)?.[1]?.trim()
  const name = field('Account name')
  return {
    ...(/\nBank transfer\n/.test('\n' + text + '\n') ? { method: 'bank_transfer' as const } : {}),
    ...(name && name !== '—' ? { accountName: name } : {}),
    ...(field('Account number') ? { accountNumber: field('Account number') } : {}),
  }
}

export const DELIVERY_WINDOWS = [
  { id: 'morning', label: 'Morning' },
  { id: 'lunch', label: 'Around lunch' },
  { id: 'afternoon', label: 'Afternoon' },
] as const
export type DeliveryWindow = typeof DELIVERY_WINDOWS[number]['id']

// When each rough time of day starts, in New Zealand time.
export const DELIVERY_WINDOW_START_HOUR: Record<string, number> = { morning: 8, lunch: 11, afternoon: 13 }

// The instant a delivery slot starts (e.g. Tue 1 Dec, Morning -> 8:00 am NZ),
// as an ISO string, or null. Used to warn before completing early.
export function deliveryStartAt(date: string | null | undefined, window: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date ?? ''))
  if (!m) return null
  const hour = DELIVERY_WINDOW_START_HOUR[String(window)] ?? 0
  const guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), hour)
  // Offset of Pacific/Auckland at that moment (NZST +12 / NZDT +13).
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-NZ', {
    timeZone: 'Pacific/Auckland', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(guess)).map(p => [p.type, p.value]))
  const asLocal = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute))
  return new Date(guess - (asLocal - guess)).toISOString()
}

// The earlier of an arrival time and a delivery slot start (either may be missing).
export function agreedStartAt(arrivalAt: string | null | undefined, b: { delivery_date?: string | null; delivery_window?: string | null } | null | undefined): string | null {
  const times = [arrivalAt || null, deliveryStartAt(b?.delivery_date, b?.delivery_window)].filter(Boolean) as string[]
  return times.length ? times.sort()[0] : null
}

// The day the confirm form starts on: the requester's date if it's still
// ahead (or today); otherwise today (as soon as possible, flexible, or a date
// that has passed). The form never allows a day before today.
export function initialDeliveryDay(requested: string | null | undefined, today: string): string {
  const value = String(requested ?? '')
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= today ? value : today
}

// "Mon 7 Dec 2026": an ISO date shown in full under a date field.
export function nzLongDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''))
  if (!m) return ''
  const day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  if (Number.isNaN(day.getTime())) return ''
  return day.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(/,/g, '')
}

// "07/12/2026": an ISO date as typed in a dd/mm/yyyy field.
export const nzInputDate = (iso: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''))
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

// "Tue 2 Dec, morning (estimate)": the same wording as the confirm
// notification and chat line (confirm_upfront_booking). The slot is always a
// rough time of day, so "(estimate)" is part of it.
export function deliveryLabel(date: string | null | undefined, window: string | null | undefined): string {
  if (!date) return ''
  const day = new Date(String(date).slice(0, 10) + 'T00:00:00Z')
  if (Number.isNaN(day.getTime())) return ''
  const text = day.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '')
  const part = DELIVERY_WINDOWS.find(w => w.id === window)?.label
  return part ? `${text}, ${part.toLowerCase()} (estimate)` : text
}

// "Scheduled for Tue 2 Dec, morning (estimate)": the banner, status, arrival
// and arrangements cards, and the chat (confirm_upfront_booking) all say this.
export function scheduledLabel(date: string | null | undefined, window: string | null | undefined): string {
  const label = deliveryLabel(date, window)
  return label ? `Scheduled for ${label}` : ''
}

// What each side sees while the booking waits on payment.
export function upfrontStatusText(stage: UpfrontStage | null, viewerRole: 'provider' | 'requester', otherFirst: string): string {
  if (!stage) return ''
  if (viewerRole === 'provider') {
    if (stage === 'send_details') return `Your offering is paid for in advance. Accept ${otherFirst}'s request by sending how to pay you; you'll confirm a date once you've been paid.`
    if (stage === 'awaiting_payment') return `Payment details sent. Confirm the booking when you've been paid (or now, if you know ${otherFirst}).`
    return `${otherFirst} says they've paid. Check your account, then confirm the booking with a date.`
  }
  if (stage === 'send_details') return `This offering is paid for in advance. ${otherFirst} will send you how to pay, then confirm a date once paid.`
  if (stage === 'awaiting_payment') return `${otherFirst} sent payment details in the chat. Pay them, then tap I've paid.`
  return `You said you've paid. ${otherFirst} will confirm the booking and a date.`
}

// "Preferred timing" on a booking, always with the weekday for a date:
// "Mon 7 Dec 2026", "As soon as possible", "Flexible".
export function preferredTimingLabel(value: string | null | undefined): string {
  const text = String(value ?? '').trim()
  if (!text) return 'To be arranged'
  if (text === 'asap') return 'As soon as possible'
  if (text === 'flexible') return 'Flexible'
  return nzLongDate(text.slice(0, 10)) || text
}
