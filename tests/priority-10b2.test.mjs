import test from 'node:test'
import assert from 'node:assert/strict'
import {offeringDraftKey,packOffering,readOffering} from '../shared/offeringDraft.ts'
import {businessInbox,inboxCards} from '../shared/businessInbox.ts'
import {inboxModel} from '../shared/propertyInbox.ts'
import {loadReviewPrompts} from '../shared/reviewPrompts.ts'

test('grazing drafts keep the step and rate for one member for seven days',()=>{
 const draft={id:'11111111-1111-4111-8111-111111111111',kind:'grazing',title:'Winter grazing',locationName:'Kamo',step:4,rate:'35',pricingType:'per_unit',unitLabel:'head/week',maxUnits:'15',pricingVariants:[]}
 const raw=packOffering('a',draft,100)
 assert.notEqual(offeringDraftKey('a'),offeringDraftKey('b'))
 assert.deepEqual(readOffering(raw,'a',draft,101),draft)
 assert.equal(readOffering(raw,'b',draft,101),null)
 assert.equal(readOffering(raw,'a',draft,100+7*86400000),null)
 assert.equal(readOffering('{','a',draft,101),null)
 assert.equal(readOffering(packOffering('a',{...draft,step:6},100),'a',draft,101),null)
})

test('both parties get optional reviews on recent completion regardless of the creation date',async()=>{
 const now=new Date('2027-02-01'),recent='2027-01-31',old='2026-09-01'
 const job={id:'job',title:'Hay',requester_id:'me',created_at:old,completed_at:recent}
 const booking={requester_id:'me',provider_id:'them',created_at:old,completed_at:recent}
 const rows={jobs:[job,{...job,id:'stale',completed_at:old}],bids:[{job_id:'job',provider_id:'them',job:{...job,id:'provided',requester_id:'them'}}],
  bookings:[{...booking,id:'received',provider_id:'me',requester_id:'them'},{...booking,id:'requested'},{...booking,id:'old',completed_at:old}]}
 const db={from(table){
  let data=rows[table]||[]
  const q={select:()=>q,eq:()=>q,in:()=>q,or:()=>q,gte(path,since){
    data=data.filter(row=>Date.parse(path.split('.').reduce((obj,k)=>obj?.[k],row))>=Date.parse(since))
    return q
  },then:resolve=>resolve({data})}
  return q
 }}
 const prompts=await loadReviewPrompts(db,'me',now)
 assert.deepEqual(prompts.map(p=>p.id).sort(),['job','provided','received','requested'])
 assert.ok(prompts.every(p=>!p.next.needsAction&&p.next.badge==='Optional review'))
})

function connections(){
 const ids=['a00000001','b00000002']
 const assistants=ids.map(id=>({client:{id,name:'Helper',uri:'https://'+id+'.example'}}))
 let reads=1
 const writes=[]
 const db={from:()=>({select(){return this},eq(){return this},order(){return this},range(){return {data:[]}}}),auth:{oauth:{listGrants:async()=>({data:assistants})}},rpc:async(name,body)=>{
  if(name==='ai_connector_status')return {data:{available:true}}
  if(name==='assistant_permission_summary')return {data:{owner:'owner',access:{[ids[1]]:{sessions:2,business_read:reads,business_suggest:0,property_read:reads,property_suggest:0}}}}
  if(['grant','access'].includes(body.op)){writes.push(body.args.client);reads=2}
  return {data:{owner:'owner',grants:{},pending:0,items:[],senders:[],retention:30,enabled:false}}
 }}
 return {db,writes}
}
for(const scope of ['business','property'])for(const stale of [true,false]){
 test(scope+' permission link '+(stale?'never substitutes a different client':'selects exact connection and checks effective coverage after save'),async()=>{
  const {db,writes}=connections(),id=stale?'stale00000002':'b00000002'
  const business=scope==='business'
  const m=business?businessInbox(db,'owner',async()=>{},id):inboxModel(db,{owner:'owner',permissions:id,title:'Farm',domain:'',newId:()=> 'id'})
  await m.load(business?'Permissions':undefined)
  const cards=()=>business?inboxCards(m,{}):m.view().cards
  const view=()=>JSON.stringify(cards())
  const press=async label=>{
    const action=cards().flatMap(c=>c.actions||[]).find(a=>a.label.startsWith(label))
    assert.ok(action,label)
    await (business?action.run():action.press())
    await new Promise(resolve=>setImmediate(resolve))
  }
  assert.doesNotMatch(view(),/a00000001/)
  if(stale){
    assert.match(view(),/no longer available/)
    assert.doesNotMatch(view(),/b00000002|Save permissions/)
  }else{
    assert.match(view(),/b00000002.example/)
    assert.match(view(),/1 of 2 sessions/)
    await press(business?'Read summaries':'Read property records')
    assert.match(view(),/2 current sessions/)
    assert.match(view(),/b00000002.example/)
    assert.deepEqual(writes,[])
    await press('Save permissions')
    assert.deepEqual(writes,[id])
    assert.match(view(),/Effective read access · On/)
    assert.match(view(),/Effective suggestions · Off/)
  }
 })
}
