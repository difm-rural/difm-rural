// Public Q&A warning: phone numbers and email addresses in job questions/answers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { findContactDetails, contactKinds, CONTACT_WARNING } from '../shared/contactDetails.ts'

const PHONES = [
  '021 123 4567', '0211234567', '022-123-4567', '027.123.4567', '029 123 456',
  '+64 21 123 4567', '0064 27 123 4567', '(03) 123 4567', '04-123 4567', '06 123 4567',
  '07 838 1234', '09 123 4567', '0800 123 456', '0508 123 4567', '0 2 1 1 2 3 4 5 6 7',
  '+64 2 1 1 2 3 4 5 6 7', '0 9 1 2 3 4 5 6 7',
]
const EMAILS = [
  'sam@farm.co.nz', 'sam [at] farm [dot] co [dot] nz', 'sam at gmail dot com',
  'Sam.Smith+farm@mail.example.com', 'sam (at) farm (dot) nz', 'sam @ farm.co.nz',
]
const CLEAN = [
  '$1,200', '$250/hr', '25/11/2026', '2026-11-25', '7:30am', 'between 0730 and 0930', '10 ha',
  '250 ewes', '300 bales', '1200m of fence', 'in 2026', 'postcode 3880', 'Order 7 of 12',
  'NZBN 9429041234567', 'meet at the gate', 'Quote $1,250.50 incl GST', 'Arrive 07:30 to 09:45',
  'Is 10 ha by 25/11/2026 ok for $1,200?', 'I arrive at noon. Co-op gate is on the left',
  'Ref 2026-0001', '2 x 300 kg bales', 'Budget $12,345,678', 'Between 9 and 12 Dec',
  'Job 4f1c2a9e-0b3d-4c5e-8f70-123456789abc', 'Dates 05 12 2026 to 06 12 2026',
  'Can you start at 8 dot on? The co. has a key', 'Pay 12-3456-0123456-00',
]

test('NZ phone numbers warn, in every agreed format', () => {
  for (const text of PHONES) {
    assert.deepEqual(findContactDetails(`Can I call you on ${text}?`), { phone: true, email: false }, text)
    assert.equal(findContactDetails(text).phone, true, text)
  }
})

test('email addresses warn, including disguised ones', () => {
  for (const text of EMAILS) {
    assert.deepEqual(findContactDetails(`Email me: ${text} thanks`), { phone: false, email: true }, text)
    assert.equal(findContactDetails(text).email, true, text)
  }
})

test('prices, dates, times, areas, counts, years, postcodes and quantities do not warn', () => {
  for (const text of CLEAN) assert.deepEqual(findContactDetails(text), { phone: false, email: false }, text)
})

test('repeated checks give the same answer (no regex state carried over)', () => {
  for (let i = 0; i < 3; i++) {
    assert.equal(findContactDetails('021 123 4567').phone, true)
    assert.equal(findContactDetails('sam@farm.co.nz').email, true)
  }
})

test('both kinds are reported, and only the kinds are logged', () => {
  const found = findContactDetails('Ring 021 123 4567 or sam@farm.co.nz')
  assert.deepEqual(found, { phone: true, email: true })
  assert.deepEqual(contactKinds(found), ['phone', 'email'])
  assert.deepEqual(contactKinds(findContactDetails('sam at gmail dot com')), ['email'])
  assert.deepEqual(contactKinds(findContactDetails('')), [])
  assert.deepEqual(findContactDetails(null), { phone: false, email: false })
})

test('warning copy matches the agreed wording', () => {
  assert.equal(CONTACT_WARNING.title, 'This is public')
  assert.equal(CONTACT_WARNING.edit, 'Edit')
  assert.equal(CONTACT_WARNING.post.question, 'Post anyway')
  assert.equal(CONTACT_WARNING.post.answer, 'Post answer anyway')
  assert.match(CONTACT_WARNING.body, /^It looks like you've included a phone number or email address\. Questions and answers can be seen by anyone viewing this job\. To share contact details privately, use Message instead\.$/)
})
