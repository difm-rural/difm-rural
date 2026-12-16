import test from 'node:test'
import assert from 'node:assert/strict'
import {propertyAction,homeMaintenance,fresh} from '../shared/maintenance.ts'
import {seasonalForMode} from '../shared/homeMode.ts'

const today='2026-12-17'
const tile=(extra={})=>propertyAction({name:'Camden',started:true,draft:false,pending:0,assets:21,suppliers:7,tasks:[],...extra},today)
test('property action distinguishes setup, resume, unavailable and quiet states',async()=>{
 const empty={name:'',started:false,assets:0,suppliers:0}
 assert.equal(tile(empty).title,'Set up my property')
 assert.equal(tile({...empty,draft:true}).title,'Continue property setup')
 assert.equal(tile({draft:true}).setup,true)
 assert.equal(tile().title,'Manage my property')
 assert.equal(tile().text,'Camden · Nothing due this week\n21 assets · 7 suppliers')
 assert.equal(await homeMaintenance({rpc:async()=>({error:'offline'})}),null)
})
test('maintenance and inbox are visible together, snoozed work waits and meter checks are explained',()=>{
 const fire=fresh({name:'Firewood',day:today})
 const later=fresh({name:'Troughs',day:'2026-12-19'})
 assert.match(tile({tasks:[later,fire]}).text,/2 maintenance reminders\nFirewood · due today/)
 assert.match(tile({tasks:[fire],pending:3}).text,/Camden · 3 suggestions to review\nFirewood/)
 assert.match(tile({pending:1}).text,/1 suggestion to review\nOpen Property Inbox/)
 assert.match(tile({tasks:[{...fire,snooze:'2026-12-24'}]}).text,/Nothing due/)
 const tractor=fresh({name:'Tractor',hours:'250',targetHours:'500',checkMonths:'3',readOn:'2026-09-17',day:'2028-12-17'})
 assert.match(tile({tasks:[tractor]}).text,/Tractor · Check meter/)
})
test('seasonal campaigns match both audience and action, including advice without a button',()=>{
 const modes=(primary_action,audience='both')=>['property','work'].filter(mode=>seasonalForMode({primary_action,audience},mode))
 assert.deepEqual(modes('manage_profile'),['work'])
 for(const action of ['post_job','browse_services'])assert.deepEqual(modes(action),['property'])
 assert.deepEqual(modes('none','provider'),['work'])
 assert.deepEqual(modes('none','requester'),['property'])
 assert.deepEqual(modes('none'),['property','work'])
 assert.deepEqual(modes('manage_profile','requester'),[])
})
