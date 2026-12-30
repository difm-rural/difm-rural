// Automatic chat notes written by the database, not typed by either person.
// `mark_payment_sorted` and `confirm_job` insert these as a message from
// whoever tapped the button, so without this they render as an ordinary "You:"
// bubble. Show them as a neutral status line instead, naming who did it (by
// full display name, like the rest of the booking).
import { displayName } from './profileName'
import { paymentReceivedStamp } from './paymentAcknowledgement'

const PAYMENT_EVENTS: Record<string, {mine: string; theirs: (name: string) => string}> = {
  'Payment all taken care of ✓': {
    mine: 'You marked payment as sorted ✓',
    theirs: name => name + ' marked payment as sorted ✓',
  },
  'Payment marked as not sorted yet': {
    mine: 'You marked payment as not sorted yet',
    theirs: name => name + ' marked payment as not sorted yet',
  },
  // Paid-in-advance bookings: the requester's "I've paid" (mark_booking_paid).
  "I've paid ✓": {
    mine: "You said you've paid ✓",
    theirs: name => name + " said they've paid ✓",
  },
  // ...and its undo (unmark_booking_paid).
  "Undid 'I've paid'": {
    mine: "You undid 'I've paid'",
    theirs: name => name + " undid 'I've paid'",
  },
  // Any booking: posted when it's completed (post_booking_completed_chat_line).
  'Booking marked complete ✓': {
    mine: 'You marked the booking complete ✓',
    theirs: name => name + ' marked the booking complete ✓',
  },
  // Jobs: mark_job_payment_sorted since 20261221090000. Shown with the time
  // ("Payment marked received by Paul · 10 Dec, 2:14 pm") when chatEventText gets it.
  'Payment marked received ✓': {
    mine: 'Payment marked received by you',
    theirs: name => 'Payment marked received by ' + name,
  },
  'Payment received undone': {
    mine: "You undid 'payment received'",
    theirs: name => name + " undid 'payment received'",
  },
  // Jobs: posted when the provider completes (post_job_status_chat_line).
  'Job marked complete ✓': {
    mine: 'You marked the job complete ✓',
    theirs: name => name + ' marked the job complete ✓',
  },
}

// Cancel / withdraw / decline lines (post_job_status_chat_line,
// post_booking_status_chat_line): "Cancelled this job. Reason: …" with the note on a second line.
// Shown as "<who> cancelled this job. Reason: …", note on the next line.
const STATUS_PREFIXES = ['Cancelled this job.', 'Withdrew this booking request.', 'Asked to cancel this booking.', 'Confirmed the cancellation.', 'Declined this booking request.']
const isStatusLine = (text: string) => STATUS_PREFIXES.some(prefix => text.startsWith(prefix))

// Paid-in-advance bookings (send_booking_payment_details / confirm_upfront_booking).
const PAYMENT_DETAILS_PREFIX = 'Payment details for this booking:'
// Older lines: "Booking confirmed: delivery Tue 1 Dec, morning (estimate)."
// Since Water test 4: "Booking confirmed: <title — option>. Scheduled for Tue 1 Dec, morning (estimate)."
const BOOKING_CONFIRMED_PREFIX = 'Booking confirmed: delivery '
const BOOKING_SCHEDULED_PREFIX = 'Booking confirmed: '
const SCHEDULED_FOR = ' Scheduled for '
const isScheduledLine = (text: string) => text.startsWith(BOOKING_SCHEDULED_PREFIX) && text.includes(SCHEDULED_FOR) && !text.includes(DETAIL_BREAK)
const DETAIL_BREAK = String.fromCharCode(10)

// Bookings: set_work_arrival_window (20261224090000), from the provider.
// "Arrival time set: around Sat 12 Dec 2026, 9:00 am." / "Arrival time changed: around …"
const ARRIVAL_PREFIXES: [string, string][] = [['Arrival time set: around ', ' set the arrival time: around '], ['Arrival time changed: around ', ' changed the arrival time: around ']]
const arrivalLine = (text: string) => ARRIVAL_PREFIXES.find(([prefix]) => text.startsWith(prefix))

