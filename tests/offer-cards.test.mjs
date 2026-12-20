import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'

// Manage job (Dec 2026 testing): offers from different providers ran together
// inside one card. Each offer is now its own card under a shared header, with
// the provider and price in a muted top band.
const source = readFileSync(new URL('../src/screens/ManageTaskScreen.js', import.meta.url), 'utf8')

test('offers received: a shared header, then one card per offer', () => {
  assert.match(source, /<View style=\{styles\.offersSection\} onLayout=\{onOffersLayout\}>\s*<View style=\{styles\.offersHeader\}>\s*<Text style=\{\[styles\.cardTitle, styles\.offersTitle\]\}>Offers received<\/Text>/)
  assert.match(source, /bids\.map\(bid => \{[\s\S]{0,200}<View key=\{bid\.id\} style=\{styles\.offerCard\}>/)
  assert.doesNotMatch(source, /idx < bids\.length - 1 && styles\.bidCardBorder/, 'offers are no longer rows split by a hairline')
})

test('each offer card leads with provider and price, then the details and Accept', () => {
  const card = source.slice(source.indexOf('<View key={bid.id} style={styles.offerCard}>'), source.indexOf("'Accept offer'"))
  const order = ['styles.offerCardHeader', 'styles.bidProviderName', 'styles.offerPrice', 'formatOfferAmount(bid.amount, bid.pricing_type)', 'styles.offerCardBody', 'styles.offerBreakdown', 'styles.acceptBidBtn']
  let at = -1
  for (const part of order) {
    const next = card.indexOf(part, at + 1)
    assert.ok(next > at, `${part} comes after the previous part`)
    at = next
  }
  assert.match(source, /offerCard: \{ backgroundColor: colors\.white, borderRadius: 12, borderWidth: 1, borderColor: colors\.border,/)
  assert.match(source, /offerCardHeader: \{[^}]*backgroundColor: colors\.surfaceMuted, borderBottomWidth: 1, borderBottomColor: colors\.border \}/)
})
