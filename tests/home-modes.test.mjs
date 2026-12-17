import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import {HOME_MODES,homeMode,homeModeKey,homeRole} from '../shared/homeMode.ts'
import {MODE_THEMES} from '../shared/modeThemes.js'
import {homeCustomerCount,homeUpcoming,homeWorkFocus,homeWorkSummary} from '../shared/homeSummary.ts'

test('Work filters empty metrics, prioritises actionable items and distinguishes failed reads',()=>{
 const empty={work:0,upcoming:0,offers:0,invitations:0}
 assert.deepEqual(homeWorkSummary(empty),{indicators:[],unavailable:false})
 assert.deepEqual(homeWorkSummary({...empty,upcoming:null}),{indicators:[],unavailable:true})
 const result=homeWorkSummary({work:4,upcoming:2,offers:1,invitations:3})
 assert.deepEqual(result.indicators.map(row=>row.id),['invitations','offers','upcoming','work'])
 assert.deepEqual(result.indicators.slice(1).map(row=>homeWorkFocus(new URL(row.href,'https://example.com').searchParams.get('focus'))),['offers','upcoming','work'])
 assert.equal(homeWorkFocus('history'),null)
 assert.equal(homeUpcoming('scheduled','job','2026-11-18T07:00:00Z',Date.parse('2026-11-18T08:00:00Z')),false)
 assert.equal(homeUpcoming('scheduled','job','2026-11-18T09:00:00Z',Date.parse('2026-11-18T08:00:00Z')),true)
})

test('customer count uses the member-scoped completed relationship view and returns counts only',async()=>{
 const calls=[]
 const db={from(table){calls.push(table);return {select(field,options){calls.push([field,options]);return {
  eq(key,value){calls.push([key,value]);return this},
  neq(key,value){calls.push([key,value]);return Promise.resolve({count:3,error:null})},
 }}}}}
 assert.equal(await homeCustomerCount(db,'viewer'),3)
 assert.deepEqual(calls,['connections',['requester_id',{head:true,count:'exact'}],['provider_id','viewer'],['requester_id','viewer']])
 assert.equal(await homeCustomerCount({},'viewer'),null)
})

test('Home defaults to Property, restores Work and separates transaction directions',()=>{
 assert.equal(homeMode(null),'property')
 assert.equal(homeMode('unknown'),'property')
 assert.equal(homeMode('work'),'work')
 assert.notEqual(homeModeKey('one'),homeModeKey('two'))
 assert.deepEqual(HOME_MODES.map(mode=>homeRole(mode.id)),['requester','provider'])
})

test('web changes both panels immediately and remembers the selected mode for that viewer',()=>{
 const require=createRequire(import.meta.url)
 const ts=require('typescript'),exports={}
 const source=readFileSync(new URL('../provider-web/src/components/home-modes.tsx',import.meta.url),'utf8')
 const script=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText
 // The mode lives in ModeProvider (saving is covered in web-mode-frame.test.mjs).
 let mode='property'
 const chosen=[]
 const node=(type,props)=>({type,props})
 const imports={
  'react/jsx-runtime':{jsx:node,jsxs:node,Fragment:'fragment'},
  react:{},
  '@shared/homeMode':{HOME_MODES,homeMode,homeModeKey},
  '@shared/modeThemes':{MODE_THEMES},
  '@/components/mode-provider':{useMode:()=>({mode,setMode:value=>{chosen.push(value);if(value===mode)return false;mode=value;return true}})},
  'lucide-react':{House:'House',Wrench:'Wrench'},
 }
 runInNewContext(script,{exports,require:name=>imports[name]})
 const render=()=>exports.HomeModes({property:'property panel',work:'work panel'})
 const panels=view=>view.props.children.slice(1).map(panel=>panel.props.hidden)
 assert.deepEqual([...panels(render())],[false,true])
 mode='work'
 const restored=render()
 assert.deepEqual([...panels(restored)],[true,false])
 const buttons=restored.props.children[0].props.children[0].props.children[0].props.children
 // Each tile carries its own mode's palette as CSS variables.
 assert.equal(buttons[0].props.style['--mode-primary'],MODE_THEMES.property.primary)
 assert.equal(buttons[1].props.style['--mode-tint'],MODE_THEMES.work.tint)
 buttons[0].props.onClick()
 assert.deepEqual(chosen,['property'])
 assert.deepEqual([...panels(render())],[false,true])
 assert.equal(buttons[0].props['aria-pressed'],false)
})

test('native Home keeps modes role-independent and the requester relationship route is retained',()=>{
 const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
 const native=read('src/screens/tabs/HomeTabScreen.js')
 // The mode lives in ModeContext (shared with every screen); it saves per member
 // (src/lib/modeSync.js, tested in mode-sync.test.mjs).
 assert.match(read('src/context/ModeContext.js'),/saveLocalMode\(who, stamp, via\)/)
 assert.match(native,/const \{mode,setMode\}=useMode\(\)/)
 assert.match(native,/HOME_MODES\.map/)
 assert.match(native,/navigate\('MyProperty'\)/)
 assert.match(read('src/screens/MyPropertyScreen.js'),/navigate\('PropertyNetwork'\)/)
 assert.match(native,/navigate\('MyBusiness'\)/)
 assert.match(read('src/screens/MyBusinessScreen.js'),/side:'customers'/)
 assert.match(native,/Useful right now/)
 assert.doesNotMatch(native,/canProvide|My Locals/)
 const network=read('provider-web/src/app/property-network/property-network.tsx')
 assert.match(network,/href="\/my-property"[^\n]+Back to My Property<\/Link>/)
 const mobileNetwork=read('src/screens/PropertyNetworkScreen.js')
 assert.match(mobileNetwork,/label="Back to My Property"[^\n]+navigation\.popTo\('MyProperty'\)/)
 assert.match(mobileNetwork,/label="Back to Property areas"[^\n]+selectArea\(''\)/)
 assert.match(network,/href="\/connections\?view=locals">My People/)
 assert.match(network,/href="\/property-network\/map"/)
})

test('web mode switch shows two clear tiles: icon, label and a one-line description each',()=>{
 const source=readFileSync(new URL('../provider-web/src/components/home-modes.tsx',import.meta.url),'utf8')
 const css=readFileSync(new URL('../provider-web/src/app/globals.css',import.meta.url),'utf8')
 // House = My Property, wrench = My Work, as on the phone.
 assert.match(source,/property:\{Icon:House,hint:'Property care and local help'\}/)
 assert.match(source,/work:\{Icon:Wrench,hint:'Work you do for others'\}/)
 // Each tile in its own mode palette: unselected = tint + ink, selected = primary + onPrimary.
 assert.match(css,/\.home-mode-toggle button \{[^}]*border: 1\.5px solid var\(--mode-tint-border\)[^}]*background: var\(--mode-tint\); color: var\(--mode-ink\)/)
 assert.match(css,/\.home-mode-toggle button\[aria-pressed=true\] \{ color: var\(--mode-on-primary\); background: var\(--mode-primary\)/)
})
