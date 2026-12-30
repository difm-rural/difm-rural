// Referrals Phase 1 ("Know someone?"): shared helpers and how the app uses them.
// The database rules (self/owner/opted-out/limit/duplicate/claim/RLS) are
// checked in tests/referrals.sql on a disposable local PostgreSQL.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as referrals from '../shared/referrals.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('share text uses the title, general area and the public link', () => {
  assert.equal(referrals.referralShareText('Boundary fence', 'Waitoki', 'abc123abc123abc123'),
    'Boundary fence near Waitoki — I thought of you. https://ruralconnections.nz/r/abc123abc123abc123')
  assert.equal(referrals.referralAppUrl('abc123abc123abc123'), 'difmrural://r/abc123abc123abc123')
  assert.equal(referrals.listingShareText('Tractor topping', 'l1'), 'Tractor topping on Rural Connections: https://ruralconnections.nz/listings/l1')
})

test('link tokens are read from the app scheme and the website only', () => {
  const token = '0123456789abcdef0123456789abcdef'
  assert.equal(referrals.referralTokenFromUrl('difmrural://r/' + token), token)
  assert.equal(referrals.referralTokenFromUrl('https://ruralconnections.nz/r/' + token + '?x=1'), token)
  assert.equal(referrals.referralTokenFromUrl('https://evil.example/r/' + token), null)
  assert.equal(referrals.referralTokenFromUrl('difmrural://notification/' + token), null)
  assert.equal(referrals.referralTokenFromUrl('difmrural://r/short'), null)
  assert.equal(referrals.referralTokenFromUrl(null), null)
})

test('notes are trimmed to 140 characters; paused means unavailable until a later date', () => {
  assert.equal(referrals.cleanReferralNote('  Did our   fence  '), 'Did our fence')
  assert.equal(referrals.cleanReferralNote('   '), null)
  assert.equal(referrals.cleanReferralNote('x'.repeat(200)).length, 140)
  assert.equal(referrals.currentlyPaused({ availability_status: 'unavailable_until', availability_until: '2026-12-10' }, '2026-12-04'), true)
  assert.equal(referrals.currentlyPaused({ availability_status: 'unavailable_until', availability_until: '2026-12-01' }, '2026-12-04'), false)
  assert.equal(referrals.currentlyPaused({ availability_status: 'available_now' }, '2026-12-04'), false)
})

test('database rule messages are shown; anything else gets a general message', () => {
  assert.equal(referrals.referralErrorMessage({ message: "You've already made 5 recommendations for this job." }), "You've already made 5 recommendations for this job.")
  assert.match(referrals.referralErrorMessage({ message: 'permission denied for table x' }), /Check your connection/)
})

test('job screen: Know someone? for non-owners on open public jobs; owner sees Recommended', () => {
  const screen = read('src/screens/JobDetailScreen.js')
  assert.match(screen, /const canRecommend = !!currentUser && !isJobOwner && job\.status === 'open' && job\.visibility !== 'invite_only'/)
  assert.match(screen, /<Button variant="secondary" icon="people-outline" title="Know someone\?"/)
  assert.ok(screen.indexOf('{canBid && (') < screen.indexOf('title="Know someone?"'), 'below the offer action')
  assert.match(screen, /<JobRecommendations job=\{job\} ownerId=\{currentUser\?\.id\}/)
  assert.match(screen, /if \(referral\?\.status === 'suggested'\) updateReferralStatus\(referral\.id, 'viewed'\)/)
  assert.match(screen, /respondToReferral\('responded'\)/)
  assert.match(screen, /respondToReferral\('dismissed'\)/)
  const owner = read('src/components/referrals/JobRecommendations.js')
  assert.match(owner, /Recommended \(\{cards\.length\}\)/)
  assert.match(owner, /In your My People/)
  assert.match(owner, /Currently paused/)
  assert.match(owner, /invite\{pendingInvites === 1 \? '' : 's'\} sent — waiting for them to join/)
  assert.match(owner, /sendJobInvitation\(job\.id, card\.referred_user_id\)/, 'reuses the existing invite flow')
})

