import {shiftMonth,type Diary,type Visit} from './business'
import {monthlyReport,reminders} from './businessOperations'
import {billingSummary} from './businessBilling'
import {formatDate,formatMoney} from './formatting.js'
import {addDays} from './requestedDate'
import {businessPdf} from './businessPdf'

export const periods=['Overview','Completed work','Invoices','Payments','Customers','Areas','Machine use'] as const
export const current=['Outstanding','To invoice','Forward work','Renewals'] as const
export type ReportName=typeof periods[number]|typeof current[number]
type Work=Extract<Visit,{kind:'private'}>
type Cells=Record<string,string|number>
type Row={cells:Cells;visit?:Visit;edit?:'equipment'|'compliance';id?:string}
type Use={machine_id:string;hours:number|null;cost:number|null}
type Query=PromiseLike<{error:unknown;data:Use[]|null}>&{
 eq:(key:string,value:string)=>Query;gte:(key:string,value:string)=>Query;lt:(key:string,value:string)=>Query
 order:(key:string)=>Query;range:(first:number,last:number)=>Query
}
export async function equipmentUsage(client:unknown,owner:string,anchor:string,annual:boolean){
 const from=annual?anchor.slice(0,4)+'-01-01':anchor.slice(0,7)+'-01'
 const to=shiftMonth(from,annual?12:1)
 const db=client as {from:(table:string)=>{select:(keys:string)=>Query}}
 const rows:Use[]=[]
 for(;;){
  const {data,error}=await db.from('equipment_log').select('machine_id,hours,cost')
   .eq('owner_id',owner).eq('side','Business').gte('day',from).lt('day',to)
   .order('id').range(rows.length,rows.length+499)
  if(error||!data)throw Error('Equipment history unavailable')
  rows.push(...data)
  if(data.length<500)return rows
 }
}
const cents=(n?:number|null)=>Math.round((n||0)*100)
const customer=(w:Work)=>w.customer_id||(w.connection_id?'member-'+w.connection_id:'')
const worked=(w:Work)=>w.work_date||w.day||''
const identity=(w:Visit)=>({Customer:w.customer||'Unassigned',Work:w.title})
const invoice=(w:Work)=>({...identity(w),Invoice:w.invoice_ref||'',Issued:w.invoice_date||'',Due:w.invoice_due||'',
 'Invoiced NZD':w.invoice_amount||0,'Paid NZD':w.received_amount||0,'Balance NZD':(cents(w.invoice_amount)-cents(w.received_amount))/100})
