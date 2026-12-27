import test from 'node:test'
import assert from 'node:assert/strict'
import {permissionLines} from '../shared/connectedAssistants.ts'
import {syncExplanation} from '../shared/businessOffline.ts'
import {lastService,meterText} from '../shared/maintenance.ts'
import {searchHistory} from '../shared/propertyWeek.ts'

test('assistant coverage distinguishes a reconnect, a different account and partial access',()=>{
 const summary={owner:'member',access:{grok:{sessions:2,property_read:0,property_suggest:0,business_read:1,business_suggest:2}}}
 assert.match(permissionLines(summary,'other','grok')[0],/unavailable/)
 assert.match(permissionLines(summary,'member','new')[0],/Reconnect/)
 const [property,business]=permissionLines(summary,'member','grok')
 assert.equal(property,'No property access')
 assert.match(business,/read and suggest.*Some sessions only/)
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
