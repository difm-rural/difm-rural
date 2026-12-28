import test from 'node:test'
import assert from 'node:assert/strict'
import {nextAction,moveOptions,diagramWork,plusMonths,reminderText,meterText,nzToday,fresh,calendarDays,nextDate,reminderDay,status,validate,maintenanceModel,view,serviceSeed,assetKey,assetWork,propertyAssets,taskAsset} from '../shared/maintenance.ts'

test('same-name tanks, older typed assets and removed map points retain distinct histories',()=>{
 const features=['a','b'].map(id=>({id,name:'Tank',kind:'tank',points:[{latitude:-36,longitude:174}]}))
 const rows=[
  {assetId:'a',asset:'Old tank',completed:true,cost:'0.10'},
  {assetId:'b',asset:'Tank',completed:true,cost:'85'},
  {asset:'Tank',completed:true,cost:'230'},
  {assetId:'a',asset:'Tank',completed:true,cost:'0.20'},
  {assetId:'a',asset:'Tank',completed:false,cost:'50'},
  {asset:'',completed:true,cost:'41'}
 ]
 const assets=propertyAssets(features,rows)
 assert.deepEqual(assets.map(a=>a.key),['map:a','map:b','name:tank'])
 assert.equal(new Set(assets.map(a=>a.label)).size,3)
 assert.deepEqual(assets[0].seed,{assetId:'a',asset:'Tank',area:'water'})
 assert.equal(assetKey({asset:' TANK '}),'name:tank')
 const work=assetWork(rows,'map:a')
 assert.deepEqual(work.history,[rows[3],rows[0]])
 assert.deepEqual(work.active,[rows[4]])
 assert.equal(work.total,'$0.30')
 const renamed=propertyAssets([{...features[0],name:'House tank'}],rows)
 assert.equal(taskAsset(rows[4],renamed),'House tank')
 assert.equal(taskAsset(rows[0],renamed),'Old tank')
 assert.equal(assetWork(rows,'name:tank').total,'$230.00')
 const removed=propertyAssets(features.slice(1),rows).find(a=>a.key==='map:a')
 assert.equal(removed.subtitle,'Removed from map')
 assert.equal(assetWork(rows,removed.key).history.length,2)
 assert.equal(assetWork([],'map:b').total,null)
})

test('map opens a specific asset, prefills work and never copies coordinates into maintenance',async()=>{
 const features=[{id:'pump',kind:'pump',name:'Well',points:[{latitude:-36,longitude:174}]}]
 const calls=[]
 const db={
  from(){return {select(){return this},eq(){return this},order(){return this},range(){return {data:[]}},
   maybeSingle(){return {data:{profile:{features}}}}}},
  async rpc(_,args){calls.push(args);return {error:null}}
 }
 const m=maintenanceModel(db,'owner',()=>String(calls.length))
 await m.load({openAsset:'pump'})
 assert.equal(m.snapshot().panel,'asset')
 const {seed}=m.snapshot().asset
 for(const past of [true,false]){
  m.start(seed,past)
  m.patch({name:'Service pump'})
  await m.save(past?'log':'create')
  assert.equal(m.snapshot().panel,'asset')
  const details=calls.at(-1).p_details
  assert.equal(details.assetId,'pump')
  assert.equal(details.area,'water')
  assert.equal(details.asset,'Well')
  assert.ok(!JSON.stringify(details).includes('latitude'))
 }
 m.start()
 m.chooseAsset('map:pump')
 assert.equal(m.snapshot().draft.assetId,'pump')
 m.chooseAsset('')
 assert.equal(assetKey(m.snapshot().draft),'')
 await m.load({openAsset:'missing'})
 assert.equal(m.snapshot().panel,'assets')
 assert.ok(m.snapshot().error)
})

