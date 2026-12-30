import test from 'node:test'
import assert from 'node:assert/strict'
import { pastOffers, historyFilter, workFilters, historyOptions, reviewsDue } from '../shared/workHistory.ts'

const receipt = {job_id:'f', reason:'Tractor repair', withdrawn_at:'2026-12-16T20:00:00Z'}
const jobs = status => new Map([['f',{id:'f',title:'Fence',status}]])
const bid = status => ({status,job_id:'f'})

test('withdrawal survives reopening, reassignment and closure, without another provider’s details',()=>{
 for(const status of ['open','accepted','completed','cancelled']){
  const visible=jobs(status)
  visible.get('f').requester_id='private'
  const [row]=pastOffers([], [receipt], visible)
  assert.equal(row.outcome,'withdrawn')
  assert.equal(row.withdrawnAt,receipt.withdrawn_at)
  assert.equal(row.reason,receipt.reason)
  assert.equal(row.requester_id,undefined)
  if(status==='accepted')assert.match(row.message,/accepted another offer/)
 }
 const [hidden]=pastOffers([], [receipt], new Map())
 assert.equal(hidden.title,'Job')
 assert.match(hidden.message,/unavailable/)
})

test('newer bids override an earlier withdrawal and active work stays out of history',()=>{
 for(const [offer,job] of [['pending','open'],['accepted','accepted']])
  assert.deepEqual(pastOffers([bid(offer)], [receipt], jobs(job)),[])
 for(const [offer,job,outcome] of [
  ['rejected','accepted','not-selected'],['rejected','completed','not-selected'],
  ['accepted','completed','completed'],['pending','cancelled','cancelled'],['accepted','cancelled','cancelled'],
 ]){
  const rows=pastOffers([bid(offer)], [receipt], jobs(job))
  assert.equal(rows.length,1)
  assert.equal(rows[0].outcome,outcome)
  assert.equal(rows[0].reason,undefined)
 }
})

test('work history has six filters and unknown links open All',()=>{
 assert.deepEqual(workFilters.map(f=>f.label),['All','Reviews due','Completed','Withdrawn','Not selected','Cancelled'])
 assert.equal(historyFilter('bad-link').key,'all')
})

test('reviews due are scoped to the viewer, role and work type, and exclude skipped work',async()=>{
 const rows={reviews:[{job_id:'shared',reviewer_id:'me',reviewer_role:'provider'},
  {booking_id:'shared',reviewer_id:'other',reviewer_role:'requester'}],
  review_prompt_dismissals:[{booking_id:'skip',user_id:'me',reviewer_role:'provider'}],
  bids:[{job_id:'shared',status:'accepted'}]}
 const db={from(table){
  let data=rows[table]||[]
  return {select(){return this},eq(k,v){data=data.filter(r=>r[k]===v);return this},
   in(k,ids){data=data.filter(r=>ids.includes(r[k]));return this},order(){return this},
   range(){return {data,error:rows[table]?null:new Error("offline")}}}
 }}
 const completed=id=>({id,status:'completed'})
 const jobs=[completed('shared'),completed('second'),{...completed('withdrawn'),outcome:'withdrawn'}]
 const bookings=[completed('shared'),completed('skip'),{id:'cancelled',status:'cancelled'}]
 assert.deepEqual(await reviewsDue(db,'me','provider',jobs,bookings),new Set(['job:second','booking:shared']))
 assert.deepEqual(await reviewsDue(db,'me','requester',jobs,bookings),new Set(['job:shared','booking:shared','booking:skip']))
 assert.deepEqual(historyOptions(false,3).map(f=>f.label),['All','Reviews due (3)','Completed'])
 assert.equal(historyOptions(true,null)[1].label,'Reviews due')
 rows.reviews=null
 assert.equal(await reviewsDue(db,'me','provider',jobs,bookings),null)
})
