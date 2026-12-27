import test from 'node:test'
import assert from 'node:assert/strict'
import {maintenanceModel} from '../shared/maintenance.ts'
import {setupLabel,setupView,addEquipment} from '../shared/propertySetup.ts'

function fixture(empty=false){
 let stored=null
 const calls=[]
 const db={
  from(table){
   return {select(){return this},eq(){return this},order(){return this},
    range(){return {data:empty?[]:({
     property_network_areas:[{area:'water',active:true}],
     property_assets:[{id:'a',name:'Tractor',area:'machinery',model:'Blue'}]
    })[table]||[]}},
    maybeSingle(){return {data:table==='property_setup'?stored:!empty&&table==='private_property_maps'?
     {profile:{features:[{id:'tank',kind:'tank',name:'Hill tank'}]}}:null}}
   }
  },
  rpc(name,p){
   assert.equal(name,'save_property_setup')
   calls.push(p)
   if(p.p_revision!==(stored?.revision||0))return {error:{code:'P0002'}}
   stored=JSON.parse(JSON.stringify({revision:p.p_revision+1,draft:p.p_finish?null:p.p_draft,
    preferences:p.p_finish?p.p_draft.ai:stored?.preferences}))
   return {error:null}
  }
 }
 return {calls,db,open:async()=>{
  const m=maintenanceModel(db,'member',()=> 'id')
  await m.load()
  const {context,assets}=m.snapshot()
  const label=setupLabel(context,assets)
  m.openSetup()
  const draft=()=>m.snapshot().setup
  const view=()=>setupView(draft(),context,assets,[])
  return {m,assets,draft,view,label}
 }}
}

test('recheck preserves saved areas, map items and assets, resumes across devices and commits only additions',async()=>{
 const f=fixture()
 const {m,view,assets,label,draft}=await f.open()
 assert.equal(label,'Recheck My Property')
 assert.deepEqual(assets.map(a=>a.label),['Tractor','Hill tank'])
 assert.equal(view().areas[0].active,true)
 m.changeSetup(view().areas.find(a=>a.id==='land').next)
 await m.advanceSetup('next')
 assert.ok(!view().examples.includes('Tractor'))
 assert.match(addEquipment(draft(),assets,' tractor '),/Already/)
 m.changeSetup({...draft(),input:'Red mower'})
 await m.advanceSetup('exit')
 assert.ok(f.calls.every(c=>!c.p_finish))
 const second=await f.open()
 assert.equal(second.label,'Continue setup')
 assert.equal(second.draft().step,1)
 assert.equal(second.draft().input,'Red mower')
 await second.m.advanceSetup('next')
 assert.deepEqual(second.draft().equipment,['Red mower'])
 assert.deepEqual(second.view().updates,[])
 second.m.changeSetup(second.view().toolOptions[0].next)
 assert.equal(second.draft().ai.updates,undefined)
 second.m.changeSetup(second.view().updates[0].next)
 await second.m.advanceSetup('next')
 await second.m.advanceSetup('next')
 const last=f.calls.at(-1)
 assert.equal(last.p_finish,true)
 assert.deepEqual(last.p_draft.areas,{land:true})
 assert.deepEqual(last.p_draft.ai.tools,['Grok Bot'])
 const recheck=await f.open()
 assert.deepEqual(recheck.draft().equipment,[])
 assert.equal(recheck.draft().step,0)
 assert.deepEqual(recheck.draft().ai,last.p_draft.ai)
 recheck.m.changeSetup(recheck.view().toolOptions.at(-1).next)
 assert.equal(recheck.draft().ai.updates,undefined)
})

test('a stale session cannot replace saved progress',async()=>{
 const f=fixture()
 const a=await f.open(),b=await f.open()
 await a.m.advanceSetup('next')
 await b.m.advanceSetup('exit')
 assert.match(b.m.snapshot().error,/another device/)
 assert.equal(b.draft().step,0)
 assert.equal((await f.open()).draft().step,1)
})

test('first setup can skip AI, show machinery and go back without losing changes',async()=>{
 const f=fixture(true)
 const {m,label,draft,view,assets}=await f.open()
 assert.equal(label,'Set up My Property')
 await m.advanceSetup('next')
 m.changeSetup(addEquipment(draft(),assets,'Tractor'))
 m.changeSetup(view().machinery[0].next)
 await m.advanceSetup('back')
 assert.equal(view().machinery[0].active,true)
 await m.advanceSetup('next')
 await m.advanceSetup('next')
 await m.advanceSetup('next')
 assert.ok(view().summary.some(([key,value])=>key==='New machinery'&&value==='Tractor'))
 await m.advanceSetup('next')
 assert.deepEqual(f.calls.at(-1).p_draft.ai,{})
 assert.deepEqual(f.calls.at(-1).p_draft.areas,{machinery:true})
})

test('failed save keeps the current step available for retry',async()=>{
 const f=fixture()
 const {m,view,draft}=await f.open()
 m.changeSetup(view().areas[0].next)
 const rpc=f.db.rpc
 f.db.rpc=()=>{throw Error('Offline')}
 await m.advanceSetup('exit')
 assert.deepEqual(draft().areas,{water:false})
 assert.match(m.snapshot().error,/try again/)
 f.db.rpc=rpc
 await m.advanceSetup('exit')
 assert.equal((await f.open()).view().areas[0].active,false)
})

test('Home setup destination opens a draft at its saved step',async()=>{
 const f=fixture(true)
 const first=await f.open()
 await first.m.advanceSetup('next')
 await first.m.advanceSetup('exit')
 const m=maintenanceModel(f.db,'member',()=> 'id')
 await m.load({openSetup:true})
 assert.equal(m.snapshot().setup.step,1)
})
