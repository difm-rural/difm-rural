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
  assert.match(notifications, /const isReferral = notification\.type === 'referral_received' \|\| notification\.type === 'referral_joined'/)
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
