import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {agreedStartAt, deliveryStartAt, initialDeliveryDay} from '../shared/bookingPayment.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('1. a delivery slot counts as the booked time for the early-complete warning', () => {
  // NZ daylight time (+13) in December: Tue 1 Dec, Morning = 8:00 am NZ = 19:00 UTC on 30 Nov.
  assert.equal(deliveryStartAt('2026-12-01', 'morning'), '2026-11-30T19:00:00.000Z')
  assert.equal(deliveryStartAt('2026-12-01', 'afternoon'), '2026-12-01T00:00:00.000Z')
  // NZ standard time (+12) in June: lunch = 11:00 am NZ = 23:00 UTC the day before.
  assert.equal(deliveryStartAt('2026-06-10', 'lunch'), '2026-06-09T23:00:00.000Z')
  assert.equal(deliveryStartAt(null, 'morning'), null)
  // The earlier of an arrival and a delivery slot; either alone works.
  assert.equal(agreedStartAt(null, {delivery_date: '2026-12-01', delivery_window: 'morning'}), '2026-11-30T19:00:00.000Z')
  assert.equal(agreedStartAt('2026-11-30T20:30:00.000Z', {delivery_date: '2026-12-01', delivery_window: 'morning'}), '2026-11-30T19:00:00.000Z')
  assert.equal(agreedStartAt('2026-11-30T18:00:00.000Z', null), '2026-11-30T18:00:00.000Z')
  assert.equal(agreedStartAt(null, null), null)
  assert.match(read('provider-web/src/app/bookings/[id]/page.tsx'), /arrivalStart=\{agreedStartAt\(arrival\?\.arrival_start_at,b\)\}/)
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /const arrival = agreedStartAt\(workSchedule\?\.arrival_start_at, booking\)/)
  assert.match(read('provider-web/src/components/work/manage-actions.tsx'), /this was booked for \{formatWorkDateTime\(arrivalStart\)\}, which hasn&apos;t come yet\. Only mark it complete if the work is already done\./)
})

test('3. the confirm form starts on the requested day if still ahead, else today', () => {
  assert.equal(initialDeliveryDay('asap', '2026-11-30'), '2026-11-30')
  assert.equal(initialDeliveryDay('2026-12-03', '2026-11-30'), '2026-12-03')
  // Water test 4: always a day (never before today).
  assert.equal(initialDeliveryDay('2026-11-20', '2026-11-30'), '2026-11-30') // already passed
  assert.equal(initialDeliveryDay('flexible', '2026-11-30'), '2026-11-30')
  assert.match(read('src/components/UpfrontBookingSheets.js'), /const start = initialDeliveryDay\(requestedDate, localIso\(new Date\(\)\)\)/)
  assert.match(read('provider-web/src/app/activity/upfront-booking.tsx'), /<NzDateField name="date" label="Date" min=\{nzToday\(\)\} defaultValue=\{initialDeliveryDay\(requestedDate,nzToday\(\)\)\} required\/>/)
})

test('4/5. banners after each step; the schedule card shows the agreed delivery', () => {
  const actions = read('provider-web/src/app/activity/upfront-actions.ts')
  for (const step of ['details', 'paid', 'confirmed']) assert.match(actions, new RegExp(`redirect\\('/bookings/'\\+id\\+'\\?step=${step}'\\)`))
  const page = read('provider-web/src/app/bookings/[id]/page.tsx')
  assert.match(page, /step==='details'&&role==='provider'\?<>Payment details sent to /)
  assert.match(page, /\{stepBanner&&<p className="status-banner job-success" role="status">\{stepBanner\}<\/p>\}/)
  assert.match(page, /delivery=\{b\.delivery_date\?scheduledLabel\(b\.delivery_date,b\.delivery_window\):''\}/)
  const card = read('provider-web/src/app/activity/booking-schedule.tsx')
  assert.match(card, /:delivery\?<p><strong>\{delivery\}<\/strong><\/p>:<p>Arrival time has not been confirmed\./)
  assert.match(card, /delivery\?'Set an exact arrival time \(optional\)'/)
  assert.match(read('src/components/WorkScheduleCard.js'), /deliveryLabel \? `Scheduled for \$\{deliveryLabel\}` : 'Arrival time not confirmed'/)
})

test('smaller: confirm notification names the slot; I have paid asks first; paid-in-advance shown after', () => {
  const sql = read('supabase/migrations/20261130150000_upfront_confirm_notification.sql')
  assert.match(sql, /set body = format\('%s confirmed "%s" for delivery %s, %s \(estimate\)\.'/)
  assert.match(sql, /type = 'booking_confirmed'\s+and metadata->>'booking_id' = v_b\.id::text/)
  assert.match(read('provider-web/src/app/activity/upfront-booking.tsx'), /<input type="checkbox" required\/> I&apos;ve paid \{otherFirst\}\./)
  // Water test 3: a Paid in advance card stays after confirming (was one line in arrangements).
  assert.match(read('provider-web/src/app/activity/upfront-booking.tsx'), /export function PaidInAdvanceSummary/)
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /label="Payment" value=\{booking\.requester_paid_at/)
  // Mark complete no longer says "sort payment" when it was paid upfront.
  assert.match(read('provider-web/src/components/work/manage-actions.tsx'), /paidUpfront\?'This booking was paid in advance\.':'Sort payment with them as agreed/)
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /booking\.payment_details_sent_at \? 'This booking was paid in advance\.' :/)
})

test('listing form: no doubled option label, options take the listing unit, unsaved changes warn', () => {
  const form = read('provider-web/src/app/listings/listing-form.tsx')
  assert.doesNotMatch(form, /\{v\.label\}: \{variantDisplay\(v\)\}/)
  assert.match(form, /unit_label: unitLabel, min_units: '', min_charge: ''/)
  assert.match(form, /variantDisplay\(\{ \.\.\.v, unit_label: v\.unit_label \|\| unitLabel \}\)/)
  assert.match(form, /const unsaved = mode !== 'edit' && !!\(kind \|\| title\.trim\(\) \|\| description\.trim\(\) \|\| photos\.length\)/)
  assert.match(form, /if \(!unsaved \|\| window\.confirm\('Leave without saving\?/)
})

test('booking footer wraps for the full-width paid-in-advance buttons, so Chat stays on screen', () => {
  // Screenshot 1 Dec: "I've paid" filled the row and pushed Chat off the edge.
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /\(providerCanConfirm\|\|completedGrazing\|\|!!upfront\)&&\{flexWrap:'wrap'\}/)
})
