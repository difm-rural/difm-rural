import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {canAddFollowUp,canAskNewQuestion,followUpContext,questionCount,questionThreads,threadAwaitingAnswer} from '../shared/jobQuestions.ts'

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')
const q=(id,extra={})=>({id,asker_id:'me',question:'Q '+id,answer:null,...extra})

test('threads: follow-ups nest under their question, one level, in order',()=>{
 const rows=[q('a',{answer:'yes'}),q('b',{asker_id:'other'}),q('a1',{parent_id:'a',answer:'ok'}),q('a2',{parent_id:'a'}),q('x',{parent_id:'gone'})]
 const threads=questionThreads(rows)
 assert.deepEqual(threads.map(t=>[t.question.id,t.followUps.map(f=>f.id)]),[['a',['a1','a2']],['b',[]],['x',[]]])
 assert.equal(questionCount(rows),2,'only top-level posts count (an orphan follow-up stays a follow-up)')
})

test('a follow-up puts the thread back to awaiting an answer; follow-up only once all answered',()=>{
 const answered={question:q('a',{answer:'yes'}),followUps:[]}
 assert.equal(threadAwaitingAnswer(answered),false)
 assert.equal(canAddFollowUp(answered,'me',true),true)
 const waiting={...answered,followUps:[q('a1',{parent_id:'a'})]}
 assert.equal(threadAwaitingAnswer(waiting),true)
 assert.equal(canAddFollowUp(waiting,'me',true),false)
 // A removed follow-up doesn't hold the thread open.
 assert.equal(threadAwaitingAnswer({...answered,followUps:[q('a1',{parent_id:'a',removed_at:'x'})]}),false)
 assert.equal(canAddFollowUp(answered,'other',true),false,'only the asker')
 assert.equal(canAddFollowUp(answered,'me',false),false,'only while the job is open')
 assert.equal(canAddFollowUp({question:q('a',{answer:'y',removed_at:'x'}),followUps:[]},'me',true),false)
 assert.equal(canAddFollowUp({question:q('a'),followUps:[]},'me',true),false,'unanswered: edit instead')
})

test('"Ask a question" until you have a live question of your own; then follow-ups',()=>{
 assert.equal(canAskNewQuestion([q('b',{asker_id:'other'})],'me'),true)
 assert.equal(canAskNewQuestion([q('a')],'me'),false)
 assert.equal(canAskNewQuestion([q('a',{removed_at:'x'})],'me'),true)
 assert.equal(canAskNewQuestion([],null),false)
 assert.equal(followUpContext(q('a1',{parent_id:'a'}),[q('a')]),'Q a')
 assert.equal(followUpContext(q('a'),[q('a')]),null)
 assert.equal(followUpContext(q('a1',{parent_id:'a'}),[q('a',{removed_at:'x'})]),null)
})

test('migration: parent_id, one level, same job, only the asker, fixed after insert, in the public view',()=>{
 const sql=read('supabase/migrations/20261216090000_question_follow_ups.sql')
 assert.match(sql,/add column if not exists parent_id uuid references public\.job_questions\(id\) on delete cascade/)
 assert.match(sql,/v_parent\.job_id is distinct from new\.job_id/)
 assert.match(sql,/v_parent\.parent_id is not null/)
 assert.match(sql,/v_parent\.removed_at is not null/)
 assert.match(sql,/v_parent\.asker_id is distinct from new\.asker_id/)
 assert.match(sql,/create trigger job_questions_follow_up_rules before insert on public\.job_questions/)
 assert.match(sql,/or new\.parent_id  is distinct from old\.parent_id/)
 assert.match(sql,/q\.removed_at,\s+q\.parent_id\s+from public\.job_questions q/)
})

test('web: threads, a follow-up form under your own question with the contact warning, and parent_id on insert',()=>{
 const page=read('provider-web/src/app/jobs/[id]/page.tsx'),actions=read('provider-web/src/app/work-actions.ts')
 assert.match(page,/questionThreads\(questions\)(\.filter\([^\n]*?\))?\.map\(thread=>/)
 assert.match(page,/thread\.followUps\.map\(followUp=>renderQuestion\(followUp,true\)\)/)
 assert.match(page,/canAddFollowUp\(thread,user\.id,job\.status==='open'\)&&<details className="activity-action question-follow-up-form"><summary>\{FOLLOW_UP_LABEL\}<\/summary><ActionForm action=\{jobQuestion\} label="Post follow-up" pendingLabel="Posting follow-up…" closeOnSuccess contactWarning=\{\{context:'question',jobId:id\}\}>/)
 assert.match(page,/<input type="hidden" name="parent_id" value=\{thread\.question\.id\}\/>/)
 assert.match(page,/\{askNew&&<ActionForm action=\{jobQuestion\} label="Post question"/)
 assert.match(actions,/insert\(\{job_id:id,asker_id:user\.id,question:content,\.\.\.\(parentId\?\{parent_id:parentId\}:\{\}\)\}\)/)
 const app=read('src/screens/JobDetailScreen.js')
 assert.match(app,/confirmContactDetails\(text, \{ context: 'question', jobId: job\.id \}\)/)
})

test('web keeps the inline public form and private chat without a duplicate Ask publicly shortcut',()=>{
 const page=read('provider-web/src/app/jobs/[id]/page.tsx')
 assert.doesNotMatch(page,/Ask publicly/)
 assert.ok(page.includes('id="questions"'))
 assert.ok(page.includes('label="Post question"'))
 assert.ok(page.includes('Message privately · Ask the requester for quote details'))
 assert.ok(page.includes('<ShareJob '))
})
