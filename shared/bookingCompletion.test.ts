import assert from 'node:assert/strict'
import { workDateAhead, workDateBounds, workDatePrefill } from './bookingCompletion.ts'
import { bookingChatClosed, bookingPaymentMarkedAt, CHAT_DAYS_AFTER_PAYMENT } from './chatWindow.ts'

const now = new Date('2026-12-11T01:00:00Z') // Fri 11 Dec 2026, 2 pm NZ

// Prefill: arrival day (NZ), else delivery day, else requested day, else today.
assert.equal(workDatePrefill('2026-12-09T20:00:00Z', {scheduled_date: '2026-12-01'}, now), '2026-12-10')
assert.equal(workDatePrefill(null, {delivery_date: '2026-12-08', scheduled_date: '2026-12-01'}, now), '2026-12-08')
assert.equal(workDatePrefill(null, {scheduled_date: '2026-12-01'}, now), '2026-12-01')
assert.equal(workDatePrefill(null, {scheduled_date: 'asap'}, now), '2026-12-11')
assert.equal(workDatePrefill(null, null, now), '2026-12-11')
// A booked day still ahead is kept, so the early warning shows.
assert.equal(workDatePrefill('2026-12-14T20:00:00Z', null, now), '2026-12-15')

// Ahead = after today in NZ.
assert.equal(workDateAhead('2026-12-11', now), false)
assert.equal(workDateAhead('2026-12-12', now), true)
assert.equal(workDateAhead('2026-12-10', now), false)
assert.equal(workDateAhead('', now), false)
assert.equal(workDateAhead('soon', now), false)
assert.deepEqual(workDateBounds(now), {min: '2025-12-11', max: '2027-12-11'})

// Chat window: the provider's "payment received" starts the clock.
assert.equal(bookingPaymentMarkedAt({payment_received_at: '2026-12-01T00:00:00Z', requester_paid_at: '2026-11-20T00:00:00Z'}), '2026-12-01T00:00:00Z')
assert.equal(bookingPaymentMarkedAt({payment_received_at: null, requester_paid_at: '2026-11-20T00:00:00Z'}), null)
assert.equal(bookingPaymentMarkedAt(null), null)
const completedAt = '2026-11-20T00:00:00Z'
const paid = '2026-11-21T00:00:00Z'
const closes = new Date(new Date(paid).getTime() + CHAT_DAYS_AFTER_PAYMENT * 86400000)
const before = new Date(closes.getTime() - 60000), after = new Date(closes.getTime() + 60000)
assert.equal(bookingChatClosed({status: 'completed', completedAt, paymentReceivedAt: bookingPaymentMarkedAt({payment_received_at: paid})}, before), false)
assert.equal(bookingChatClosed({status: 'completed', completedAt, paymentReceivedAt: bookingPaymentMarkedAt({payment_received_at: paid})}, after), true)
// No payment mark yet: stays open.
assert.equal(bookingChatClosed({status: 'completed', completedAt, paymentReceivedAt: bookingPaymentMarkedAt({})}, after), false)
console.log('bookingCompletion: all assertions passed')

for (const days of [13,14,15]) {
  const at = new Date(Date.parse(paid) + days * 86400000)
  for (const receipt of [paid, null, undefined]) {
    const paymentReceivedAt = bookingPaymentMarkedAt({requester_paid_at: completedAt, payment_received_at: receipt})
    assert.equal(bookingChatClosed({status:'completed', completedAt, paymentReceivedAt}, at), !!receipt && days >= 14)
  }
}