test('Recommend sheet: My People then search, 140-character note, and a share link (no phone numbers)', () => {
  const sheet = read('src/components/referrals/RecommendSheet.js')
  assert.ok(sheet.indexOf("'My People'") > 0 && sheet.indexOf('Search members by name') > 0)
  assert.match(sheet, /maxLength=\{REFERRAL_NOTE_MAX\}/)
  assert.match(sheet, /placeholder=\{REFERRAL_NOTE_PLACEHOLDER\}/)
  assert.match(sheet, /They’re not on Rural Connections/)
  assert.match(sheet, /Share\.share\(\{ message: referralShareText\(/)
  assert.match(sheet, /onSent\('Recommendation sent'\)/)
  assert.doesNotMatch(sheet, /Contacts|phone_number|sms:/i)
  assert.equal(referrals.REFERRAL_NOTE_PLACEHOLDER, 'e.g. Did our boundary fence, really tidy')
})

test('links: kept while signed out, claimed after sign-in, then the job opens', () => {
  const nav = read('src/navigation/AppNavigator.js')
  assert.match(nav, /const token = referralTokenFromUrl\(url\)/)
  assert.match(nav, /await savePendingReferral\(token\)/)
  assert.match(nav, /const \{ data: jobId, error \} = await claimReferralInvite\(token\)/)
  assert.match(nav, /navigationRef\.navigate\('Jobs', \{ screen: 'JobDetail', params: \{ job \} \}\)/)
  assert.match(nav, /\}, \[authedTabsActive, referralLink\]\)/)
  const page = read('public-web/src/app/r/[token]/page.tsx')
  assert.match(page, /rpc\('referral_invite_preview',\{p_token:token\}\)/)
  assert.match(page, /href=\{referralAppUrl\(token\)\}>Open in the app/)
})

test('notifications open the job; settings toggle; listing Share', () => {
  const notifications = read('src/lib/notifications.js')
  assert.match(notifications, /const isReferral = \['referral_received', 'referral_joined', 'referral_hired', 'referral_suggested'\]\.includes\(notification\.type\)/)
  // The owner's recommendation notices open their job screen at "Recommended".
  assert.match(notifications, /\['referral_suggested', 'referral_joined'\]\.includes\(notification\.type\)\) navigation\.navigate\('ManageTask', \{ job, bidCount: 0, focus: 'recommended' \}\)/)
  const account = read('src/screens/tabs/AccountTabScreen.js')
  assert.match(account, /label="Let people recommend me"/)
  assert.match(account, /update\(\{ allow_recommendations: value \}\)/)
  const listing = read('src/screens/ServiceDetailScreen.js')
  assert.match(listing, /Share\.share\(\{ message: listingShareText\(service\.title, service\.id\) \}\)/)
})

test('migration: general location only, writes through RPCs, hired on accepted offers', () => {
  const sql = read('supabase/migrations/20261204120000_referrals.sql')
  assert.match(sql, /add column if not exists allow_recommendations boolean not null default true/)
  assert.match(sql, /constraint referrals_one_target check \(num_nonnulls\(job_id, listing_id\) = 1\)/)
  assert.match(sql, /revoke all on public\.referrals from anon, authenticated;/)
  assert.doesNotMatch(sql, /grant (insert|update)[^;]*on public\.referrals/)
  assert.match(sql, /' recommended you for ' \|\| coalesce\(j\.title, 'a job'\) \|\| ' near ' \|\| v_area/)
  assert.equal((sql.match(/location_name/g) || []).length, 1, 'the address is only used to derive the locality')
  assert.match(sql, /public\.locality_from_address\(p_job\.location_name\)/)
  assert.match(sql, /after update of status on public\.bids/)
})

// ── Phase 2 ────────────────────────────────────────────────────────────────
test('Phase 2 copy: toggle label and help, prompt card, thank-you', () => {
  assert.equal(referrals.OPEN_TO_RECOMMENDATIONS_LABEL, 'Open to recommendations')
  assert.equal(referrals.OPEN_TO_RECOMMENDATIONS_HELP, 'Let others suggest someone they trust for this job.')
  assert.equal(referrals.OPEN_TO_RECOMMENDATIONS_PROMPT, 'Open to recommendations — know someone who could help?')
  assert.equal(referrals.referralHiredText('Sam', 'Boundary fence'), 'Sam got the Boundary fence job — thanks for the recommendation.')
  assert.equal(referrals.canAskForRecommendations('public'), true)
  assert.equal(referrals.canAskForRecommendations('invite_only'), false)
  assert.equal(referrals.canAskForRecommendations(undefined), false)
})

test('profile count lines: singular, plural, hidden at 0 or junk', () => {
  assert.equal(referrals.recommendedByLabel(1), 'Recommended by 1 member')
  assert.equal(referrals.recommendedByLabel(4), 'Recommended by 4 members')
  assert.equal(referrals.recommendedByLabel(0), null)
  assert.equal(referrals.recommendedByLabel(null), null)
  assert.equal(referrals.recommendationsHiredLabel(1), '1 recommendation led to work')
  assert.equal(referrals.recommendationsHiredLabel(3), '3 recommendations led to work')
  assert.equal(referrals.recommendationsHiredLabel(-2), null)
  assert.equal(referrals.recommendationsHiredLabel('x'), null)
})