// Bookings: set_booking_agreed_price (20261226090000), from whoever set it.
// "Agreed price set: $450 NZD (materials included).\n<note>" /
// "Agreed price changed: $450 → $420 NZD." Shown as "<who> set / changed the agreed price: …".
const AGREED_PREFIXES: [string, string][] = [['Agreed price set: $', ' set the agreed price: $'], ['Agreed price changed: $', ' changed the agreed price: $']]
const agreedLine = (text: string) => AGREED_PREFIXES.find(([prefix]) => text.startsWith(prefix))

// confirm_job: "Confirmed: I'll be there around <when>.\n<payment line>…\n\n<provider's own note>"
const CONFIRMED_PREFIX = "Confirmed: I'll be there around "

function personName(name?: string | null) {
  return displayName(name ?? '', 'The other person')
}

const RECEIPT = /^Payment marked received ✓ · (\$[\d,]+(?:\.\d{2})? NZD)$/

export function isChatEvent(content: unknown): boolean {
  if (typeof content !== 'string') return false
  return RECEIPT.test(content) || Object.prototype.hasOwnProperty.call(PAYMENT_EVENTS, content.trim()) || content.startsWith(CONFIRMED_PREFIX)
    || content.startsWith(PAYMENT_DETAILS_PREFIX) || content.startsWith(BOOKING_CONFIRMED_PREFIX) || isScheduledLine(content)
    || isStatusLine(content) || !!arrivalLine(content) || !!agreedLine(content)
}

// The status text for an automatic note (may span lines), or null for an
// ordinary message.
const STAMPED = new Set(['Payment marked received ✓', 'Payment received undone'])

// at: the message's created_at, added to the payment-received lines.
export function chatEventText(content: unknown, mine: boolean, otherName?: string | null, at?: unknown): string | null {
  if (!isChatEvent(content)) return null
  const text = content as string
  const who = mine ? 'You' : personName(otherName)
  if (text.startsWith(CONFIRMED_PREFIX)) {
    const [first, ...rest] = text.split('\n')
    const when = first.slice(CONFIRMED_PREFIX.length).replace(/\.$/, '')
    return [who + ' confirmed the job: arriving around ' + when + '.', ...rest].join('\n')
  }
  if (text.startsWith(PAYMENT_DETAILS_PREFIX)) {
    // Keep the details themselves visible (account number etc.).
    return [who + ' sent payment details:', ...text.slice(PAYMENT_DETAILS_PREFIX.length).split(DETAIL_BREAK).filter(Boolean)].join(DETAIL_BREAK)
  }
  if (text.startsWith(BOOKING_CONFIRMED_PREFIX)) {
    return who + ' confirmed the booking. Scheduled for ' + text.slice(BOOKING_CONFIRMED_PREFIX.length)
  }
  if (isScheduledLine(text)) {
    const at = text.lastIndexOf(SCHEDULED_FOR)
    return who + ' confirmed ' + text.slice(BOOKING_SCHEDULED_PREFIX.length, at) + text.slice(at)
  }
  const arrival = arrivalLine(text)
  if (arrival) return who + arrival[1] + text.slice(arrival[0].length)
  const agreed = agreedLine(text)
  if (agreed) return who + agreed[1] + text.slice(agreed[0].length)
  if (isStatusLine(text)) return who + ' ' + text.charAt(0).toLowerCase() + text.slice(1)
  const received = RECEIPT.exec(text)
  if (received) return who + ' confirmed receiving ' + received[1]
  const event = PAYMENT_EVENTS[text.trim()]
  const line = mine ? event.mine : event.theirs(who)
  const stamp = STAMPED.has(text.trim()) ? paymentReceivedStamp(at) : ''
  return stamp ? line + ' · ' + stamp : line
}

// One line for inbox previews.
export function chatEventPreview(content: unknown, mine: boolean, otherName?: string | null): string | null {
  return chatEventText(content, mine, otherName)?.split('\n')[0] ?? null
}
