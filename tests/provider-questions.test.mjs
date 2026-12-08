import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {providerQuestionStates,questionNextMove,questionFocus} from '../shared/providerQuestions.ts'
import {sideTag} from '../shared/marketSide.ts'
import {notificationIconKey} from '../shared/notificationIcons.ts'
import {notificationHint} from '../shared/notificationHints.ts'
const source=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')

const q=(id,{answer=null,answeredAt=null,created='2026-12-01T00:00:00Z',job='j'}={})=>({id,job_id:job,answer,answered_at:answeredAt,created_at:created})
const offer=(created,edited=null,status='pending',job='j')=>({job_id:job,status,created_at:created,edited_at:edited})

test('unanswered question → asked (On the go)',()=>{
 assert.deepEqual(providerQuestionStates([q('a')],['j']),[{jobId:'j',state:'asked',questionId:'a',at:'2026-12-01T00:00:00Z'}])
})
test('answered with no offer, or after the offer → answered (Needs attention)',()=>{
 const answered=q('a',{answer:'Yes',answeredAt:'2026-12-03T00:00:00Z'})
 assert.equal(providerQuestionStates([answered],['j'])[0].state,'answered')
 assert.equal(providerQuestionStates([answered],['j'],[offer('2026-12-02T00:00:00Z')])[0].state,'answered')
 // Offer edited before the answer still needs a look.
 assert.equal(providerQuestionStates([answered],['j'],[offer('2026-12-01T00:00:00Z','2026-12-02T00:00:00Z')])[0].state,'answered')
})
test('clears when the offer is made or updated after the answer, or on No change needed',()=>{
 const answered=q('a',{answer:'Yes',answeredAt:'2026-12-03T00:00:00Z'})
 assert.deepEqual(providerQuestionStates([answered],['j'],[offer('2026-12-04T00:00:00Z')]),[])
 assert.deepEqual(providerQuestionStates([answered],['j'],[offer('2026-12-02T00:00:00Z','2026-12-04T00:00:00Z')]),[])
 assert.deepEqual(providerQuestionStates([answered],['j'],[offer('2026-12-02T00:00:00Z')],[{job_id:'j',checked_at:'2026-12-04T00:00:00Z'}]),[])
 // A newer answer after the check comes back.
 const later=q('b',{answer:'Also',answeredAt:'2026-12-05T00:00:00Z'})
 assert.equal(providerQuestionStates([answered,later],['j'],[offer('2026-12-02T00:00:00Z')],[{job_id:'j',checked_at:'2026-12-04T00:00:00Z'}])[0].questionId,'b')
 // Cleared answer, another question still waiting → back to asked.
 assert.equal(providerQuestionStates([answered,q('c',{created:'2026-12-04T00:00:00Z'})],['j'],[offer('2026-12-04T00:00:00Z')])[0].state,'asked')
})
test('closed jobs and rejected offers',()=>{
 assert.deepEqual(providerQuestionStates([q('a')],[]),[],'only open jobs')
 const answered=q('a',{answer:'Yes',answeredAt:'2026-12-03T00:00:00Z'})
 assert.equal(providerQuestionStates([answered],['j'],[offer('2026-12-04T00:00:00Z',null,'rejected')])[0].state,'answered')
})
test('question next moves: answered needs you, asked waits on the requester',()=>{
 const answered=questionNextMove('answered','Sam Brown'),asked=questionNextMove('asked','Sam Brown')
 assert.deepEqual([answered.needsAction,answered.icon,answered.detail],[true,'chatbubble-ellipses-outline','Question answered · make or update your offer'])
 assert.deepEqual([asked.needsAction,asked.icon,asked.detail],[false,'chatbubble-ellipses-outline','Question asked · waiting on Sam'])
 assert.equal(questionNextMove('asked',null).detail,'Question asked · waiting on the requester')
 assert.equal(questionFocus('answered'),'answer');assert.equal(questionFocus('asked'),'question')
})

test('Home data: your questions become one item per job and replace the plain offer row',()=>{
 const lib=source('src/lib/nextMove.js')
 assert.match(lib,/from\('job_questions'\)\.select\('id, job_id, answer, answered_at, created_at'\)\.eq\('asker_id', userId\)/)
 assert.match(lib,/from\('job_answer_checks'\)\.select\('job_id, checked_at, choice'\)\.eq\('provider_id', userId\)/)
 assert.match(lib,/if \(!job \|\| questionJobIdsShown\.has\(job\.id\)\) return/)
 assert.match(lib,/kind: 'offer',\s+otherName: names\[job\.requester_id\] \|\| null/)
})

