// Edit or remove your own question on a job (mobile + web console).
// Server-side rules (author only, answered → no edit, removed → no text,
// author or answer, admin-only history, 5-minute window) are checked against
// the dev database by tests/db/question_edit_remove_check.sql; here we check
// the shared display rules and that every surface is wired to them.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {EDITED_LABEL,REMOVED_QUESTION_TEXT,REMOVE_QUESTION_CONFIRM,isEditedQuestion,isRemovedQuestion,liveQuestions,questionAuthorActions,questionTextError} from '../shared/jobQuestions.ts'
const source=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8').replace(/\r\n/g,'\n')
const sql=source('supabase/migrations/20261213090000_question_edit_remove.sql')

const mine={id:'q1',asker_id:'me',question:'Gate code?',answer:null,edited_at:null,removed_at:null}

test('author sees Edit and Remove on an unanswered question; Edit goes once answered',()=>{
 assert.deepEqual(questionAuthorActions(mine,'me'),{edit:true,remove:true})
 assert.deepEqual(questionAuthorActions({...mine,answer:'1234'},'me'),{edit:false,remove:true})
})
test('another person, a guest, or a removed question: no actions',()=>{
 assert.deepEqual(questionAuthorActions(mine,'someone'),{edit:false,remove:false})
 assert.deepEqual(questionAuthorActions(mine,null),{edit:false,remove:false})
 assert.deepEqual(questionAuthorActions({...mine,removed_at:'2026-12-07T00:00:00Z'},'me'),{edit:false,remove:false})
})
test('"edited" shows only when the database set edited_at (after the 5-minute window)',()=>{
 assert.equal(isEditedQuestion(mine),false)
 assert.equal(isEditedQuestion({...mine,edited_at:'2026-12-07T00:10:00Z'}),true)
 assert.equal(isEditedQuestion({...mine,edited_at:'2026-12-07T00:10:00Z',removed_at:'2026-12-07T01:00:00Z'}),false)
 assert.equal(EDITED_LABEL,'edited')
 // The window lives in the database, so every surface agrees.
 assert.match(sql,/edited_at = case when now\(\) > v_row\.created_at \+ interval '5 minutes' then now\(\) else edited_at end/)
})
test('removed questions: placeholder text, left out of counts',()=>{
 const removed={id:'q2',removed_at:'2026-12-07T00:00:00Z',question:null,asker_id:null,answer:null}
 assert.equal(isRemovedQuestion(removed),true)
 assert.deepEqual(liveQuestions([mine,removed]).map(q=>q.id),['q1'])
 assert.equal(REMOVED_QUESTION_TEXT,'A question was removed')
 assert.equal(`${REMOVE_QUESTION_CONFIRM.title} ${REMOVE_QUESTION_CONFIRM.body}`,"Remove your question? This can't be undone.")
 assert.equal(REMOVE_QUESTION_CONFIRM.remove,'Remove')
})
test('edit uses the same validation as asking',()=>{
 assert.equal(questionTextError('  '),'Write a question of up to 2,000 characters.')
 assert.equal(questionTextError('x'.repeat(2001)),'Write a question of up to 2,000 characters.')
 assert.equal(questionTextError(' Fine? '),'')
})

