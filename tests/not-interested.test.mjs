import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {NOT_INTERESTED,PASSED_CHOICE,canPassOnJob,hasPassed} from '../shared/notInterested.ts'

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')

test('"Not interested": only on someone else\'s open job you have no offer on; an offer wins over a pass',()=>{
 assert.equal(canPassOnJob({own:false,hasOffer:false,status:'open'}),true)
 assert.equal(canPassOnJob({own:true,hasOffer:false,status:'open'}),false)
 assert.equal(canPassOnJob({own:false,hasOffer:true,status:'open'}),false)
 for(const status of ['accepted','in_progress','completed','cancelled'])assert.equal(canPassOnJob({own:false,hasOffer:false,status}),false,status)
 assert.equal(PASSED_CHOICE,'not_offering')
 assert.equal(hasPassed('not_offering',false),true)
 assert.equal(hasPassed('not_offering',true),false)
 assert.equal(hasPassed('no_change',false),false)
 assert.equal(hasPassed(null,false),false)
 assert.match(NOT_INTERESTED.confirmBody,/isn't told/)
})

test('migration: pass without a question, no_change still needs one, Undo deletes your own row',()=>{
 const sql=read('supabase/migrations/20261215090000_provider_not_interested.sql')
 const insert=sql.match(/create policy job_answer_checks_own_insert[\s\S]*?\);/)[0]
 assert.match(insert,/provider_id = auth\.uid\(\)/)
 assert.match(insert,/choice = 'not_offering'\s+and exists \(select 1 from public\.jobs j where j\.id = job_answer_checks\.job_id and j\.requester_id <> auth\.uid\(\)\)/)
 assert.match(insert,/or exists \(select 1 from public\.job_questions q where q\.job_id = job_answer_checks\.job_id and q\.asker_id = auth\.uid\(\)\)/)
 const update=sql.match(/create policy job_answer_checks_own_update[\s\S]*?\);/)[0]
 assert.match(update,/using \(provider_id = auth\.uid\(\)\)/)
 assert.match(update,/choice = 'not_offering'/)
 assert.match(sql,/create policy job_answer_checks_own_delete on public\.job_answer_checks\s+for delete to authenticated using \(provider_id = auth\.uid\(\)\)/)
 assert.match(sql,/grant select, insert, update, delete on public\.job_answer_checks to authenticated/)
 // Private: no notification, and select stays "own rows only" (unchanged).
 assert.doesNotMatch(sql,/notifications|job_answer_checks_own_select/)
})

test('web: Not interested sits beside the offer form; passed shows Undo instead of the form',()=>{
 const page=read('provider-web/src/app/jobs/[id]/page.tsx'),actions=read('provider-web/src/app/work-actions.ts')
 assert.match(page,/canPassOnJob\(\{own,hasOffer:!!myOffer,status:job\.status\}\)&&\(passed/)
 assert.match(page,/<ActionForm action=\{undoPassOnJob\} label=\{NOT_INTERESTED\.undo\}/)
 assert.match(page,/<summary>\{NOT_INTERESTED\.action\}<\/summary><ActionForm action=\{passOnJob\} label=\{NOT_INTERESTED\.confirm\}/)
 assert.match(page,/from\('job_answer_checks'\)\.select\('choice'\)\.eq\('provider_id',user\.id\)\.eq\('job_id',id\)/)
 assert.match(actions,/upsert\(\{provider_id:user\.id,job_id:id,choice:PASSED_CHOICE\},\{onConflict:'provider_id,job_id'\}\)/)
 assert.match(actions,/from\('job_answer_checks'\)\.delete\(\)\.eq\('provider_id',user\.id\)\.eq\('job_id',id\)\.eq\('choice',PASSED_CHOICE\)/)
 const pass=actions.match(/export async function passOnJob[\s\S]*?\n\}/)[0]
 assert.doesNotMatch(pass,/notifications|job_questions|messages/)
})

test('fix: the pass checks the job in jobs_public (base jobs is participants-only)',()=>{
 const sql=read('supabase/migrations/20261218090000_not_interested_job_visibility.sql')
 for(const name of ['job_answer_checks_own_insert','job_answer_checks_own_update']){
  const start=sql.indexOf('create policy '+name),policy=sql.slice(start,sql.indexOf(');',start)+2)
  assert.ok(start>=0,name)
  assert.match(policy,/choice = 'not_offering'\s+and exists \(select 1 from public\.jobs_public j where j\.id = job_answer_checks\.job_id and j\.requester_id <> auth\.uid\(\)\)/,name)
  assert.doesNotMatch(policy,/from public\.jobs j/,name)
  assert.match(policy,/or exists \(select 1 from public\.job_questions q where q\.job_id = job_answer_checks\.job_id and q\.asker_id = auth\.uid\(\)\)/,name)
 }
})
