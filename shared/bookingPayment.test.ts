import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  deliveryLabel, isUpfrontBooking, PAYMENT_INTRO, PAYMENT_OUTRO, parsePaymentDetails, paymentDetailsText, paymentFormError, upfrontStage, upfrontStatusText,
} from './bookingPayment'
import { chatEventPreview, chatEventText } from './chatEvents'
import { bookingNextMove } from './nextMove'

const pending = { status: 'pending', payment_timing: 'upfront', service: { pricing_type: 'fixed' } }

test('only pending, non-quote, paid-in-advance bookings use the flow', () => {
  assert.equal(isUpfrontBooking(pending), true)
  assert.equal(isUpfrontBooking({ ...pending, payment_timing: 'on_completion' }), false)
  // The snapshot taken at request time wins over the listing's current setting.
  assert.equal(isUpfrontBooking({ ...pending, payment_timing: 'on_completion', pricing_snapshot: { payment_timing: 'upfront' } }), true)
  assert.equal(isUpfrontBooking({ ...pending, service: { pricing_type: 'quote_required' } }), false)
  assert.equal(upfrontStage({ ...pending, status: 'confirmed' }), null)
  assert.equal(upfrontStage(pending), 'send_details')
  assert.equal(upfrontStage({ ...pending, payment_details_sent_at: '2026-11-30T01:00:00Z' }), 'awaiting_payment')
  assert.equal(upfrontStage({ ...pending, payment_details_sent_at: '2026-11-30T01:00:00Z', requester_paid_at: '2026-11-30T02:00:00Z' }), 'paid')
})

test('payment details text, validation and prefill round trip', () => {
  const form = { method: 'bank_transfer' as const, accountName: 'P  Croft', accountNumber: '12-3456-7890123-00', reference: 'Booking: Water Delivery', note: 'Pay by Friday please' }
  const text = paymentDetailsText(form)
  assert.equal(text, PAYMENT_INTRO + '\nBank transfer\nAccount name: P Croft\nAccount number: 12-3456-7890123-00\nReference: Booking: Water Delivery\nPay by Friday please\n' + PAYMENT_OUTRO)
  // It reads as the provider's note: the listing is paid in advance, then delivery once paid.
  assert.equal(PAYMENT_INTRO, 'Thanks for your booking. This is paid in advance, so please pay using:')
  assert.equal(PAYMENT_OUTRO, "Once I've received your payment I'll confirm the booking and a date.")
  // An empty account name is left out rather than shown as a dash.
  assert.doesNotMatch(paymentDetailsText({ method: 'bank_transfer', accountNumber: '1' }), /Account name/)
  assert.deepEqual(parsePaymentDetails('Payment details for this booking:\n' + text), { method: 'bank_transfer', accountName: 'P Croft', accountNumber: '12-3456-7890123-00' })
  assert.equal(paymentFormError({ method: 'bank_transfer', accountNumber: ' ' }), 'Add your account number.')
  assert.equal(paymentFormError({ method: 'other' }), 'Say how you would like to be paid.')
  assert.equal(paymentFormError({ method: 'cash' }), '')
  assert.equal(paymentDetailsText({ method: 'cash', note: 'Cash on delivery is fine' }), PAYMENT_INTRO + '\nCash\nCash on delivery is fine\n' + PAYMENT_OUTRO)
  assert.deepEqual(parsePaymentDetails(null), {})
})

test('delivery label is a day plus an estimate of the time of day', () => {
  // Same wording as the confirm notification and chat line (water test 3).
  assert.equal(deliveryLabel('2026-12-01', 'morning'), 'Tue 1 Dec, morning (estimate)')
  assert.equal(deliveryLabel('2026-12-01', 'lunch'), 'Tue 1 Dec, around lunch (estimate)')
  assert.equal(deliveryLabel(null, 'morning'), '')
})

