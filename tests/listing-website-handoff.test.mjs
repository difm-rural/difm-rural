import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const sql = read('supabase/migrations/20261201090000_listing_website_handoff.sql')

test('migration: columns, appended view columns, private clicks, performance counts', () => {
  assert.match(sql, /add column if not exists website_url text null/)
  assert.match(sql, /add column if not exists payment_methods text\[\] not null default '\{\}'/)
  assert.match(sql, /check \(website_url is null or \(website_url like 'https:\/\/%' and char_length\(website_url\) <= 300\)\)/)
  assert.match(sql, /check \(payment_methods <@ array\['cash','bank_transfer','card','invoice'\]::text\[\]\)/)
  // Excluded from the generated list, appended after the existing trailing columns.
  assert.match(sql, /'availability_message','availability_updated_at',\s+'website_url','payment_methods'\);/)
  assert.match(sql, /s\.availability_enabled,\s+s\.website_url,\s+s\.payment_methods\s+from public\.services s/)
  assert.match(sql, /primary key \(service_id, viewer_id\)/)
  assert.match(sql, /revoke all on public\.service_website_clicks from anon, authenticated;/)
  assert.match(sql, /and s\.website_url is not null/)
  assert.match(sql, /grant execute on function public\.record_service_website_click\(uuid\) to authenticated;/)
  assert.equal((sql.match(/perform public\.refuse_assistant_token\(\)/g) || []).length, 3)
  assert.equal((sql.match(/website_clicks integer/g) || []).length, 3)
  assert.match(sql, /revoke all on function public\.service_performance_rows\(uuid, uuid\) from public, anon, authenticated;/)
})

test('app: form controls, payload, detail footer and leaving alert', () => {
  const form = read('src/screens/CreateServiceScreen.js')
  assert.match(form, /How do you take payment\?/)
  assert.match(form, /Send customers to your website to book and pay/)
  assert.match(form, /website_url: \(KIND_PRICING\[kind\] \|\| KIND_PRICING\.service\)\.showPayment && websiteHandoff \? normaliseListingWebsite\(listingWebsite\)\.url : null/)
  assert.match(form, /if \(!listingWebsite\.trim\(\)\) setListingWebsite\(/)
  const detail = read('src/screens/ServiceDetailScreen.js')
  assert.match(detail, /websiteUrl && !isOwnService && !isBooked && !isEnquiryKind \?/)
  assert.match(detail, /title="Book on website"/)
  assert.match(detail, /'Leaving Rural Connections',\s+`You're going to \$\{websiteDomain\(websiteUrl\)\} to book and pay\. Rural Connections isn't part of that payment\.`/)
  assert.match(detail, /recordServiceWebsiteClick\(service\.id\) \/\/ not awaited/)
  assert.match(detail, /Linking\.openURL\(websiteLinkWithUtm\(websiteUrl, service\.id, 'app'\)\)/)
  assert.doesNotMatch(detail, /from 'expo-web-browser'/)
  assert.match(read('src/components/ServicePerformanceCard.js'), /const showWebsite = websiteClicks > 0 \|\| hasWebsite/)
})

test('websites: public link out, member link records the click, form saves both fields', () => {
  const pub = read('public-web/src/components/public-listing-detail.tsx')
  assert.match(pub, /href=\{websiteLinkWithUtm\(site\.url,id,'web'\)\} target="_blank" rel="noopener noreferrer nofollow">Book on \{domain\}/)
  assert.match(pub, /Sign in to enquire/)
  const handoff = read('provider-web/src/app/browse/[id]/website-handoff.tsx')
  assert.match(handoff, /onClick=\{\(\)=>\{void recordWebsiteClick\(serviceId\)/)
  assert.match(read('provider-web/src/app/browse/[id]/website-actions.ts'), /rpc\('record_service_website_click'/)
  assert.match(read('provider-web/src/app/browse/[id]/page.tsx'), /websiteUrl\?<WebsiteHandoff /)
  const form = read('provider-web/src/app/listings/listing-form.tsx')
  assert.match(form, /fields\.website_url = websiteHandoff \? normaliseListingWebsite\(listingWebsite\)\.url : null/)
  assert.match(form, /payment_methods: cleanPaymentMethods\(paymentMethods\),/)
  assert.match(read('provider-web/src/app/listings/[id]/edit/page.tsx'), /payment_methods, website_url/)
})

test('listing count functions: signed-out callers have no access (Supabase grants anon by default)', () => {
  const fix = read('supabase/migrations/20261201100000_listing_counts_signed_in_only.sql')
  for (const fn of ['record_service_view(uuid)', 'record_service_website_click(uuid)', 'get_service_listing_performance(uuid)', 'get_my_services_performance()']) {
    assert.ok(fix.includes(`revoke execute on function public.${fn} from anon;`), fn)
  }
})
