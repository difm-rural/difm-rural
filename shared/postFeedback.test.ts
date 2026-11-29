import assert from 'node:assert/strict'
import test from 'node:test'
import { jobFeedback, serviceFeedback, SMALL_TRAVEL_RANGE_KM } from './postFeedback'

const long = (n: number) => Array.from({ length: n }, (_, i) => 'word' + i).join(' ')
const keys = (items: { key: string }[]) => items.map(i => i.key)

test('jobFeedback keeps the app rules: photo, budget, detail, previous providers', () => {
  assert.deepEqual(jobFeedback(null, {}), [])
  assert.deepEqual(jobFeedback({}, null), [])
  const bare = jobFeedback({ photos: [], price_type: 'open', description: 'Fix gate' }, { previousProviders: 2 })
  assert.deepEqual(keys(bare), ['photo', 'budget', 'description', 'connections'])
  assert.equal(bare[2].detail, 'The description is 2 words long. Include size, access and the result you need.')
  assert.equal(bare[3].detail, 'You have 2 providers you have worked with before.')
  assert.equal(bare[3].action, 'connections')
  const good = jobFeedback({ photos: ['a.jpg'], price_type: 'fixed', description: long(25) }, { previousProviders: 0 })
  assert.deepEqual(good, [])
  assert.equal(jobFeedback({ photos: [], price_type: 'fixed', description: long(1) }, {})[1].detail, 'The description is 1 word long. Include size, access and the result you need.')
})

test('the app still gets the same rules through listingFeedback', async () => {
  const { readFileSync } = await import('node:fs')
  const lib = readFileSync(new URL('../src/lib/listingPerformance.js', import.meta.url), 'utf8')
  assert.match(lib, /export \{ jobFeedback as listingFeedback \} from '\.\.\/\.\.\/shared\/postFeedback'/)
})

test('serviceFeedback: photo, detail, price guide, travel range, availability', () => {
  const bare = serviceFeedback({ kind: 'service', photos: null, description: 'Fencing', pricing_type: 'quote_required', rate: null, travel_range_km: 0, availability_enabled: false })
  assert.deepEqual(keys(bare), ['photo', 'description', 'price', 'travel', 'availability'])
  assert.equal(bare[3].title, 'Set your travel range')
  const good = serviceFeedback({ kind: 'service', photos: ['p.jpg'], description: long(30), pricing_type: 'hourly', rate: 65, travel_range_km: 40, availability_enabled: true, lead_time_type: 'days' })
  assert.deepEqual(good, [])
})

test('serviceFeedback: a guide anywhere counts, and small ranges are flagged', () => {
  const base = { kind: 'service', photos: ['p.jpg'], description: long(30), availability_enabled: true, lead_time_type: 'days', travel_range_km: 40 }
  // Price on request is fine when there's a minimum charge or a priced option.
  assert.ok(!keys(serviceFeedback({ ...base, pricing_type: 'quote_required', min_charge: 120 })).includes('price'))
  assert.ok(!keys(serviceFeedback({ ...base, pricing_type: 'quote_required', pricing_variants: [{ label: 'Small', rate: 90 }] })).includes('price'))
  assert.ok(keys(serviceFeedback({ ...base, pricing_type: 'quote_required', rate: null })).includes('price'))
  const small = serviceFeedback({ ...base, pricing_type: 'hourly', rate: 60, travel_range_km: SMALL_TRAVEL_RANGE_KM - 1 })
  assert.equal(small[0].key, 'travel')
  assert.equal(small[0].title, 'Check your travel range')
  assert.ok(!keys(serviceFeedback({ ...base, pricing_type: 'hourly', rate: 60, travel_range_km: SMALL_TRAVEL_RANGE_KM })).includes('travel'))
  assert.ok(keys(serviceFeedback({ ...base, pricing_type: 'hourly', rate: 60, lead_time_type: 'not_specified' })).includes('availability'))
})

test('serviceFeedback: travel and availability only apply to work you travel to do', () => {
  const sale = serviceFeedback({ kind: 'for_sale', photos: ['p.jpg'], description: long(30), rate: 500, travel_range_km: 0, availability_enabled: false })
  assert.deepEqual(sale, [])
})

test('every tip is plain text (safe to put straight into an email)', () => {
  const all = [
    ...jobFeedback({ photos: [], price_type: 'open', description: '' }, { previousProviders: 1 }),
    ...serviceFeedback({ kind: 'service', travel_range_km: 3 }),
  ]
  for (const item of all) {
    assert.ok(item.key && item.title && item.detail)
    assert.doesNotMatch(item.title + item.detail, /[<>]/)
  }
})
