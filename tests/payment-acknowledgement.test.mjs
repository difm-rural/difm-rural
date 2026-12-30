import * as workPayment from '../shared/workPayment.ts'
import * as postingDates from '../shared/postingDates.ts'
import * as dates from '../shared/dates.ts'
import * as formatting from '../shared/formatting.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import * as paymentModule from '../shared/paymentAcknowledgement.ts'
import {paymentAcknowledgement as copy,paymentAcknowledgementActor,paymentAcknowledgementAvailable,paymentReceivedLine} from '../shared/paymentAcknowledgement.ts'
// What the card shows once marked (date and, when known, who).
const SORTED_LINE=paymentReceivedLine('2026-11-17T03:00Z')
const require=createRequire(import.meta.url),ts=require('typescript')
const webRequire=createRequire(new URL('../provider-web/package.json',import.meta.url))
const jsx=webRequire('react/jsx-runtime')
const source=await readFile(new URL('../provider-web/src/app/jobs/[id]/payment-requester.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText

function elements(node){
 if(!node||typeof node!=='object')return []
 if(Array.isArray(node))return node.flatMap(elements)
 return [node,...elements(node.props?.children)]
}
function card({total=120,customerPaidAt,detailsSentAt,sortedAt=null,canUpdate=true,state={error:''},pending=false}={}){
 const module={exports:{}}
 let nextId=0
 vm.runInNewContext(code,{exports:module.exports,require(name){
  if(name==='react/jsx-runtime')return jsx
  if(name==='react')return {useActionState:()=>[state,()=>{},pending],useEffect:()=>{},useId:()=>`id-${++nextId}`,useRef:current=>({current})}
  if(name==='@shared/postingDates')return postingDates
  if(name==='@shared/workPayment')return workPayment
  if(name==='@shared/formatting')return formatting
  if(name==='@shared/paymentAcknowledgement')return paymentModule
  if(name==='../../work-actions')return {markJobPaymentSorted:()=>{}}
  if(name==='@/components/pending-note')return {PendingNote:()=>null}
  throw Error(name)
 }})
 return elements(module.exports.PaymentSorted({total,customerPaidAt,detailsSentAt,bidId:'award',jobId:'job',sortedAt,actor:'provider',methodLabel:'Invoice',canUpdate}))
}
const button=(nodes,label)=>nodes.find(node=>node.type==='button'&&node.props.children===label)
const text=(nodes,tag,val)=>nodes.some(node=>node.type===tag&&node.props.children===val)

test('payment remains visible and shows only authorised primary actions',()=>{
 for(const canUpdate of [true,false]){
  const unsorted=card({canUpdate})
  assert.ok(text(unsorted,'h2','Payment'))
  // The provider (who can mark it) gets the 'mark it here' line; others the neutral one.
  assert.ok(text(unsorted,'p',canUpdate?copy.providerReminder:copy.reminder))
  assert.equal(!!button(unsorted,copy.jobPrompt),canUpdate)
  assert.equal(!!button(unsorted,copy.undo),false)
  const sorted=card({canUpdate,sortedAt:'2026-11-17T03:00Z'})
  assert.ok(text(sorted,'h2','Payment'))
  assert.ok(text(sorted,'strong',SORTED_LINE))
  assert.equal(text(sorted,'p',copy.reminder),false)
  assert.equal(!!button(sorted,copy.undo),canUpdate)
 }
})

test('Undo opens an accessible dialog; cancel does not submit and duplicate submits are blocked',()=>{
 const nodes=card({sortedAt:'2026-11-17T03:00Z'})
 const dialog=nodes.find(n=>n.type==='dialog'&&elements(n.props.children).some(c=>c.props?.children===copy.undoTitle))
 let opened=0,closed=0,blocked=0
 dialog.props.ref.current={showModal(){opened++},close(){closed++}}
 assert.equal(button(nodes,copy.undo).props.type,'button')
 button(nodes,copy.undo).props.onClick()
 assert.equal(opened,1)
 assert.ok(nodes.some(n=>n.props.id===dialog.props['aria-labelledby']&&n.props.children===copy.undoTitle))
 assert.ok(nodes.some(n=>n.props.id===dialog.props['aria-describedby']&&n.props.children===copy.undoDetail))
 const cancel=button(elements(dialog.props.children),'Cancel')
 assert.equal(cancel.props.type,'button')
 cancel.props.onClick()
 const form=dialog.props.children.find(n=>n.type==='form')
 assert.ok(form.props.children.some(n=>n.props.name==='undo'&&n.props.value==='true'))
 const event={preventDefault(){blocked++}}
 assert.equal(closed,1)
 form.props.onSubmit(event)
 form.props.onSubmit(event)
 assert.equal(closed,2)
 assert.equal(blocked,1)
})

test('Mark asks first: "Mark payment received? <Requester> will be notified."',()=>{
 const nodes=elements(card({}))
 const dialogs=nodes.filter(n=>n.type==='dialog')
 const markDialog=dialogs.find(d=>elements(d.props.children).some(n=>n.props?.children===copy.markTitle))
 assert.ok(markDialog)
 let opened=0
 markDialog.props.ref.current={showModal(){opened++},close(){}}
 assert.equal(button(nodes,copy.jobPrompt).props.type,'button')
 button(nodes,copy.jobPrompt).props.onClick()
 assert.equal(opened,1)
 const inside=elements(markDialog.props.children)
 assert.ok(inside.some(n=>n.props?.children===copy.jobCheck+copy.markDetail(null)))
 assert.ok(inside.some(n=>n.type==='button'&&n.props.children==='Cancel'&&n.props.type==='button'))
 assert.ok(inside.some(n=>n.type==='button'&&n.props.children===copy.markConfirm&&n.props.type==='submit'))
})

test('both failures preserve the existing status and feedback is accessible',()=>{
 for(const sortedAt of [null,'2026-11-17T03:00Z']){
  const failed=card({sortedAt,state:{error:copy.error}})
  assert.equal(text(failed,'strong',SORTED_LINE),!!sortedAt)
  assert.ok(failed.some(n=>n.props.role==='alert'&&n.props.children===copy.error))
  const pending=card({sortedAt,pending:true})
  assert.ok(button(pending,'Saving…').props.disabled)
  const message=sortedAt?copy.sorted:copy.removed
  const updated=card({sortedAt,state:{error:'',success:message}})
  assert.equal(updated.filter(n=>n.props.role==='status').length,1)
  assert.ok(sortedAt?text(updated,'strong',SORTED_LINE):text(updated,'p',message))
 }
})

test('acknowledgement attribution and eligibility mirror the current participant and RPC rules',()=>{
 assert.equal(paymentAcknowledgementActor('requester','requester','provider'),'requester')
 assert.equal(paymentAcknowledgementActor('provider','requester','provider'),'provider')
 for(const actor of [null,'not-a-party'])assert.equal(paymentAcknowledgementActor(actor,'requester','provider'),null)
 // "Payment received": the provider only, and only once the job is complete.
 assert.ok(paymentAcknowledgementAvailable('completed','accepted',true))
 assert.ok(!paymentAcknowledgementAvailable('completed','accepted',false))
 assert.ok(!paymentAcknowledgementAvailable('completed','pending',true))
 for(const status of ['open','accepted','cancelled','in_progress'])assert.ok(!paymentAcknowledgementAvailable(status,'accepted',true),status)
 // The provider can still undo a mis-tap after marking it.
 assert.ok(paymentAcknowledgementAvailable('completed','accepted',true,'2026-11-26T07:17:37Z'))
})

test('mobile mark and Undo use one RPC, preserve status on errors, and restore the reminder on success',async()=>{
 const source=await readFile(new URL('../src/components/JobPaymentHandoff.js',import.meta.url),'utf8')
 const compiled=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText
 const cells=[],calls=[]
 let cursor=0,confirmation,respond,fail=false
 const react={
  useRef(value){const i=cursor++;return cells[i]??=( {current:value} )},
  useState(value){const i=cursor++;if(!(i in cells))cells[i]=value;return [cells[i],v=>{cells[i]=v}]},
  useEffect(){},
 }
 const module={exports:{}}
 const Button='NativeButton'
 vm.runInNewContext(compiled,{exports:module.exports,require(name){
  if(name==='react/jsx-runtime')return jsx
  if(name==='react')return react
  if(name==='react-native')return {Alert:{alert(...args){confirmation=args}},StyleSheet:{create:x=>x},Text:'NativeText',View:'NativeView'}
  if(name==='../lib/useWorkPrice')return {useWorkPrice:()=>({data:{total:120}})}
  if(name==='../lib/badgeEvents')return {requestBadgeRefresh(){}}
  if(name==='../../shared/workPayment')return workPayment
  if(name==='../../shared/postingDates')return postingDates
  if(name==='../../shared/dates')return dates
  if(name==='../../shared/formatting.js')return formatting
  if(name==='../theme/tokens')return {colors:{}}
  if(name==='../lib/supabase')return {supabase:{rpc(name,args){
   calls.push([name,args.p_bid,args.p_action,args.p_amount,args.p_day])
   if(fail)return Promise.resolve({error:new Error('fixture failure')})
   return new Promise(resolve=>{respond=()=>resolve({error:null})})
  }}}
  if(name==='../../shared/paymentAcknowledgement')return {...paymentModule,agreedPaymentMethodLabels:{}}
  if(name==='./Button')return {default:Button}
  throw Error(name)
 }})
 const render=()=>{cursor=0;return elements(module.exports.default({total:120,bidId:'award',canUpdate:true}))}
 const act=label=>render().find(n=>n.type===Button&&n.props.title===label)
 const has=value=>text(render(),'NativeText',value)
 const marked=()=>render().some(n=>n.type==='NativeText'&&typeof n.props.children==='string'&&n.props.children.startsWith('Payment received · '))

 // Mark asks first; Cancel sends nothing.
 act(copy.jobPrompt).props.onPress()
 assert.equal(confirmation,undefined)
 act('Confirm payment received').props.onPress()
 assert.equal(confirmation[0],copy.markTitle)
 assert.ok(confirmation[1].includes(copy.jobCheck+copy.markDetail(undefined)))
 assert.equal(confirmation[2][0].text,'Cancel')
 assert.equal(confirmation[2][1].text,copy.markConfirm)
 assert.equal(calls.length,0)
 fail=true
 await confirmation[2][1].onPress()
 assert.ok(has(copy.providerReminder)&&has(copy.error))
 fail=false
 act('Confirm payment received').props.onPress()
 const confirmMark=confirmation[2][1].onPress
 const marking=confirmMark()
 await confirmMark()
 assert.deepEqual(calls.slice(1),[['work_price_action','award','receive',120,postingDates.nzToday()]])
 assert.ok(act('Saving…').props.disabled)
 respond()
 await marking
 assert.ok(marked())


 act(copy.undo).props.onPress()
 assert.equal(confirmation[0],copy.undoTitle)
 assert.equal(confirmation[2][0].text,'Cancel')
 assert.equal(calls.length,2)
 fail=true
 await confirmation[2][1].onPress()
 assert.ok(marked()&&has(copy.error))
 fail=false
 act(copy.undo).props.onPress()
 const undoing=confirmation[2][1].onPress()
 assert.deepEqual(calls.at(-1),['work_price_action','award','undo',null,null])
 respond()
 await undoing
 assert.ok(has(copy.providerReminder)&&has(copy.removed)&&!marked())
})

test('web completion ignores a legacy payment checkbox and both participants can review completed work',async()=>{
 const policy=await import('../provider-web/src/lib/activity-policy.ts')
 const module={exports:{}}
 const source=await readFile(new URL('../provider-web/src/app/activity/actions.ts',import.meta.url),'utf8')
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const redirects=[]
 let rejected=false
 const work={id:'job',kind:'job',status:'accepted',requesterId:'requester',providerId:'provider'}
 const writes=[]
 const query={
  update(patch){writes.push(patch);return this},
  eq(){return this},
  async select(){return {data:[{id:'job'}],error:null}},
 }
 vm.runInNewContext(compiled,{exports:module.exports,performance,console,require(name){
  if(name==='next/cache')return {revalidatePath(){}}
  if(name==='next/navigation')return {redirect:path=>redirects.push(path)}
  if(name==='@/lib/auth')return {requireProvider:async()=>({user:{id:'provider'},supabase:{
   from(table){assert.equal(table,'jobs');return query},
   rpc(name,args){assert.equal(name,work.kind==='job'?'finish_job':'finish_booking');writes.push(args);return {error:rejected?'stale':null}},
  }})}
  if(name==='@/lib/activity-data')return {loadActivityWork:async()=>work}
  if(name==='@/lib/activity-policy')return policy
  throw Error(name)
 }})
 const data=new FormData()
 for(const [name,value] of Object.entries({id:'job',kind:'job',intent:'complete',payment_sorted:'on',bid_id:'legacy'}))data.set(name,value)
 assert.equal((await module.exports.manageArrangement({error:''},data)).error,'')
 assert.equal(JSON.stringify(writes),JSON.stringify([{p_job:'job',p_note:'',p_total:null,p_agreed:false}]))
 const completed={...work,status:'completed'}
 for(const userId of ['requester','provider'])assert.deepEqual(policy.workActions(completed,userId),['review'])
 assert.deepEqual(policy.workActions(completed,'outsider'),[])
 Object.assign(work,{id:'booking',kind:'booking',status:'confirmed'})
 for(const [key,value] of Object.entries({id:'booking',kind:'booking',completion_note:'Mowed',final_total:'50.75',work_date:'2026-12-11'}))data.set(key,value)
 assert.match((await module.exports.manageArrangement({error:''},data)).error,/agreed/)
 assert.equal(writes.length,1)
 data.set('agreed_total','50')
 assert.match((await module.exports.manageArrangement({error:''},data)).error,/agreed/)
 assert.equal(writes.length,1)
 data.set('agreed_total','50.75')
 assert.equal((await module.exports.manageArrangement({error:''},data)).error,'')
 assert.deepEqual(redirects,['/bookings/booking?step=completed'])
 rejected=true
 assert.match((await module.exports.manageArrangement({error:''},data)).error,/Could not save/)
 assert.equal(redirects.length,1)
 assert.deepEqual({...writes[1]},{p_booking:'booking',p_day:'2026-12-11',p_note:'Mowed',p_total:50.75,p_agreed:true})
})

test('instructions, sent funds and confirmed receipt are distinct',()=>{
 const sent='2026-11-17T03:00Z'
 const details=card({detailsSentAt:sent,canUpdate:false})
 assert.ok(text(details,'p','Payment details sent · receipt unconfirmed'))
 assert.ok(text(details,'strong','Agreed total · $120'))
 const waiting=card({customerPaidAt:sent,canUpdate:false})
 assert.ok(text(waiting,'p','You marked payment sent'))
 assert.ok(!text(waiting,'p',copy.reminder))
 assert.ok(text(card({customerPaidAt:sent}),'p','Customer marked payment sent'))
 const received=card({customerPaidAt:sent,sortedAt:sent})
 assert.ok(text(received,'strong',SORTED_LINE))
 assert.ok(!text(received,'p','Customer marked payment sent'))
 assert.ok(!button(card({total:0}),copy.jobPrompt))
 assert.ok(text(card({total:null}),'p','Check the final amount together in messages before settling up.'))
})
