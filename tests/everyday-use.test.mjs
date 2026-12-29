import test from 'node:test'
import assert from 'node:assert/strict'
import {connectionCheck,recentCalls,recentSuggestions} from '../shared/connectedAssistants.ts'
import {syncExplanation} from '../shared/businessOffline.ts'
import {lastService,meterText} from '../shared/maintenance.ts'
import {searchHistory} from '../shared/propertyWeek.ts'

test('assistant coverage distinguishes a reconnect, a different account and partial access',()=>{
 const summary={owner:'member',access:{grok:{sessions:2,property_read:0,property_suggest:0,business_read:1,business_suggest:2}}}
 const available={available:true,ai_enabled:false,beta:true}
 const check=(id,owner='member',status=available)=>connectionCheck(status,summary,owner,id)
 assert.equal(check('grok','other').rows[0].value,'Unknown')
 assert.equal(check('new').rows[0].value,'Reconnect')
 assert.deepEqual(check('grok').rows.map(r=>r.value),['On','Off','Off','1 of 2 sessions','On'])
 assert.match(check('grok').advice,/some sessions/)
 assert.ok(check('grok','member',{paused:true}).rows.every(r=>r.value==='Paused'))
 assert.ok(connectionCheck(null,null,'member','grok').rows.every(r=>r.value==='Unknown'))
})
test('assistant history is member-specific, with no result content or private details',()=>{
 const activity={owner:'member',calls:[{client_id:'client',status:'ok',tool:'read_my_property',created_at:'2027-01-01',details:'Secret'}],
  recent:[{client:'client',scope:'Business',status:'Approved',at_time:'2027-01-01',details:'Secret'}]}
 for(const show of [recentCalls,recentSuggestions]){
  assert.equal(show(activity,'other',[]),null)
  assert.doesNotMatch(show(activity,'member',[])[0],/Secret/)
 }
 assert.match(recentCalls(activity,'member',[])[0],/Read My Property · Succeeded/)
 assert.match(recentSuggestions(activity,'member',[])[0],/Business · Approved/)
})
test('field diary guidance prioritises storage failures and conflicts',()=>{
 assert.equal(syncExplanation({}),'')
 assert.match(syncExplanation({pending:1}),/does not message/)
 assert.match(syncExplanation({offline:true,conflict:true}),/conflict/)
 assert.match(syncExplanation({pending:1,storageError:true}),/may not be saved/)
})
test('service history uses explicit equipment or series links, never names alone',()=>{
 const task={checkMonths:3,name:'Service',asset:'Tractor',savedAssetId:'one',hours:'250',targetHours:'500',series_id:'a'}
 const last={...task,day:'2026-05-01',completed:true,series_id:'b'}
 const other={...last,savedAssetId:'two',day:'2026-06-01'}
 const earlier={...last,day:'2026-01-01'}
 assert.equal(lastService(task,[earlier,last,other]),last)
 assert.equal(lastService({...task,savedAssetId:null},[{...last,savedAssetId:null}]),undefined)
 assert.equal(lastService({...task,savedAssetId:null},[{...earlier,series_id:'a'}]).day,earlier.day)
 assert.match(meterText(task),/250 h.*500 h.*250 h remaining/)
})
test('supplier matches include linked deliveries even when the title omits the supplier',()=>{
 const gas={contact_id:'supplier',details:{day:'2026-12-14',title:'Two bottles',kind:'Delivery completed'}}
 const items=searchHistory([], [gas,{...gas,contact_id:'other'}],'rockgas','Supplies',new Set(['supplier']))
 assert.deepEqual(items,[gas])
})
