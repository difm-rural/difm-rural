import test from 'node:test'
import assert from 'node:assert/strict'
import {businessModel,checkForm,monday,schedule,visitLabel} from '../shared/business.ts'
import {businessHome} from '../shared/homeSummary.ts'
import {nzToday} from '../shared/postingDates.ts'

function fixture(){
 const rows={business_customers:[],business_settings:[],business_work:[]}
 let n=0
 const client={
  rpc:async(name,args)=>{
   assert.equal(name,'business_diary')
   assert.equal(args.p_compact,false)
   return {data:structuredClone({customers:rows.business_customers,settings:rows.business_settings[0],market:[],work:rows.business_work,connections:[]})}
  },
  from(table){
   const store=rows[table]
   assert.ok(store)
   const query=(action,row)=>{
    const filters=[]
    return {eq(k,v){filters.push([k,v]);return this},select(){return this},async maybeSingle(){
     if(action==='insert'){
      assert.equal(row.owner_id,'owner')
      store.push(row)
     }else{
      assert.ok(filters.some(([key,v])=>key==='owner_id'&&v==='owner'))
      assert.ok(filters.some(([key])=>key==='revision'))
      const i=store.findIndex(r=>filters.every(([key,v])=>r[key]===v))
      if(i<0)return {data:null}
      if(action==='delete')store.splice(i,1)
      else Object.assign(store[i],row)
     }
     return {data:{owner_id:'owner'}}
    }}
   }
   return {insert:r=>query('insert',r),update:r=>query('update',r),delete:()=>query('delete')}
  }
 }
 return {m:businessModel(client,'owner',()=>String(++n)),rows}
}

test('private setup, nested customer, scheduling, completion and reopening use only business tables',async()=>{
 const {m,rows}=fixture()
 await m.load()
 m.edit('settings')
 m.change('name','Farm Contractors')
 await m.save()
 assert.equal(m.snapshot().data.settings.name,'Farm Contractors')
 m.edit('work')
 m.change('title','Mow lower paddock')
 m.change('start_time','09:30')
 m.edit('customer')
 m.change('name','Caroline')
 m.change('location','Maunu')
 await m.save()
 assert.equal(m.snapshot().form.values.location,'Maunu')
 assert.equal(m.snapshot().form.values.title,'Mow lower paddock')
 await m.save()
 const w=rows.business_work[0]
 assert.equal(w.customer_id,rows.business_customers[0].id)
 assert.equal(schedule(m.snapshot().data,nzToday(),'Today').days[0].items[0].customer,'Caroline')
 m.edit('work',w.id)
 await m.save('toggle')
 assert.equal(w.completed,true)
 assert.equal(m.snapshot().tab,'Completed')
 m.edit('work',w.id)
 await m.save('toggle')
 assert.equal(w.completed,false)
 m.edit('work',w.id)
 await m.save('delete')
 assert.equal(rows.business_work.length,1)
 await m.save('delete')
 assert.equal(rows.business_work.length,0)
})

test('conflicting edits retain the draft and cannot overwrite another device',async()=>{
 const {m,rows}=fixture()
 await m.load()
 m.edit('customer')
 m.change('name','Sam')
 await m.save()
 m.edit('customer',rows.business_customers[0].id)
 m.change('name','Sue')
 rows.business_customers[0].revision++
 await m.save()
 assert.match(m.snapshot().error,/changed/)
 assert.equal(m.snapshot().form.values.name,'Sue')
 assert.equal(rows.business_customers[0].name,'Sam')
})

test('schedule combines private and marketplace dates, with unconfirmed dates kept separate',()=>{
 const day='2027-01-01'
 assert.equal(monday(day),'2026-12-28')
 const d={customers:[],work:[{day,title:'Site visit',start_time:'10:30'},{completed:true,title:'Completed'}],
  market:[{kind:'booking',title:'Delivery',day,start_time:'09:15'},{kind:'job',title:'Fence',requested:day}]}
 const week=schedule(d,day,'Week',day)
 assert.equal(week.days[6].day,'2027-01-03')
 assert.deepEqual(week.days[4].items.map(v=>v.title),['Delivery','Site visit'])
 assert.equal(week.completed.length,1)
 assert.match(visitLabel(week.unscheduled[0]),/Requested/)
 assert.match(checkForm('work',{title:'Test',day:'2026-02-29'}),/valid date/)
 assert.match(checkForm('work',{title:'Test',day,start_time:'24:00'}),/24-hour/)
 assert.match(checkForm('work',{title:'Test',start_time:'10:00'}),/date/)
})
test('Home requests a compact summary and degrades gracefully if unavailable',async()=>{
 const db={rpc:async(_,args)=>{
  assert.equal(args.p_compact,true)
  return {data:{settings:{name:'Farm Contractors'},market:[{day:nzToday()}],work:[{day:null}]}}
 }}
 assert.equal(await businessHome(db),'Farm Contractors · 1 scheduled in the next 7 days · 1 to arrange')
 assert.equal(await businessHome({}),null)
})
