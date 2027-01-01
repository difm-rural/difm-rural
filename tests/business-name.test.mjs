// Optional business name (profiles.business_name, 3 Dec 2026): listing cards
// show it instead of the person's name, listing pages show "Business · Person",
// and jobs, offers, messages and reviews keep the person's name.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as names from '../shared/profileName.ts'
import {listingSummary} from '../shared/aiConnector.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('business name rules: trimmed, at most 60 characters, empty means none', () => {
  assert.equal(names.cleanBusinessName('  Smith   Water  Ltd '), 'Smith Water Ltd')
  assert.equal(names.cleanBusinessName('   '), null)
  assert.equal(names.cleanBusinessName(null), null)
  assert.equal(names.businessNameError('x'.repeat(60)), '')
  assert.match(names.businessNameError('x'.repeat(61)), /60 characters or fewer/)
  assert.equal(names.BUSINESS_NAME_HELP, 'Shown on your offerings instead of your display name.')
})

test('listing card shows the business name, else the person; the listing page shows both', () => {
  const rita = { full_name: 'Rita Moana', display_name: 'Rita Moana' }
  assert.equal(names.listingCardName({ ...rita, business_name: 'Moana Fencing' }), 'Moana Fencing')
  assert.equal(names.listingCardName({ ...rita, business_name: '  ' }), 'Rita Moana')
  assert.equal(names.listingCardName(null), 'Provider')
  assert.equal(names.listingDetailName({ ...rita, business_name: 'Moana Fencing' }), 'Moana Fencing · Rita Moana')
  assert.equal(names.listingDetailName(rita), 'Rita Moana')
  assert.equal(names.listingDetailName({ full_name: 'Moana Fencing', business_name: 'moana fencing' }), 'moana fencing', 'not repeated when the same')
})

test('migration: nullable, trimmed, max 60, and public wherever the person name is', () => {
  const sql = read('supabase/migrations/20261203090000_profile_business_name.sql')
  assert.match(sql, /add column if not exists business_name text null/)
  assert.match(sql, /business_name = btrim\(business_name\) and char_length\(business_name\) between 1 and 60/)
  assert.match(sql, /availability_updated_at,\s*business_name\s*from public\.profiles;/)
  assert.match(sql, /grant select on public\.profiles_public to anon, authenticated;/)
})

