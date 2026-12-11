// Wording that matches the location rule (20261228090000): the provider sees
// the area until they accept; the requester is told when the exact location
// has been shared; the provider's "booked" line reads from their side.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ARRIVAL_DIRECTIONS_HINT, BOOKING_LOCATION_PRIVACY, BOOKING_NOTES_HINT } from '../shared/bookingLocation.ts'
import { ACCEPTED_PROVIDER_LOCATION_NOTE, PRIVATE_LOCATION_NOTE, jobLocationNote } from '../shared/jobMapTarget.ts'
import { bookingNextMove } from '../shared/nextMove.ts'

test('booking form copy no longer says location details go with the request', () => {
  assert.match(BOOKING_LOCATION_PRIVACY, /area only until they accept/)
  assert.match(BOOKING_LOCATION_PRIVACY, /arrival directions are shared once the booking is confirmed/)
  assert.match(ARRIVAL_DIRECTIONS_HINT, /^Gate code.*Kept private until the provider accepts\.$/)
  assert.match(BOOKING_NOTES_HINT, /Put gate codes in arrival directions/)
  const web = readFileSync('provider-web/src/app/browse/[id]/request/request-form.tsx', 'utf8')
  assert.doesNotMatch(web, /Any location details and notes you provide are shared/)
  for (const name of ['BOOKING_LOCATION_PRIVACY', 'ARRIVAL_DIRECTIONS_HINT', 'BOOKING_NOTES_HINT']) assert.match(web, new RegExp('[{?:]' + name + '[}:]'), name)
  const app = readFileSync('src/screens/BookingConfirmScreen.js', 'utf8')
  for (const name of ['BOOKING_LOCATION_PRIVACY', 'BOOKING_NOTES_HINT']) assert.match(app, new RegExp('[{?:]' + name + '[}:]'), name)
  const picker = readFileSync('src/components/LocationPickerScreen.js', 'utf8')
  assert.match(picker, /\{ARRIVAL_DIRECTIONS_HINT\}/)
  assert.doesNotMatch(picker, /Add a note for the provider/)
})

test('job owner is told who can now see the exact location', () => {
  const job = { hide_exact_location: true, location_exact: true }
  assert.equal(jobLocationNote(job, false), PRIVATE_LOCATION_NOTE)
  assert.equal(jobLocationNote(job, false, 'Peter'), 'Peter can now see the exact property location, GPS and location note.')
  assert.equal(jobLocationNote(job, true, null), ACCEPTED_PROVIDER_LOCATION_NOTE)
  const page = readFileSync('provider-web/src/app/jobs/[id]/page.tsx', 'utf8')
  assert.match(page, /jobLocationNote\(job,isAcceptedProvider,own&&acceptedProviderId&&job\.status!=='open'\?providerFirst:null\)/)
})

test("provider's scheduled booking line names who booked them", () => {
  const booking = { status: 'confirmed', scheduled_date: '2099-12-16', service: { kind: 'service' } }
  const provider = bookingNextMove(booking, 'provider', { otherName: 'Rita Requester' })
  const requester = bookingNextMove(booking, 'requester', { otherName: 'Pat Provider' })
  assert.ok(JSON.stringify(provider).includes('Rita booked you'), JSON.stringify(provider))
  assert.ok(!JSON.stringify(provider).includes('You are booked for this service'))
  assert.ok(JSON.stringify(requester).includes('Pat is booked'), JSON.stringify(requester))
})