test('Auckland civil dates survive UTC midnight and daylight saving',()=>{
 assert.equal(nzToday(new Date('2026-12-14T11:00:00Z')),'2026-12-15')
 assert.equal(nzToday(new Date('2026-06-14T11:00:00Z')),'2026-06-14')
 assert.deepEqual(calendarDays('2026-12-15').slice(0,3),['','2026-12-01','2026-12-02'])
 assert.equal(calendarDays('2028-02-12').at(-1),'2028-02-29')
})
test('fixed schedules skip missed cycles and preserve month ends',()=>{
 const task=fresh({day:'2028-01-31',repeat:'monthly',basis:'due'})
 assert.equal(nextDate(task,'2028-02-01'),'2028-02-29')
 assert.equal(nextDate(task,'2028-02-29'),'2028-03-31')
 assert.equal(nextDate({...task,anchor:task.day,day:'2028-02-29'},'2028-02-10'),'2028-03-31')
 assert.equal(nextDate({...task,basis:'done'},'2028-02-10'),'2028-03-10')
 assert.equal(nextDate({...task,timing:'month',basis:'done'},'2028-02-10'),'2028-03-31')
 assert.equal(nextDate({...task,repeat:'weekly'},'2028-02-14'),'2028-02-21')
 assert.equal(nextDate(fresh(),'2028-01-31'),null)
})
test('reminders can be disabled or snoozed independently of overdue status',()=>{
 const task=fresh({day:'2026-12-01'})
 assert.equal(reminderDay(task),'2026-11-24')
 task.snooze='2026-12-08'
 assert.equal(status(task,'2026-12-02'),0)
 assert.equal(reminderDay(task),'2026-12-08')
 task.reminder='off'
 assert.equal(reminderDay(task),'')
})
test('rejects empty titles, impossible or future history and invalid costs',()=>{
 const t=fresh({name:'Tractor',day:'2026-02-20'})
 for(const patch of [{name:' '},{day:'2026-02-29'},{day:'2026-02-23'},{cost:'-1'},{cost:'2.445'}])
  assert.ok(validate({...t,...patch},true,'2026-02-21'))
 assert.equal(validate({...t,cost:'0.00'},true,'2026-02-21'),'')
})
test('network suggestions reuse the service contact without copying phone or email',()=>{
 const s={area:'water',service_key:'tank',name:'Clean tank'}
 const seed=serviceSeed({contactLinks:[{...s,contact_id:'1'}],contacts:[{id:'1',phone:'private',name:'Test'}]},s)
 assert.equal(seed.contact,'1')
 assert.equal(seed.who,'Test')
 assert.ok(!JSON.stringify(seed).includes('private'))
})
test('model retries creates with the same id and only advances after server confirmation',async()=>{
 const calls=[]
 const row={id:'task',revision:2,series_id:'task',completed:false,day:'2026-02-28',details:fresh({name:'Pump',repeat:'year',timing:'month'})}
 const db={
  from(table){
   return {select(){return this},eq(){return this},order(){return this},range(){return {data:table==='property_maintenance'?[row]:[],error:null}}}
  },
  async rpc(name,params){calls.push(params);return {error:calls.length===1?{code:'fail'}:null}}
 }
 const m=maintenanceModel(db,'owner',()=>String(calls.length))
 m.start({name:'Pump',timing:'month',day:'2026-02-03',repeat:'year'})
 await m.save('create')
 assert.ok(m.snapshot().error)
 await m.save('create')
 assert.equal(calls[0].p_id,calls[1].p_id)
 assert.equal(calls[1].p_day,'2026-02-28')
 m.show(view(m.snapshot()).active[0],'complete')
 m.patch({day:'2026-02-15',cost:'38.50'})
 await m.save('complete')
 assert.equal(calls[2].p_next,'2027-02-28')
 assert.equal(calls[2].p_revision,2)
 assert.equal(calls[2].p_details.cost,'38.50')
 assert.equal(m.snapshot().tab,'History')
})
test('equipment needs no map or work, can be renamed, and keeps private notes out of tasks',async()=>{
 const items=[],calls=[]
 const db={
  from(table){return {select(){return this},eq(){return this},order(){return this},range(){return {data:table==='property_assets'?items:[]}},
   maybeSingle(){return {data:null}}}},
  async rpc(name,p){
   calls.push({name,p})
   if(name==='save_property_asset'){
    const item={id:p.p_id,name:p.p_name,area:p.p_area,model:p.p_model,notes:p.p_notes,revision:p.p_revision+1}
    if(p.p_revision)items.splice(items.findIndex(x=>x.id===item.id),1)
    if(!p.p_remove)items.push(item)
   }
   return {error:null}
  }
 }
 let n=0
 const m=maintenanceModel(db,'owner',()=>String(++n))
 await m.load()
 m.assetForm('newAsset')
 m.patchAsset({name:' '})
 await m.saveAsset()
 assert.equal(calls.length,0)
 for(const model of ['A','B']){
  m.assetForm('newAsset')
  m.patchAsset({name:'Tractor',model,notes:'Private serial'})
  await m.saveAsset()
 }
 assert.equal(m.snapshot().assets.length,2)
 assert.equal(m.snapshot().rows.length,0)
 assert.equal(m.snapshot().asset.label,'Tractor (2)')
 const key=m.snapshot().asset.key
 m.assetForm('editAsset')
 m.patchAsset({name:'Orchard tractor'})
 await m.saveAsset()
 assert.equal(m.snapshot().asset.key,key)
 assert.equal(m.snapshot().asset.label,'Orchard tractor')
 m.start(m.snapshot().asset.seed)
 assert.equal(m.snapshot().draft.area,'machinery')
 m.patch({name:'Change oil'})
 await m.save('create')
 assert.equal(assetKey(calls.at(-1).p.p_details),key)
 assert.ok(!JSON.stringify(calls.at(-1)).includes('Private serial'))
 m.start()
 m.chooseAsset(key)
 m.chooseAsset('')
 assert.equal(assetKey(m.snapshot().draft),'')
})

