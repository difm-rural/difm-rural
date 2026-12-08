import test from 'node:test'
import assert from 'node:assert/strict'
import {questionAuthorName,questionByline,questionCount} from '../shared/jobQuestions.ts'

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
