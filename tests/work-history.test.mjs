import {repeatBooking} from '../shared/repeatWork.ts'
import {originalWork,linkedReminder} from '../shared/maintenance.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {applyTemplate,nzToday,plusMonths,serviceSeed,fresh,historySeed,workSeed,maintenanceModel,view,validate} from '../shared/maintenance.ts'
import {workFiles} from '../shared/workFiles.ts'

test('completed RC work opens as a private draft and repeated imports open the saved record',async()=>{
 const rows=[],calls=[]
 const db={from(table){return {select(){return this},eq(){return this},order(){return this},range(){return {data:table==='property_maintenance'?rows:[]}},maybeSingle(){return {data:null}}}},
 rpc(_,p){
  calls.push(p)
  if(p.p_action==='record')rows.splice(rows.findIndex(t=>t.id===p.p_id),1)
  rows.push({id:p.p_id,day:p.p_day,series_id:p.p_id,completed:p.p_action!=='create',details:p.p_details,revision:p.p_revision+1})
  return {error:null}
 }}
 let id=0
 const m=maintenanceModel(db,'owner',()=>String(++id))
 const seed=historySeed(workSeed('job','job-id','Repair fence','p','West Fencing'),175,'2025-06-04T15:00:00Z','Install gate')
 await m.load(seed)
 assert.equal(m.snapshot().panel,'log')
 assert.equal(m.snapshot().draft.day,'2025-06-05')
 assert.equal(m.snapshot().draft.cost,'175')
 assert.equal(m.snapshot().draft.who,'West Fencing')
 assert.equal(calls.length,0)
 m.patch({warranty:'Two years',followUp:'2027-05-01',notes:'Side gate'})
 await m.save('log')
 assert.equal(view(m.snapshot()).history[0].description,'Install gate')
 assert.equal(view(m.snapshot()).active.length,0)
 m.close()
 await m.load(seed)
 assert.equal(m.snapshot().panel,'detail')
 assert.equal(m.snapshot().entry.warranty,'Two years')
 m.show(m.snapshot().entry,'record')
 m.patch({cost:'185.99'})
 await m.save('record')
 assert.equal(view(m.snapshot()).total,'$185.99')
 const row=m.snapshot().entry
 m.followUp(row)
 assert.equal(m.snapshot().draft.day,'2027-05-01')
 assert.equal(m.snapshot().draft.notes,'')
 assert.equal(m.snapshot().draft.cost,'')
 await m.save('create')
 m.followUp(row)
 assert.equal(m.snapshot().panel,'detail')
 assert.equal(view(m.snapshot()).active.length,1)
 m.close()
 await m.load(workSeed('job','job-id','Repair fence','p','West Fencing'))
 assert.equal(m.snapshot().panel,'detail')
 assert.equal(m.snapshot().entry.source,'follow:'+row.id)
 assert.equal(calls.length,3)
})
test('history uses work dates and does not invent prices or accept invalid follow-ups',()=>{
 const {recordWork}=historySeed(workSeed('booking','b','Service'),null,'2025-02-14')
 assert.equal(recordWork.day,'2025-02-14')
 assert.equal(recordWork.cost,'')
 const waived=historySeed(workSeed('job','j','Fence repair'),0,'2025-02-14').recordWork
 assert.equal(waived.cost,'0')
 for(const followUp of ['2025-02-14','2024-12-01','2025-02-30']){
  assert.match(validate(fresh({...recordWork,followUp}),true,'2025-03-01'),/follow-up/)
 }
})
test('files stay under this owner and record, use temporary links and reject invalid uploads',async()=>{
 const calls=[],id='11111111-1111-4111-8111-111111111111'
 const bucket={
  upload:async(...args)=>{calls.push(args);return {}},
  list:async()=>({data:[{name:'before-'+id+'.jpg'}]}),
  createSignedUrl:async(...args)=>{calls.push(args);return {data:{signedUrl:'temporary'}}},
  remove:async(paths)=>{calls.push(paths);return {data:paths}}
 }
 const api=workFiles({storage:{from(name){assert.equal(name,'property-work');return bucket}}},'owner','entry',()=>id)
 const data=new ArrayBuffer(20)
 await api.add('invoice',data,'application/pdf')
 assert.equal(calls[0][0],'owner/entry/invoice-'+id+'.pdf')
 assert.equal(calls[0][2].upsert,false)
 await assert.rejects(api.add('before',data,'application/pdf'))
 await assert.rejects(api.add('after',data,'text/html'))
 await assert.rejects(api.add('after',new ArrayBuffer(10485761),'image/jpeg'))
 const [file]=await api.list()
 assert.equal(file.label,'Before photo')
 assert.equal(await api.open(file.name),'temporary')
 assert.equal(calls[1][1],120)
 await assert.rejects(api.open('../private.jpg'))
 await api.remove(file.name)
 assert.equal(calls[2][0],'owner/entry/'+file.name)
 const photos=workFiles({storage:{from(name){assert.equal(name,'business-work');return bucket}}},'provider','visit',()=>id,'business-work')
 await photos.add('after',data,'image/jpeg')
 assert.equal(calls[3][0],'provider/visit/after-'+id+'.jpg')
 await assert.rejects(photos.add('invoice',data,'image/jpeg'))
 await assert.rejects(photos.add('before',data,'application/pdf'))
})