// Activity (notifications) for the provider's own questions.
test('Activity: "You asked a question" (in-app, already read, never pushed) and "{name} answered your question"',()=>{
 const sql=source('supabase/migrations/20261210090000_provider_question_tracking.sql')
 assert.match(sql,/'question_asked',\s+format\('You asked a question on "%s"'/)
 assert.match(sql,/jsonb_build_object\('job_id', new\.job_id, 'question_id', new\.id\), true\)/)
 assert.match(sql,/format\('%s answered your question on "%s"'/)
 assert.match(sql,/create table if not exists public\.job_answer_checks/)
 assert.match(sql,/new\.checked_at := now\(\)/)
 assert.match(source('supabase/functions/send-push/index.ts'),/IN_APP_ONLY = new Set\(\['payment_received', 'question_asked'\]\)/)
 assert.equal(sideTag('job',{type:'question_asked'}),'QUESTION')
 assert.equal(notificationIconKey('question_asked'),'question')
 assert.equal(notificationHint('question_asked'),'View question')
})

const native=source('src/lib/notifications.js')
// Mode switching (src/lib/modeSwitch.js) is covered in tests/mode-aware-tabs.test.mjs; a no-op here.
const openSource='const ensureMode=()=>false,modeForRole=role=>role;'+native.slice(native.indexOf('export async function openNotificationTarget'),native.indexOf('export function notificationTimeAgo')).replace('export async function','async function')
test('Activity: your question / its answer open the job at that question',async()=>{
 for(const [type,focus] of [['question_asked','question'],['question_answered','answer']]){
  const navigations=[];const query={select(){return query},eq(){return query},maybeSingle:async()=>({data:{id:'j',requester_id:'other'}}),update(){return query},then:fn=>Promise.resolve({}).then(fn)}
  const open=new Function('JOB_PUBLIC_COLUMNS','BOOKING_COLUMNS','supabase','requestBadgeRefresh','Alert',openSource+';return openNotificationTarget')('*','*',{from:()=>query},()=>{},{alert(){}})
  assert.equal(await open({navigate:(...args)=>navigations.push(args)},'viewer',{id:'n',type,metadata:{job_id:'j',question_id:'q1'}}),true)
  assert.deepEqual(navigations[0],['JobDetail',{job:{id:'j',requester_id:'other'},focusQuestions:true,focus,questionId:'q1'}])
 }
})

test('either choice after the answer clears it; a later answer brings back no_change, never a pass',()=>{
 const answered=q('a',{answer:'Yes',answeredAt:'2026-12-03T00:00:00Z'})
 for(const choice of ['no_change','not_offering'])
  assert.deepEqual(providerQuestionStates([answered],['j'],[],[{job_id:'j',choice,checked_at:'2026-12-04T00:00:00Z'}]),[],choice)
 const later=q('b',{answer:'Also',answeredAt:'2026-12-05T00:00:00Z'})
 assert.equal(providerQuestionStates([answered,later],['j'],[],[{job_id:'j',choice:'no_change',checked_at:'2026-12-04T00:00:00Z'}])[0].state,'answered')
 // "Not interested" drops the job: no answered nudge and no waiting item either.
 assert.deepEqual(providerQuestionStates([answered,later],['j'],[],[{job_id:'j',choice:'not_offering',checked_at:'2026-12-04T00:00:00Z'}]),[])
 assert.deepEqual(providerQuestionStates([q('c')],['j'],[],[{job_id:'j',choice:'not_offering',checked_at:'2026-12-01T00:00:00Z'}]),[])
})
test('migration: choice column with the same own-row rules; open-job cancellation notifies offers and askers',()=>{
 const sql=source('supabase/migrations/20261210090000_provider_question_tracking.sql')
 assert.match(sql,/choice\s+text not null default 'no_change' check \(choice in \('no_change', 'not_offering'\)\)/)
 assert.match(sql,/for update to authenticated using \(provider_id = auth\.uid\(\)\) with check \(\s+provider_id = auth\.uid\(\)\s+and exists \(select 1 from public\.job_questions q/)
 assert.match(sql,/for each row when \(old\.status = 'open' and new\.status = 'cancelled'\)/)
 assert.match(sql,/select provider_id from bids where job_id = new\.id and status = 'pending'\s+union\s+select asker_id from job_questions/)
})