test('meter checks repeat independently of the service estimate and stop deferring when due',()=>{
 const t=fresh({name:'Tractor service',hours:'250',targetHours:'500',checkMonths:'3',readOn:'2026-11-30',day:'2028-11-30'})
 assert.equal(reminderDay(t),'2027-02-28')
 assert.match(reminderText(t,'2027-02-28'),/Check meter/)
 assert.equal(reminderDay({...t,reminder:'off'}),'2027-02-28')
 assert.equal(reminderDay({...t,snooze:'2027-03-07'}),'2027-03-07')
 assert.equal(reminderDay({...t,readOn:'2028-11-01'}),'2028-11-23')
 assert.match(meterText({...t,hours:'499.9'}),/0.1 h remaining/)
 for(const hours of ['500','501']){
  const due={...t,hours,snooze:'2027-03-07'}
  assert.equal(reminderDay(due),due.readOn)
  assert.match(reminderText(due,due.readOn),/Service due/)
  assert.equal(status(due,due.readOn),1)
 }
})
test('service plan starts from logged hours, validates readings and saves meter checks',async()=>{
 const rows=[{id:'a',completed:true,day:'2026-01-01',details:fresh({savedAssetId:'tractor',asset:'Tractor',hours:'250'})}]
 const db={from(table){return {select(){return this},eq(){return this},order(){return this},range(){return {data:table==='property_maintenance'?rows:[]}},maybeSingle(){return {data:null}}}},
 rpc(_,p){rows[1]={id:p.p_id,day:p.p_day,revision:1,completed:false,details:p.p_details};return {error:null}}}
 const m=maintenanceModel(db,'owner',()=> 'new')
 await m.load()
 m.trackHours(m.snapshot().assets[0])
 assert.equal(m.snapshot().draft.hours,'250')
 assert.equal(m.snapshot().draft.day,plusMonths(nzToday(),24))
 await m.save('create')
 assert.ok(m.snapshot().error)
 m.patch({targetHours:'500'})
 await m.save('create')
 assert.equal(rows[1].details.readOn,nzToday())
 m.show(view(m.snapshot()).active[0])
 m.patch({hours:'249'})
 await m.updateHours()
 assert.ok(m.snapshot().error)
 m.patch({hours:'500'})
 await m.updateHours()
 assert.equal(view(m.snapshot()).alerts[0].hours,'500')
})

test('a phone alert opens current reminders without overwriting work or reopening completed tasks',async()=>{
 const rows=[]
 const db={from(table){return {select(){return this},eq(){return this},order(){return this},range(){return {data:table==='property_maintenance'?rows:[]}},maybeSingle(){return {data:null}}}}}
 const m=maintenanceModel(db,'owner',()=> 'new')
 const tap=()=>m.load({openReminders:'notice'})
 await tap()
 assert.equal(m.snapshot().panel,'')
 assert.match(m.snapshot().message,/No outstanding/)
 rows.push({id:'a',day:nzToday(),details:fresh({name:'Service',reminder:'day'})})
 await tap()
 assert.equal(m.snapshot().entry.id,'a')
 m.close()
 rows.push({...rows[0],id:'b'})
 await tap()
 assert.equal(m.snapshot().panel,'alerts')
 m.start({name:'Draft'})
 await tap()
 assert.equal(m.snapshot().draft.name,'Draft')
 assert.equal(m.snapshot().panel,'create')
})