function payments(work:Work[],prefix:string){
 let undated=0,total=0
 const rows:Row[]=[]
 for(const w of work){
  if(!w.invoice_amount||w.documents?.invoice?.status==='Draft')continue
  let remaining=cents(w.received_amount)
  for(const p of w.documents?.payments||[]){
   remaining-=cents(p.amount)
   if(!p.date.startsWith(prefix))continue
   total+=cents(p.amount)
   rows.push({visit:w,cells:{Date:p.date,...identity(w),Invoice:w.invoice_ref||'','Received NZD':p.amount}})
  }
  undated+=Math.max(0,remaining)
 }
 rows.sort((a,b)=>String(b.cells.Date).localeCompare(String(a.cells.Date)))
 return {rows,total:total/100,undated:undated/100}
}
export function businessReport(d:Diary,all:Visit[],today:string,anchor:string,annual:boolean,name:ReportName,usage?:Use[],local=false){
 const live=current.some(n=>n===name)
 const base=monthlyReport(all,anchor,annual)
 const prefix=anchor.slice(0,annual?4:7)
 const work=all.filter((v):v is Work=>v.kind==='private'&&v.entry_type!=='followup')
 const cash=payments(work,prefix)
 const rows:Row[]=[]
 const totals:{label:string;value:string}[]=[]
 const stat=(label:string,value:string|number)=>totals.push({label,value:String(value)})
 const missing=cash.undated?'Across the diary, '+formatMoney(cash.undated)+' in undated receipts is excluded from dated cash totals.':''
 const period=live?'As of '+formatDate(today):base.label
 let note='',warning=''
 if(name==='Overview'){
  note='Completed jobs use the work date or scheduled date. Invoice balances reflect all payments to date. Cash uses the payment date, even for older invoices.'
  warning=[base.warning&&'Excluded across the diary · '+base.warning,missing].filter(Boolean).join(' · ')
  stat('Cash received',formatMoney(cash.total))
  totals.push(...base.totals.map(t=>t.label==='Received so far'?{...t,label:'Paid on these invoices'}:
   t.label==='Outstanding'?{...t,label:'Still owed on these invoices'}:t))
  for(const step of annual?[0,-12]:[0,-1,-12]){
   const date=shiftMonth(anchor,step)
   const r=step===0?base:monthlyReport(all,date,annual)
   const paid=step===0?cash:payments(work,date.slice(0,annual?4:7))
   rows.push({cells:{Period:r.label,Jobs:r.completed.length,Customers:r.customers,
    'Invoiced NZD':r.invoiced,'Cash NZD':paid.total}})
  }
 }else if(name==='Payments'){
  note='Individual receipts by payment date, including part payments.'
  warning=missing
  stat('Cash received',formatMoney(cash.total))
  stat('Payments',cash.rows.length)
  rows.push(...cash.rows)
 }else if(name==='Invoices'){
  note='Issued in this period, with current balances. Drafts excluded.'
  totals.push(...base.totals.slice(2))
  for(const w of base.invoices)rows.push({visit:w,cells:invoice(w)})
 }else if(name==='Completed work'){
  note='By date worked, falling back to scheduled date. Blank hours were not recorded.'
  stat('Jobs',base.completed.length)
  stat('Labour hours',base.completed.reduce((n,w)=>n+cents(w.actual_hours),0)/100)
  for(const w of base.completed)rows.push({visit:w,cells:{Date:worked(w),...identity(w),Area:w.work_area||'',Hours:w.actual_hours??'',Invoice:w.invoice_ref||''}})
 }else if(name==='Outstanding'){
  note='All unpaid and part-paid invoices, earliest due first. Open an invoice to record a payment.'
  const bills=billingSummary(all,today)
  totals.push(...bills.totals.slice(0,2))
  for(const b of bills.records)if(b.balance>0)rows.push({visit:b.visit,cells:{Status:b.stage,...invoice(b.visit)}})
 }else if(name==='To invoice'){
  note='Review completed work with no issued invoice, including drafts and jobs with no price. Open a job to prepare its invoice.'
  let amount=0
  for(const w of work)if(w.completed&&w.agreed_amount!==0&&(!w.invoice_amount||w.documents?.invoice?.status==='Draft')){
   amount+=cents(w.agreed_amount)
   rows.push({visit:w,cells:{Date:worked(w),...identity(w),Status:w.invoice_amount?'Draft':'No invoice','Agreed NZD':w.agreed_amount??''}})
  }
  stat('Jobs to review',rows.length)
  stat('Known agreed charges',formatMoney(amount/100))
 }else if(name==='Forward work'){
  note='Scheduled visits from today through the next 30 days, including accepted jobs and confirmed bookings. Flexible weeks and follow-ups are excluded.'
  const end=addDays(today,30)
  const linked=new Set(work.filter(w=>w.day&&!w.completed).map(w=>w.source_job_id))
  for(const v of all){
   if(!v.day||v.day<today||v.day>end)continue
   if(v.kind==='private'?v.completed||v.entry_type==='followup'||v.week_of:
    v.status==='awaiting_completion'||v.status==='cancellation_requested'||v.kind==='job'&&linked.has(v.id))continue
   rows.push({visit:v,cells:{Date:v.day,...identity(v),Area:v.work_area||'',Source:v.kind==='private'?'Diary':v.kind==='job'?'Job':'Booking'}})
  }
  stat('Visits',rows.length)
  stat('Days booked',new Set(rows.map(r=>r.cells.Date)).size)
 }else if(name==='Renewals'){
  note='Business servicing and compliance overdue or due within 30 days. Manage linked meter targets in My Property.'
  for(const e of reminders(d,today))if(e.soon&&e.due_date)rows.push({edit:e.kind,id:e.id,cells:{Due:e.due_date,Item:e.name,
   Type:e.kind==='equipment'?'Service':'Renewal',Equipment:e.linked||'',Status:e.due_date<today?'Overdue':'Upcoming'}})
  stat('Due or overdue',rows.length)
  stat('Overdue',rows.filter(r=>r.cells.Status==='Overdue').length)
 }else if(name==='Machine use'){
  note=usage?'Business log entries only. Machine hours exclude labour and private property use.':'Visit readings only. Connect and sync for manual entries and costs.'
  const logs=usage??work.filter(w=>w.machine_use&&w.equipment_id&&worked(w).startsWith(prefix)).map(w=>({machine_id:w.equipment_id!,hours:w.machine_use!.hours,cost:null}))
  const groups=new Map<string,{hours:number;cost:number;entries:number}>()
  for(const l of logs){
   const g=groups.get(l.machine_id)||{hours:0,cost:0,entries:0}
   g.hours+=cents(l.hours);g.cost+=cents(l.cost);g.entries++
   groups.set(l.machine_id,g)
  }
  for(const e of d.equipment||[]){
   const g=groups.get(e.id)
   if(g)rows.push({cells:{Machine:e.name,Entries:g.entries,'Machine hours':g.hours/100,...(usage?{'Costs NZD':g.cost/100}:{})}})
  }
  stat('Machine hours',logs.reduce((n,l)=>n+cents(l.hours),0)/100)
  if(usage)stat('Logged costs',formatMoney(logs.reduce((n,l)=>n+cents(l.cost),0)/100))
 }else{
  const byArea=name==='Areas'
  note=byArea?'Completed diary work grouped by town or area. Hours include recorded labour only.':'Customers with completed work in this period. Repeat means two or more completed diary visits through the end of this period.'
  const counts=new Map<string,number>()
  for(const w of work)if(w.completed&&worked(w)&&worked(w).slice(0,prefix.length)<=prefix)counts.set(customer(w),(counts.get(customer(w))||0)+1)
  const groups=new Map<string,Work[]>()
  for(const w of base.completed){
   const key=byArea?w.work_area?.trim().replace(/\s+/g,' ').toLowerCase()||'':customer(w)
   if(!byArea&&!key)continue
   if(!groups.has(key))groups.set(key,[])
   groups.get(key)!.push(w)
  }
  let repeat=0
  for(const [key,list] of groups){
   const regular=(counts.get(key)||0)>1
   if(regular)repeat++
   const cells:Cells=byArea?{Area:list[0].work_area?.trim()||'Area not set'}:{Customer:list[0].customer||'Former customer',Repeat:regular?'Yes':'No'}
   rows.push({cells:{...cells,Jobs:list.length,'Labour hours':list.reduce((n,w)=>n+cents(w.actual_hours),0)/100,'Last visit':list.map(worked).sort().pop()!}})
  }
  rows.sort((a,b)=>Number(b.cells.Jobs)-Number(a.cells.Jobs))
  stat(name,rows.length)
  if(!byArea)stat('Repeat customers',repeat)
 }
 if(local)warning=['Device snapshot. Sync before relying on these figures.',warning].filter(Boolean).join(' ')
 return {name,period,live,rows,totals,note,warning,business:d.settings?.name||'My Business',today,key:live?today:prefix}
}
export type Report=ReturnType<typeof businessReport>
export function reportValue(key:string,value:string|number){
 if(['Date','Due','Issued','Last visit'].includes(key))return formatDate(value)
 return key.endsWith(' NZD')?formatMoney(value):String(value)
}
export function rowText(cells:Cells){
 return Object.entries(cells).filter(([,v])=>v!=='').map(([k,v])=>{
  const label=k.replace(' NZD','')
  const value=reportValue(k,v)
  return ['Customer','Work','Item','Machine','Area','Period','Date','Status'].includes(k)?value:label+' '+value
 }).join(' · ')
}
function csvCell(value:string|number){
 if(typeof value==='number')return String(value)
 const text=value.replace(/[\x00-\x1f]/g,' ')
 return '"'+(/^\s*[=+@-]/.test(text)?"'":'')+text.replace(/"/g,'""')+'"'
}
export function reportFile(r:Report,format:'CSV'|'PDF'){
 const name='business-'+r.name.toLowerCase().replace(/ /g,'-')+'-'+r.key+'.'+format.toLowerCase()
 if(format==='CSV'){
  const headers=Object.keys(r.rows[0]?.cells||{})
  const data=[['Business','Report','Period','Snapshot date','Notes',...headers],...r.rows.map(({cells})=>[r.business,r.name,r.period,r.today,[r.note,r.warning].filter(Boolean).join(' '),...headers.map(k=>cells[k]??'')])]
  return {name,mime:'text/csv',content:'\ufeff'+data.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n'}
 }
 const lines=[r.business,r.name+' / '+r.period,'Prepared '+formatDate(r.today),r.note,r.warning].filter(Boolean)
 const rows:Record<number,{label:string;price:string;total:boolean}>={}
 for(const t of r.totals){
  rows[lines.length]={label:t.label,price:t.value,total:true}
  lines.push('')
 }
 lines.push('',...r.rows.map(row=>rowText(row.cells)))
 const text=lines.map(line=>line.replace(/[\r\n\t]/g,' ')).join('\n')
 return {name,mime:'application/pdf',content:businessPdf({version:1,logo:'',ref:name,date:r.today,rows,text})}
}

export type UsageSnapshot={diary:Diary;anchor:string;annual:boolean;logs?:Use[]}
export function loadUsage(client:unknown,owner:string,diary:Diary,anchor:string,annual:boolean,apply:(snapshot:UsageSnapshot)=>void){
 let active=true
 const finish=(logs?:Use[])=>{if(active)apply({diary,anchor,annual,logs})}
 equipmentUsage(client,owner,anchor,annual).then(finish,()=>finish())
 return ()=>{active=false}
}
export function reportView(d:Diary,all:Visit[],today:string,anchor:string,annual:boolean,name:ReportName,local:boolean,snapshot?:UsageSnapshot){
 const ready=!local&&snapshot?.diary===d&&snapshot.anchor===anchor&&snapshot.annual===annual?snapshot:undefined
 const loading=name==='Machine use'&&!local&&!ready
 const report=businessReport(d,all,today,anchor,annual,name,ready?.logs,local)
 return {...report,loading,invoice:['Outstanding','Invoices','Payments','To invoice'].includes(name)}
}
export const reportGroups=[{title:'Current work',options:current},{title:'By period',options:periods}]
export const exportHint='Only this report is exported. It may include customer names, job titles and amounts.'
