import test from 'node:test'
import assert from 'node:assert/strict'
import { unreadThreads } from './unreadThreads.ts'

test('unread messages stay separate for competing offers, bookings and listing enquiries', () => {
  const pat = { job_id: 'driveway', sender_id: 'pat' }
  const rows = [
    { metadata: pat, body: 'Latest' },
    { metadata: { ...pat, sender_id: 'sam' } },
    { metadata: pat, body: 'Earlier' },
    { metadata: { booking_id: 'b', service_id: 's', sender_id: 'pat' } },
    { metadata: { service_id: 's', sender_id: 'pat' } },
    { metadata: null },
    { metadata: { job_id: 'driveway' } },
  ]
  const groups = unreadThreads(rows)
  assert.equal(groups[0].label, 'Latest')
  assert.deepEqual(groups.map(t => [t.kind, t.id, t.person, t.count]), [
    ['job','driveway','pat',2], ['job','driveway','sam',1],
    ['booking','b','pat',1], ['listing','s','pat',1],
  ])
})
