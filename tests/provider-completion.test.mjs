import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { bookingNextMove } from '../shared/nextMove.ts'
const read = async path => await readFile(new URL(path, import.meta.url), 'utf8')
const moduleFromSource = source => import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
globalThis.completionLifecycle = await moduleFromSource(await read('../src/lib/lifecycle.js'))
globalThis.completionClient = {}
const replacements = source => source
  .replace("import { supabase } from './supabase'", 'const supabase = globalThis.completionClient')
  .replace("import { JOB_STATUS, JOB_ACTIVE_STATUSES } from './lifecycle'", 'const { JOB_STATUS, JOB_ACTIVE_STATUSES } = globalThis.completionLifecycle')
  .replace("import { BOOKING_STATUS, isBookingWithdrawable } from './lifecycle'", 'const { BOOKING_STATUS, isBookingWithdrawable } = globalThis.completionLifecycle')
  .replace("import { saveReview } from './reviews'", 'const saveReview = () => {}')
const { markJobComplete } = await moduleFromSource(replacements(await read('../src/lib/jobActions.js')))
const { completeBooking, cancelBookingByRequester } = await moduleFromSource(replacements(await read('../src/lib/bookingActions.js')))
test('accepted grazing directs both parties to ongoing arrangements rather than completion', () => {
  for (const role of ['provider', 'requester']) {
    for (const status of ['confirmed', 'in_progress']) {
      const next = bookingNextMove({ status, scheduled_date: '2026-11-01', service: { kind: 'grazing' } }, role)
      assert.match(JSON.stringify(next), /Grazing booking confirmed/)
      assert.match(JSON.stringify(next), /Use Chat/)
      assert.match(JSON.stringify(next), /payment/)
      assert.doesNotMatch(JSON.stringify(next), /Complete the service/)
      assert.doesNotMatch(JSON.stringify(next), /close the listing or relist/)
    }
  }
})

function mutationClient(result) {
  const calls = []
  const query = {
    update(value) { calls.push(['update', value]); return query },
    eq(key, value) { calls.push(['eq', key, value]); return query },
    in(key, value) { calls.push(['in', key, value]); return query },
    async select() { return result },
  }
  Object.assign(globalThis.completionClient, { async rpc(name,args) { calls.push([name,args]); return result }, from(table) { calls.push(['from', table]); return query } })
  return calls
}

test('provider job completion writes completed directly from the accepted state', async () => {
  const calls = mutationClient({ data: [{ id: 'job', status: 'completed' }], error: null })
  assert.equal((await markJobComplete('job', {note:'Repaired',final_total:120,agreed:true})).error, null)
  assert.deepEqual(calls, [['finish_job', {p_job:'job',p_note:'Repaired',p_total:120,p_agreed:true}]])
})
test('provider booking completion saves the date, note and agreed total without marking payment', async () => {
  const calls = mutationClient({data:null,error:null})
  const result = completeBooking('booking','2026-12-11',{note:'Repaired',final_total:120,agreed:true})
  assert.equal((await result.catch(error=>({error}))).error,null)
  assert.deepEqual(calls, [['finish_booking', {p_booking:'booking',p_day:'2026-12-11',p_note:'Repaired',p_total:120,p_agreed:true}]])
})
test('racing completion and database rejection do not report false success', async () => {
  mutationClient({ data: null, error: {code:'stale'} })
  assert.equal((await markJobComplete('job')).error.code, 'stale')
  mutationClient({ data: null, error: { message: 'Permission denied' } })
  assert.equal((await completeBooking('booking')).error.message, 'Permission denied')
})


test('withdrawal reuses requester and current-state guards, including quote requests',async()=>{
 for(const status of ['pending','quote_sent','confirmed','in_progress']){
  const calls=mutationClient({data:[{id:'booking'}],error:null})
  const result=await cancelBookingByRequester({id:'booking',status},'requester',{reason:'No longer needed',note:'Please confirm'})
  assert.equal(result.isPending,['pending','quote_sent'].includes(status))
  assert.ok(calls.some(c=>c[0]==='eq'&&c[1]==='requester_id'&&c[2]==='requester'))
  assert.ok(calls.some(c=>c[0]==='eq'&&c[1]==='status'&&c[2]===status))
  assert.equal(calls.find(c=>c[0]==='update')[1].status,result.isPending?'withdrawn':'cancellation_requested')
 }
 mutationClient({data:[],error:null});assert.equal((await cancelBookingByRequester({id:'booking',status:'pending'},'other')).error.code,'stale')
 mutationClient({data:null,error:{message:'Permission denied'}});assert.equal((await cancelBookingByRequester({id:'booking',status:'pending'},'other')).error.message,'Permission denied')
 for(const status of ['completed','withdrawn','cancelled','declined','cancellation_requested'])assert.equal(globalThis.completionLifecycle.isBookingWithdrawable(status),false)
})
