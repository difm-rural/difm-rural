import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cleanPaymentMethods, normaliseListingWebsite, paymentMethodsLabel, WEBSITE_ERROR, websiteDomain, websiteLinkWithUtm,
} from './listingWebsite'

test('normaliseListingWebsite: adds https://, trims, keeps the path', () => {
  assert.deepEqual(normaliseListingWebsite('smithwater.co.nz'), { url: 'https://smithwater.co.nz', error: '' })
  assert.deepEqual(normaliseListingWebsite('  www.SmithWater.co.nz/book?x=1  '), { url: 'https://www.smithwater.co.nz/book?x=1', error: '' })
  assert.deepEqual(normaliseListingWebsite('HTTPS://smithwater.co.nz/'), { url: 'https://smithwater.co.nz/', error: '' })
  assert.deepEqual(normaliseListingWebsite('https://shop.smith-water.nz:8443/water'), { url: 'https://shop.smith-water.nz:8443/water', error: '' })
  assert.deepEqual(normaliseListingWebsite(''), { url: null, error: '' })
  assert.deepEqual(normaliseListingWebsite('   '), { url: null, error: '' })
  assert.deepEqual(normaliseListingWebsite(null), { url: null, error: '' })
})

test('normaliseListingWebsite: rejects http, IPs, localhost, no dot and odd schemes', () => {
  for (const bad of [
    'http://smithwater.co.nz', 'ftp://smithwater.co.nz', 'javascript:alert(1)', 'mailto:a@b.nz',
    '192.168.1.1', 'https://10.0.0.1/book', '[::1]', 'localhost', 'https://localhost:3000', 'app.localhost',
    'smithwater', 'smith water.co.nz', 'https://user:pw@smithwater.co.nz', 'https://', '.co.nz', 'smithwater.co.n1',
    'a.' + 'b'.repeat(300) + '.nz',
  ]) {
    assert.deepEqual(normaliseListingWebsite(bad), { url: null, error: WEBSITE_ERROR }, bad)
  }
  assert.equal(WEBSITE_ERROR, 'Enter your website address, such as smithwater.co.nz.')
})

test('websiteDomain: the host without www., for display', () => {
  assert.equal(websiteDomain('https://www.smithwater.co.nz/book'), 'smithwater.co.nz')
  assert.equal(websiteDomain('https://shop.smithwater.co.nz'), 'shop.smithwater.co.nz')
  assert.equal(websiteDomain('https://smithwater.co.nz:8443?x=1'), 'smithwater.co.nz')
  assert.equal(websiteDomain(null), '')
  assert.equal(websiteDomain('not a url'), '')
})

test('websiteLinkWithUtm: adds tags, keeps the query and the provider\'s own UTM values', () => {
  assert.equal(websiteLinkWithUtm('https://smithwater.co.nz', 'abc', 'app'),
    'https://smithwater.co.nz/?utm_source=ruralconnections&utm_medium=app&utm_campaign=listing_abc')
  assert.equal(websiteLinkWithUtm('https://smithwater.co.nz/book?size=10k#form', 'abc', 'web'),
    'https://smithwater.co.nz/book?size=10k&utm_source=ruralconnections&utm_medium=web&utm_campaign=listing_abc#form')
  assert.equal(websiteLinkWithUtm('https://smithwater.co.nz/?utm_source=rc&utm_campaign=summer', 'abc', 'assistant'),
    'https://smithwater.co.nz/?utm_source=rc&utm_campaign=summer&utm_medium=assistant')
  assert.equal(websiteLinkWithUtm('nonsense', 'abc', 'app'), 'nonsense')
})

test('payment methods: known ids only, standard order, labelled', () => {
  assert.deepEqual(cleanPaymentMethods(['card', 'bogus', 'cash']), ['cash', 'card'])
  assert.deepEqual(cleanPaymentMethods(null), [])
  assert.equal(paymentMethodsLabel(['bank_transfer', 'cash']), 'Cash · Bank transfer')
  assert.equal(paymentMethodsLabel(['invoice']), 'Invoice / account')
  assert.equal(paymentMethodsLabel([]), '')
})

test('a website listing shows "Prices on <domain>" wherever a price would go', async () => {
  const { websitePriceLabel } = await import('./listingWebsite')
  const { formatRate } = await import('./listingPricing')
  assert.equal(websitePriceLabel('https://www.artesianwater.net.nz/'), 'Prices on artesianwater.net.nz')
  assert.equal(websitePriceLabel(''), 'Prices on website')
  assert.equal(formatRate('quote_required', 0, null, null, 'https://smithwater.co.nz'), 'Prices on smithwater.co.nz')
  assert.doesNotMatch(formatRate('fixed', 120), /Prices on/)
})