test('septic pump-outs start at every 3 years; other work and suggestions keep their own repeat',()=>{
 const pumped=workSeed('booking','b','Septic tank pump-out',null,null,'Water & Drainage')
 assert.deepEqual([pumped.area,pumped.repeat,pumped.day],['septic','three',plusMonths(nzToday(),36)])
 const repaired=workSeed('job','j','Septic repairs',null,null,'Water & Drainage')
 assert.deepEqual([repaired.area,repaired.repeat],['septic','year'])
 const pump=workSeed('job','j','Pump repair',null,null,'Water & Drainage')
 assert.deepEqual([pump.area,pump.repeat,pump.day],['water','year',plusMonths(nzToday(),12)])
 const seed=(area,service_key,name)=>serviceSeed({},{area,service_key,name,status:'sorted'})
 const septic=seed('septic','suggested-1','Septic tank pump-out'),delivery=seed('water','suggested-1','Water delivery')
 const draft=fresh(septic)
 assert.equal(draft.repeat,'three')
 assert.equal({...draft,...applyTemplate(draft,delivery)}.repeat,'once')
 const monthly=fresh({...delivery,repeat:'monthly'})
 assert.equal({...monthly,...applyTemplate(monthly,seed('water','suggested-2','Pump repairs'))}.repeat,'monthly')
})

test('history links accept only original record IDs and recognise existing reminders',()=>{
 const id='12345678-1234-1234-1234-123456789abc'
 for(const kind of ['job','booking']){
  const source=kind+':'+id
  assert.deepEqual(originalWork('record:'+source),{kind,id})
  assert.deepEqual(originalWork(source),{kind,id})
  const task={id:'task',source,completed:false}
  assert.equal(linkedReminder([task],{id:'saved',source:'record:'+source}),task)
 }
 for(const invalid of ['job:../login','network:water','record:job:'+id+'?invite=oops','follow:'+id])assert.equal(originalWork(invalid),null)
})

const oldBooking={status:'completed',requester_id:'customer',provider_id:'p',service_id:'s',option_label:'Winter',
 quantity:6,expected_duration:4,expected_duration_unit:'week',pricing_snapshot:{pricing_type:'per_unit',unit_label:'head/week',rate:12},
 location_note:'gate code',notes:'private',scheduled_date:'2020-02-01',payment_method:'cash'}
const winter={label:'Winter',pricing_type:'per_unit',unit_label:'head/week',rate:14}
const current={id:'s',provider_id:'p',kind:'grazing',is_active:true,max_units:10,pricing_variants:[{...winter,label:'Spring'},winter]}
test('Book again matches a reordered option and keeps only valid quantity and duration',()=>{
 const result=repeatBooking(oldBooking,current,'customer')
 assert.match(result.message,/rate has changed/)
 assert.deepEqual(result,{ok:true,index:1,quantity:6,duration:'4',message:result.message})
 const standard=repeatBooking({...oldBooking,option_label:'Standard rate'}, {...current,...winter},'customer')
 assert.equal(standard.index,null)
 assert.equal(standard.quantity,6)
})
test('Book again rejects stale or ambiguous terms and other members',()=>{
 for(const change of [{id:'other'},{provider_id:'other'},{is_active:false},{closed_at:'today'},{website_url:'https://example.org'},
   {kind:'lease'},{availability_enabled:true,availability_status:'paused'},{max_units:5},{pricing_variants:[]},
   {pricing_variants:[winter,winter]},{pricing_variants:[{...winter,unit_label:'head/month'}]}]){
  assert.equal(repeatBooking(oldBooking,{...current,...change},'customer').ok,false)
 }
 assert.equal(repeatBooking(oldBooking,current,'other').ok,false)
 assert.equal(repeatBooking({...oldBooking,status:'pending'},current,'customer').ok,false)
})
