// Home's "Recently filled" summary: per-category counts from a privacy-safe RPC,
// moved off the Jobs tab.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const sql = read('supabase/migrations/20261201120000_filled_jobs_by_category.sql')

test('filled_jobs_by_category keeps recently_filled_jobs filters and grants', () => {
  for (const part of [
    "j.visibility = 'public'",
    "j.status in ('accepted','in_progress','cancellation_requested','completed')",
    'make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90))',
    "not in ('property & house sitting','animals & farm sitting')",
    'public.filled_job_within(j.latitude, j.longitude, p_lat, p_lng, p_radius_km)',
    'security definer set search_path = public',
    'group by j.category',
    'limit 8',
    'revoke all on function public.filled_jobs_by_category(double precision, double precision, int, int) from public;',
    'grant execute on function public.filled_jobs_by_category(double precision, double precision, int, int) to anon, authenticated;',
  ]) assert.ok(sql.includes(part), part)
  // Counts only: no area, address or coordinates leave the function.
  assert.match(sql, /returns table\(category text, filled integer\)/)
})

test('Home shows the summary last; the Jobs tab no longer has the filled strip', () => {
  const home = read('src/screens/tabs/HomeTabScreen.js'), jobs = read('src/screens/tabs/JobsTabScreen.js')
  const summary = read('src/components/FilledNearbySummary.js')
  assert.ok(home.indexOf('<FilledNearbySummary') > home.indexOf('seasonalReminders.length > 0'))
  assert.ok(home.indexOf('<FilledNearbySummary') < home.lastIndexOf('</ScrollView>'))
  assert.doesNotMatch(jobs, /recently_filled_jobs|filledTile|filledAgo/)
  assert.match(summary, /rpc\('filled_jobs_by_category', \{ \.\.\.geo, p_days: 30 \}\)/)
  assert.match(summary, /if \(!rows\.length\) return null/)
  // The total is the sum of the chips over the same 30 days, never a calendar-month count.
  assert.match(summary, /rows\.reduce\(\(sum, r\) => sum \+ Number\(r\.filled\), 0\)/)
  assert.match(summary, /in the last 30 days/)
  assert.doesNotMatch(summary, /filled_jobs_count|this month/)
  // Not tappable, so not the light green used for pressable tiles.
  assert.match(summary, /backgroundColor: colors\.white/);assert.doesNotMatch(summary, /primaryLight/)
})

test('Android: chips are Views around one-line Text, and the Home heading never shrinks', () => {
  const summary = readFileSync(new URL('../src/components/FilledNearbySummary.js', import.meta.url), 'utf8')
  assert.match(summary, /<View key=\{r\.category\} style=\{styles\.chip\}>\s*<Text style=\{styles\.chipText\} numberOfLines=\{1\}>/)
  const home = readFileSync(new URL('../src/screens/tabs/HomeTabScreen.js', import.meta.url), 'utf8')
  assert.match(home, /homeHeading: \{[^}]*flexShrink: 0/)
})

test('Web Home shows the same summary last, in both modes', () => {
  const home = read('provider-web/src/app/page.tsx'), summary = read('provider-web/src/components/filled-nearby.tsx')
  assert.ok(home.indexOf('<FilledNearby ') > home.indexOf('<SeasonalReminders '))
  assert.match(summary, /rpc\('filled_jobs_by_category', \{\.\.\.geo, p_days: 30\}\)/)
  assert.match(summary, /if \(!rows\.length\) return null/)
  assert.match(summary, /rows\.reduce\(\(sum, r\) => sum \+ Number\(r\.filled\), 0\)/)
  assert.match(summary, /in the last 30 days/)
  // Same distance as the app's default, and not tappable.
  const radius = read('src/lib/nearbyBrowsing.js').match(/DEFAULT_RADIUS = (\d+)/)[1]
  assert.match(summary, new RegExp('RADIUS_KM = ' + radius + '\\b'))
  assert.doesNotMatch(summary, /<Link|<button|href=/)
  assert.match(read('provider-web/src/app/globals.css'), /\.filled-home \.filled-tile \{ background: white; \}/)
})