test('app: card, listing page and the loaders that feed them use the business name', () => {
  assert.match(read('src/components/ServiceListCard.js'), /const providerName = listingCardName\(profile\)/)
  const detail = read('src/screens/ServiceDetailScreen.js')
  assert.match(detail, /\.select\('id, full_name, business_name, avatar_url'\)/)
  assert.match(detail, /<Text style=\{styles\.providerName\}>\{listingDetailName\(profile\)\}<\/Text>/)
  assert.match(detail, /revieweeName:profile\?\.full_name/, 'reviews keep the person')
  assert.match(read('src/screens/tabs/BrowseTabScreen.js'), /select\('id, full_name, business_name, avatar_url/)
  assert.match(read('src/screens/LandingScreen.js'), /select\('id, full_name, business_name, avatar_url'\)\.in\('id', providerIds\)/)
  assert.match(read('src/screens/ProviderProfileScreen.js'), /business_name: profile\?\.business_name/)
})

test('app Account: Business name (optional) under Display name, saved trimmed or null', () => {
  const account = read('src/screens/tabs/AccountTabScreen.js')
  assert.ok(account.indexOf('label="Display name"') < account.indexOf('label="Business name (optional)"'))
  assert.match(account, /field==='business_name'\?\{business_name:cleanBusinessName\(value\)\}/)
  assert.match(account, /field==='business_name'\?businessNameError\(value\)/)
})

test('web: profile form field, listing pages, and the profile input', async () => {
  const form = read('provider-web/src/app/account/profile/profile-form.tsx')
  assert.ok(form.indexOf('Public name *') < form.indexOf('Business name (optional)'))
  assert.match(form, /<input id="business_name" name="business_name"[^>]*maxLength=\{BUSINESS_NAME_MAX\}/)
  assert.match(read('provider-web/src/lib/profile-input.ts'), /business_name:cleanBusinessName\(business\)/)
  assert.match(read('provider-web/src/app/browse/[id]/page.tsx'), /listingDetailName\(owner,'Provider'\)/)
  assert.match(read('public-web/src/components/public-listing-detail.tsx'), /listingDetailName\(provider,'Provider'\)/)
})

test('jobs, offers, messages and reviews never read the business name', () => {
  for (const file of ['src/lib/messageThreads.js', 'src/lib/notifications.js', 'src/lib/nextMove.js', 'src/lib/bookingDetail.js',
    'src/screens/tabs/JobsTabScreen.js', 'src/components/JobServiceCard.js', 'src/screens/ReviewsListScreen.js',
    'provider-web/src/lib/messaging-data.ts', 'provider-web/src/app/jobs/[id]/page.tsx', 'provider-web/src/app/people/[id]/reviews/page.tsx'])
    assert.doesNotMatch(read(file), /business_name|listingCardName|listingDetailName/, file)
})

test('AI connector and admin console include it in listing output', () => {
  const row = { id: 'l1', title: 'Fencing', provider_id: 'p1' }
  assert.equal(listingSummary(row, 'Rita Moana', 'Moana Fencing').business_name, 'Moana Fencing')
  assert.equal(listingSummary(row, 'Rita Moana', null).business_name, null)
  assert.equal(listingSummary(row, 'Rita Moana', null).provider, 'Rita')
  const ai = read('shared/aiConnector.ts')
  assert.equal((ai.match(/businessNames\(client, /g) || []).length, 2, 'search_listings and get_listing')
  const admin = read('admin-web/src/lib/details.ts')
  assert.match(admin, /select\('id, display_name, full_name, business_name'\)/)
  assert.match(admin, /provider: listingProviderFor\(people\.get\(item\.provider_id\)\)/)
})

test('create-listing nudge: app and web, new listings only, dismissible', () => {
  const app = read('src/screens/CreateServiceScreen.js')
  assert.match(app, /Advertising as a business\? <Text style=\{styles\.businessPromptLink\}>Add your business name<\/Text>/)
  assert.match(app, /if \(isEditing\) return undefined/)
  assert.match(app, /AsyncStorage\.setItem\(BUSINESS_PROMPT_DISMISSED, '1'\)/)
  assert.match(read('src/screens/tabs/AccountTabScreen.js'), /openEdit\('business_name', 'Business name \(optional\)', profile\.business_name\)/)
  const web = read('provider-web/src/app/listings/listing-form.tsx')
  assert.match(web, /Advertising as a business\? <a href=\{BUSINESS_NAME_HREF\} onClick=\{openBusinessName\}>Add your business name<\/a>/)
  assert.match(web, /const BUSINESS_NAME_HREF = '\/account\/profile\?return=new-listing#business_name'/)
  assert.match(web, /event\.preventDefault\(\)[\s\S]{0,200}router\.push\(BUSINESS_NAME_HREF\)/, 'in-app navigation: no "Leave site?" prompt')
  assert.match(web, /const businessPrompt = mode === 'new' && askBusinessName && !dismissedBefore && !dismissedNow/)
  assert.match(read('provider-web/src/app/listings/new/page.tsx'), /askBusinessName=\{!!names && !names\.business_name\}/)
})

test('adding a business name returns to the new listing with step 1 kept', () => {
  const web = read('provider-web/src/app/listings/listing-form.tsx')
  assert.match(web,/await cloud.write\('save'\)/)
  assert.match(web,/sessionStorage.setItem\(key\+'\.return',editable\?draftId:''\)/)
  assert.match(web,/if\(resumeDraft\)restore\(saved\)/)
  assert.doesNotMatch(web,/sessionStorage.getItem\(BUSINESS_NAME_DRAFT/)
  assert.match(read('provider-web/src/app/listings/new/page.tsx'), /resumeDraft=\{resume === '1'\}/)
  assert.match(read('provider-web/src/app/account/profile/page.tsx'), /'new-listing':\{href:'\/listings\/new\?resume=1',label:'Back to your new offering'\}/)
  assert.match(read('provider-web/src/app/account/profile/profile-form.tsx'), /if\(returnTo&&state\.success\)router\.push\(returnTo\.href\)/)
  const account = read('src/screens/tabs/AccountTabScreen.js')
  assert.match(account, /setEditModal\(m => \(\{ \.\.\.m, returnAfterSave: true \}\)\)/)
  assert.match(account, /if \(editModal\.returnAfterSave && navigation\.canGoBack\(\)\) navigation\.goBack\(\)/)
})
