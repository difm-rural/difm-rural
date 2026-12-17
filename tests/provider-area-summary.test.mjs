// "Your patch this week": the provider_area_summary RPC stays aggregate-only and
// signed-in-only, and Home / Jobs / Account are wired to it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const sql = read('supabase/migrations/20261214090000_provider_area_summary.sql')

test('summary returns aggregates only, for signed-in callers', () => {
  assert.match(sql, /returns table\(\s*new_nearby integer,\s*offered integer,\s*missed integer,\s*need_offer integer,\s*prev_new_nearby integer,\s*radius_km_used integer,\s*radius_widened boolean,\s*categories text\[\],\s*is_active boolean\s*\)/)
  // No user ids, amounts or offerers leave the function.
  const summaryFn = sql.slice(sql.indexOf('function public.provider_area_summary'), sql.indexOf('function public.provider_area_job_ids'))
  assert.doesNotMatch(summaryFn, /provider_id\s*(,|\)|as)|amount|requester_id/)
  assert.match(summaryFn, /v_uid uuid := auth\.uid\(\)/)
  for (const part of [
    'grant execute on function public.provider_area_summary(integer) to authenticated;',
    'grant execute on function public.provider_area_job_ids(text, integer) to authenticated;',
    'revoke all on function public.provider_area_summary(integer) from public, anon;',
    'revoke all on function public.provider_patch_jobs(uuid, double precision, double precision, integer, text[], integer) from public, anon, authenticated;',
    'revoke all on function public.provider_patch_scope(uuid, integer) from public, anon, authenticated;',
  ]) assert.ok(sql.includes(part), part)
  // Every security definer function pins its search_path.
  const definers = sql.match(/security definer\s*\n\s*set search_path = public/g) || []
  assert.equal(definers.length, (sql.match(/security definer/g) || []).length)
})

test('matching: radius default, sparse fallback, privacy of hidden jobs and offers', () => {
  assert.match(sql, /v_radius := coalesce\(v_radius, 40\)/)
  assert.match(sql, /if v_busy < 2 then\s*v_radius := least\(v_radius \* 2, 120\)/)
  assert.match(sql, /public\.rural_distance_km\(p_lat::numeric, p_lng::numeric,\s*round\(j\.latitude, 2\), round\(j\.longitude, 2\)\)/)
  assert.match(sql, /not coalesce\(j\.hide_exact_location, false\)/)
  assert.match(sql, /coalesce\(j\.visibility, 'public'\) = 'public'/)
  assert.match(sql, /j\.requester_id is distinct from p_uid/)
  // Need an offer = no offer from the caller; other providers' offers are never counted.
  assert.match(sql, /c\.status = 'open' and not c\.mine/)
  for (const [, where] of sql.matchAll(/from public\.bids b\s+where ([^)]*)/g))
    assert.match(where, /b\.provider_id = (p_uid|v_uid)/, where)
  for (const idx of ['jobs_status_created_at_idx', 'jobs_lat_lng_idx', 'bids_provider_id_created_at_idx', 'bids_job_id_idx'])
    assert.match(sql, new RegExp(`create index if not exists ${idx}`))
})

