//   node --import ./tests/support/ts-resolve.mjs shared/chatWindow.test.ts
import assert from 'node:assert/strict'
import {CHAT_DAYS_AFTER_PAYMENT, closedJobChatIds, jobChatClosed, jobChatClosesAt} from './chatWindow'
import {notificationHint} from './notificationHints'

const now = new Date('2026-12-10T02:14:00Z')
const daysAgo = (days: number) => new Date(now.getTime() - days * 86400000).toISOString()

assert.equal(CHAT_DAYS_AFTER_PAYMENT, 14)
// Marking complete does not close the chat.
assert.equal(jobChatClosed({status: 'completed', paymentReceivedAt: null}, now), false)
assert.equal(jobChatClosesAt({status: 'completed', paymentReceivedAt: null}), null)
// Payment received: open for 14 more days, then read-only.
assert.equal(jobChatClosed({status: 'completed', paymentReceivedAt: daysAgo(13)}, now), false)
assert.equal(jobChatClosed({status: 'completed', paymentReceivedAt: daysAgo(14)}, now), true)
// Payment marked before completion (cash on the day, before tapping complete):
// the 14 days run from completion.
assert.equal(jobChatClosed({status: 'accepted', paymentReceivedAt: daysAgo(30)}, now), false)
assert.equal(jobChatClosed({status: 'completed', paymentReceivedAt: daysAgo(30), completedAt: daysAgo(2)}, now), false)
assert.equal(jobChatClosed({status: 'completed', paymentReceivedAt: daysAgo(30), completedAt: daysAgo(15)}, now), true)
// Cancelled: closed. Open / accepted: open.
assert.equal(jobChatClosed({status: 'cancelled'}, now), true)
assert.equal(jobChatClosed({status: 'accepted'}, now), false)
assert.equal(jobChatClosed({status: 'open'}, now), false)
// Junk date: never closes by accident.
assert.equal(jobChatClosed({status: 'completed', paymentReceivedAt: 'not a date'}, now), false)
// Notification CTA: resolved when the list is shown.
assert.equal(notificationHint('new_message'), 'Reply in chat')
assert.equal(notificationHint('new_message', true), 'View job')
assert.equal(notificationHint('bid_rejected', true), 'View job')

// Batch lookup used by the notification lists.
const tables: Record<string, unknown[]> = {
  jobs_public: [{id: 'paid-long-ago', status: 'completed'}, {id: 'just-done', status: 'completed'}, {id: 'gone', status: 'cancelled'}],
  bids: [{job_id: 'paid-long-ago', payment_sorted_at: daysAgo(20)}, {job_id: 'just-done', payment_sorted_at: null}],
  jobs: [{id: 'paid-long-ago', completed_at: daysAgo(21)}, {id: 'just-done', completed_at: daysAgo(1)}],
}
const fake = {from: (table: string) => {
  const result = {data: tables[table]}
  const chain: any = {select: () => chain, in: () => chain, eq: () => chain, then: (resolve: (value: unknown) => unknown) => resolve(result)}
  return chain
}}
const notices = ['paid-long-ago', 'just-done', 'gone'].map(job_id => ({type: 'new_message', metadata: {job_id}}))
const closed = await closedJobChatIds(fake, [...notices, {type: 'new_bid', metadata: {job_id: 'x'}}], now)
assert.deepEqual([...closed].sort(), ['gone', 'paid-long-ago'])
assert.equal((await closedJobChatIds(fake, [{type: 'new_bid', metadata: {job_id: 'x'}}], now)).size, 0)
console.log('chatWindow: ok')
