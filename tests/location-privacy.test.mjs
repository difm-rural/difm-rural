// Exact job/booking location reaches only the requester and the accepted /
// confirmed provider. The database rules are exercised per role in
// tests/location-privacy.sql (needs Postgres); these checks pin the pieces a
// later migration or client change could quietly undo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { BOOKING_PRIVATE_LOCATION_EMBED, withBookingPrivateLocation } from '../shared/selectColumns.ts'

const migrations = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()
const read = f => readFileSync(f, 'utf8').replace(/\r\n/g, '\n')
function latest(pattern) {
  const file = migrations.filter(f => pattern.test(read('supabase/migrations/' + f))).at(-1)
  assert.ok(file, 'no migration matches ' + pattern)
  const sql = read('supabase/migrations/' + file)
  return sql.slice(sql.search(pattern))
}

test('jobs_public: every exact column is gated by can_see_job_location', () => {
  const view = latest(/create or replace view public\.jobs_public/).split(';')[0]
  for (const column of ['location_name', 'latitude', 'longitude', 'location_note', 'area_polygon']) {
    assert.match(view, new RegExp('case when public\\.can_see_job_location\\(j\\.id\\) then p\\.' + column + '\\b'), column)
  }
  assert.match(view, /security_invoker = true/)
  assert.match(view, /job_private_locations/)
  assert.match(view, /can_view_listed_job/)
})

test('can_see_job_location: requester, awarded provider, admin only (no "not hidden" bypass)', () => {
  const fn = latest(/create or replace function public\.can_see_job_location/).split('$$;')[0]
  assert.match(fn, /j\.requester_id=auth\.uid\(\) or public\.job_awarded_to\(j\.id,auth\.uid\(\)\)/)
  assert.doesNotMatch(fn, /hide_exact_location/)
  assert.match(fn, /select not public\.is_assistant_token\(\) and exists/)
  const privacy = read('supabase/migrations/20270130090000_production_readiness_security.sql')
  assert.match(privacy, /create table public\.job_private_locations/)
  assert.match(privacy, /Assistants cannot read job locations/)
  assert.match(privacy, /drop policy if exists "Assistants cannot read raw jobs"/)
})

test('booking private location: provider only once confirmed; no assistant tokens', () => {
  const sql = read('supabase/migrations/20261228090000_booking_location_privacy.sql')
  assert.match(sql, /b\.provider_id=auth\.uid\(\) and b\.status in \('confirmed','in_progress','awaiting_completion','completed','cancellation_requested'\)/)
  assert.match(sql, /as restrictive for select to public using \(not public\.is_assistant_token\(\)\)/)
  assert.match(sql, /revoke all on table public\.booking_private_locations from public, anon, authenticated;\ngrant select on table public\.booking_private_locations to authenticated;/)
  assert.match(sql, /create trigger protect_booking_location before insert or update on public\.bookings/)
})

test('withBookingPrivateLocation lays the exact row over the area, or marks it approximate', () => {
  const area = { id: 'b1', location_name: 'Waitoki', latitude: -36.61, longitude: 174.51, location_note: null }
  assert.deepEqual(withBookingPrivateLocation({ ...area, private_location: null }), { ...area, location_exact: false })
  assert.deepEqual(withBookingPrivateLocation({ ...area, private_location: [] }), { ...area, location_exact: false })
  const exact = { location_name: '12 Kahikatea Road, Waitoki 0871', latitude: -36.61234, longitude: 174.51234, location_note: 'Gate code 1234' }
  assert.deepEqual(withBookingPrivateLocation({ ...area, private_location: exact }), { id: 'b1', ...exact, location_exact: true })
  assert.deepEqual(withBookingPrivateLocation({ ...area, private_location: [exact] }), { id: 'b1', ...exact, location_exact: true })
})

test('app and web booking loaders embed the private location', () => {
  assert.match(BOOKING_PRIVATE_LOCATION_EMBED, /^private_location:booking_private_locations\(/)
  for (const file of ['src/lib/bookingDetail.js', 'provider-web/src/lib/activity-data.ts']) {
    const src = read(file)
    assert.match(src, /\$\{BOOKING_PRIVATE_LOCATION_EMBED\}/, file)
    assert.match(src, /withBookingPrivateLocation\(/, file)
  }
})

test('AI connector reads jobs through jobs_public and never the exact booking location', () => {
  const src = read('shared/aiConnector.ts')
  assert.doesNotMatch(src, /from\('jobs'\)/)
  assert.doesNotMatch(src, /booking_private_locations|service_private_locations/)
  for (const m of src.matchAll(/from\('bookings'\)\.select\('([^']*)'\)/g)) {
    assert.doesNotMatch(m[1], /location|latitude|longitude|\*/, m[1])
  }
})
