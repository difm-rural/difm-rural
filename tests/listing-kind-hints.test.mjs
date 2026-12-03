// Title and description hints follow the listing type (app and web, 4 Dec 2026).
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {KIND_COPY, LISTING_KINDS} from '../shared/listingPricing.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('every listing type has its own title and description hint', () => {
  const descriptions = new Set()
  for (const {id} of LISTING_KINDS) {
    assert.match(KIND_COPY[id].titlePlaceholder, /^e\.g\. /, id)
    assert.ok(KIND_COPY[id].descriptionPlaceholder.length > 20, id)
    descriptions.add(KIND_COPY[id].descriptionPlaceholder)
  }
  assert.equal(descriptions.size, LISTING_KINDS.length)
  assert.match(KIND_COPY.grazing.descriptionPlaceholder, /fencing, water/)
})

test('app and web use the hint for the chosen type', () => {
  const web = read('provider-web/src/app/listings/listing-form.tsx')
  assert.match(web, /placeholder=\{KIND_COPY\[kind \|\| 'service'\]\.titlePlaceholder\}/)
  assert.match(web, /placeholder=\{KIND_COPY\[kind \|\| 'service'\]\.descriptionPlaceholder\}/)
  assert.match(read('src/screens/CreateServiceScreen.js'), /placeholder=\{KIND_COPY\[kind\]\?\.descriptionPlaceholder \|\| KIND_COPY\.service\.descriptionPlaceholder\}/)
})
