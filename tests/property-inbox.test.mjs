import test from 'node:test'
import assert from 'node:assert/strict'
import {inboxModel} from '../shared/propertyInbox.ts'

const fixture=(permissions=false)=>{
 const calls=[],rows=[]
 const db={
  from(){return {select(){return this},eq(){return this},order(){return this},range(){return {data:rows}}}},
  auth:{oauth:{listGrants(){return {data:[{client:{id:'test',name:'Assistant'}}]}}}},
  rpc(name,params){
   if(name==='assistant_permission_summary'||name==='ai_connector_status')return {data:null}
   calls.push({name,...params})
   if(params.op==='suppliers')return {data:[]}
   if(params.op==='manual')rows.push({id:'1',revision:1,source:'manual',details:params.args.details,status:'pending'})
   if(params.op==='profiles')return {data:[{id:'registered',full_name:'Valley Water'}]}
   if(params.op==='settings'||params.op==='grant')return {data:{mailbox:'example',senders:[],enabled:false,retention:30,grants:{}}}
   if(params.items)for(const i of params.items)Object.assign(rows.find(r=>r.id===i.id),{status:i.action,details:i.details})
   return {data:null}
  }
 }
 const model=inboxModel(db,{permissions,owner:'owner',title:'Test farm',domain:'example.org',newId:()=> 'retry'})
 function actions(){return [...model.view().nav,...model.view().cards.flatMap(c=>c.actions||[])]}
 async function click(label){
  const action=actions().find(a=>a.label===label)
  assert.ok(action,label)
  await action.press()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(model.snapshot().error,'')
 }
 const input=(name,value)=>model.view().cards.flatMap(c=>c.fields||[]).find(f=>f.label===name).set(value)
 return {click,input,calls,rows,actions,model}
}
test('owner reviews a private provider, selects a registered match, and approves corrected details',async()=>{
 const {click,input,calls,rows,actions}=fixture()
 await click('My Suppliers')
 await click('＋ Add supplier')
 input('Provider or business name','Valley Water')
 input('Phone','123')
 await click('Send to inbox')
 assert.equal(rows[0].status,'pending')
 assert.ok(!actions().some(a=>a.label==='Accept'))
 await click('Review details')
 input('Phone','456')
 await click('Find registered match')
 await click('Valley Water')
 await click('Edit and accept')
 assert.equal(calls.at(-1).name,'review_property')
 assert.equal(calls.at(-1).items[0].registered,'registered')
 assert.equal(rows[0].details.phone,'456')
 assert.equal(rows[0].status,'accepted')
})
test('granting suggestions does not grant reads and mail changes require saving',async()=>{
 const {click,calls,model,input}=fixture()
 await click('Permissions')
 await click('Suggest updates')
 assert.equal(calls.length,1)
 await click('Save permissions')
 assert.deepEqual(calls.at(-1).args,{client:'test',submit:true,read:false})
 assert.equal(model.view().cards.find(c=>c.address).address,'property-example@example.org')
 input('Authorised sending addresses, separated by commas','owner@example.org')
 await click('Email off')
 await click('Replace address on save')
 assert.equal(calls.length,2)
 await click('Save settings')
 assert.deepEqual(calls.at(-1).args,{enabled:true,rotate:true,retention:30,senders:['owner@example.org']})
})

test('permissions shortcut and cancelling a preview never grant access',async()=>{
 const {model,calls,click}=fixture(true)
 await model.load()
 assert.equal(model.snapshot().page,'Permissions')
 await click('Read property records')
 await click('Cancel')
 assert.ok(!calls.some(c=>c.op==='grant'))
})

test('property read and suggestions can be changed together without saving early',async()=>{
 const {click,calls}=fixture()
 await click('Permissions')
 await click('Suggest updates')
 await click('Read property records')
 assert.equal(calls.length,1)
 await click('Save permissions')
 assert.deepEqual(calls.at(-1).args,{client:'test',submit:true,read:true})
})
