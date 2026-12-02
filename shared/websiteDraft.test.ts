import assert from 'node:assert/strict'
import test from 'node:test'
import { buildWebsiteCardOptions, websiteDraftCategory, websiteDraftFields } from './websiteDraft'

test('buildWebsiteCardOptions: three messages, supplied first, trimmed to card length', () => {
  const options = buildWebsiteCardOptions({
    title: 'Septic pumping',
    card_options: [{ label: 'From your site', headline: 'H'.repeat(80), supporting_text: 'S'.repeat(200) }],
  })
  assert.deepEqual(options.map(o => o.style), ['bold', 'bottom', 'clean'])
  assert.equal(options[0].label, 'From your site')
  assert.equal(options[0].headline.length, 55)
  assert.equal(options[0].supporting_text.length, 125)
  assert.equal(options[1].headline, 'Septic pumping')
  assert.equal(options[2].headline, 'Need help with septic pumping?')
})

test('websiteDraftCategory: exact match (any case), else the catch-all', () => {
  assert.equal(websiteDraftCategory('fencing & gates'), 'Fencing & Gates')
  assert.equal(websiteDraftCategory('Plumbing'), 'General Rural Help')
  assert.equal(websiteDraftCategory(''), '')
})

test('websiteDraftFields: form values from the draft and the chosen card', () => {
  const draft = {
    title: 'Drone spraying', category: 'Spraying & Pest Control', full_description: 'We spray gorse.',
    pricing_type: 'per_job', price_amount: 250, service_area: 'Waikato', travel_range_km: 60,
    missing_fields: ['availability', 'equipment'], confidence_notes: ['Price is from 2025.'],
  }
  const [option] = buildWebsiteCardOptions(draft)
  const fields = websiteDraftFields(draft, option)
  assert.equal(fields.title, 'Drone spraying')
  assert.equal(fields.category, 'Spraying & Pest Control')
  assert.equal(fields.description, 'We spray gorse.')
  assert.equal(fields.pricingType, 'per_unit')
  assert.equal(fields.rate, '250')
  assert.equal(fields.unitLabel, 'job')
  assert.equal(fields.locationName, 'Waikato')
  assert.equal(fields.travelRange, '60')
  assert.equal(fields.cardStyle, 'bold')
  assert.deepEqual(fields.missing, ['Add availability'])
  assert.deepEqual(fields.notes, ['Price is from 2025.'])
  // A quote has no rate.
  assert.equal(websiteDraftFields({ pricing_type: 'unknown', price_amount: 90 }).rate, '')
})

test('websiteDraftImages: up to four, in order, falling back to the single image', async () => {
  const { websiteDraftImages } = await import('./websiteDraft')
  const urls = [1, 2, 3, 4, 5].map(n => `https://site.nz/${n}.jpg`)
  assert.deepEqual(websiteDraftImages({ website_image_urls: [urls[0], urls[0], 'javascript:x', ...urls.slice(1)] }), urls.slice(0, 4))
  assert.deepEqual(websiteDraftImages({ website_image_url: urls[2] }), [urls[2]])
  assert.deepEqual(websiteDraftImages({}), [])
})
