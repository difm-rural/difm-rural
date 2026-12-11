import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import {chatEventText,isChatEvent} from '../shared/chatEvents.ts'
const require=createRequire(import.meta.url),ts=require('typescript')
const webRequire=createRequire(new URL('../provider-web/package.json',import.meta.url))
const React=webRequire('react'),jsx=webRequire('react/jsx-runtime'),{renderToStaticMarkup}=webRequire('react-dom/server')
const load=async path=>ts.transpileModule(await readFile(new URL('../provider-web/src/'+path,import.meta.url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText

// Same disabling as the real ActionForm: `disabled` also disables the fieldset
// (and so every field in it), `submitDisabled` only the button.
const ActionForm=({label,children,disabled=false,submitDisabled=false})=>React.createElement('form',null,
 React.createElement('fieldset',{disabled},children),React.createElement('button',{disabled:disabled||submitDisabled},label))
let liveNow=null
const arrivalForm={exports:{}}
vm.runInNewContext(await load('app/activity/arrival-form.tsx'),{exports:arrivalForm.exports,Date,Number,String,require(name){
 if(name==='react')return React
 if(name==='react/jsx-runtime')return jsx
 if(name==='@/lib/use-now')return {useNow:()=>liveNow}
 if(name==='@/components/action-form')return {ActionForm}
 if(name==='./booking-schedule-actions')return {saveBookingSchedule:async()=>({error:''})}
 throw Error(name)
}})
const {ArrivalForm}=arrivalForm.exports
const renderForm=()=>renderToStaticMarkup(React.createElement(ArrivalForm,{bookingId:'b1',requested:'2099-01-05'}))

test('the arrival field stays editable while the time is past or not yet known',()=>{
 // Before hydration the live time is unknown: only the button waits.
 liveNow=null
 let html=renderForm()
 assert.doesNotMatch(html,/<fieldset disabled/)
 assert.match(html,/<button disabled="">Confirm arrival time<\/button>/)
 // A past time (e.g. part-way through typing the date): the provider can still fix it.
 liveNow=new Date(2099,0,6).getTime()
 html=renderForm()
 assert.match(html,/That time has already passed/)
 assert.doesNotMatch(html,/<fieldset disabled/)
 assert.match(html,/<button disabled="">/)
 // A future time with the live clock known: Confirm is available.
 liveNow=new Date(2099,0,1).getTime()
 html=renderForm()
 assert.match(html,/<button>Confirm arrival time<\/button>/)
 assert.match(html,/value="2099-01-05T09:00"/)
})

// BookingSchedule, the booking page's arrival section.
const schedule={exports:{}}
let row=null
vm.runInNewContext(await load('app/activity/booking-schedule.tsx'),{exports:schedule.exports,Date,require(name){
 if(name==='react/jsx-runtime')return jsx
 if(name==='@shared/formatting')return {formatDateTime:()=>'Sat 12 Dec 2026, 9:00 am'}
 if(name==='@/lib/auth')return {requireProvider:async()=>({supabase:{from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:row,error:null})})})})}})}
 if(name==='@/components/action-form')return {ActionForm}
 if(name==='./arrival-form')return {ArrivalForm:()=>React.createElement('div',{id:'arrival-form'})}
 if(name==='./booking-schedule-actions')return {saveBookingSchedule:async()=>({error:''})}
 throw Error(name)
}})
const renderSchedule=async props=>renderToStaticMarkup(await schedule.exports.BookingSchedule({bookingId:'b1',providerId:'pat',status:'confirmed',...props}))

test('the provider of a confirmed booking can set and later change the arrival time',async()=>{
 row=null
 let html=await renderSchedule({userId:'pat'})
 assert.match(html,/Confirm arrival window/)
 assert.match(html,/id="arrival-form"/)
 row={arrival_start_at:'2026-12-11T20:00:00Z'}
 html=await renderSchedule({userId:'pat'})
 assert.match(html,/Update arrival window/)
 assert.match(html,/id="arrival-form"/)
})

test('the requester sees the arrival time once set, and no form',async()=>{
 row=null
 let html=await renderSchedule({userId:'rita'})
 assert.match(html,/Arrival time has not been confirmed/)
 assert.doesNotMatch(html,/arrival-form/)
 row={arrival_start_at:'2026-12-11T20:00:00Z'}
 html=await renderSchedule({userId:'rita'})
 assert.match(html,/Expected arrival: Sat 12 Dec 2026, 9:00 am/)
 assert.doesNotMatch(html,/has not been confirmed/)
})

test('arrival set / changed chat lines read as status lines naming the provider',()=>{
 const set='Arrival time set: around Sat 12 Dec 2026, 9:00 am.'
 assert.ok(isChatEvent(set))
 assert.equal(chatEventText(set,false,'Pat Provider'),'Pat Provider set the arrival time: around Sat 12 Dec 2026, 9:00 am.')
 assert.equal(chatEventText(set,true,'Rita'),'You set the arrival time: around Sat 12 Dec 2026, 9:00 am.')
 assert.equal(chatEventText('Arrival time changed: around Sun 13 Dec 2026, 10:00 am.',false,'Pat Provider'),'Pat Provider changed the arrival time: around Sun 13 Dec 2026, 10:00 am.')
 assert.equal(chatEventText('Arrival time set for sure',false,'Pat'),null)
})