test('diagram prioritises current work, keeps next dates, and accounts for hidden areas',()=>{
 const areas=[{id:'water',label:'Water',services:[{status:'needs_help',name:'Pump repairs'}]}]
 const t=fresh({name:'Filters',day:'2026-12-29',area:'water'})
 const assets=[{key:'saved:tank',seed:{area:'water'}}]
 const groups=diagramWork(areas,[t,{...t,completed:true},{...t,area:'',savedAssetId:'tank',day:'2026-12-10'},
  {...t,area:'machinery'},{...t,area:''}],assets,'2026-12-15')
 const water=groups.get('water')
 assert.deepEqual(water.help,['Pump repairs'])
 assert.equal(water.items.length,2)
 assert.equal(water.badge,'Overdue')
 assert.equal(water.tone,'urgent')
 assert.equal(water.next,'Next 29 Dec')
 assert.equal(groups.get('').items.length,2)
 assert.equal(groups.get('').tone,'soon')
 assert.equal(diagramWork([], [{...t,completed:true}],[],'2026-12-15').size,0)
})
test('meter checks, snoozes, estimates and reached service targets stay distinct on the diagram',()=>{
 const t=fresh({name:'Tractor service',area:'machinery',hours:'250',targetHours:'500',readOn:'2026-09-15',checkMonths:'3',day:'2028-12-15'})
 const work=(patch={})=>diagramWork([{id:'machinery',label:'Machinery',services:[]}],[{...t,...patch}],[],'2026-12-15').get('machinery')
 assert.equal(work().badge,'Check meter')
 assert.equal(work().tone,'urgent')
 assert.equal(work({snooze:'2026-12-22'}).tone,'soon')
 assert.equal(work({snooze:'2026-12-22'}).next,'22 Dec')
 assert.equal(work({snooze:'2026-12-22',hours:'500'}).badge,'Service due')
 assert.equal(work({day:'2026-12-10'}).badge,'Review date')
 assert.equal(work({readOn:'2026-12-15'}).tone,'planned')
 assert.equal(work({day:'2026-12-15',checkMonths:undefined,reminder:'off'}).badge,'Due today')
})

test('overview, diagram and calendar use the meter check before the estimate',()=>{
 const today='2027-03-15'
 const meter={...fresh({name:'Tractor',day:'2028-12-15',hours:'250',targetHours:'500',readOn:'2026-12-15',checkMonths:'3'}),id:'tractor'}
 const todayTask={...fresh({day:today,name:'Firewood',reminder:'off'}),id:'fire'}
 const future={...fresh({day:'2027-04-10',name:'Gutters'}),id:'gutter'}
 const history={...future,id:'past',completed:true,day:'2027-01-31'}
 const delivery={id:'gas',title:'Gas',day:'2027-02-04'}
 const s={today,rows:[history,todayTask,future,meter],month:'2027-03-01',tab:'Calendar',context:{activities:[delivery]}}
 const v=view(s)
 assert.deepEqual(v.attention,[todayTask,meter])
 assert.equal(v.focusTask,todayTask)
 assert.deepEqual(v.overview,[meter,future])
 assert.deepEqual(v.coming,[future])
 assert.deepEqual(v.visible,[todayTask,meter])
 assert.deepEqual(v.recent,[delivery,history])
 assert.equal(nextAction(todayTask,today).label,'Due today')
 assert.equal(nextAction(meter,today).label,'Check meter')
 assert.equal(diagramWork([],v.active,[],today).get('').items[1].day,today)
 assert.equal(view({...s,month:'2028-12-01'}).visible.length,0)
 assert.equal(nextAction({...meter,snooze:'2027-03-22'},today).day,'2027-03-22')
 assert.equal(nextAction({...meter,hours:'500'},today).label,'Service due')
})
test('quick reschedule and completion preserve revisions and return to Overview',async()=>{
 const calls=[]
 const m=maintenanceModel({rpc:async(_,args)=>{calls.push(args);return {error:null}},
  from(){return {select(){return this},eq(){return this},order(){return this},range(){return {data:[]}}}}},'owner',()=> 'id')
 const t={...fresh({name:'Gutters',day:'2026-12-31',timing:'month',repeat:'year',snooze:'2027-01-05'}),id:'task',revision:4}
 m.show(t,'reschedule')
 const choices=moveOptions('2026-12-31')
 assert.deepEqual(choices.map(o=>o.day),['2027-01-01','2027-01-02','2027-01-07'])
 await m.moveTo(choices[0].day)
 assert.equal(calls[0].p_day,'2027-01-01')
 assert.equal(calls[0].p_details.snooze,undefined)
 assert.equal(calls[0].p_details.timing,'exact')
 assert.equal(calls[0].p_revision,4)
 m.show(t,'quickDone')
 await m.save('complete')
 assert.equal(calls[1].p_day,nzToday())
 assert.ok(calls[1].p_next)
 assert.equal(m.snapshot().tab,'Home')
 assert.equal(m.snapshot().panel,'')
})
