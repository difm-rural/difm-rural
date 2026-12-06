// Water test 4 follow-ups: booking option titles, names, blind reviews, dates
// and wording, rate options, payment received, undo "I've paid", sidebar,
// "Booking sent", and the property network prompt's 30 quiet days.
// The database rules are checked in tests/water_test_4.sql on a disposable
// local PostgreSQL.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bookingTitle, displayName, reviewAuthorName} from '../shared/profileName.ts'
import {initialDeliveryDay, nzInputDate, nzLongDate, preferredTimingLabel, scheduledLabel} from '../shared/bookingPayment.ts'
import {bookingOptionLabel, optionPrice, STANDARD_RATE_LABEL} from '../shared/listingPricing.ts'
import {propertyPromptSuppressed, PROPERTY_PROMPT_QUIET_DAYS} from '../shared/propertyNetwork.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const sql = read('supabase/migrations/20261206090000_water_test_4.sql')

test('1. option snapshot: "<listing title> — <option label>" everywhere', () => {
  assert.equal(bookingTitle('Water delivery', '10,000 L'), 'Water delivery — 10,000 L')
  assert.equal(bookingTitle('Water delivery', '  '), 'Water delivery')
  assert.equal(bookingTitle(null, null), 'Booking')
  assert.equal(bookingOptionLabel({pricing_variants: [{label: 'Large'}]}, {label: ' 10,000 L '}), '10,000 L')
  assert.equal(bookingOptionLabel({pricing_variants: [{label: 'Large'}]}, null), STANDARD_RATE_LABEL)
  assert.equal(bookingOptionLabel({pricing_variants: []}, null), null)
  assert.equal(optionPrice('180'), 180)
  assert.equal(optionPrice(null), null)
  assert.equal(optionPrice(-1), null)
  assert.match(sql, /add column if not exists option_label text,\s*add column if not exists option_price numeric;/)
  assert.match(sql, /select coalesce\(s\.title, 'your booking'\) \|\| coalesce\(' — ' \|\| b\.option_label, ''\)/)
  assert.match(read('src/screens/BookingConfirmScreen.js'), /option_label:\s+bookingOptionLabel\(service,option\),/)
  assert.match(read('provider-web/src/app/work-actions.ts'), /option_label:bookingOptionLabel\(s,snapshot\.option_label\?\{label:snapshot\.option_label\}:null\),option_price:optionPrice\(snapshot\.rate\)/)
  assert.match(read('provider-web/src/lib/activity-data.ts'), /title:bookingTitle\(b\.service\?\.title,b\.option_label\)/)
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /<ReceivedReview review=\{receivedReview\} fromLabel=\{otherFirst\} forTitle=\{workTitle\} \/>/)
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /forTitle=\{workTitle\}\n?\s*initialRating/)
})

