// Run with: npm test   (whole suite), or on its own:
//   node --import ./tests/support/ts-resolve.mjs shared/patchSummary.test.ts
import assert from 'node:assert/strict'
import {
  PATCH_STAT_LABELS, PATCH_FILTER_LABELS, patchAccessibilityLabel, normaliseAreaSummary, patchFooter, patchKind, patchTrend, patchVerdict, type AreaSummary,
} from './patchSummary.ts'

let passed = 0
function check(name: string, got: unknown, expected: unknown) {
  assert.deepEqual(got, expected, `${name}\n  got:      ${JSON.stringify(got)}\n  expected: ${JSON.stringify(expected)}`)
  passed++
}

const base: AreaSummary = {
  new_nearby: 4, offered: 1, missed: 0, need_offer: 0, prev_new_nearby: 4,
  radius_km_used: 30, radius_widened: false, categories: ['Fencing & Gates'], is_active: true,
}
const s = (over: Partial<AreaSummary>) => ({ ...base, ...over })

check('tile labels', PATCH_STAT_LABELS, {new:'New nearby', offered:'Offers made', need_offer:'Available to quote'})
check('quote filter', PATCH_FILTER_LABELS.need_offer, 'Local jobs available for you to quote')
assert.match(patchAccessibilityLabel(s({need_offer:2})), /1 offer made, 2 available to quote/)
assert.match(patchAccessibilityLabel(s({offered:0})), /0 offers made, 0 available to quote/)

// Prioritise local jobs available to quote.
check('need offer, plural', patchVerdict(s({ need_offer: 3 })), '3 local jobs available for you to quote')
check('need offer, singular', patchVerdict(s({ need_offer: 1 })), '1 local job available for you to quote')
check('need offer wins over praise', patchVerdict(s({ need_offer: 1, offered: 4 })), '1 local job available for you to quote')
// "Offers made" isn't a subset of New nearby any more, so no "2 of 4" ratio.
check('new jobs headline kept', patchVerdict(s({ offered: 2 })), '4 new jobs near you this week')
check('offers above new jobs: still the count', patchVerdict(s({ offered: 9 })), '4 new jobs near you this week')
check('nothing new but you offered (fence test)', patchVerdict(s({ new_nearby: 0, offered: 1 })), 'No new jobs this week · you offered on 1 job')
check('nothing new, several offers', patchVerdict(s({ new_nearby: 0, offered: 3 })), 'No new jobs this week · you offered on 3 jobs')
check('quiet week', patchVerdict(s({ new_nearby: 0, offered: 0 })), 'No new jobs near you this week')
check('one new job', patchVerdict(s({ new_nearby: 1, offered: 0 })), '1 new job near you this week')

// ---- Trend + footer ----
check('trend up', patchTrend(s({ prev_new_nearby: 1 })).text, '+3 vs last week')
check('trend down', patchTrend(s({ new_nearby: 1, prev_new_nearby: 3 })).text, '−2 vs last week')
check('trend same (no trailing "=")', patchTrend(base).text, 'same as last week')
check('footer', patchFooter(s({ categories: ['Fencing & Gates', 'Water & Drainage'], prev_new_nearby: 2 })),
  'Within 30 km · Fencing & Gates, Water & Drainage · +2 vs last week')
check('footer widened', patchFooter(s({ radius_km_used: 60, radius_widened: true })),
  'Within 60 km (widened, quiet week) · Fencing & Gates · same as last week')
check('footer no categories', patchFooter(s({ categories: [] })), 'Within 30 km · Add the work you do · same as last week')

// ---- RPC row normalising ----
check('array row', normaliseAreaSummary([{ ...base, new_nearby: '5', categories: ['Fencing & Gates', null] }]),
  { ...base, new_nearby: 5, categories: ['Fencing & Gates'] })
check('empty', normaliseAreaSummary([]), null)
check('missing radius falls back to 40', normaliseAreaSummary({ is_active: true })?.radius_km_used, 40)

// ---- Route param ----
check('patch kinds', ['new', 'offered', 'need_offer', 'missed', undefined].map(patchKind), ['new', 'offered', 'need_offer', null, null])

console.log(`patchSummary: ${passed} checks passed`)
