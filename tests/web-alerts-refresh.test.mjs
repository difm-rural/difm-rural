import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import {backupPageRefresh, LONG_HIDDEN_MS} from '../provider-web/src/lib/alert-refresh.ts'
const require=createRequire(import.meta.url),ts=require('typescript')
import {unreadThreads} from '../shared/unreadThreads.ts'
const source=await readFile(new URL('../provider-web/src/components/web-alerts.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const alertRefresh=await import('../provider-web/src/lib/alert-refresh.ts')
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve))}
// Mounts the hook with a fake client, then fires one 15s backup tick.
// realtime: what the channel reports (true = subscribed). countsMove: the
// unread count differs at the tick from the first load.
async function poll({refreshPage=true,realtime=false,countsMove=false}={}){
 let interval,timeout,cleanup,refreshes=0,reads=0,counts,unread=2
 const channel={on(){return channel},subscribe(){return channel}}
 const client={auth:{getSession:async()=>({data:{session:{user:{id:'test-user'}}},error:null})},from(){reads++;const q={select(){return q},eq(){return q},range(){return q},order(){return q},then(resolve){return Promise.resolve({count:unread,error:null}).then(resolve)}};return q},channel:()=>channel,removeChannel:async()=>{}}
 const module={exports:{}}
 vm.runInNewContext(code,{exports:module.exports,require(name){if(name==='@shared/unreadThreads')return {unreadThreads};if(name==='react')return {useEffect:fn=>cleanup=fn(),useState:()=>[null,value=>counts=value]};if(name==='next/navigation')return {useRouter:()=>({refresh:()=>refreshes++}),usePathname:()=>'/jobs'};if(name==='@/lib/supabase/client')return {createClient:()=>client,refreshRealtimeAuth:async()=>{}};if(name==='@/lib/alert-refresh')return alertRefresh;if(name==='@/lib/realtime')return {isLiveThreadRow:()=>false,liveChannel:(c,name,bind,opts)=>{bind(c.channel(name)).subscribe();opts?.onStatus?.(realtime);return ()=>{}}};throw Error(name)},document:{visibilityState:'visible',addEventListener(){},removeEventListener(){}},window:{addEventListener(){},removeEventListener(){}},Date,crypto:{randomUUID:()=> 'local-test'},setInterval:fn=>{interval=fn;return 1},clearInterval(){},setTimeout:fn=>{timeout=fn;return 1},clearTimeout(){}})
 module.exports.useWebAlerts(true,refreshPage)
 await settle();const before=reads
 if(countsMove)unread=3
 interval();timeout();await settle()
 const result={refreshes,reads,before,counts};cleanup();return result
}
test('wizard polling updates badges without refreshing the page or interrupting edits',async()=>{
 const result=await poll({refreshPage:false,countsMove:true})
 assert.equal(result.refreshes,0);assert.ok(result.reads>result.before);assert.ok(result.counts)
})
test('realtime up: the 15s backup re-counts badges and never refreshes the page',async()=>{
 for(const countsMove of [false,true]){
  const result=await poll({realtime:true,countsMove})
  assert.equal(result.refreshes,0,'no router.refresh from the interval (counts moved: '+countsMove+')')
  assert.ok(result.reads>result.before,'badge counts were re-read')
  assert.equal(result.counts.notifications,countsMove?3:2)
 }
})
test('realtime down: the backup refreshes the page only when unread counts changed',async()=>{
 assert.equal((await poll({countsMove:false})).refreshes,0)
 assert.equal((await poll({countsMove:true})).refreshes,1)
})
test('backup rule: focus refreshes on moved counts or a long hidden tab; interval needs realtime down',()=>{
 const rule=(source,realtimeLive,countsChanged,hiddenMs)=>backupPageRefresh({source,realtimeLive,countsChanged,hiddenMs})
 assert.equal(rule('interval',true,true),false)
 assert.equal(rule('interval',false,false),false)
 assert.equal(rule('interval',false,true),true)
 assert.equal(rule('interval',false,false,LONG_HIDDEN_MS*10),false,'the interval ignores hidden time')
 for(const live of [true,false]){
  assert.equal(rule('focus',live,false,0),false)
  assert.equal(rule('focus',live,false,LONG_HIDDEN_MS),false,'60s exactly is not "more than 60s"')
  assert.equal(rule('focus',live,false,LONG_HIDDEN_MS+1),true)
  assert.equal(rule('focus',live,true,0),true)
 }
})
test('a change during a count in flight is counted again, not dropped',()=>{
 // Regression (Grokbot test 9): the bell stayed one or two ahead until the next page load.
 assert.match(source,/if\(busy\)\{again=true;return\}/)
 assert.match(source,/if\(again&&alive\)\{again=false;return refreshCounts\(\)\}/)
})