test('status text for each side and stage', () => {
  // The listing requires payment upfront; it isn't something the requester asked for.
  assert.equal(upfrontStatusText('send_details', 'provider', 'Paul'), "Your offering is paid for in advance. Accept Paul's request by sending how to pay you; you'll confirm a date once you've been paid.")
  assert.doesNotMatch(upfrontStatusText('send_details', 'provider', 'Paul'), /asked to pay/)
  assert.equal(upfrontStatusText('send_details', 'requester', 'Pat'), 'This offering is paid for in advance. Pat will send you how to pay, then confirm a date once paid.')
  assert.match(upfrontStatusText('awaiting_payment', 'provider', 'Paul'), /Confirm the booking when you've been paid \(or now, if you know Paul\)/)
  assert.match(upfrontStatusText('paid', 'provider', 'Paul'), /Paul says they've paid\. Check your account/)
  assert.match(upfrontStatusText('awaiting_payment', 'requester', 'Pat'), /Pat sent payment details in the chat\. Pay them, then tap I've paid\./)
  assert.equal(upfrontStatusText(null, 'provider', 'Paul'), '')
})

test('chat shows the automatic lines as status text, keeping the details visible', () => {
  const details = 'Payment details for this booking:\nBank transfer\nAccount number: 12-3456-7890123-00'
  assert.equal(chatEventText(details, false, 'Pat Provider'), 'Pat Provider sent payment details:\nBank transfer\nAccount number: 12-3456-7890123-00')
  assert.equal(chatEventPreview(details, true), 'You sent payment details:')
  assert.equal(chatEventText("I've paid ✓", false, 'Rita Requester'), "Rita Requester said they've paid ✓")
  assert.equal(chatEventText("I've paid ✓", true), "You said you've paid ✓")
  assert.equal(chatEventText('Booking confirmed: delivery Tue 1 Dec, morning (estimate).', false, 'Pat'), 'Pat confirmed the booking. Scheduled for Tue 1 Dec, morning (estimate).')
  const line = 'Booking confirmed: Water delivery — 10,000 L. Scheduled for Mon 7 Dec, around lunch (estimate).'
  assert.equal(chatEventText(line, false, 'Pat Provider'), 'Pat Provider confirmed Water delivery — 10,000 L. Scheduled for Mon 7 Dec, around lunch (estimate).')
  assert.equal(chatEventText(line, true), 'You confirmed Water delivery — 10,000 L. Scheduled for Mon 7 Dec, around lunch (estimate).')
  assert.equal(chatEventText('Booking confirmed: see you then', false, 'Pat'), null, 'a typed message is not a status line')
  assert.equal(chatEventText("Undid 'I've paid'", false, 'Rita Moana'), "Rita Moana undid 'I've paid'")
  assert.equal(chatEventText("Undid 'I've paid'", true), "You undid 'I've paid'")
})

test('next steps: provider sends details, requester pays, provider confirms; delivery shown after', () => {
  assert.equal(bookingNextMove(pending, 'provider', { otherName: 'Paul' })?.detail, 'Send your payment details or decline')
  const sent = { ...pending, payment_details_sent_at: 'x' }
  assert.equal(bookingNextMove(sent, 'provider', { otherName: 'Paul' })?.needsAction, false)
  const pay = bookingNextMove(sent, 'requester', { otherName: 'Pat' })
  assert.equal(pay?.needsAction, true)
  assert.match(pay!.detail, /Pay Pat using the details in the chat/)
  const paid = bookingNextMove({ ...sent, requester_paid_at: 'y' }, 'provider', { otherName: 'Paul' })
  assert.equal(paid?.needsAction, true)
  assert.match(paid!.detail, /Paul says they've paid/)
  const confirmed = bookingNextMove({ ...pending, status: 'confirmed', delivery_date: '2099-12-01', delivery_window: 'afternoon' }, 'requester', { otherName: 'Pat' })
  assert.match(confirmed!.label, /^Scheduled for .*, afternoon \(estimate\)$/)
  // Ordinary bookings are unchanged.
  assert.equal(bookingNextMove({ ...pending, payment_timing: 'on_completion' }, 'provider')?.detail, 'Confirm or decline the booking')
})

test('migration: three guarded steps, provider decides when to confirm, fields only via the steps', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261130090000_upfront_booking_payment.sql', import.meta.url), 'utf8')
  assert.match(sql, /create or replace function public\.send_booking_payment_details/)
  assert.match(sql, /create or replace function public\.mark_booking_paid/)
  assert.match(sql, /create or replace function public\.confirm_upfront_booking/)
  // Confirming needs the details sent, not "I've paid".
  const confirm = sql.slice(sql.indexOf('function public.confirm_upfront_booking'))
  assert.match(confirm, /v_b\.payment_details_sent_at is null then\s+raise exception 'Send your payment details before confirming\.'/)
  assert.doesNotMatch(confirm.slice(0, confirm.indexOf('$$;')), /requester_paid_at is null/)
  assert.match(sql, /current_setting\('app\.booking_payment_step', true\)/)
  assert.match(sql, /'booking_payment_requested', 'booking_payment_sent'/)
  assert.match(sql, /if public\.is_booking_payment_event\(new\.content\) then/)
})
