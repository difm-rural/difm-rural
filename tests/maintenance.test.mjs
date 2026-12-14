import test from 'node:test'
import assert from 'node:assert/strict'
import {nzToday,fresh,calendarDays,nextDate,reminderDay,status,validate,maintenanceModel,view,serviceSeed} from '../shared/maintenance.ts'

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
