import test from 'node:test'
import assert from 'node:assert/strict'
import { quoteScopes, splitJobDetails, changePipeValue, pipeFields, pipeJob, pipeValue } from './pipeQuote.ts'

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

test('the job guides relevant optional prompts, even before a category is chosen',()=>{
 for(const [title,heading] of [['Trough leak','Pipe and leak'],['Help racking driveway','Driveway'],['Paddocks topping needed soon','Paddock'],['Mow lawns','Mowing'],['Stack firewood','Firewood'],['Repair fence','Fencing'],['Feed the horses','Animal care']]){
  const matches=quoteScopes(title,'')
  assert.deepEqual(matches.map(s=>s.heading),[heading+' details'])
  assert.ok(matches[0].photo)
 }
 assert.deepEqual(quoteScopes('Water delivery','',null,'Water & Drainage'),[])
 assert.deepEqual(quoteScopes('General help',''),[])
 const draft=changePipeValue('Repair water line','Approximate pipe depth','30 cm')
 assert.deepEqual(splitJobDetails(draft),{body:'Repair water line',answers:['Approximate pipe depth: 30 cm']})
 assert.ok(quoteScopes('Different title',draft).some(s=>s.fields.some(f=>f.label==='Approximate pipe depth')))
})
