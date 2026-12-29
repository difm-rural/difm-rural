import * as pages from '../shared/activityPages.ts'
// fetchActiveNextMoves (src/lib/nextMove.js) against an in-memory database:
// a provider's question / offer rows exist only while the job is open.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import * as nextMove from '../shared/nextMove.ts'
import * as selectColumns from '../shared/selectColumns.ts'
import * as providerQuestions from '../shared/providerQuestions.ts'
import * as lifecycle from '../src/lib/lifecycle.js'
const require=createRequire(import.meta.url)

const code=require('@babel/core').transformSync(readFileSync(new URL('../src/lib/nextMove.js',import.meta.url),'utf8'),
 {configFile:false,babelrc:false,plugins:['@babel/plugin-transform-modules-commonjs']}).code

function load(db){
 const supabase={from(table){
  const filters=[]
  const rows=()=>(db[table]||[]).filter(row=>filters.every(([op,key,value])=>key.includes('.')||(op==='eq'?row[key]===value:op==='in'?value.includes(row[key]):op==='is'?row[key]===value:true)))
  const query=new Proxy({},{get:(_,key)=>key==='then'?(resolve,reject)=>Promise.resolve({data:rows(),error:null}).then(resolve,reject)
   :(...args)=>{if(['eq','in','is'].includes(key))filters.push([key,...args]);return query}})
  return query
 }}
 const mods={'../../shared/activityPages':pages,'./supabase':{supabase},'./lifecycle':lifecycle,'../../shared/nextMove':nextMove,'../../shared/selectColumns':selectColumns,
  '../../shared/providerQuestions':providerQuestions,'../../shared/reviewPrompts':{loadReviewPrompts:async()=>[]},
  '../../shared/recommendationCounts':{uninvitedRecommendationCounts:async()=>new Map()}}
 const exports={}
 new Function('exports','require',code)(exports,name=>{if(name in mods)return mods[name];throw Error('Missing '+name)})
 return exports.fetchActiveNextMoves('p',true,{strict:true})
}
const job=(id,status)=>({id,status,title:'Job '+id,requester_id:'req',created_at:'2026-12-01T00:00:00Z'})
const base=status=>({
 jobs:[],bookings:[],work_schedules:[],profiles_public:[{id:'req',full_name:'Sam Brown'}],
 jobs_public:[job('asked',status),job('answered',status),job('offer',status)],
 job_questions:[{id:'q1',job_id:'asked',asker_id:'p',answer:null,created_at:'2026-12-02T00:00:00Z'},
  {id:'q2',job_id:'answered',asker_id:'p',answer:'Yes',answered_at:'2026-12-03T00:00:00Z',created_at:'2026-12-02T00:00:00Z'}],
 bids:[{id:'b1',job_id:'offer',provider_id:'p',status:'pending',created_at:'2026-12-02T00:00:00Z'}],
 job_answer_checks:[],
})
const rows=items=>items.map(item=>[item.entityId,item.kind,item.nextMove.detail])

test('open job: question asked, answered and offer sent rows',async()=>{
 assert.deepEqual(rows(await load(base('open'))).sort(),[
  ['answered','question','Question answered · make or update your offer'],
  ['asked','question','Question asked · waiting on Sam'],
  ['offer','offer','Your offer is being considered'],
 ])
})
test('not_offering (or no_change) after the answer clears the answered row',async()=>{
 for(const choice of ['not_offering','no_change']){
  const db=base('open');db.job_answer_checks=[{provider_id:'p',job_id:'answered',choice,checked_at:'2026-12-04T00:00:00Z'}]
  assert.ok(!rows(await load(db)).some(([id])=>id==='answered'),choice)
 }
})
test('accepted elsewhere, cancelled or completed: no rows stay for that job',async()=>{
 for(const status of ['accepted','cancelled','completed']){
  const db=base(status)
  // Accepted elsewhere: the database rejects the other pending offers.
  if(status==='accepted')db.bids=db.bids.map(b=>({...b,status:'rejected'}))
  assert.deepEqual(await load(db),[],status)
 }
})