test('Home shows the patch card in My Work, with a prompt when inactive', () => {
  const home = read('src/screens/tabs/HomeTabScreen.js')
  assert.match(home, /useAreaSummary\(\{enabled:mode!=='property'\}\)/)
  assert.match(home, /area\.summary&&!area\.summary\.is_active\s*\?<PatchPromptCard/)
  assert.match(home, /navigate\('Jobs',\{screen:'JobsBoard',params:\{patch:kind\}\}\)/)
  assert.match(home, /params:\{openSection:'notifications'\}/)
  assert.match(home, /params:\{openSection:'skills'\}/)
  // Inside My Work, after active work.
  assert.ok(home.indexOf('<PatchSummaryCard') > home.indexOf('title="Find local jobs"'))
  assert.ok(home.indexOf('<PatchSummaryCard') > home.indexOf('propertyMode ? <>'))
  const card = read('src/components/PatchSummaryCard.js')
  assert.match(card, /<Text style=\{styles\.kicker\}>Your patch this week<\/Text>/)
  assert.match(card, /colors\.jobFill/)
  assert.match(card, /'Tell us what work you do to see local jobs'|"Tell us what work you do to see local jobs"/)
  assert.doesNotMatch(card, /#[0-9a-f]{3,6}\b/i)
})

test('Jobs board filters to patch jobs through jobs_public; Account opens sections', () => {
  const jobs = read('src/screens/tabs/JobsTabScreen.js')
  assert.match(jobs, /const patch = patchKind\(route\?\.params\?\.patch\)/)
  assert.match(jobs, /from\('jobs_public'\)\.select\(JOB_PUBLIC_LIST_COLUMNS\)\.in\('id', ids\)/)
  const account = read('src/screens/tabs/AccountTabScreen.js')
  assert.match(account, /route\?\.params\?\.openSection/)
  // Travel area is editable even with opportunity alerts off.
  assert.ok(account.indexOf('Travel area</Text>') < account.indexOf("{opportunityMode !== 'off' && ("))
})

test('provider-web: patch card on Home (My Work), jobs filter, settings anchors', () => {
  const home = read('provider-web/src/app/page.tsx')
  // Inside the work mode, above the Find work actions, streamed behind a skeleton.
  assert.match(home, /<Suspense fallback=\{<PatchSummarySkeleton\/>\}><PatchSummary supabase=\{supabase\} userId=\{user\.id\}\/><\/Suspense>/)
  assert.ok(home.indexOf('<PatchSummary ') > home.indexOf('work={<>'))
  assert.ok(home.indexOf('<PatchSummary ') > home.indexOf("{activity('provider')}"))
  const card = read('provider-web/src/components/patch-summary.tsx')
  // One window for app and web (shared/patchSummary PATCH_DAYS).
  assert.match(card, /supabase\.rpc\('provider_area_summary', \{p_days: PATCH_DAYS\}\)/)
  assert.match(card, /href=\{'\/jobs\?patch=' \+ kind\}/)
  assert.match(card, /href="\/account\/notifications#travel-area"/)
  assert.match(card, /href="\/account\/profile#capabilities"/)
  assert.match(card, /Tell us what work you do to see local jobs/)
  const jobs = read('provider-web/src/app/jobs/page.tsx'), data = read('provider-web/src/lib/discovery-data.ts')
  assert.match(jobs, /const patch=patchKind\(params\.patch\)/)
  assert.match(jobs, /patch\?loadPatchJobs\(supabase,patch\):loadDiscoveryJobs\(supabase\)/)
  assert.match(data, /rpc\('provider_area_job_ids',\{p_kind:kind,p_days:PATCH_DAYS\}\)/)
  assert.match(read('shared/patchSummary.ts'), /export const PATCH_DAYS = 7/)
  assert.match(read('src/lib/areaSummary.js'), /fetchAreaSummary\(days = PATCH_DAYS\)/)
  assert.match(data, /from\('jobs_public'\)[^\n]*\.in\('id',ids\)/)
  assert.match(read('provider-web/src/app/account/notifications/page.tsx'), /id="travel-area"/)
  assert.match(read('provider-web/src/app/account/profile/profile-form.tsx'), /id="capabilities"/)
})

test('You offered counts offers this week on any matching job; Home refreshes after an offer', () => {
  const next = read('supabase/migrations/20261223090000_patch_offered_any_job.sql')
  // Offers made in the window, not "new job AND offered".
  assert.match(next, /b\.created_at >= box\.new_from\) as offered_in_window/)
  assert.match(next, /when 'offered'    then pj\.offered\s/)
  assert.match(next, /count\(\*\) filter \(where pj\.offered\)::integer/)
  // Hidden-location jobs: only ones you offered on, with no distance check, and never in the other tiles.
  assert.match(next, /or \(coalesce\(j\.hide_exact_location, false\)\s*and exists \(select 1 from public\.bids b where b\.job_id = j\.id and b\.provider_id = p_uid/)
  for (const flag of ["c.status <> 'cancelled' and c.created_at >= box.new_from", "c.status = 'open' and not c.mine_active"])
    assert.ok(next.includes('not c.hidden and ' + flag), flag)
  // Own jobs and other providers' offers still never count.
  assert.match(next, /j\.requester_id is distinct from p_uid/)
  for (const [, where] of next.matchAll(/from public\.bids b where ([^)]*)/g)) assert.match(where, /b\.provider_id = p_uid/, where)
  // Website: sending or withdrawing an offer revalidates Home.
  const actions = read('provider-web/src/app/work-actions.ts')
  assert.match(actions, /revalidatePath\('\/activity'\)\s*revalidatePath\('\/'\)\s*redirect\('\/jobs\/'\+id\+'\?offered=1'\)/)
  assert.match(actions, /revalidatePath\('\/jobs\/'\+offer\.job_id\);revalidatePath\('\/activity'\);revalidatePath\('\/'\)/)
  // App: the card reloads on focus, so returning from the job shows the new count.
  assert.match(read('src/hooks/useAreaSummary.js'), /useFocusEffect\(useCallback\(\(\) => \{\s*if \(enabled\) reload\(\)/)
})

test('quiet Home summary keeps active jobs and location setup expanded',async()=>{
 const {quietPatch}=await import('../shared/patchSummary.ts')
 const quiet={new_nearby:0,offered:1,need_offer:0}
 assert.equal(quietPatch(quiet,true),true)
 assert.equal(quietPatch(quiet,false),false)
 assert.equal(quietPatch({...quiet,new_nearby:2},true),false)
 assert.equal(quietPatch({...quiet,need_offer:1},true),false)
})
