import test from 'node:test'
import assert from 'node:assert/strict'
import {businessInbox,inboxCards} from '../shared/businessInbox.ts'
import {runGatedTool} from '../shared/aiConnector.ts'

const proposal={id:'p',client_id:'client',created:'2027-01-01',status:'Pending',target:'Mowing',details:{kind:'Invoice draft',work:'job',amount:'180'}}
function fixture(){
 const calls=[]
 const diary={customers:[],work:[{id:'job',agreed_amount:150}]}
 let refresh=0
 const page={owner:'owner',grants:{},pending:1,items:[proposal]}
 const db={auth:{oauth:{listGrants:async()=>({data:[{client:{id:'client',name:'Assistant',uri:'https://example.org'}}]})}},
  rpc:async(name,body)=>{
   assert.equal(name,body.args.details||body.args.history?'review_business_suggestion':'business_request')
   assert.equal(body.args.owner,'owner')
   calls.push(body)
   return {data:page}
  }}
 const m=businessInbox(db,'owner',async()=>refresh++)
 const cards=()=>inboxCards(m,diary)
 const action=label=>cards().flatMap(c=>c.actions).find(a=>a.label===label)
 return {m,calls,action,cards,page,db,refresh:()=>refresh}
}
test('permissions default off and require confirmation independently',async()=>{
 const f=fixture()
 await f.m.load('Permissions')
 f.action('Suggest updates · Off').run()
 assert.equal(f.calls.length,1)
 f.action('Cancel').run()
 assert.equal(f.calls.length,1)
 f.action('Read summaries · Off').run()
 await f.action('Save permissions').run()
 const args=f.calls[1].args
 assert.equal(args.read,true)
 assert.equal(args.suggest,false)
 assert.deepEqual(args.previous,{read:false,suggest:false})
 assert.equal(args.client,'client')
})
test('provider reviews proposed and agreed amounts before a single approval',async()=>{
 const f=fixture()
 await f.m.load()
 assert.equal(f.action('Approve draft'),undefined)
 f.action('Review').run()
 const text=f.cards().flatMap(c=>c.lines).join(' ')
 assert.match(text,/150/)
 assert.match(text,/180/)
 assert.match(text,/No GST/)
 const submit=f.action('Approve draft')
 await Promise.all([submit.run(),submit.run()])
 assert.deepEqual(f.calls.map(c=>c.op),['list','approve'])
 assert.equal(f.calls[1].args.id,'p')
 assert.equal(f.refresh(),1)
 await f.m.load('History')
 f.action('View details').run()
 assert.equal(f.action('Approve draft'),undefined)
})
test('stale suggestions stay pending for rejection and owner changes never render rows',async()=>{
 const f=fixture()
 await f.m.load()
 f.action('Review').run()
 f.db.rpc=async()=>({error:{code:'P1102'}})
 await f.action('Approve draft').run()
 assert.match(f.m.snapshot().error,/changed/)
 assert.ok(f.action('Reject'))
 assert.equal(f.refresh(),0)
 f.db.rpc=async()=>({data:{...f.page,owner:'someone else'}})
 await f.m.load()
 assert.equal(f.m.snapshot().page,undefined)
 assert.equal(f.action('Review'),undefined)
})
test('paused connector cannot read or suggest business records and audit errors hide private details',async()=>{
 for(const tool of ['read_my_business','propose_business_updates']){
  let called=false
  const result=await runGatedTool({rpc:async()=>({data:{allowed:false,reason:'denied_paused'}})},tool,async()=>{called=true})
  assert.equal(result.ok,false)
  assert.equal(called,false)
 }
 const failure=await runGatedTool({rpc:async()=>({data:{allowed:true,call_id:4}})},'propose_business_updates',async()=>{throw Error('secret')})
 assert.match(failure.message,/Business Inbox/)
 assert.doesNotMatch(failure.message,/secret/)
})

test('reviewing an edit keeps the assistant proposal and target intact until explicit approval',async()=>{
 const f=fixture()
 await f.m.load()
 f.action('Review').run()
 f.action('Edit suggestion').run()
 assert.deepEqual(f.cards().find(c=>c.fields).fields.map(field=>field.key),['amount'])
 f.m.change('work','other')
 f.m.change('amount','155')
 assert.equal(f.action('Approve draft'),undefined)
 f.action('Review edits').run()
 assert.equal(f.calls.length,1)
 assert.ok(f.cards().some(c=>c.lines.includes('NZD · 180 → 155')))
 await f.action('Approve draft').run()
 assert.deepEqual(f.calls[1].args.details,{kind:'Invoice draft',work:'job',amount:'155'})
 assert.equal(proposal.details.amount,'180')
})
test('both private permissions can be reviewed together before saving',async()=>{
 const f=fixture()
 await f.m.load('Permissions')
 f.action('Read summaries · Off').run()
 f.action('Suggest updates · Off').run()
 assert.equal(f.calls.length,1)
 await f.action('Save permissions').run()
 assert.ok(f.calls[1].args.read&&f.calls[1].args.suggest)
})
