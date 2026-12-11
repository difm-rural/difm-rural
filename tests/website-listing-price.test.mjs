// A listing that sends customers to the provider's website has no price on
// Rural Connections: the form hides pricing, and every price line says
// "Prices on <domain>" (app, provider-web, public-web).
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('app form: the website switch comes before Pricing type, and pricing is hidden while it is on', () => {
  const form = read('src/screens/CreateServiceScreen.js')
  const step = form.slice(form.indexOf('function renderStep3()'), form.indexOf('function renderStep4()'))
  assert.ok(step.indexOf('Send customers to your website to book and pay') < step.indexOf("'Pricing unit' : 'Pricing type'"))
  assert.equal((step.match(/\{!onWebsite && \(/g) || []).length, 2, 'pricing/payment and More pricing options are both wrapped')
  assert.match(form, /\.\.\.\(onWebsite \? \{ \.\.\.WEBSITE_LISTING_PRICING, payment_methods: \[\] \} : \{\}\)/)
})

test('every price line uses the website label', () => {
  for (const file of ['src/components/JobServiceCard.js', 'src/components/ServiceListCard.js', 'src/screens/MyServicesScreen.js'])
    assert.match(read(file), /website_url\) return websitePriceLabel\(/, file)
  const detail = read('src/screens/ServiceDetailScreen.js')
  assert.match(detail, /websiteUrl \? <DetailRow label="Price" value=\{websitePriceLabel\(websiteUrl\)\} \/>/)
  assert.match(detail, /const paymentValue = service\.website_url \? null/)
  for (const file of ['provider-web/src/app/browse/page.tsx', 'provider-web/src/app/browse/[id]/page.tsx'])
    assert.match(read(file), /readableRate\(s\.pricing_type,s\.rate,s\.unit_label,s\.min_charge,s\.website_url\)/, file)
  assert.match(read('provider-web/src/lib/discovery-data.ts'), /min_charge,website_url,photos/)
  assert.match(read('provider-web/src/app/connections/connection-listings.tsx'), /min_charge,website_url,[\s\S]*r\.min_charge,r\.website_url\)/)
  assert.match(read('provider-web/src/app/people/[id]/page.tsx'), /min_charge,website_url,[\s\S]*s\.min_charge,s\.website_url\)/)
  assert.match(read('provider-web/src/app/listings/page.tsx'), /unit_label, website_url,/)
  assert.match(read('public-web/src/lib/marketplace.ts'), /unit_label,website_url,/)
  assert.match(read('public-web/src/components/guest-card.tsx'), /row\.website_url\?websitePriceLabel\(row\.website_url\)/)
  assert.match(read('public-web/src/components/public-listing-detail.tsx'), /s\.min_charge,site\.url\)/)
})

test('website scan returns up to four photos (and the first on its own for older app builds)', () => {
  const fn = read('supabase/functions/create-service-draft-from-photo/index.ts')
  assert.match(fn, /const MAX_WEBSITE_IMAGES = 4/)
  assert.match(fn, /website_image_url: website\.imageUrls\[0\] \|\| null,\s*website_image_urls: website\.imageUrls,/)
  const app = read('src/screens/CreateServiceScreen.js')
  assert.match(app, /const kept = websiteDraftImages\(websiteDraftPreview\)\.filter\(url => websiteImages\.includes\(url\)\)/)
  assert.doesNotMatch(app, /Include the website image/)
})

test('a listing built from a website sends customers there by default (app and web)', () => {
  for (const file of ['src/screens/CreateServiceScreen.js', 'provider-web/src/app/listings/listing-form.tsx'])
    assert.match(read(file), /setListingWebsite\(normaliseListingWebsite\(websiteInput\)\.url \|\| websiteInput\.trim\(\)\)\s*setWebsiteHandoff\(true\)/, file)
})