test('2. names: full inside a booking, "Rita M." on public reviews', () => {
  assert.equal(displayName('  Rita   Moana '), 'Rita Moana')
  assert.equal(displayName({full_name: '', display_name: 'Ri'}), 'Ri')
  assert.equal(displayName('Community member', 'The provider'), 'The provider')
  assert.equal(reviewAuthorName('Rita Moana'), 'Rita M.')
  assert.equal(reviewAuthorName('rita van der berg'), 'rita B.')
  assert.equal(reviewAuthorName({full_name: 'Rita'}), 'Rita')
  assert.equal(reviewAuthorName(null), 'Member')
  assert.match(read('provider-web/src/app/people/[id]/reviews/page.tsx'), /reviewAuthorName\(p\)/)
  for (const screen of ['ReviewsListScreen', 'ProviderProfileScreen', 'RequesterProfileScreen'])
    assert.match(read('src/screens/' + screen + '.js'), /return p \? reviewAuthorName\(p, /)
  assert.match(read('provider-web/src/app/bookings/[id]/page.tsx'), /const otherFirst=displayName\(person\?\.full_name,'the other person'\)/)
  assert.match(sql, /coalesce\(nullif\(btrim\(full_name\), ''\), nullif\(btrim\(display_name\), ''\)\)/)
})

test('3. blind reviews: the select policy, the notice and the hint', () => {
  assert.match(sql, /drop policy if exists "Reviews are publicly readable" on public\.reviews;/)
  assert.match(sql, /using \(reviewer_id = \(select auth\.uid\(\)\) or public\.review_is_visible\(job_id, booking_id, reviewer_role\)\)/)
  assert.match(sql, /<= now\(\) - interval '14 days'/)
  assert.match(sql, /It will appear once you''ve posted yours\./)
  const hint = "Their review will appear once you've posted yours."
  assert.ok(read('src/screens/ServiceBookingDetailScreen.js').includes(hint))
  assert.match(read('provider-web/src/components/work/reviews-section.tsx'), /\{!received && !ownReview && <p className="muted">Their review will appear once you&apos;ve posted yours\.<\/p>\}/)
})

test('4. dates: NZ display, dd/mm/yyyy input, starts on the requested day, never before today', () => {
  assert.equal(nzLongDate('2026-12-07'), 'Mon 7 Dec 2026')
  assert.equal(nzInputDate('2026-12-07'), '07/12/2026')
  assert.equal(initialDeliveryDay('2026-12-07', '2026-12-04'), '2026-12-07')
  assert.equal(initialDeliveryDay('flexible', '2026-12-04'), '2026-12-04')
  const field = read('provider-web/src/components/nz-date-field.tsx')
  assert.match(field, /placeholder="dd\/mm\/yyyy"/)
  assert.match(field, /'Choose a date from today on\.'/)
  assert.match(read('src/components/UpfrontBookingSheets.js'), /nzLongDate\(localIso\(date\)\)/)
})

test('5. wording: "Scheduled for <Dy D Mon>, <window> (estimate)"; Preferred timing has the weekday', () => {
  assert.equal(scheduledLabel('2026-12-07', 'morning'), 'Scheduled for Mon 7 Dec, morning (estimate)')
  assert.equal(scheduledLabel(null, 'morning'), '')
  assert.equal(preferredTimingLabel('2026-12-07'), 'Mon 7 Dec 2026')
  assert.equal(preferredTimingLabel('asap'), 'As soon as possible')
  assert.equal(preferredTimingLabel(null), 'To be arranged')
  assert.match(sql, /format\('Scheduled for %s, %s \(estimate\)\.', to_char\(p_date, 'Dy FMDD Mon'\), v_label\)/)
  for (const file of ['src/components/UpfrontBookingSheets.js', 'provider-web/src/app/activity/upfront-booking.tsx', 'provider-web/src/app/activity/booking-details.tsx', 'provider-web/src/app/activity/booking-schedule.tsx', 'src/components/WorkScheduleCard.js'])
    assert.doesNotMatch(read(file), /Delivery day|Delivery: |`Delivery /, file)
})

test('6. Rate options list the standard rate first', () => {
  assert.match(read('provider-web/src/app/browse/[id]/page.tsx'), /<h3>Rate options<\/h3><p>\{STANDARD_RATE_LABEL\}: \{readableRate\(/)
  assert.match(read('public-web/src/components/public-listing-detail.tsx'), /<h3>Rate options<\/h3><p>\{STANDARD_RATE_LABEL\}: \{formatRate\(/)
})

test('7. payment received notifies the requester in the app only', () => {
  assert.match(sql, /values \(v_job\.requester_id, 'payment_received',/)
  assert.match(read('supabase/functions/send-push/index.ts'), /const IN_APP_ONLY = new Set\(\['payment_received', 'question_asked'\]\)/)
  assert.doesNotMatch(sql, /enqueue_notification_email/, 'not added to the email list')
})

test('8. Undo "I\'ve paid"', () => {
  assert.match(sql, /values \(v_b\.id, v_b\.requester_id, v_b\.provider_id, 'Undid ''I''ve paid'''\);/)
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /supabase\.rpc\('unmark_booking_paid', \{ p_booking: booking\.id \}\)/)
  assert.match(read('provider-web/src/app/activity/upfront-booking.tsx'), /role==='requester'&&stage==='paid'&&<ActionForm action=\{unmarkBookingPaid\} label="Undo I've paid"/)
})

test('9–11. sidebar, Booking sent, network prompt quiet for 30 days', () => {
  // Any listing page highlights Listings (no separate My listings item since mode-owned screens).
  assert.doesNotMatch(read('provider-web/src/app/browse/[id]/page.tsx'), /activeHref=/)
  assert.match(read('provider-web/src/components/app-shell.tsx'), /activeHref&&\(!pending\|\|displayPath===pathname\)\?href===activeHref/)
  assert.match(read('src/screens/BookingConfirmScreen.js'), /navigation\.replace\('ServiceBookingDetail',\{booking,viewerRole:'requester',justSent:true\}\)/)
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /Booking request sent\. Nothing is booked or paid yet: \{otherFirst\} will accept or decline/)
  const now = Date.parse('2026-12-04T00:00:00Z'), day = 86_400_000
  const shown = {prompted_at: new Date(now - 3 * day).toISOString(), work_key: 'booking:a'}
  assert.equal(PROPERTY_PROMPT_QUIET_DAYS, 30)
  assert.equal(propertyPromptSuppressed(null, 'booking:b', now), false)
  assert.equal(propertyPromptSuppressed(shown, 'booking:a', now), false, 'same page keeps it until answered')
  assert.equal(propertyPromptSuppressed(shown, 'booking:b', now), true, 'ignored: quiet elsewhere')
  assert.equal(propertyPromptSuppressed({...shown, work_key: null}, 'booking:a', now), true, 'dismissed: quiet everywhere')
  assert.equal(propertyPromptSuppressed({...shown, prompted_at: new Date(now - 31 * day).toISOString()}, 'booking:b', now), false)
  assert.match(read('provider-web/src/app/bookings/[id]/page.tsx'), /workKey=\{'booking:'\+id\}/)
})
