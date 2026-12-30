import test from 'node:test'
import assert from 'node:assert/strict'
import {homeAttentionSummary} from '../shared/homeSummary.ts'
import {paymentAcknowledgementAvailable} from '../shared/paymentAcknowledgement.ts'

test('an empty Home mode points at the other mode instead of claiming nothing needs action',()=>{
 assert.equal(homeAttentionSummary([],0,3,{label:'My Work',count:1}).text,'1 item needs you in My Work.')
 assert.equal(homeAttentionSummary([],0,0,{label:'My Property',count:2}).text,'2 items need you in My Property.')
 assert.equal(homeAttentionSummary([],0,0,{label:'My Work',count:0}).text,"No jobs or bookings need a reply.")
 assert.equal(homeAttentionSummary([{needsAction:true}],0,0,{label:'My Work',count:4}).text,'1 item needs your attention.')
})

test('Home names unread chat messages instead of saying nothing needs action',()=>{
 assert.equal(homeAttentionSummary([],0,3,null,1).text,'1 unread message in Notifications.')
 assert.equal(homeAttentionSummary([],0,3,{label:'My Property',count:2},2).text,'2 items need you in My Property. 2 unread messages in Notifications.')
 assert.equal(homeAttentionSummary([{needsAction:true}],0,3,null,1).text,'1 item needs your attention. 1 unread message in Notifications.')
 assert.equal(homeAttentionSummary([],0,3,null,0).text,'No jobs or bookings need a reply. 3 unread updates in Notifications.')
})

test('payment received: only the provider, only after completion (undo stays for a mis-tap)',()=>{
 assert.equal(paymentAcknowledgementAvailable('completed','accepted',true,'2026-11-26T07:17:37Z'),true)
 assert.equal(paymentAcknowledgementAvailable('completed','accepted',false,null),false)
 assert.equal(paymentAcknowledgementAvailable('accepted','accepted',true,null),false)
})

test("offer dates use NZ's today, not the server's UTC date",async()=>{
 const {nzToday}=await import('../shared/postingDates.ts')
 // 9am NZDT on 27 Nov is still 26 Nov in UTC; the earliest allowed day must be the 27th.
 assert.equal(nzToday(new Date('2026-11-26T20:00:00Z')),'2026-11-27')
})

test('Mark complete waits until the provider has confirmed the job (app and web)',async()=>{
 const {workActions}=await import('../provider-web/src/lib/activity-policy.ts')
 const job={id:'j',kind:'job',status:'accepted',requesterId:'r',providerId:'p',title:'',location:null,notes:null}
 assert.deepEqual(workActions({...job,confirmed:false},'p'),['withdraw_job'])
 assert.deepEqual(workActions({...job,confirmed:true},'p'),['complete','withdraw_job'])
 assert.deepEqual(workActions({...job,confirmed:false},'r'),['cancel'])
 const {readFileSync}=await import('node:fs')
 assert.match(readFileSync(new URL('../provider-web/src/app/jobs/[id]/page.tsx',import.meta.url),'utf8'),/confirmed:!!workSchedule\?\.arrival_start_at/)
 assert.match(readFileSync(new URL('../src/screens/JobDetailScreen.js',import.meta.url),'utf8'),/!isCompleted && !isCancelled && jobConfirmed\) \? \(\s*<Button\s*icon="checkmark"\s*title="Mark as completed"/)
})

test('the accepted provider can withdraw: the job pauses and previous offers stay inactive',async()=>{
 const {readFileSync}=await import('node:fs')
 const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
 const sql=read('supabase/migrations/20261208090000_provider_withdraw_and_photo_lookup.sql')
 assert.match(sql,/offer\.provider_id is distinct from auth\.uid\(\) then raise exception 'Only the accepted provider can withdraw\.'/)
 assert.match(sql,/if reason is null then raise exception/)
 const withdrawal=read('supabase/migrations/20270129090000_paused_jobs.sql').split('function public.withdraw_from_accepted_job')[1].split('create function public.paused_job')[0]
 assert.match(withdrawal,/delete from public\.bids where id=offer\.id;\s*delete from public\.work_schedules where job_id=job\.id;\s*update public\.jobs set status='paused',accepted_at=null/)
 assert.doesNotMatch(withdrawal,/update public\.bids|job_reopened/)
 // The offer-status exception is only for rejected → pending on the job being reopened.
 assert.match(sql,/new\.status='pending' and old\.status='rejected'\s*and current_setting\('rc\.reopening_job', true\) = new\.job_id::text/)
 assert.match(sql,/grant execute on function public\.withdraw_from_accepted_job\(uuid, text\) to authenticated/)
 assert.match(sql,/jobs_with_primary_photo[\s\S]*job_media_visible\(m\.job_id, auth\.uid\(\)\)/)
 assert.match(read('provider-web/src/app/activity/actions.ts'),/rpc\('withdraw_from_accepted_job',\{p_job_id:id,p_reason:/)
 assert.match(read('src/screens/JobDetailScreen.js'),/rpc\('withdraw_from_accepted_job', \{\s*p_job_id: job\.id/)
 assert.match(read('src/components/CancelModal.js'),/job_withdraw: \[/)
 for(const f of ['provider-web/src/app/jobs/page.tsx','provider-web/src/app/jobs/saved/page.tsx'])assert.match(read(f),/jobId:photoJobs\.has\(j\.id\)\?j\.id:undefined/,f)
 const {notificationIconKey}=await import('../shared/notificationIcons.ts')
 assert.equal(notificationIconKey('job_reopened'),'alert')
})
