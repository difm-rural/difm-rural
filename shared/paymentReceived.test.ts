//   node --import ./tests/support/ts-resolve.mjs shared/paymentReceived.test.ts
import assert from 'node:assert/strict'
import {paymentAcknowledgement, paymentReceivedLine, paymentReceivedStamp} from './paymentAcknowledgement'
import {chatEventText, isChatEvent} from './chatEvents'

const at = '2026-12-10T01:14:00Z'   // 2:14 pm NZDT
assert.equal(paymentReceivedStamp(at), '10 Dec, 2:14 pm')
assert.equal(paymentReceivedStamp(null), '')
assert.equal(paymentReceivedStamp('nope'), '')
assert.equal(paymentReceivedLine(at, 'Paul Croft'), 'Payment received · 10 Dec, 2:14 pm by Paul Croft')
assert.equal(paymentReceivedLine(at, ''), 'Payment received · 10 Dec, 2:14 pm')

// Confirm dialog copy.
assert.equal(paymentAcknowledgement.markTitle, 'Mark payment received?')
assert.equal(paymentAcknowledgement.markDetail('Rita'), 'Rita will be notified.')
assert.equal(paymentAcknowledgement.markDetail(null), 'The requester will be notified.')
assert.equal(paymentAcknowledgement.markConfirm, 'Mark received')
assert.doesNotMatch(paymentAcknowledgement.providerReminder, /sees a notice in the app/)

// Chat lines written by mark_job_payment_sorted (20261221090000).
assert.ok(isChatEvent('Payment marked received ✓'))
assert.ok(isChatEvent('Payment received undone'))
assert.equal(chatEventText('Payment marked received ✓', false, 'Paul', at), 'Payment marked received by Paul · 10 Dec, 2:14 pm')
assert.equal(chatEventText('Payment marked received ✓', true, 'Rita', at), 'Payment marked received by you · 10 Dec, 2:14 pm')
assert.equal(chatEventText('Payment received undone', false, 'Paul', at), "Paul undid 'payment received' · 10 Dec, 2:14 pm")
// Without a time (inbox preview), no stamp.
assert.equal(chatEventText('Payment marked received ✓', false, 'Paul'), 'Payment marked received by Paul')
// Older lines unchanged.
assert.equal(chatEventText('Payment all taken care of ✓', false, 'Paul', at), 'Paul marked payment as sorted ✓')
console.log('paymentReceived: ok')
