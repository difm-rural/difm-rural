import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {ANSWER_PLACEHOLDER,NEW_ANSWER_LABEL,newAnswerQuestionIds,questionAuthorName,questionByline,questionCount} from '../shared/jobQuestions.ts'

test('question labels are neutral: "<name> · <date>", yours reads "You · <date>"',()=>{
 assert.equal(questionByline(questionAuthorName('me','me','Paul'),'9 Dec'),'You · 9 Dec')
 assert.equal(questionByline(questionAuthorName('a','me','Sam Reid'),'9 Dec'),'Sam Reid · 9 Dec')
 assert.equal(questionByline(questionAuthorName('a','me',null),'9 Dec'),'Community member · 9 Dec')
 assert.equal(questionByline('You','9 Dec',true),'You · 9 Dec · edited')
 // Signed out: never "You".
 assert.equal(questionAuthorName('a',null,'Sam'),'Sam')
})

test('the "N questions" count is top-level posts that were not removed',()=>{
 const rows=[{id:'1'},{id:'2',removed_at:'2026-12-08'},{id:'3',parent_id:'1'},{id:'4'},{id:'5',parent_id:'4',removed_at:'x'}]
 assert.equal(questionCount(rows),2)
 assert.equal(questionCount([]),0)
 assert.equal(questionCount(null),0)
})

test('answers: one placeholder everywhere, and "New answer" only for unread answer notices',()=>{
 assert.equal(ANSWER_PLACEHOLDER,'Answer each point on its own line')
 assert.equal(NEW_ANSWER_LABEL,'New answer')
 assert.deepEqual([...newAnswerQuestionIds([{metadata:{question_id:'q1'}},{metadata:{}},{metadata:null},{metadata:{question_id:'q1'}},{metadata:{question_id:'q2'}}])],['q1','q2'])
 assert.equal(newAnswerQuestionIds(null).size,0)
 const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')
 const page=read('provider-web/src/app/jobs/[id]/page.tsx'),app=read('src/screens/JobDetailScreen.js'),manage=read('src/screens/ManageTaskScreen.js')
 for(const src of [page,app,manage])assert.match(src,/placeholder=\{ANSWER_PLACEHOLDER\}/)
 for(const src of [page,app])assert.doesNotMatch(src,/Answered ✓/)
 // Web reads the unread notices before this visit marks them read.
 // The unread answers are read first; only then are this job's notices marked read.
 assert.match(page,/eq\('type','question_answered'\)\.eq\('metadata->>job_id',id\)\)\.then\(\(\{data\}\)=>newAnswerQuestionIds\(data\)\)/)
 assert.match(page,/const markedRead=newAnswersRead\.then\(\(\)=>markNotificationsReadFor\(/)
 assert.match(page,/className="account-current question-answer"/)
 assert.match(read('provider-web/src/app/globals.css'),/\.account-current\.question-answer \{ border-left: 4px solid var\(--forest\)/)
 assert.match(app,/newAnswerIds\.has\(q\.id\)/)
})
