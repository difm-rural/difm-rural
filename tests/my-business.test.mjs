import test from 'node:test'
import assert from 'node:assert/strict'
import {fieldLinks,mainNav,navigation,todayView,editorFields,businessModel,equipmentWarning,checkForm,shiftMonth,monday,schedule,visitLabel} from '../shared/business.ts'
import {directory,customerProfile} from '../shared/businessCustomers.ts'
import {businessHome} from '../shared/homeSummary.ts'
import {nzToday} from '../shared/postingDates.ts'

function fixture(){
 const rows={market:[],past:[],business_sites:[],business_equipment:[],business_compliance:[],business_customers:[],business_settings:[],business_work:[]}
 let n=0
 const client={
  rpc:async(name,args)=>{
   assert.equal(name,'business_diary')
   assert.equal(args.p_compact,false)
   return {data:structuredClone({equipment:rows.business_equipment,compliance:rows.business_compliance,customers:rows.business_customers,settings:rows.business_settings[0],market:rows.market,past:rows.past,sites:rows.business_sites,work:rows.business_work,connections:[]})}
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
 return {m:businessModel(client,'owner',()=>String(++n)),rows,client}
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
 const db={rpc:async(name)=>{
  assert.equal(name,'business_home')
  return {data:{listings:2,live:1,name:'Farm Contractors',today:1,waiting:1,outstanding:2}}
 }}
 assert.deepEqual(await businessHome(db),{firstListing:false,offerings:'Grazing, services and more · 1 live',name:'Farm Contractors',detail:'1 job today · 2 invoices outstanding · 1 to arrange'})
 assert.equal(await businessHome({}),null)
})

test('Month starts on Monday, handles leap days and excludes closed work from counts',()=>{
 const day='2028-02-29'
 const d={market:[{title:'Delivery',day}],customers:[],work:[
  {title:'Done',customer_id:'c',day,completed:true},{title:'Call',customer_id:'c',day,entry_type:'followup'}]}
 const a=schedule(d,'2028-02-01','Month',day)
 assert.equal(a.month.cells[0].number,0)
 assert.equal(a.month.cells[1].number,1)
 assert.equal(a.month.cells.at(-1).count,2)
 assert.equal(a.days[0].day,day)
 assert.equal(a.history.get('c').length,2)
 assert.equal(a.callbacks.length,1)
 assert.equal(a.due,0)
 assert.match(visitLabel(a.callbacks[0],day),/Due today/)
 assert.match(visitLabel(a.callbacks[0],'2028-03-01'),/Overdue/)
 assert.equal(shiftMonth('2028-12-31',1),'2029-01-01')
})
test('Follow-ups stay private, carry the customer and can be rescheduled and completed',async()=>{
 const {m,rows}=fixture()
 await m.load()
 m.followUp('','member')
 m.change('day','')
 await m.save()
 assert.match(m.snapshot().error,/date/)
 m.change('day',nzToday())
 m.change('repeat_rule','fortnightly')
 await m.save()
 const w=rows.business_work[0]
 assert.equal(w.connection_id,'member')
 assert.equal(w.customer_id,null)
 assert.equal(w.entry_type,'followup')
 assert.equal(w.repeat_rule,'fortnightly')
 m.edit('work',w.id)
 m.change('day','2029-01-01')
 await m.save()
 assert.equal(w.day,'2029-01-01')
 m.edit('work',w.id)
 await m.save('toggle')
 assert.equal(schedule(m.snapshot().data,nzToday(),'Today').callbacks.length,0)
 assert.match(checkForm('work',{title:'Fence',repeat_rule:'weekly'}),/date/)
 m.edit('settings')
 m.change('name','Rural')
 m.change('daily_enabled','true')
 await m.save()
 assert.equal(rows.business_settings[0].daily_enabled,true)
})
test('Due follow-ups are separate from scheduled work on My Work Home',async()=>{
 const db={rpc:async()=>({data:{listings:0,live:0,name:'Farm',due:2,today:1}})}
 assert.equal((await businessHome(db)).detail,'1 job today · 2 follow-ups due')
})
test('casual advertisers get a creation path only when they have no offerings',async()=>{
 for(const listings of [0,1]){
  const home=await businessHome({rpc:async()=>({data:{listings,live:0}})})
  assert.equal(home.firstListing,!listings)
  assert.match(home.detail,/Optional/)
  assert.equal(home.name,null)
 }
})

import {billingError,billingSummary,preview} from '../shared/businessBilling.ts'

test('quote, work record and invoice share only customer-facing fields',()=>{
 const d={settings:{name:'Hills'},customers:[{id:'c',name:'Lee',location:'Secret',phone:'Secret'}]}
 const v={title:'Fence',customer_id:'c',work_date:'2027-02-01',work_done:'New gates',
  quote_amount:'95',quote_details:'Two hinges',quote_date:'2027-01-01',quote_ref:'Q101',
  invoice_date:'2027-02-01',invoice_due:'2027-02-14',invoice_ref:'I201',invoice_amount:'96.20',
  invoice_terms:'Transfer',received_amount:'60.10',notes:'Secret',location:'Secret'}
 const quote=preview(d,v,'Quote').text,work=preview(d,v,'Work record').text,invoice=preview(d,v,'Invoice').text
 assert.match(preview({...d,connections:[{id:'m',name:'Alex'}]},{...v,customer_id:'',connection_id:'m'},'Quote').text,/For Alex/)
 assert.match(quote,/Q101/)
 assert.match(quote,/Two hinges/)
 assert.doesNotMatch(quote,/New gates|Transfer|I201/)
 assert.match(work,/New gates/)
 assert.doesNotMatch(work,/Transfer|I201|Q101|95/)
 assert.match(invoice,/36\.10/)
 assert.match(invoice,/Transfer/)
 assert.doesNotMatch(invoice,/Q101|Two hinges/)
 assert.doesNotMatch(quote+work+invoice,/Secret/)
 assert.match(preview(d,{...v,received_amount:'96.20'},'Invoice').text,/Paid in full/)
 assert.ok(preview(d,{...v,invoice_ref:''},'Invoice').error)
})
test('billing separates quotes, completed work, partial receipts and overdue balances',()=>{
 const base={kind:'private',title:'Hedges',customer:'Pat'}
 const records=[{...base,quote_amount:44},{...base,agreed_amount:55},{...base,completed:true,agreed_amount:17},
  {...base,invoice_amount:100.20,received_amount:60.10,invoice_ref:'ABC',invoice_due:'2027-02-14'},
  {...base,invoice_amount:5.20,invoice_due:'2027-02-15'},
  {...base,invoice_amount:40,received_amount:40},{...base,kind:'job',invoice_amount:900}]
 const b=billingSummary(records,'2027-02-15')
 assert.deepEqual(b.totals.map(t=>t.value),['$45.30','$40.10','$100.10'])
 assert.equal(b.filter('Outstanding','pat').length,2)
 for(const filter of ['Paid','Agreed','Quoted','Overdue','To invoice'])assert.equal(b.filter(filter,'').length,1)
 assert.equal(b.filter('All','abc')[0].balance,4010)
 for(const v of [{invoice_amount:'1e2'},{quote_amount:'-1'},{invoice_due:'2027-02-29',invoice_amount:'100'},
  {received_amount:'9'},{invoice_amount:'10',received_amount:'10.01'},{quote_amount:'9.123'},
  {entry_type:'followup',quote_amount:'10'},{invoice_amount:'1',invoice_date:'2027-02-14',invoice_due:'2027-02-13'}])assert.ok(billingError(v))
})
test('saved private work retains its quote and payment across edits, duplicate references rejected',async()=>{
 const {m,rows}=fixture()
 await m.load()
 m.tab('Billing')
 m.edit('work')
 for(const [k,v] of Object.entries({title:'Rake',quote_amount:'50',invoice_amount:'45',invoice_ref:'R1',received_amount:'10'}))m.change(k,v)
 await m.save()
 assert.equal(m.snapshot().tab,'Billing')
 const w=rows.business_work[0]
 m.edit('work',w.id)
 assert.equal(m.snapshot().form.values.quote_amount,'50')
 m.change('received_amount','45')
 await m.save('toggle')
 assert.equal(w.received_amount,45)
 assert.equal(w.completed,true)
 m.edit('work')
 m.change('title','Another job')
 m.change('invoice_amount','12')
 m.change('invoice_ref',' r1 ')
 await m.save()
 assert.match(m.snapshot().error,/already in use/)
 assert.equal(rows.business_work.length,1)
})

test('equipment, renewal, same-day warning and calendar stay connected through the diary',async()=>{
 const {m,rows}=fixture()
 await m.load()
 m.operations('Equipment')
 m.edit('equipment')
 m.change('name','Tractor')
 m.change('due_date',nzToday())
 await m.save()
 const machine=rows.business_equipment[0]
 m.assign('compliance',machine.id)
 m.change('name','Insurance')
 await m.save()
 assert.match(m.snapshot().error,/renewal/)
 m.change('due_date',nzToday())
 await m.save()
 assert.equal(m.snapshot().panel,'Compliance')
 assert.equal(rows.business_compliance[0].equipment_id,machine.id)
 m.assign('work',machine.id)
 m.change('title','Harrow')
 m.change('work_area','Kamo')
 await m.save()
 const data=m.snapshot().data
 const agenda=schedule(data,nzToday(),'Month',nzToday())
 assert.equal(agenda.soon.length,2)
 assert.equal(agenda.days[0].checks.length,2)
 assert.equal(agenda.month.cells.find(c=>c.day===nzToday()).count,3)
 assert.equal(agenda.days[0].items[0].machine,'Tractor')
 m.assign('work',machine.id)
 assert.match(equipmentWarning(data,m.snapshot().form),/Harrow/)
 m.cancel()
 m.edit('work',rows.business_work[0].id)
 assert.equal(equipmentWarning(data,m.snapshot().form),'')
 m.cancel()
 m.edit('settings')
 m.change('name','Farm')
 m.change('renewal_enabled','true')
 await m.save()
 assert.equal(rows.business_settings[0].renewal_enabled,true)
 assert.equal(rows.business_settings[0].daily_enabled,false)
})
test('area plan groups the selected week with unscheduled visits and ignores follow-ups',()=>{
 const data={customers:[],market:[{kind:'job',day:'2028-01-03',work_area:'Kamo',title:'Fencing'}],
 work:[{day:null,work_area:' kamo ',title:'Mowing'},{day:'2028-01-10',title:'Later'},
 {day:'2028-01-09',title:'Unknown area'},{day:'2028-01-03',entry_type:'followup',title:'Call'}]}
 const a=schedule(data,'2028-01-03','Operations','2028-01-04')
 assert.equal(a.plan.groups[0].suggested,'2028-01-03')
 assert.equal(a.plan.groups[1].suggested,undefined)
 assert.deepEqual(a.plan.groups.map(g=>[g.name,g.items.length]),[['Kamo',2],['Area not set',1]])
})
test('monthly reports use actual work dates, invoice dates and exact balances',()=>{
 const d={customers:[],market:[],work:[
  {title:'Visit',completed:true,day:'2027-12-31',work_date:'2028-01-01',invoice_date:'2027-12-31',invoice_amount:50,customer_id:'c'},
  {title:'Second visit',completed:true,day:'2028-01-31',invoice_date:'2028-01-01',invoice_amount:100.20,received_amount:60.10,customer_id:'c'},
  {title:'Undated',completed:true,invoice_amount:100},{title:'Call',completed:true,entry_type:'followup',day:'2028-01-01'}]}
 const r=schedule(d,'2028-01-03','Operations','2028-01-28').report
 assert.deepEqual(r.totals.map(t=>t.value),['2','1','1','$100.20','$60.10','$40.10'])
 assert.match(r.warning,/undated invoice/)
 assert.equal(checkForm('equipment',{name:'Quad',due_date:'2027-02-29'}),'Choose a valid service or renewal date.')
})

test('same-area date proposal needs an explicit save',async()=>{
 const {m,rows}=fixture()
 await m.load()
 m.edit('work','','','')
 m.change('title','Topping')
 await m.save()
 const w=rows.business_work[0]
 m.operations('By area')
 m.proposeDay(w.id,nzToday())
 assert.equal(m.snapshot().form.values.day,nzToday())
 assert.equal(w.day,null)
 m.cancel()
 assert.equal(w.day,null)
 m.proposeDay(w.id,nzToday())
 await m.save()
 assert.equal(w.day,nzToday())
})


test('Today keeps visits separate from reminders and prioritises the next NZ appointment',()=>{
 const day='2026-12-18'
 const work=[
  {id:'a',entry_type:'work',day,start_time:'08:30:00'},
  {id:'b',entry_type:'work',day,start_time:null},
  {id:'c',entry_type:'followup',day,start_time:'10:15'},
  {id:'d',entry_type:'followup',day:'2026-12-19'},
  {id:'e',entry_type:'work',day,completed:true,agreed_amount:200,start_time:'10:30'},
 ]
 const market=[{id:'j',kind:'job',day,start_time:'11:00:00'}]
 const agenda=schedule({work,market,customers:[],equipment:[{name:'Tractor',due_date:day}],compliance:[{name:'Registration',due_date:'2026-12-24'}]},day,'Today',day)
 const home=todayView(agenda,day,new Date('2026-12-17T21:00:00Z'))
 assert.equal(home.lead.id,'j')
 assert.equal(home.secondaryLabel(home.rest[0]),'Earlier today')
 assert.deepEqual(home.rest.map(v=>v.id),['a','b'])
 assert.deepEqual(home.due.map(v=>v.id),['c'])
 assert.equal(home.billing[0].stage,'To invoice')
 assert.equal(home.urgent.length,1)
 assert.equal(home.later.length,1)
 assert.equal(todayView(agenda,day,new Date('2026-12-18T12:00:00+13:00')).lead.id,'b')
 assert.equal(home.next,undefined)
 assert.deepEqual(mainNav.map(t=>t.label),['Today','Schedule','Customers','Billing','More'])
 assert.equal(navigation('Completed').active,'Week')
 assert.equal(navigation('Follow-ups').active,'My Customers')
})

test('private visit shortcuts only update relevant fields and keep providers on Today',async()=>{
 const {m,rows}=fixture()
 await m.load()
 m.edit('work')
 m.change('title','Mow')
 m.change('notes','Gate code')
 await m.save()
 const w=rows.business_work[0]
 m.quick('unknown','Finish visit')
 assert.ok(!m.snapshot().form)
 m.quick(w.id,'Rain delay')
 assert.deepEqual(editorFields(m.snapshot().form).map(f=>f.key),['day','start_time'])
 const tomorrow=m.snapshot().form.values.day
 m.change('day',nzToday())
 await m.save()
 assert.match(m.snapshot().error,/after today/)
 m.cancel()
 m.quick(w.id,'Finish visit')
 m.change('work_done','Top paddock')
 await m.save()
 assert.equal(w.completed,true)
 assert.equal(w.work_done,'Top paddock')
 assert.equal(w.work_date,nzToday())
 assert.equal(w.notes,'Gate code')
 assert.equal(m.snapshot().tab,'Today')
 m.quick(w.id,'Rain delay')
 assert.ok(!m.snapshot().form)
 m.edit('work')
 m.change('title','Fence')
 await m.save()
 const other=rows.business_work[1]
 const before={...other}
 m.quick(other.id,'Rain delay')
 await m.save()
 assert.deepEqual(other,{...before,day:tomorrow,revision:before.revision+1})
 assert.equal(m.snapshot().tab,'Today')
})

test('fieldwork actions use saved contact details and keep started visits visible overnight',async()=>{
 const {rows,m}=fixture()
 await m.load()
 m.edit('work')
 m.change('title','Mow')
 await m.save()
 const w=rows.business_work[0]
 await m.start(w.id)
 const started=w.started_at
 assert.ok(Date.parse(started))
 await m.start(w.id)
 assert.equal(w.revision,2)
 const day='2026-12-19'
 const d={work:[{...w,customer_id:'pat',day:'2026-12-18'}],market:[],customers:[{id:'pat',phone:'+64 21-111 222',location:'12 Road & Track'}]}
 const home=todayView(schedule(d,day,'Today',day),day)
 assert.equal(home.lead.id,w.id)
 assert.deepEqual(home.earlier,[])
 assert.deepEqual(fieldLinks(home.lead,d).map(l=>l.url),[
  'https://www.google.com/maps/dir/?api=1&destination=12%20Road%20%26%20Track','tel:+6421111222','sms:+6421111222'])
 assert.deepEqual(fieldLinks({kind:'job'},d),[])
 d.customers[0].phone='111;1234'
 assert.equal(fieldLinks(home.lead,d).length,1)
 m.quick(w.id,'Field notes')
 m.change('notes','Private gate')
 m.change('materials','Wire')
 m.change('actual_hours','-1')
 await m.save()
 assert.match(m.snapshot().error,/hours/)
 m.change('actual_hours','2.25')
 await m.save()
 assert.equal(w.started_at,started)
 assert.equal(w.materials,'Wire')
 assert.equal(w.actual_hours,2.25)
 assert.equal(w.completed,false)
 m.quick(w.id,'Finish visit')
 m.change('agreed_amount','125.50')
 m.change('work_done','Completed fence')
 await m.save('save','invoice')
 assert.ok(w.completed)
 assert.equal(w.agreed_amount,125.5)
 assert.equal(w.invoice_amount,null)
 assert.ok(m.snapshot().form.invoice)
 assert.equal(m.snapshot().form.values.invoice_amount,'125.5')
 assert.equal(m.snapshot().form.values.invoice_date,nzToday())
 m.cancel()
 assert.equal(w.invoice_amount,null)
 assert.equal(w.notes,'Private gate')
})

test('next visit is a separate confirmed draft without private notes, hours or money',async()=>{
 const {rows,m}=fixture()
 await m.load()
 m.edit('work')
 m.change('title','Top paddock')
 m.change('notes','Key location')
 m.change('location','Kamo')
 m.change('agreed_amount','20')
 await m.save()
 const w=rows.business_work[0]
 m.quick(w.id,'Finish visit')
 m.change('actual_hours','1')
 await m.save('save','next')
 assert.ok(w.completed)
 assert.equal(rows.business_work.length,1)
 const draft=m.snapshot().form
 assert.deepEqual(editorFields(draft).map(f=>f.key),['day','start_time'])
 assert.equal(draft.values.title,w.title)
 assert.equal(draft.values.location,'Kamo')
 assert.equal(draft.values.notes,'')
 assert.equal(draft.values.actual_hours,'')
 assert.equal(draft.values.agreed_amount,'')
 await m.save()
 assert.match(m.snapshot().error,/future date/)
 m.change('day','2099-01-15')
 await m.save()
 assert.equal(rows.business_work[1].previous_id,w.id)
 m.nextVisit(w.id)
 assert.equal(m.snapshot().form.id,rows.business_work[1].id)
 assert.equal(rows.business_work.length,2)
 assert.equal(rows.business_work[1].completed,false)
})

test('finish opens the existing repeat instead of creating another visit',async()=>{
 const {rows,m}=fixture()
 await m.load()
 m.edit('work')
 m.change('title','Top paddock')
 await m.save()
 const w=rows.business_work[0]
 rows.business_work.push({...w,id:'repeat',previous_id:w.id,day:'2099-02-12'})
 m.quick(w.id,'Finish visit')
 await m.save('save','next')
 assert.equal(m.snapshot().form.id,'repeat')
 assert.equal(rows.business_work.length,2)
})


function offlineFixture(){
 const {client,rows}=fixture()
 const cache=new Map()
 let signal=true,n=0,account='owner'
 const local={
  read:async key=>cache.get(key),write:async(k,v)=>{cache.set(k,v.slice())},remove:async k=>cache.delete(k),
  active:()=>account==='owner',online:()=>signal,
 }
 const open=async(owner='owner')=>{
  const model=businessModel(client,owner,()=>String(++n),local)
  await model.load()
  return model
 }
 rows.business_work.push({owner_id:'owner',id:'visit',revision:1,entry_type:'work',day:nzToday(),title:'Mow',completed:false,notes:'Private'})
 return {cache,local,open,rows,client,signal:v=>{signal=v},switchAccount:v=>{account=v}}
}

test('offline diary restores a draft, start, completion and invoice through restarts',async()=>{
 const f=offlineFixture()
 let m=await f.open()
 f.signal(false)
 await m.start('visit')
 assert.equal(m.snapshot().sync.pending,1)
 m.quick('visit','Finish visit')
 m.change('work_done','All done')
 m.change('actual_hours','2.5')
 m.change('agreed_amount','250')
 await m.flushDraft()
 m=await f.open()
 assert.ok(m.snapshot().sync.offline)
 assert.equal(m.snapshot().form.values.actual_hours,'2.5')
 await m.save('save','invoice')
 assert.equal(m.snapshot().form.values.invoice_amount,'250')
 await m.flushDraft()
 m=await f.open()
 assert.equal(m.snapshot().form.invoice,true)
 await m.save()
 assert.equal(f.rows.business_work[0].completed,false)
 assert.equal(m.snapshot().data.work[0].completed,true)
 assert.equal(m.snapshot().sync.pending,3)
 f.signal(true)
 await m.retry()
 assert.equal(m.snapshot().sync.pending,0)
 const [saved]=f.rows.business_work
 assert.equal(saved.completed,true)
 assert.equal(saved.work_done,'All done')
 assert.equal(saved.actual_hours,2.5)
 assert.equal(saved.invoice_amount,250)
 assert.equal(saved.revision,4)
})

test('device and online changes need explicit resolution and revision checks',async()=>{
 for(const useDevice of [true,false]){
  const f=offlineFixture(),m=await f.open()
  f.signal(false)
  m.quick('visit','Field notes')
  m.change('notes','Local')
  await m.save()
  const remote=f.rows.business_work[0]
  Object.assign(remote,{notes:'Elsewhere',title:'Different',revision:2})
  f.signal(true)
  await m.retry()
  assert.equal(remote.notes,'Elsewhere')
  assert.match(m.snapshot().sync.conflict.details,/Local.*Elsewhere/)
  await m.retry(useDevice)
  assert.equal(m.snapshot().sync.pending,0)
  assert.equal(remote.notes,useDevice?'Local':'Elsewhere')
  assert.equal(remote.title,'Different')
 }
})

test('offline work and photo queue survive account changes without crossing accounts',async()=>{
 const f=offlineFixture(),m=await f.open(),sent=[]
 f.client.storage={from:name=>({upload:async(path,bytes)=>{sent.push([name,path,bytes.byteLength]);return {error:null}}})}
 f.signal(false)
 await m.load()
 await m.uploads.add('visit','before-test.jpg','image/jpeg',new ArrayBuffer(12))
 m.edit('work')
 m.change('title','Fence')
 await m.save()
 assert.equal(m.snapshot().sync.pending,2)
 f.switchAccount('other')
 const other=await f.open('other')
 assert.equal(other.snapshot().data,null)
 f.signal(true)
 await m.retry()
 assert.deepEqual(sent,[])
 assert.equal(f.rows.business_work.length,1)
 f.switchAccount('owner')
 const restored=await f.open()
 assert.deepEqual(sent,[['business-work','owner/visit/before-test.jpg',12]])
 assert.equal(restored.snapshot().sync.pending,0)
 assert.equal(f.rows.business_work.length,2)
 assert.equal(f.cache.has('before-test.jpg'),false)
})

test('lost write responses are reconciled without duplicate visits or false conflicts',async()=>{
 const f=offlineFixture(),m=await f.open()
 const from=f.client.from
 f.client.from=table=>({insert:row=>({select:()=>({maybeSingle:async()=>{
  await from(table).insert(row).select().maybeSingle()
  throw Error('Disconnected')
 }})})})
 m.edit('work')
 m.change('title','Top paddock')
 await m.save()
 assert.equal(m.snapshot().sync.pending,1)
 f.client.from=from
 await m.retry()
 assert.equal(f.rows.business_work.length,2)
 assert.equal(m.snapshot().sync.pending,0)
 assert.equal(m.snapshot().sync.conflict,undefined)
})

test('a storage failure never closes an unsaved draft or reports it queued',async()=>{
 const f=offlineFixture(),m=await f.open()
 f.local.write=async()=>{throw Error('Quota')}
 m.quick('visit','Finish visit')
 m.change('work_done','Keep this')
 await m.save()
 assert.equal(m.snapshot().form.values.work_done,'Keep this')
 assert.ok(m.snapshot().sync.storageError)
 assert.equal(m.snapshot().sync.pending,0)
 assert.equal(f.rows.business_work[0].completed,false)
})


test('a nested offline customer save restores the parent with its new link',async()=>{
 const f=offlineFixture()
 let m=await f.open()
 f.signal(false)
 await m.load()
 m.edit('work')
 m.change('title','Hedge trimming')
 m.edit('customer')
 m.change('name','Pat')
 m.change('location','Kamo')
 await m.save()
 await m.flushDraft()
 m=await f.open()
 const {form,data}=m.snapshot()
 assert.equal(form.kind,'work')
 assert.equal(form.values.customer_id,data.customers[0].id)
 assert.equal(form.values.location,'Kamo')
 await m.save()
 f.signal(true)
 await m.reconnect()
 assert.equal(f.rows.business_work[1].customer_id,f.rows.business_customers[0].id)
 assert.equal(m.snapshot().sync.pending,0)
})

test('retrying a photo after the upload response was lost uses the original name',async()=>{
 const f=offlineFixture(),m=await f.open(),paths=[]
 f.client.storage={from:()=>({upload:async(path,bytes,opts)=>{
  assert.equal(opts.upsert,false)
  paths.push(path)
  if(paths.length===1)throw Error('No signal')
  return {error:{statusCode:409,error:'Duplicate'}}
 }})}
 await m.uploads.add('visit','after-a.jpg','image/jpeg',new ArrayBuffer(8))
 assert.equal(m.snapshot().sync.pending,1)
 await m.reconnect()
 assert.deepEqual(paths,['owner/visit/after-a.jpg','owner/visit/after-a.jpg'])
 assert.equal(m.snapshot().sync.pending,0)
 assert.equal(f.cache.has('after-a.jpg'),false)
})

test('no offline deletion and no stale cached visit after a confirmed deletion',async()=>{
 const f=offlineFixture(),m=await f.open()
 f.signal(false)
 await m.load()
 m.edit('work','visit')
 await m.save('delete')
 await m.save('delete')
 assert.match(m.snapshot().error,/Connect/)
 assert.equal(f.rows.business_work.length,1)
 f.signal(true)
 await m.retry()
 await m.save('delete')
 assert.equal(f.rows.business_work.length,0)
 f.signal(false)
 const again=await f.open()
 assert.equal(again.snapshot().data.work.length,0)
})

test('a session switch during a request cannot populate the previous account cache',async()=>{
 const f=offlineFixture()
 let user='owner'
 f.client.auth={getSession:async()=>({data:{session:{user:{id:user}}}})}
 const m=await f.open()
 const rpc=f.client.rpc
 f.client.rpc=async(...args)=>{
  const result=await rpc(...args)
  user='other'
  result.data.work[0].title='Another account'
  return result
 }
 await m.load()
 assert.equal(m.snapshot().data.work[0].title,'Mow')
 f.signal(false)
 assert.equal((await f.open()).snapshot().data.work[0].title,'Mow')
})


test('customer directory separates same names, searches properties and summarises only the selected customer',()=>{
 const day='2026-11-01'
 const d={customers:[{id:'a',name:'Pat',phone:'021 123 4567',email:'p@example.com'}],
  connections:[{id:'a',name:'Pat'}],equipment:[{id:'m',name:'Mower'}],compliance:[],
  sites:[{id:'site1',name:'Camden',customer_id:'a',location:'Kamo',hazards:'Private gate'},{id:'site2',name:'Grove',customer_id:'a'}],
  market:[],past:[{kind:'job',title:'Past',id:'j',requester_id:'a',customer:'Pat',day:'2026-10-11'}],photoVisits:['w'],
  work:[
   {id:'w',title:'Mow',customer_id:'a',entry_type:'work',equipment_id:'m',work_date:'2026-10-15',completed:true,notes:'Gate',invoice_amount:350,received_amount:100},
   {id:'x',title:'Mow again',customer_id:'a',entry_type:'work',day:'2026-11-10'},
   {id:'f',title:'Call',customer_id:'a',entry_type:'followup',day:'2026-11-04'},
   {id:'y',title:'Other',connection_id:'a',entry_type:'work',day:'2026-11-06',invoice_amount:700}
  ]}
 const people=directory(d)
 assert.equal(people.length,2)
 for(const query of ['camden','0211234567','kamo','Grove','p@example'])assert.equal(directory(d,query)[0].key,'a')
 const all=schedule(d,day,'Today',day).all
 const profile=customerProfile(d,all,people.find(c=>c.key==='a'),day)
 assert.equal(profile.outstanding,'$250')
 assert.match(profile.next,/10 Nov/)
 assert.match(profile.last,/15 Oct/)
 assert.deepEqual(profile.equipment,['Mower'])
 assert.equal(profile.photos[0].id,'w')
 assert.equal(profile.followups.length,1)
 const member=customerProfile(d,all,people.find(c=>c.key==='member-a'),day)
 assert.equal(member.outstanding,'$700')
 assert.equal(member.completed[0].id,'j')
 assert.equal(member.notes.length,0)
 assert.equal(member.links.length,0)
})

test('customer property, work and quote are linked offline and replay without leaking access notes',async()=>{
 const f=offlineFixture()
 f.rows.business_customers.push({id:'p',name:'Pat',location:'Town'})
 const m=await f.open()
 f.signal(false)
 await m.load()
 m.tab('My Customers')
 m.profile('p')
 m.property(directory(m.snapshot().data)[0])
 m.change('name','Camden')
 m.change('location','Kamo')
 m.change('hazards','Electric fence')
 await m.save()
 const person=directory(m.snapshot().data)[0]
 assert.equal(person.sites.length,1)
 m.customerAction(person,'work',person.sites[0])
 assert.equal(m.snapshot().form.values.location,'Kamo')
 m.change('title','Firewood')
 await m.save()
 m.customerAction(person,'quote')
 m.change('site_id',person.sites[0].id)
 m.change('title','Fence')
 m.change('quote_amount','290')
 await m.save()
 assert.equal(m.snapshot().sync.pending,3)
 f.signal(true)
 await m.reconnect()
 assert.equal(f.rows.business_sites[0].hazards,'Electric fence')
 const [work,quote]=f.rows.business_work.slice(1)
 assert.equal(work.site_id,f.rows.business_sites[0].id)
 assert.equal(quote.site_id,work.site_id)
 assert.equal(quote.quote_amount,290)
 assert.equal(quote.day,null)
 assert.ok(!JSON.stringify(quote).includes('Electric fence'))
})

test('accepted and completed job drafts prefill the authorised fields and reopen the same private record',async()=>{
 for(const completed of [false,true]){
  const {rows,m}=fixture()
  const job={kind:'job',id:'job1',requester_id:'pat',customer:'Pat',title:'Top paddock',work_area:'Kamo',
   status:completed?'completed':'accepted',day:nzToday(),start_time:completed?null:'10:30',agreed:completed?null:150}
  rows[completed?'past':'market'].push(job)
  await m.load()
  m.jobRecord('not-mine')
  assert.ok(!m.snapshot().form)
  m.jobRecord(job.id)
  assert.equal(rows.business_work.length,0)
  assert.equal(m.snapshot().form.values.connection_id,'pat')
  assert.equal(m.snapshot().form.values.location,'')
  assert.equal(m.snapshot().form.values.work_area,'Kamo')
  await m.save()
  const [work]=rows.business_work
  assert.equal(work.completed,completed)
  assert.equal(work.work_date,completed?nzToday():null)
  assert.equal(work.source_job_id,job.id)
  assert.equal(work.agreed_amount,job.agreed)
  const d=m.snapshot().data
  const agenda=schedule(d,nzToday(),'Today',nzToday())
  assert.equal(agenda.days[0].items.length,completed?0:1)
  const profile=customerProfile(d,agenda.all,directory(d)[0],nzToday())
  assert.equal(profile.completed.length,completed?1:0)
  m.jobRecord(job.id)
  assert.equal(m.snapshot().form.id,work.id)
  await m.save()
  assert.equal(rows.business_work.length,1)
 }
})

import {documentEditor} from '../shared/businessDocumentEditor.ts'
import {businessPdf} from '../shared/businessPdf.ts'
import {quoteState,totals} from '../shared/businessDocuments.ts'

function billingFixture(){
 const {m,rows}=fixture()
 rows.business_settings.push({name:'Kāmo Services',revision:1})
 rows.business_customers.push({name:'Taylor',id:'c',notes:'private',location:'Secret gate'})
 const controls=()=>documentEditor(m,false).controls
 const action=label=>controls().flatMap(c=>c.items||[]).find(i=>i.label===label).run()
 const input=(label,value)=>controls().find(c=>c.type==='input'&&c.label===label).change(value)
 return {m,rows,action,input,controls}
}
test('quote to scheduled work to invoice preserves versions, dates and payment history',async()=>{
 const {m,rows,action,input,controls}=billingFixture()
 await m.load()
 m.openDocument('quote')
 m.change('customer_id','c')
 m.change('title','Fence repair')
 assert.equal(m.snapshot().form.values.quote_ref,'Q-0001')
 action('+ Labour')
 input('Hours','2.5')
 input('Hourly rate','80')
 action('+ Travel')
 input('Unit price','10')
 action('Add GST 15%')
 assert.equal(m.snapshot().form.values.quote_amount,'241.5')
 assert.ok(!controls().some(c=>c.type==='copy'))
 await m.save('save',undefined,'issue')
 const work=rows.business_work[0]
 const q=work.documents.copies.quote[0]
 assert.match(q.text,/GST 15% +· +\$31.50/)
 assert.doesNotMatch(q.text,/private|Secret gate/)
 const pdf=businessPdf(q)
 assert.ok(pdf.startsWith('%PDF-1.4'))
 assert.ok(controls().some(c=>c.type==='copy'))
 await m.save('save',undefined,'Sent')
 assert.equal(work.documents.quote.status,'Sent')
 await m.save('save',undefined,'Accepted')
 assert.match(m.snapshot().error,/scheduled work date/)
 m.change('day',nzToday())
 await m.save('save',undefined,'Accepted')
 assert.equal(work.agreed_amount,241.5)
 assert.equal(work.day,nzToday())
 assert.equal(work.documents.quote.status,'Accepted')
 m.openDocument('invoice',work.id)
 assert.equal(m.snapshot().form.values.invoice_ref,'INV-0001')
 assert.equal(m.snapshot().form.doc.details.lines.length,2)
 await m.save()
 const draft=schedule(m.snapshot().data,nzToday(),'Billing',nzToday())
 assert.equal(draft.billing.filter('Draft','')[0].balance,0)
 assert.equal(draft.billing.filter('Outstanding','').length,0)
 m.openDocument('invoice',work.id)
 await m.save('save',undefined,'issue')
 const first=businessPdf(work.documents.copies.invoice[0])
 input('Amount received (NZD)','300')
 await m.save('save',undefined,'payment')
 assert.match(m.snapshot().error,/exceeds/)
 input('Amount received (NZD)','41.50')
 await m.save('save',undefined,'payment')
 assert.deepEqual(work.documents.payments,[{date:nzToday(),amount:41.5}])
 assert.equal(work.received_amount,41.5)
 m.change('invoice_terms','Pay by bank transfer')
 await m.save('save',undefined,'issue')
 assert.equal(work.documents.copies.invoice.length,2)
 assert.equal(businessPdf(work.documents.copies.invoice[0]),first)
 assert.match(work.documents.copies.invoice[1].text,/Balance due +· +\$200/)
 action('Use balance')
 await m.save('save',undefined,'payment')
 assert.equal(work.received_amount,241.5)
 assert.equal(work.documents.payments.length,2)
 assert.equal(businessPdf(work.documents.copies.quote[0]),pdf)
 m.cancel()
 m.openDocument('quote')
 assert.equal(m.snapshot().form.values.quote_ref,'Q-0002')
 action('Reuse Q-0001')
 assert.equal(m.snapshot().form.values.customer_id,'')
 assert.equal(m.snapshot().form.values.quote_amount,'241.5')
})
test('GST on fixed prices is applied once, expiration and long PDFs remain stable',async()=>{
 const {m,rows,action,input}=billingFixture()
 await m.load()
 m.openDocument('quote')
 m.change('customer_id','c')
 m.change('title','Pasture')
 input('Fixed price','100')
 action('Add GST 15%')
 input('Business contact and GST number (if applicable)','Example Rd')
 assert.equal(m.snapshot().form.values.quote_amount,'115')
 action('GST included 15%')
 input('Fixed price','115')
 assert.deepEqual(totals(m.snapshot().form.doc.details,'115'),{total:11500,gst:1500,net:10000})
 m.change('quote_details','x'.repeat(1200))
 await m.save('save',undefined,'issue')
 const work=rows.business_work[0]
 assert.equal(quoteState(work,'2099-01-01'),'Expired')
 const copy=work.documents.copies.quote[0]
 const pdf=businessPdf({...copy,text:copy.text.repeat(5)})
 assert.match(pdf,/\/Count [2-9]/)
 assert.equal(pdf.slice(Number(pdf.split('startxref\n')[1].split('\n')[0]),-1).slice(0,4),'xref')
})

test('offline invoice versions sync before sharing and keep payments after restart',async()=>{
 const f=offlineFixture()
 f.rows.business_settings.push({name:'Mowing',revision:1})
 f.rows.business_customers.push({id:'c',name:'Customer'})
 let m=await f.open()
 f.signal(false)
 m.openDocument('invoice')
 m.change('customer_id','c')
 m.change('title','Hedge trim')
 m.change('invoice_amount','200')
 await m.save('save',undefined,'issue')
 const canShare=()=>documentEditor(m,false).controls.some(c=>c.type==='copy')
 assert.equal(canShare(),false)
 assert.equal(m.snapshot().sync.pending,1)
 const id=m.snapshot().form.id
 f.signal(true)
 await m.retry()
 assert.ok(canShare())
 const synced=f.rows.business_work.find(w=>w.id===id)
 assert.equal(synced.documents.copies.invoice.length,1)
 f.signal(false)
 m.modifyDocument({...m.snapshot().form.doc,payment:'65.50'})
 await m.save('save',undefined,'payment')
 m=await f.open()
 assert.equal(m.snapshot().sync.pending,1)
 f.signal(true)
 await m.retry()
 assert.equal(synced.received_amount,65.5)
 assert.equal(synced.documents.payments.length,1)
 assert.equal(synced.documents.copies.invoice.length,1)
 assert.equal(schedule(m.snapshot().data,nzToday(),'Today',nzToday()).unscheduled.length,0)
})

import {delayOptions,delayReview,weekVisits,mapRows,mapGroups,townNames,trips,rainPlanner,visitTime} from '../shared/businessSchedule.ts'
test('rain delay reviews only movable visits, detects equipment and time conflicts and excludes private details',()=>{
 const from='2027-05-12',to='2027-05-13'
 const base={kind:'private',day:from,unavailable:to,entry_type:'work',revision:1,notes:'Gate code',location:'Private address',equipment_id:'tractor'}
 const all=[{...base,id:'a',title:'Fencing',timing:'morning'},{...base,id:'b',title:'Spray',start_time:'10:30:00'},
  {...base,id:'c',started_at:'2027-05-12T10:00:00Z'},{...base,id:'d',completed:true},
  {...base,id:'e',entry_type:'followup'},{...base,id:'f',source_job_id:'job'},
  {kind:'booking',day:to,start_time:'10:30',title:'Mow',id:'g'},
  {kind:'job',day:from,id:'job'}]
 const selected=delayOptions(all,from).map(({id,revision})=>({id,revision}))
 assert.deepEqual(selected.map(x=>x.id),['a','b'])
 const plan={from,to,selected}
 const review=delayReview(all,plan,from)
 assert.equal(review.error,'')
 assert.match(review.conflicts.join(' '),/Same start time/)
 assert.match(review.conflicts.join(' '),/Same equipment/)
 assert.match(review.conflicts.join(' '),/unavailable through/)
 assert.match(review.conflicts.join(' '),/Check time overlap/)
 assert.doesNotMatch(JSON.stringify(review.messages),/Gate code|Private address|Fencing|Spray/)
 assert.match(review.messages[0].text,/morning/)
 assert.match(review.messages[1].text,/10:30/)
 assert.ok(delayReview(all,{...plan,to:from},from).error)
 assert.ok(delayReview(all,{...plan,selected:[{id:'a',revision:2}]},from).error)
})
test('batch changes need explicit review, an online diary and unchanged revisions',async()=>{
 const {rows,m,client}=fixture()
 const day=nzToday()
 rows.business_work.push({entry_type:'work',day,id:'a',title:'Harrow',revision:1})
 const normal=client.rpc
 let calls=0
 client.rpc=async(name,args)=>{
  if(name!=='business_rain_delay')return normal(name,args)
  calls++
  assert.deepEqual(args.p_visits,[{id:'a',revision:1}])
  rows.business_work[0].day=args.p_to
  return {data:1}
 }
 await m.load()
 m.tab('Rain delay',day,'a')
 const p=rainPlanner(m,day)
 const view=()=>p.display(schedule(m.snapshot().data,day,'Week',day).all)
 await view().confirm()
 assert.equal(calls,0)
 view().preview()
 rows.business_work.push({entry_type:'work',id:'b',title:'Mow',day:view().plan.to,revision:1})
 await m.load()
 assert.ok(view().changed)
 await view().confirm()
 assert.equal(calls,0)
 view().back()
 view().preview()
 await view().confirm()
 assert.equal(calls,1)
 assert.ok(view().done)
 assert.equal(rows.business_work[0].day,view().plan.to)
 const f=offlineFixture()
 const offline=await f.open()
 f.signal(false)
 await offline.retry()
 offline.tab('Rain delay',day,'visit')
 const planner=rainPlanner(offline,day)
 assert.equal(await offline.rain(planner.snapshot().plan),false)
 assert.match(offline.snapshot().error,/sync/)
})
test('map combines exact and approximate visits without sending private locations for town lookup',()=>{
 const first='2027-05-10'
 const v={kind:'private',entry_type:'work',day:null,work_area:'Maunu',location:'Private lane'}
 const list=weekVisits([{...v,id:'a',map_pin:'-35.724, 174.306',day:first},
  {...v,id:'b',work_area:'Other',map_pin:'-35.74,174.31'},
  {...v,id:'c',work_area:' Maunu '},{...v,id:'d',work_area:'12 Smith Road'},
  {...v,id:'e',week_of:'2027-05-17'},{...v,id:'f',documents:{standalone:true}},
  {...v,id:'linked',source_job_id:'j',day:'2027-05-11'},{kind:'booking',id:'bk',day:'2027-05-11'}],first)
 assert.equal(list.length,6)
 assert.deepEqual(townNames(list),['maunu','other'])
 const point={latitude:-35.8,longitude:174.2}
 const rows=mapRows({customers:[]},list,first,[{kind:'job',id:'j',...point},{kind:'booking',id:'bk',...point}],{maunu:point})
 assert.equal(rows[2].approx,true)
 assert.equal(rows[2].destination,'Private lane')
 assert.equal(rows[3].point,null)
 assert.equal(rows[4].destination,'-35.8,174.2')
 assert.notEqual(rows[0].colour,rows[1].colour)
 assert.equal(mapGroups(rows).length,3)
 assert.deepEqual(trips(rows,first).map(t=>t.waiting.v.id),['b','c'])
 assert.equal(mapRows({customers:[]},list,first,[],{})[4].point,null)
})
test('week windows stay off exact dates, can become a proposed visit and retain private pins offline',async()=>{
 const f=offlineFixture(),m=await f.open()
 f.signal(false)
 m.edit('work')
 m.change('title','Ground prep')
 m.change('start_time','09:30')
 m.change('timing','week')
 m.change('map_pin','-35.72, 174.31')
 assert.equal(m.snapshot().form.values.start_time,'')
 await m.save()
 const day=nzToday(),d=m.snapshot().data
 const w=d.work.at(-1)
 assert.equal(w.day,null)
 assert.equal(w.week_of,monday(day))
 assert.equal(schedule(d,day,'Week',day).unscheduled.length,1)
 assert.equal(schedule(d,day,'Week','2099-01-01').unscheduled.length,0)
 m.proposeDay(w.id,day)
 assert.equal(m.snapshot().form.values.timing,'date')
 m.change('timing','afternoon')
 await m.save()
 f.signal(true)
 await m.retry()
 const saved=f.rows.business_work.at(-1)
 assert.equal(saved.map_pin,'-35.72, 174.31')
 assert.equal(saved.week_of,null)
 assert.equal(visitTime({...saved,kind:'private'}),'Afternoon')
 m.edit('work',saved.id)
 m.change('timing','materials')
 assert.equal(m.snapshot().form.values.day,'')
 m.change('customer_id','different')
 assert.equal(m.snapshot().form.values.map_pin,'')
})

import {equipmentModel,logSummary,equipmentControls} from '../shared/connectedEquipment.ts'

test('equipment link requires confirmation and keeps separate monthly usage and a shared service target',async()=>{
 const day=nzToday(),calls=[]
 const data={owner:'owner',machine:null,asset:'a',machines:[{id:'m',name:'Kubota',revision:3}],assets:[{id:'a',name:'Tractor'}],
  tasks:[{day,check:'3',target:'500',meter:'286'}],renewals:[],
  log:[{day,side:'Property',hours:1.5,cost:40},{day,side:'Business',hours:3.5,meter:280},{day,linked:false,side:'Business',meter:700}]}
 const client={rpc:async(name,args)=>{
  if(name==='equipment_overview')return {data}
  calls.push(args)
  data.machine='m'
  return {data:'m'}
 }}
 const model=equipmentModel(client,'owner',{asset:'a'},()=> 'id',async()=>{})
 await model.load()
 equipmentControls(model).flatMap(c=>c.buttons||[]).find(b=>b.text==='Link to Kubota').run()
 assert.equal(calls.length,0)
 await model.save()
 assert.deepEqual(calls,[{p_machine:'m',p_asset:'a',p_revision:3}])
 const summary=logSummary(data,day)
 assert.equal(summary.hours('Business'),3.5)
 assert.equal(summary.hours('Property'),1.5)
 assert.equal(summary.costs,40)
 assert.match(summary.services[0],/214 h remaining/)
 model.log()
 model.change('cost','-10')
 await model.save()
 assert.match(model.snapshot().error,/positive cost/)
 model.change('cost','50')
 await model.save()
 assert.equal(calls[1].p_side,'Property')
 assert.equal(calls[1].p_cost,'50')
})

for(const changed of [false,true])test('offline finish keeps labour separate from machine hours, link changed = '+changed,async()=>{
 const f=offlineFixture()
 f.rows.business_equipment.push({id:'m',name:'Tractor',revision:1,asset_id:'a'})
 f.rows.business_work[0].equipment_id='m'
 let m=await f.open()
 f.signal(false)
 m.quick('visit','Finish visit')
 m.change('work_done','Mowed paddock')
 m.change('actual_hours','8')
 m.change('machine_hours','-1')
 await m.save()
 assert.match(m.snapshot().error,/positive machine hours/)
 m.change('machine_hours','3.5')
 m.change('meter_end','286')
 await m.save()
 m=await f.open()
 assert.equal(m.snapshot().sync.pending,1)
 if(changed){
  const from=f.client.from
  f.client.from=table=>{
   const q=from(table)
   return {...q,update:body=>body.machine_use?{eq(){return this},select(){return this},maybeSingle:async()=>({error:{code:'P0801'}})}:q.update(body)}
  }
 }
 f.signal(true)
 await m.retry()
 if(changed){
  assert.ok(m.snapshot().sync.conflict.skipUsage)
  await m.retry('skipUsage')
 }
 assert.equal(m.snapshot().sync.pending,0)
 const [row]=f.rows.business_work
 assert.equal(row.actual_hours,8)
 assert.equal(row.completed,true)
 assert.deepEqual(row.machine_use,changed?undefined:{asset:'a',hours:3.5,meter:286})
})


import {moveWarnings} from '../shared/business.ts'
import {addDays} from '../shared/requestedDate.ts'
import {canMove} from '../shared/businessSchedule.ts'

test('board reviews moves across weeks, preserves timing and queues only after confirmation',async()=>{
 const f=offlineFixture(),day=nzToday(),next=addDays(day,8)
 const visit=f.rows.business_work[0]
 Object.assign(visit,{timing:'morning',equipment_id:'t',invoice_ref:'RC-7',invoice_amount:130,invoice_date:day})
 f.rows.business_equipment.push({name:'Tractor',id:'t',unavailable_until:next})
 f.rows.business_work.push({...visit,id:'other',day:next,title:'Harrow',invoice_ref:'RC-8'})
 const m=await f.open()
 m.tab('Week')
 f.signal(false)
 m.proposeMove('visit',1,next)
 const {form,data}=m.snapshot()
 assert.equal(form.values.day,next)
 assert.equal(m.snapshot().sync.pending,0)
 const warnings=moveWarnings(data,form).join(' ')
 assert.match(warnings,/Tractor unavailable/)
 assert.match(warnings,/Check time overlap/)
 assert.match(warnings,/Mow . Harrow/)
 m.cancel()
 assert.equal(visit.day,day)
 m.proposeMove('visit',1,next)
 await m.save()
 assert.equal(m.snapshot().error,'')
 assert.equal(m.snapshot().sync.pending,1)
 assert.equal(m.snapshot().anchor,next)
 assert.equal(m.snapshot().tab,'Week')
 f.signal(true)
 await m.retry()
 assert.equal(visit.day,next)
 assert.equal(visit.timing,'morning')
 assert.equal(visit.invoice_ref,'RC-7')
 assert.equal(visit.notes,'Private')
})

test('weekly planner rejects stale or protected work and supports moving flexible visits earlier',async()=>{
 const f=offlineFixture(),day=nzToday()
 const v=f.rows.business_work[0]
 Object.assign(v,{day:null,week_of:monday(addDays(day,14)),timing:'week',repeat_rule:'once'})
 for(const guard of [{kind:'booking'},{kind:'job'},{entry_type:'followup'},{completed:true},{started_at:'now'},{source_job_id:'j'},{documents:{standalone:true}}])
  assert.equal(canMove({...v,kind:'private',...guard}),false)
 const m=await f.open()
 m.tab('Week')
 m.proposeMove('visit',2,day)
 assert.ok(!m.snapshot().form)
 m.proposeMove('visit',1,addDays(day,-1))
 assert.ok(!m.snapshot().form)
 m.proposeMove('visit',1,day)
 assert.equal(m.snapshot().form.values.timing,'date')
 await m.save()
 assert.equal(v.day,day)
 assert.equal(v.week_of,null)
})
test('directions prefer a valid field entrance and keep it out of calls and messages',()=>{
 const data={customers:[{id:'a',phone:'021 222 333',location:'Office'}]}
 const v={kind:'private',customer_id:'a',location:'Orchard',map_pin:'-35.72, 174.31'}
 const links=fieldLinks(v,data)
 assert.ok(links[0].url.endsWith(encodeURIComponent(v.map_pin)))
 assert.deepEqual(links.slice(1).map(l=>l.url),['tel:021222333','sms:021222333'])
 assert.ok(fieldLinks({...v,map_pin:'unknown'},data)[0].url.endsWith('Orchard'))
})

function jobPricingFixture(total, original=120){
 const fixture=billingFixture()
 const job={kind:'job',id:'repair',requester_id:'customer',customer:'Pat',title:'Trough repair',status:'completed',
  day:nzToday(),agreed:original,final_total:total}
 fixture.rows.past.push(job)
 return {...fixture,job}
}
test('job completion totals survive the business handoff including waived charges and unknown rates',async()=>{
 for(const [final,offer,expected] of [[110,120,110],[0,120,0],[null,120,120],[null,null,null],[18.75,null,18.75]]){
  const {rows,m,job}=jobPricingFixture(final,offer)
  await m.load()
  m.jobRecord(job.id)
  assert.equal(m.snapshot().form.values.agreed_amount,String(expected??''))
  await m.save()
  const w=rows.business_work[0]
  assert.equal(w.agreed_amount,expected)
  assert.equal(w.received_amount,null)
  m.openDocument('invoice',w.id)
  if(expected===0){
   assert.equal(m.snapshot().form.doc,undefined)
   const agenda=schedule(m.snapshot().data,nzToday(),'Billing',nzToday())
   assert.equal(agenda.billing.filter('To invoice','').length,0)
  }else assert.equal(m.snapshot().form.values.invoice_amount,String(expected??''))
 }
})
test('a revised charge requires an explicit choice on an existing record and unsent invoice',async()=>{
 const {m,rows,job,controls}=jobPricingFixture(null)
 await m.load()
 m.jobRecord(job.id)
 await m.save()
 const w=rows.business_work[0]
 m.openDocument('invoice',w.id)
 await m.save()
 job.final_total=110
 await m.load()
 m.jobRecord(job.id)
 assert.equal(m.snapshot().form.values.agreed_amount,'120')
 assert.match(m.jobCharge().text,/110/)
 m.openDocument('invoice')
 await m.save('save',undefined,'issue')
 assert.match(m.snapshot().error,/final job total/)
 assert.equal(w.documents.invoice.status,'Draft')
 controls().flatMap(c=>c.items||[]).find(i=>i.label.includes('Use $110')).run()
 assert.equal(w.invoice_amount,120)
 assert.equal(m.snapshot().form.values.invoice_amount,'110')
 await m.save()
 assert.equal(w.agreed_amount,110)
 assert.equal(w.invoice_amount,110)
 assert.equal(rows.business_work.length,1)
})
test('a later job completion leaves issued versions and payments untouched',async()=>{
 const {m,rows,job,input}=jobPricingFixture(null)
 await m.load()
 m.jobRecord(job.id)
 await m.save()
 const w=rows.business_work[0]
 m.openDocument('invoice',w.id)
 await m.save('save',undefined,'issue')
 input('Amount received (NZD)','25')
 await m.save('save',undefined,'payment')
 const before=structuredClone(w)
 job.final_total=80
 const other=jobPricingFixture(80)
 other.rows.business_work.push(w)
 await other.m.load()
 other.m.jobRecord(job.id)
 assert.equal(other.m.jobCharge().action,'')
 assert.match(other.m.jobCharge().text,/issued invoice/i)
 other.m.applyJobCharge()
 assert.equal(other.m.snapshot().form.values.agreed_amount,'120')
 assert.equal(w.received_amount,25)
 assert.deepEqual(w,before)
})

test('applying the agreed job amount leaves itemised GST draft lines intact',async()=>{
 const {m,rows,job,controls}=jobPricingFixture(null)
 await m.load()
 m.jobRecord(job.id)
 await m.save()
 const w=rows.business_work[0]
 const lines=[{category:'Materials',description:'Pipe',quantity:'2',rate:'50',hourly:false}]
 w.documents={invoice:{lines,gst:'Add GST',status:'Draft',valid:'',contact:'',logo:''}}
 w.invoice_amount=115
 job.final_total=110
 await m.load()
 m.openDocument('invoice',w.id)
 m.applyJobCharge()
 assert.equal(m.snapshot().form.values.agreed_amount,'110')
 assert.equal(m.snapshot().form.values.invoice_amount,'115')
 assert.deepEqual(m.snapshot().form.doc.details.lines,lines)
 assert.equal(controls().some(c=>c.items?.some(i=>i.label==='Issue invoice')),false)
})

test('Completed can plan a repeat visit later without copying the charge or private notes',async()=>{
 const {rows,m}=fixture()
 rows.business_work.push({id:'first',title:'Topping',customer_id:'customer',location:'Kamo',site_id:'field',
  completed:true,entry_type:'work',repeat_rule:'once',notes:'Gate code',agreed_amount:120,invoice_amount:120,source_job_id:'job'})
 await m.load()
 m.nextVisit('first')
 const draft=m.snapshot().form
 assert.equal(draft.previous,'first')
 assert.equal(draft.source,undefined)
 assert.equal(draft.values.customer_id,'customer')
 assert.equal(draft.values.site_id,'field')
 assert.equal(draft.values.location,'Kamo')
 assert.equal(draft.values.title,'Topping')
 for(const key of ['day','notes','agreed_amount','invoice_amount'])assert.equal(draft.values[key],'')
 assert.equal(rows.business_work.length,1)
})
