import {formatDate,formatMoney} from './formatting.js'
import {addDays} from './requestedDate'
import type {Diary,Visit} from './business'

export const panels=['Equipment','Compliance','By area','Reports','Business Inbox'] as const
export type Panel=typeof panels[number]
export type Equipment={asset_id?:string|null;unavailable_until?:string|null;id:string;name:string;reference:string;due_date:string|null;notes:string;revision:number}
type Check=Equipment & {equipment_id:string|null}
export type Register={equipment:Equipment[];compliance:Check[]}

export function reminders(d:Diary,today:string){
 const soon=addDays(today,30)
 const machines=new Map(d.equipment?.map(e=>[e.id,e.name]))
 const list=[
  ...(d.equipment||[]).map(e=>({...e,kind:'equipment' as const,linked:''})),
  ...(d.compliance||[]).map(c=>({...c,kind:'compliance' as const,linked:machines.get(c.equipment_id||'')}))
 ].sort((a,b)=>(a.due_date||'z').localeCompare(b.due_date||'z')||a.name.localeCompare(b.name))
 return list.map(e=>{
  const day=e.due_date
  const label=e.kind==='equipment'?'Service':'Renewal'
  const due=!day?'No service date':day<today?label+' overdue':day===today?label+' due today':label+' due'
  return {...e,soon:!!day&&day<=soon,detail:[e.asset_id&&'Linked to My Property',e.unavailable_until&&e.unavailable_until>=today&&'Unavailable through '+formatDate(e.unavailable_until),day||!e.asset_id?due:'',day&&formatDate(day),e.linked,e.reference].filter(Boolean).join(' · ')}
 })
}

export function areaPlan(open:Visit[],first:string,today:string){
 const last=addDays(first,6)
 const areas=new Map<string,{name:string;items:Visit[];suggested?:string}>()
 for(const v of open){
  if(v.kind==='private'&&(v.entry_type==='followup'||v.week_of&&v.week_of!==first))continue
  if(v.day&&(v.day<first||v.day>last))continue
  const name=v.work_area?.trim().replace(/\s+/g,' ')||''
  const key=name.toLowerCase()
  if(!areas.has(key))areas.set(key,{name:name||'Area not set',items:[]})
  const group=areas.get(key)!
  group.items.push(v)
  if(key&&v.day&&v.day>=today&&!group.suggested&&!(v.kind==='booking'&&v.status==='cancellation_requested'))group.suggested=v.day
 }
 return {label:formatDate(first)+' – '+formatDate(last),groups:[...areas.values()]}
}

export function monthlyReport(all:Visit[],anchor:string,annual=false){
 const month=anchor.slice(0,annual?4:7)
 const work=all.filter((w):w is Extract<Visit,{kind:'private'}>=>w.kind==='private'&&w.entry_type!=='followup')
 const completed=work.filter(w=>w.completed&&(w.work_date||w.day)?.startsWith(month))
 const invoices=work.filter(w=>w.documents?.invoice?.status!=='Draft'&&w.invoice_amount&&w.invoice_date?.startsWith(month))
 const total=invoices.reduce((sum,w)=>sum+Math.round(Number(w.invoice_amount)*100),0)
 const paid=invoices.reduce((sum,w)=>sum+Math.round(Number(w.received_amount||0)*100),0)
 const missing=work.filter(w=>w.documents?.invoice?.status!=='Draft'&&w.invoice_amount&&!w.invoice_date).length
 const undated=work.filter(w=>w.completed&&!w.work_date&&!w.day).length
 const customers=new Set(completed.map(w=>w.customer_id||(w.connection_id?'member-'+w.connection_id:null)).filter(Boolean)).size
 const totals=[
  {label:'Jobs completed',value:String(completed.length)},
  {label:'Customers served',value:String(customers)},
  {label:'Invoices issued',value:String(invoices.length)},
  {label:'Invoiced',value:formatMoney(total/100)},
  {label:'Received so far',value:formatMoney(paid/100)},
  {label:'Outstanding',value:formatMoney((total-paid)/100)}
 ]
 const note='Private diary only. Jobs use the date worked or scheduled. NZD totals use invoice dates and include payments recorded later.'
 const warning=[missing&&missing+(missing===1?' undated invoice':' undated invoices'),undated&&undated+(undated===1?' undated completed job':' undated completed jobs')].filter(Boolean).join(' · ')
 const label=annual?month:new Date(month+'-01T12:00:00Z').toLocaleDateString('en-NZ',{month:'long',year:'numeric',timeZone:'UTC'})
 return {label,totals,note,warning,completed,invoices,customers,invoiced:total/100}
}

export function operationList(items:ReturnType<typeof reminders>,panel:Panel){
 const machines=panel==='Equipment'
 return {
  list:items.filter(e=>e.kind===(machines?'equipment':'compliance')),
  form:machines?'equipment' as const:'compliance' as const,
  label:machines?'+ Add equipment':'+ Add renewal',
  hint:machines?'Track machinery, vehicles and tools. Assign equipment when adding work.':'Track expiry dates for licences, insurance and inspections. Update each date after renewal.'
 }
}
export const areaHint='Open visits this week and work still to arrange. Use the same town or area on private jobs to plan a trip. Open a job to set its date.'
