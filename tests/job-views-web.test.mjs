// The website job page counts a provider view, with the app's rules: not the
// owner, not invite-only jobs, open jobs only; the database dedupes per viewer.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {recordJobView,shouldRecordJobView} from '../shared/jobViews.ts'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const job={id:'j1',requester_id:'owner',status:'open',visibility:'public'}
const client=(result={data:true,error:null})=>{const calls=[];return {calls,rpc:async(name,args)=>{calls.push([name,args]);if(result instanceof Error)throw result;return result}}}

test('a non-owner provider opening an open public job records a view',async()=>{
 const c=client()
 assert.equal(await recordJobView(c,job,'provider'),true)
 assert.deepEqual(c.calls,[['record_job_provider_view',{p_job_id:'j1'}]])
 assert.equal(shouldRecordJobView({...job,visibility:null},'provider'),true,'no visibility = public, as in the database')
})

test('the owner and invite-only jobs are not recorded; nor closed jobs or signed-out viewers',async()=>{
 for(const [label,j,viewer] of [['owner',job,'owner'],['invite-only',{...job,visibility:'invite_only'},'provider'],['accepted',{...job,status:'accepted'},'provider'],['signed out',job,null],['no job',null,'provider']]){
  const c=client()
  assert.equal(await recordJobView(c,j,viewer),false,label)
  assert.equal(c.calls.length,0,label)
 }
})

test('a failed call never breaks the page',async()=>{
 assert.equal(await recordJobView(client({data:null,error:{message:'down'}}),job,'provider'),false)
 assert.equal(await recordJobView(client(new Error('offline')),job,'provider'),false)
})

test('the website job page records the view, like the app job screen',()=>{
 const page=read('provider-web/src/app/jobs/[id]/page.tsx')
 assert.match(page,/import \{ recordJobView \} from '@shared\/jobViews'/)
 assert.match(page,/const viewRecorded=recordJobView\(supabase,job,user\.id\)/)
 // Awaited before the page renders (with the mark-read write, since the save-latency fix).
 assert.match(page,/\r?\n await Promise\.all\(\[viewRecorded,markedRead\]\)\r?\n/)  // LF or CRLF (Windows checkouts use CRLF)
 assert.match(read('src/screens/JobDetailScreen.js'),/recordJobProviderView\(currentJob\.id\)/)
 // Same database call (and so the same dedupe) on both.
 assert.match(read('src/lib/listingPerformance.js'),/rpc\('record_job_provider_view'/)
})