test('database: author-only RPCs, edit only unanswered, soft delete, admin-only history, no notifications',()=>{
 assert.match(sql,/add column if not exists edited_at\s+timestamptz/)
 assert.match(sql,/add column if not exists removed_at timestamptz/)
 assert.match(sql,/create table if not exists public\.question_edits \(/)
 assert.match(sql,/for select to authenticated using \(public\.current_user_is_admin\(\)\)/)
 assert.match(sql,/v_row\.asker_id is distinct from auth\.uid\(\)/)
 assert.match(sql,/if v_row\.answer is not null then\s+raise exception 'This question has been answered/)
 assert.match(sql,/update public\.job_questions set removed_at = now\(\)/)
 assert.doesNotMatch(sql,/delete from public\.job_questions/i)
 assert.doesNotMatch(sql,/insert into (public\.)?notifications/i)
 // Removed rows leave the base table (so every count drops) and the view masks them.
 assert.match(sql,/create policy "Anyone can view questions that aren't removed" on public\.job_questions\s+for select using \(removed_at is null\)/)
 for(const column of ['asker_id','question','answer','answered_by','answered_at','edited_at'])
  assert.match(sql,new RegExp(`case when q\\.removed_at is null then q\\.${column}\\s+end as ${column}`))
})

test('mobile: job page reads the public view and offers Edit / Remove on your own question',()=>{
 const screen=source('src/screens/JobDetailScreen.js')
 assert.match(screen,/from\('job_questions_public'\)/)
 assert.match(screen,/supabase\.rpc\('edit_job_question', \{ p_question_id: questionId, p_question: editQuestionText\.trim\(\) \}\)/)
 assert.match(screen,/supabase\.rpc\('remove_job_question', \{ p_question_id: questionId \}\)/)
 assert.match(screen,/confirmContactDetails\(editQuestionText, \{ context: 'question', jobId: job\.id \}\)/)
 assert.match(screen,/Alert\.alert\(REMOVE_QUESTION_CONFIRM\.title, REMOVE_QUESTION_CONFIRM\.body/)
 assert.match(screen,/<Text style=\{styles\.questionRemovedText\}>\{REMOVED_QUESTION_TEXT\}<\/Text>/)
 assert.match(screen,/questionByline\(questionAuthorName\(q\.asker_id, currentUser\?\.id, q\.askerName\), nzDate\(new Date\(q\.created_at\)\), isEditedQuestion\(q\)\)/)
 assert.match(screen,/>Remove<\/Text>/)
 assert.match(screen,/title="Save"/)
})
test('mobile: Manage job shows the poster "edited" and the placeholder, and counts only live questions',()=>{
 const screen=source('src/screens/ManageTaskScreen.js')
 assert.match(screen,/from\('job_questions_public'\)/)
 assert.match(screen,/const unansweredQuestions = liveQuestions\(questions\)\.filter/)
 assert.match(screen,/isRemovedQuestion\(question\) \? \(/)
 assert.match(screen,/isEditedQuestion\(question\) \? ` · \$\{EDITED_LABEL\}` : ''/)
})
test('web console: same rules on /jobs/[id]',()=>{
 const page=source('provider-web/src/app/jobs/[id]/page.tsx')
 const own=source('provider-web/src/app/jobs/[id]/own-question.tsx')
 const actions=source('provider-web/src/app/work-actions.ts')
 assert.match(page,/from\('job_questions_public'\)\.select\('id,asker_id,question,answer,created_at,edited_at,removed_at,parent_id'\)/)
 assert.match(page,/const questionCount=countQuestions\(questions\)/)
 assert.match(page,/unansweredQuestionCount:own\?liveQuestions\(questions\)\.filter/)
 assert.match(page,/isRemovedQuestion\(q\)\?\(closedQa\?null:<p className=\{followUp\?'muted question-follow-up':'muted'\}[^>]*><em>\{REMOVED_QUESTION_TEXT\}<\/em><\/p>/)
 assert.match(page,/questionByline\(questionAuthorName\(q\.asker_id,user\.id,names\.get\(q\.asker_id\)\),nzDate\(q\.created_at\),isEditedQuestion\(q\)\)/)
 assert.doesNotMatch(page,/You asked|' asks'/)
 assert.match(own,/contactWarning=\{\{ context: 'question', jobId \}\}/)
 assert.match(own,/defaultValue=\{question\}/)
 assert.match(own,/REMOVE_QUESTION_CONFIRM\.title/)
 assert.match(own,/>Cancel<\/button>/)
 assert.match(actions,/supabase\.rpc\('edit_job_question',\{p_question_id:questionId,p_question:content\}\)/)
 assert.match(actions,/supabase\.rpc\('remove_job_question',\{p_question_id:questionId\}\)/)
})