test('Phase 2 wiring: toggle on public posts and edits, prompt card, tag, profile counts', () => {
  const review = read('src/screens/postjob/PostJobStep5Review.js')
  assert.match(review, /useState\(isEditMode \? !!editJob\?\.open_to_recommendations : !!jobData\.openToRecommendations\)/, 'only an explicit draft or existing job choice turns on recommendations')
  assert.match(review, /const recommendationsAllowed = canAskForRecommendations\(postVisibility\)/)
  assert.match(review, /\{recommendationsAllowed && \(\s*<View style=\{styles\.recommendToggle\}>/, 'hidden for invite-only jobs')
  assert.match(review, /saveOpenToRecommendations\(newJob\.id, user\.id, true\)/)
  assert.match(review, /saveOpenToRecommendations\(editJob\.id, user\.id, wantsRecommendations\)/)
  const detail = read('src/screens/JobDetailScreen.js')
  assert.match(detail, /\{job\.open_to_recommendations \? \(\s*<TouchableOpacity style=\{styles\.recommendPrompt\}/)
  assert.match(detail, /title="Know someone\?"/, 'Phase 1 button kept when the flag is off')
  assert.match(read('src/components/JobCard.js'), /\{job\.open_to_recommendations && isOpen && \(/)
  const profile = read('src/screens/ProviderProfileScreen.js')
  assert.match(profile, /rpc\('get_recommendation_counts', \{ p_profile_id: providerId \}\)/)
  assert.match(profile, /\]\.filter\(Boolean\)/, 'each line hidden at 0')
})

test('Phase 2 migration: public jobs only, counts never return rows, thank-you once on hired', () => {
  const sql = read('supabase/migrations/20261205090000_referrals_phase2.sql')
  assert.match(sql, /check \(not open_to_recommendations or visibility = 'public'\)/)
  assert.match(sql, /public\.can_see_job_location\(j\.id\) as location_exact,\s*j\.open_to_recommendations\s*from public\.jobs j/)
  assert.match(sql, /returns table\(recommended_by integer, recommendations_hired integer\)/)
  assert.match(sql, /r\.status <> 'dismissed'/)
  assert.match(sql, /if NEW\.status <> 'hired' or OLD\.status = 'hired'/)
  assert.match(sql, /' got the ' \|\| coalesce\(v_title, 'job'\) \|\| ' job — thanks for the recommendation\.'/)
})

// ── Owner notice and "n recommended" (Fix my letter box bug) ───────────────
test('owner: n recommended counts members once, skips dismissed and unclaimed links', () => {
  const rows = [
    { job_id: 'a', referred_user_id: 'pat', status: 'suggested' },
    { job_id: 'a', referred_user_id: 'pat', status: 'viewed' },      // recommended twice: one person
    { job_id: 'a', referred_user_id: 'sam', status: 'dismissed' },
    { job_id: 'a', referred_user_id: null, status: 'suggested' },    // share link not yet claimed
    { job_id: 'b', referred_user_id: 'tom', status: 'hired' },
  ]
  assert.deepEqual(referrals.recommendedCounts(rows), { a: 1, b: 1 })
  assert.equal(referrals.recommendedCountLabel(1), '1 recommended')
  assert.equal(referrals.recommendedCountLabel(3), '3 recommended')
  assert.equal(referrals.recommendedCountLabel(0), null)
})

test('owner: Recommended on the owner job screen, notice trigger, card tag', () => {
  const manage = read('src/screens/ManageTaskScreen.js')
  assert.match(manage, /\{isTaskOwner && job\.status !== 'cancelled' && \(\s*<View onLayout=\{onRecommendedLayout\}>\s*<JobRecommendations job=\{job\} ownerId=\{currentUserId\} navigation=\{navigation\} focused=\{focused\}/)
  assert.match(manage, /if \(focusSection !== 'recommended' \|\| scrolledToRecommended\.current \|\| !height\) return/)
  const sql = read('supabase/migrations/20261207090000_referral_owner_notice.sql')
  assert.match(sql, /if TG_OP = 'INSERT' then[\s\S]*'referral_suggested', 'New recommendation',\s*v_referrer \|\| ' recommended ' \|\| v_referred \|\| ' for ' \|\| coalesce\(j\.title, 'your job'\)/)
  assert.match(sql, /if NEW\.job_id is null or NEW\.referred_user_id is null then return NEW; end if;/, 'unclaimed links send nothing')
  assert.match(read('src/components/JobServiceCard.js'), /\{ownJobCard && !!recommendedCountLabel\(item\.recommendedCount\) && \(/)
  for (const screen of ['src/screens/tabs/ActivityTabScreen.js', 'src/screens/MyJobsScreen.js'])
    assert.match(read(screen), /recommendedCount: recommendedMap\[(j|job)\.id\] \|\| 0,/, screen)
})
