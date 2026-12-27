import test from 'node:test'
import assert from 'node:assert/strict'
import { changePipeValue, pipeFields, pipeJob, pipeValue } from './pipeQuote.ts'

test('pipe details stay editable in the job description without duplicating answers', () => {
  assert.ok(pipeJob('Trough repair',''))
  assert.ok(pipeJob('Water supply','Leaking joint'))
  assert.ok(!pipeJob('House sitting','Feed the chickens'))
  const original='Check the stock water line'
  const label=pipeFields[0].label
  const first=changePipeValue(original,label,'20 mm')
  const updated=changePipeValue(first,label,'25 mm\npoly')
  assert.equal(pipeValue(updated,label),'25 mm poly')
  assert.equal(updated.split(label).length,2)
  assert.equal(changePipeValue(updated,label,''),original)
})
