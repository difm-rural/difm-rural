import test from 'node:test'
import assert from 'node:assert/strict'
import { pastOffers, historyFilter, workFilters } from '../shared/workHistory.ts'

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

test('work history has five filters and unknown links open All',()=>{
 assert.deepEqual(workFilters.map(f=>f.label),['All','Completed','Withdrawn','Not selected','Cancelled'])
 assert.equal(historyFilter('bad-link').key,'all')
})
