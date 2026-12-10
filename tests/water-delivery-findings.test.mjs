import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {suggestServiceCategory} from '../shared/categorySuggestion.ts'
import {bookingNextMove} from '../shared/nextMove.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('1. listing category: suggested from the title, water first', () => {
  assert.equal(suggestServiceCategory('TEST - Fresh spring water delivery, 10,000 L (bot)'), 'Water & Drainage')
  assert.equal(suggestServiceCategory('Water Delivery'), 'Water & Drainage')
  assert.equal(suggestServiceCategory('Septic tank pump-outs'), 'Water & Drainage')
  assert.equal(suggestServiceCategory('Stock cartage and hay delivery by truck'), 'Cropping, Hay & Feed') // hay before delivery
  assert.equal(suggestServiceCategory('Truck and trailer cartage'), 'Transport & Delivery')
  assert.equal(suggestServiceCategory('Post and wire fencing'), 'Fencing & Gates')
  assert.equal(suggestServiceCategory('Something else', 'We do drone spraying'), 'Spraying & Pest Control')
  assert.equal(suggestServiceCategory('Odd jobs'), null)
  const form = read('provider-web/src/app/listings/listing-form.tsx')
  // The web form now asks (it used to hard-code General Rural Help for services).
  assert.doesNotMatch(form, /kind === 'service' \? 'General Rural Help'/)
  assert.match(form, /<select \{\.\.\.field\('category'\)\} value=\{category\}/)
  assert.match(form, /if\(kind&&!category\)issues\.category='Choose a category\.'/)
  const sql = read('supabase/migrations/20261130120000_water_listings_and_review_titles.sql')
  assert.match(sql, /set category = 'Water & Drainage'\s+where kind = 'service'\s+and category = 'General Rural Help'\s+and title ~\* '\\mwater\\M'/)
})

test('4. mark complete before the agreed arrival: warned (web needs an extra tick)', () => {
  const web = read('provider-web/src/components/work/manage-actions.tsx')
  // A server component: the request time is read in lib/work.ts (arrivalStillAhead).
  assert.match(web, /const early=arrivalStillAhead\(arrivalStart\)/)
  assert.match(read('provider-web/src/lib/work.ts'), /return !!arrivalStart && new Date\(arrivalStart\)\.getTime\(\) > now/)
  assert.match(web, /intent==='complete'&&early&&!\(kind==='booking'&&workDate\)&&<>[\s\S]*?<input type="checkbox" required\/> Yes, the work is already done\./)
  // Bookings: the arrival or a paid-in-advance delivery slot (water test 2).
  assert.match(read('provider-web/src/app/bookings/[id]/page.tsx'), /arrivalStart=\{agreedStartAt\(arrival\?\.arrival_start_at,b\)\}/)
  assert.match(read('provider-web/src/app/jobs/[id]/page.tsx'), /arrivalStart=\{workSchedule\?\.arrival_start_at\|\|null\}/)
  assert.match(read('src/components/MarkCompleteSheet.js'), /early && <Text style=\{styles\.warning\}>\{EARLY_FINISH_TEXT\(formatWorkDateTime\(arrivalAt\)\)\}/)
  assert.match(read('src/screens/JobDetailScreen.js'), /arrivalAt=\{workSchedule\?\.arrival_start_at\}/)
  // The booking screen uses the jobs' MarkCompleteSheet (its text lives in shared/bookingCompletion).
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /<MarkCompleteSheet[\s\S]*?arrivalAt=\{agreedStartAt\(workSchedule\?\.arrival_start_at, booking\)\}/)
  assert.match(read('shared/bookingCompletion.ts'), /which hasn't come yet\. Only complete it if the work is already done\./)
})

test('5. booking status shows the arrival once set, like jobs', () => {
  const booking = {status: 'confirmed', scheduled_date: 'flexible', service: {pricing_type: 'fixed'}}
  assert.equal(bookingNextMove(booking, 'provider')?.label, 'Waiting on you')
  const tomorrow = new Date(Date.now() + 36 * 3600 * 1000).toISOString()
  const move = bookingNextMove(booking, 'provider', {arrivalAt: tomorrow})
  assert.match(move.label, /^Scheduled for /)
  assert.equal(move.tone, 'scheduled')
  assert.match(read('src/screens/ServiceBookingDetailScreen.js'), /arrivalAt: workSchedule\?\.arrival_start_at \}\)/)
})

test('6. web arrival form starts on the current arrival or the requested day', () => {
  const form = read('provider-web/src/app/activity/arrival-form.tsx')
  assert.match(form, /export function initialArrival\(current\?: string \| null, requested\?: string \| null/)
  assert.match(form, /new Date\(y, m - 1, day, 9, 0, 0, 0\)/)
  assert.match(read('provider-web/src/app/activity/booking-schedule.tsx'), /<ArrivalForm bookingId=\{bookingId\} current=\{s\?\.arrival_start_at\|\|null\} requested=\{requested\}\/>/)
})

test('7. booking reviews name the listing (while it is live); accept shows a banner', () => {
  const page = read('provider-web/src/app/people/[id]/reviews/page.tsx')
  assert.match(page, /supabase\.rpc\('booking_review_titles',\{p_booking_ids:bookingIds\}\)/)
  assert.match(page, /r\.booking_id&&listingTitles\.get\(r\.booking_id\)&&<p className="review-job">For: /)
  const sql = read('supabase/migrations/20261130120000_water_listings_and_review_titles.sql')
  assert.match(sql, /and s\.is_active and s\.closed_at is null\s+and exists \(select 1 from public\.reviews r where r\.booking_id = b\.id\)/)
  assert.match(sql, /revoke all on function public\.booking_review_titles\(uuid\[\]\) from public, anon;/)
  assert.match(read('provider-web/src/app/work-actions.ts'), /if\(intent==='confirm'\)\{revalidatePath\('\/bookings\/'\+id\);redirect\('\/bookings\/'\+id\+'\?accepted=1'\)\}/)
  assert.match(read('provider-web/src/app/bookings/[id]/page.tsx'), /accepted==='1'&&role==='provider'/)
})

test('listing photo fills its frame (no empty bands)', () => {
  assert.match(read('provider-web/src/app/globals.css'), /\.listing-photo-main img \{[^}]*aspect-ratio: 3 \/ 2;[^}]*object-fit: cover;/)
})
