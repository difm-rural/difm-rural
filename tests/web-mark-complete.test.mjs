import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import * as formatting from '../shared/formatting.js'
const require=createRequire(import.meta.url),ts=require('typescript')
const webRequire=createRequire(new URL('../provider-web/package.json',import.meta.url))
const React=webRequire('react'),jsx=webRequire('react/jsx-runtime'),{renderToStaticMarkup}=webRequire('react-dom/server')
const source=await readFile(new URL('../provider-web/src/components/work/manage-actions.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const module={exports:{}}
// The real lib/work.ts (no imports), for arrivalStillAhead.
const work={exports:{}}
vm.runInNewContext(ts.transpileModule(await readFile(new URL('../provider-web/src/lib/work.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:work.exports,Date})
// The form wrapper renders its children and its submit label, like ActionForm.
const ActionForm=({label,children})=>React.createElement('form',null,children,React.createElement('button',null,label))
const fields={}
const fieldSource=await readFile(new URL('../provider-web/src/components/work/final-total.tsx',import.meta.url),'utf8')
vm.runInNewContext(ts.transpileModule(fieldSource,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText,{exports:fields,require:webRequire})
vm.runInNewContext(code,{exports:module.exports,require(name){
 if(name==='./final-total')return fields
 if(name==='react/jsx-runtime')return jsx
 if(name==='@shared/formatting')return formatting
 if(name==='@/components/action-form')return {ActionForm}
 if(name==='@/app/activity/actions')return {manageArrangement:async()=>({error:''})}
 if(name==='@/lib/activity-policy')return {}
 if(name==='@/lib/work')return work.exports
 if(name==='./work-date-field')return {WorkDateField:({initial,earlyNote})=>React.createElement('input',{type:'date',name:'work_date',required:true,defaultValue:initial,'data-early':earlyNote||undefined})}
 throw Error(name)
}})
const render=props=>renderToStaticMarkup(React.createElement(module.exports.ManageActions,{id:'work-1',otherFirst:'Sam',...props}))
const requiredTicks=html=>(html.match(/<input type="checkbox" required=""/g)||[]).length

test('completion is offered without payment fields, regardless of acknowledgement',()=>{
 for (const paymentSortedAt of [null, '2026-11-12T00:00:00Z']) {
  const html=render({kind:'job',actions:['complete'],paymentSortedAt})
  assert.equal(requiredTicks(html),0)
  assert.match(html,/Marking complete closes this job and invites Sam to leave a review/)
  assert.doesNotMatch(html,/name="(?:payment[^"]*|bid_id)"/i)
  assert.match(html,/<button>Mark complete<\/button>/)
 }
})

test('marking a booking complete needs no required tick either',()=>{
 const html=render({kind:'booking',actions:['complete']})
 assert.match(html,/name="completion_note"/)
 assert.match(html,/name="final_total"/)
 assert.doesNotMatch(html,/name="agreed_total"/)
 assert.match(html,/Payment is separate/)
 assert.equal(requiredTicks(html),0)
 assert.match(html,/Marking complete closes this booking and invites Sam to leave a review/)
 assert.doesNotMatch(html,/name="payment_sorted"/)
})

test('a booking asks for the work date, prefilled, and the date field carries the early warning',()=>{
 let html=render({kind:'booking',actions:['complete'],workDate:'2026-12-12'})
 assert.match(html,/<input type="date"[^>]*name="work_date"[^>]*value="2026-12-12"/)
 html=render({kind:'booking',actions:['complete'],workDate:'2099-01-02',arrivalStart:'2099-01-02T20:00:00Z'})
 assert.match(html,/data-early="Heads up: this was booked for/)
 // One warning only: the server-side early block steps aside for bookings with a date.
 assert.equal(requiredTicks(html),0)
 // Jobs are unchanged: no date, the early tick stays.
 html=render({kind:'job',actions:['complete'],arrivalStart:'2099-01-02T20:00:00Z'})
 assert.doesNotMatch(html,/work_date/)
 assert.equal(requiredTicks(html),1)
})

test('cancel, withdraw, cancellation and close-arrangement actions keep their required tick',()=>{
 for(const [kind,intent] of [['job','cancel'],['booking','withdraw'],['booking','request_cancel'],['booking','confirm_cancel'],['booking','close_grazing'],['booking','relist_grazing']]){
  assert.equal(requiredTicks(render({kind,actions:[intent]})),1,intent)
 }
})

test('every new completion amount replaces the agreement checkbox and binds the submitted amount',()=>{
 for(const booking of [true,false]){
  let amount=''
  const api={}
  vm.runInNewContext(ts.transpileModule(fieldSource,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText,
    {exports:api,require:name=>name==='react'?{useState:()=>[amount,value=>{amount=value}]}:webRequire(name)})
  const fields=()=>api.FinalTotal({booking}).props.children
  const edit=value=>fields()[0].props.children[1].props.onChange({currentTarget:{value}})
  edit('150')
  const previous=fields()[1].props.children[0]
  edit('185')
  const next=fields()[1].props.children[0]
  assert.notEqual(previous.key,next.key)
  assert.equal(next.props.value,'185')
  assert.equal(next.props.required,true)
  assert.match(renderToStaticMarkup(fields()[1]),/185.00/)
  edit('')
  assert.ok(!fields()[1])
 }
})
