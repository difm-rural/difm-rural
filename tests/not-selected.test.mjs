import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {withdrawalSummary,NOT_SELECTED,isNotSelectedView,removedQuestionsLine,showLiveRefresh} from '../shared/notSelected.ts'

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')

test('not selected: your declined offer on a job that went ahead; cancelled and open keep their views',()=>{
 for(const jobStatus of ['accepted','in_progress','awaiting_completion','completed'])
  assert.equal(isNotSelectedView({own:false,offerStatus:'rejected',jobStatus}),true,jobStatus)
 assert.equal(isNotSelectedView({own:false,offerStatus:'rejected',jobStatus:'open'}),false)
 assert.equal(isNotSelectedView({own:false,offerStatus:'rejected',jobStatus:'cancelled'}),false)
 assert.equal(isNotSelectedView({own:false,offerStatus:'pending',jobStatus:'accepted'}),false)
 assert.equal(isNotSelectedView({own:false,offerStatus:null,jobStatus:'accepted'}),false)
 assert.equal(isNotSelectedView({own:true,offerStatus:'rejected',jobStatus:'accepted'}),false)
 assert.equal(NOT_SELECTED.eyebrow,'Not selected')
 assert.equal(NOT_SELECTED.title+' '+NOT_SELECTED.body,"This job went to another provider. Your offer wasn't selected.")
})

test('live refresh only while open or for someone with a role; removed questions fold into one line',()=>{
 assert.equal(showLiveRefresh({jobStatus:'open',hasRole:false}),true)
 assert.equal(showLiveRefresh({jobStatus:'accepted',hasRole:false}),false)
 assert.equal(showLiveRefresh({jobStatus:'accepted',hasRole:true}),true)
 assert.equal(removedQuestionsLine(0),null)
 assert.equal(removedQuestionsLine(3),'3 removed')
})

test('web: banner, eyebrow, your offer outside "Earlier questions", removed collapsed, no LiveRefresh without a role',()=>{
 const page=read('provider-web/src/app/jobs/[id]/page.tsx')
 assert.match(page,/const notSelected=isNotSelectedView\(\{own,offerStatus:myOffer\?\.status,jobStatus:job\.status\}\)/)
 assert.match(page,/\{notSelected&&<section className="work-not-selected-banner" role="status"><div><h2>\{NOT_SELECTED\.title\}<\/h2><p>\{NOT_SELECTED\.body\}<\/p><\/div><\/section>\}/)
 assert.match(page,/<p className="eyebrow">\{notSelected\?NOT_SELECTED\.eyebrow:/)
 assert.match(page,/notSelected\?<>\{offersSection\}<details className="card work-earlier"><summary>Earlier questions<\/summary>\{qaSection\}\{invitedSection\}<\/details><\/>/)
 assert.match(page,/\{showLiveRefresh\(\{jobStatus:job\.status,hasRole:own\|\|!!manageRole\}\)&&<LiveRefresh\/>\}/)
 assert.match(page,/const removedLine=closedQa\?removedQuestionsLine\(\(questions\|\|\[\]\)\.filter\(isRemovedQuestion\)\.length\):null/)
 assert.match(page,/isRemovedQuestion\(q\)\?\(closedQa\?null:/)
 // The banner never names who got it.
 const banner=page.match(/work-not-selected-banner[^\n]*/)[0]
 assert.doesNotMatch(banner,/names\.get|acceptedProvider/)
})

test('app: Manage job folds removed questions on a closed job',()=>{
 const manage=read('src/screens/ManageTaskScreen.js')
 assert.match(manage,/const removedSettledCount = job\.status !== 'open' \? settledQuestions\.filter\(isRemovedQuestion\)\.length : 0/)
 assert.match(manage,/removedQuestionsLine\(removedSettledCount\)/)
})

test('a withdrawal belongs to the provider, while later offers and job outcomes take precedence',()=>{
 assert.equal(withdrawalSummary(null,'open'),null)
 assert.equal(withdrawalSummary('Busy','accepted',true),null)
 for(const state of ['accepted','in_progress','awaiting_completion'])
  assert.equal(withdrawalSummary('Busy',state).message,'The requester accepted another offer.')
 assert.match(withdrawalSummary('Busy','completed').message,/completed/)
 assert.match(withdrawalSummary('Busy','cancelled').message,/cancelled/)
 assert.match(withdrawalSummary('Busy',null).message,/unavailable/)
})
