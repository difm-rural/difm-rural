// Water test 3 (1 Dec 2026): the open items that were plain fixes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {deliveryLabel} from '../shared/bookingPayment.ts'
import {bookingNextMove} from '../shared/nextMove.ts'
import {chatEventText, isChatEvent} from '../shared/chatEvents.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('1 + 9. status says "Scheduled for", in the same words as the notification', () => {
  assert.equal(deliveryLabel('2026-12-02', 'afternoon'), 'Wed 2 Dec, afternoon (estimate)')
  const move = bookingNextMove({status: 'confirmed', delivery_date: '2026-12-02', delivery_window: 'afternoon'}, 'requester', {otherName: 'Pat Provider'})
  assert.equal(move.label, 'Scheduled for Wed 2 Dec, afternoon (estimate)')
  // The notification SQL already reads "for delivery Wed 2 Dec, afternoon (estimate)".
  assert.match(read('supabase/migrations/20261130150000_upfront_confirm_notification.sql'), /for delivery %s, %s \(estimate\)/)
})

test('2. "For:" shows on the booking review form and posted reviews', () => {
  const section = read('provider-web/src/components/work/reviews-section.tsx')
  assert.match(section, /const forLine=forTitle\?<p className="review-job">For: \{forTitle\}<\/p>:null/)
  for (const spot of ['review of you</h3>{forLine}', 'Your review of {firstName}</h3>{forLine}', "Review {personName || 'the other person'}</h3>{forLine}{reviewForm}"])
    assert.ok(section.includes(spot), spot)
  assert.match(read('provider-web/src/app/bookings/[id]/page.tsx'), /forTitle=\{work\.title\}/)
})

test('3. one banner at a time; job completion starts closed before arrival and bookings retain their current behaviour', () => {
  const page = read('provider-web/src/app/bookings/[id]/page.tsx')
  assert.match(page, /\{!stepBanner&&next&&work\.listingKind!=='grazing'&&/)
  assert.equal((page.match(/className="status-banner job-success"/g) || []).length, 1)
  assert.match(read('provider-web/src/components/work/manage-actions.tsx'), /open=\{intent==='complete'&&\(kind==='booking'\|\|!early\)\|\|undefined\}/)
})

test('5. public reviews say "a booking they made" for booking customers', () => {
  assert.match(read('provider-web/src/app/people/[id]/reviews/page.tsx'),
    /r\.reviewee_role==='provider'\?'Reviewed for work they did':r\.booking_id\?'Reviewed for a booking they made':'Reviewed for a job they posted'/)
})

test('6. completing a booking: chat line (no extra New message) and a banner', () => {
  const sql = read('supabase/migrations/20261201130000_booking_completed_chat_line.sql')
  assert.match(sql, /or coalesce\(p_content, ''\) = 'Booking marked complete ✓'/)
  assert.match(sql, /after update of status on public\.bookings/)
  assert.match(sql, /values \(new\.id, new\.provider_id, new\.requester_id, 'Booking marked complete ✓'\)/)
  assert.equal(isChatEvent('Booking marked complete ✓'), true)
  assert.equal(chatEventText('Booking marked complete ✓', false, 'Pat Provider'), 'Pat Provider marked the booking complete ✓')
  assert.equal(chatEventText('Booking marked complete ✓', true), 'You marked the booking complete ✓')
  assert.match(read('provider-web/src/app/activity/actions.ts'), /if\(completedBooking\)redirect\('\/bookings\/'\+encodeURIComponent\(id\)\+'\?step=completed'\)/)
  assert.match(read('provider-web/src/app/bookings/[id]/page.tsx'), /step==='completed'&&role==='provider'&&work\.status==='completed'\?<>Booking completed\./)
})

test('7. the Paid in advance card stays after the booking is confirmed', () => {
  const page = read('provider-web/src/app/bookings/[id]/page.tsx')
  assert.match(page, /!upfront&&!!b\.payment_details_sent_at&&\['confirmed','in_progress','completed','cancellation_requested'\]\.includes\(work\.status\)&&<PaidInAdvanceSummary/)
  assert.doesNotMatch(read('provider-web/src/app/activity/booking-details.tsx'), /Paid in advance · /)
})

test('9. no repeated place name; enquiries on others\' listings open under Listings', () => {
  assert.match(read('provider-web/src/app/activity/booking-details.tsx'), /\{!sameLocation&&<p>\{privateLocation\.location_name\}<\/p>\}/)
  const activity = read('provider-web/src/app/activity/page.tsx')
  assert.match(activity, /href=\{'\/browse\/'\+t\.id\+'#enquiry'\}/)
  assert.match(activity, /href=\{'\/listings\/'\+t\.id\+'\?thread='/) // your own listing's enquiries stay under My listings
})
