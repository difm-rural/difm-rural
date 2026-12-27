import {quoteState,type Documents} from './businessDocuments'
import {formatDate,formatMoney} from './formatting.js'
import {moneyInputError} from './postingMoney'
import {nzCalendarDay} from './postingDates'
import type {Diary,Visit} from './business'

export type Billing={
 documents?:Documents
 work_done:string|null
 work_date:string|null
 quote_date:string|null
 quote_details:string|null
 quote_ref:string|null
 invoice_date:string|null
 invoice_terms:string|null
 quote_amount:number|null
 agreed_amount:number|null
 invoice_amount:number|null
 invoice_ref:string|null
 invoice_due:string|null
 received_amount:number|null
}
type Values=Record<string,string>
export const billingFields=[
 {key:'work_date',label:'Date worked',type:'date',size:10},
 {key:'work_done',label:'Work carried out · shown on invoices and work records',type:'notes',size:1200},
 {key:'quote_amount',label:'Quoted amount',type:'money',size:11},
 {key:'quote_date',label:'Quote date',type:'date',size:10},
 {key:'quote_ref',label:'Quote number',type:'text',size:80},
 {key:'quote_details',label:'Scope and terms for customer',type:'notes',size:1200},
 {key:'agreed_amount',label:'Agreed amount',type:'money',size:11},
 {key:'invoice_amount',label:'Invoice total',type:'money',size:11},
 {key:'invoice_ref',label:'Invoice number',type:'text',size:80},
 {key:'invoice_date',label:'Invoice date',type:'date',size:10},
 {key:'invoice_terms',label:'Payment instructions for customer',type:'notes',size:600},
 {key:'invoice_due',label:'Payment due',type:'date',size:10},
 {key:'received_amount',label:'Total received so far',type:'money',size:11}
] as const
export const billingHint='NZD · Enter the amounts you agreed directly. Nothing is sent to the customer. Leave unused fields blank.'
export function hasBilling(v:Values){
 return billingFields.some(f=>!!v[f.key]?.trim())
}
export function billingError(v:Values){
 if(!hasBilling(v))return ''
 if(v.entry_type==='followup')return 'Clear the billing details before changing this to a follow-up.'
 for(const f of billingFields){
  if(f.type!=='money')continue
  const error=moneyInputError(v[f.key],f.label,f.key==='received_amount'||f.key==='agreed_amount',true,f.key==='agreed_amount'?99999999.99:undefined)
  if(error)return error
 }
 for(const f of billingFields){
  const date=v[f.key]
  if(f.type==='date'&&date&&(!/^\d{4}-\d\d-\d\d$/.test(date)||!nzCalendarDay(date)||date<'1900-01-01'||date>'9900-12-31'))return 'Check the date for '+f.label.toLowerCase()+'.'
 }
 if(v.invoice_due&&v.invoice_date&&v.invoice_due<v.invoice_date)return 'Payment cannot be due before the invoice date.'
 if(!v.quote_amount&&(v.quote_ref||v.quote_date||v.quote_details))return 'Enter the quoted amount first.'
 if(!v.invoice_amount&&(v.invoice_terms||v.invoice_date||v.invoice_ref||v.invoice_due||v.received_amount))return 'Enter the invoice total first.'
 if(Number(v.received_amount)>Number(v.invoice_amount))return 'The amount received cannot exceed the invoice total.'
 return ''
}
export function billingBody(v:Values){
 return Object.fromEntries(billingFields.map(({key,type})=>[key,!v[key]?null:type==='money'?Number(v[key]):v[key]]))
}
export const sections=['Work record','Quote','Invoice'] as const
export type Section=typeof sections[number]
export function sectionFor(key:string):Section{
 if(key.startsWith('work_'))return 'Work record'
 if(key.startsWith('quote_')||key==='agreed_amount')return 'Quote'
 return 'Invoice'
}
export function initialSection(v:Values):Section|undefined{
 if(v.invoice_amount)return 'Invoice'
 if(v.agreed_amount||v.quote_amount)return 'Quote'
 if(v.work_date||v.work_done)return 'Work record'
}
export function preview(d:Diary,v:Values,section:Section){
 const name=d.settings?.name
 const customer=v.connection_id?(d.connections.find(c=>c.id===v.connection_id)?.name||[...(d.market||[]),...(d.past||[])].find(job=>job.requester_id===v.connection_id)?.customer):d.customers.find(c=>c.id===v.customer_id)?.name
 if(!name||!customer||!v.title?.trim())return {error:'Add a business name in settings, select a customer and enter a work description before sharing.'}
 const error=billingError(v)
 if(error)return {error}
 const lines=[section.toUpperCase(),name,'For '+customer,'',v.title.trim()]
 if(section==='Quote'){
  if(!v.quote_amount||!v.quote_date)return {error:'Add a quote date and amount to preview.'}
  lines.push(v.quote_details,'',v.quote_ref,'Quoted '+formatDate(v.quote_date),'Quote total (NZD) '+formatMoney(v.quote_amount))
 }else{
  if(section==='Work record'&&(!v.work_date||!v.work_done))return {error:'Add the date worked and work carried out to preview.'}
  if(v.work_date)lines.push('Work date '+formatDate(v.work_date))
  if(v.work_done)lines.push(v.work_done)
  if(section==='Invoice'){
   if(!v.invoice_date||!v.invoice_ref?.trim()||!v.invoice_amount)return {error:'Add an invoice date, number and total to preview.'}
   lines.push('','Invoice '+v.invoice_ref+' · '+formatDate(v.invoice_date),'Total (NZD) '+formatMoney(v.invoice_amount))
   if(Number(v.received_amount))lines.push('Received '+formatMoney(v.received_amount))
   const balance=cents(Number(v.invoice_amount))-cents(Number(v.received_amount))
   lines.push(balance?'Balance due '+formatMoney(balance/100):'Paid in full')
   if(balance&&v.invoice_due)lines.push('Due '+formatDate(v.invoice_due))
   if(balance&&v.invoice_terms)lines.push(v.invoice_terms)
  }
 }
 return {text:lines.join('\n')}
}
export const billingFilters=['All','Draft','Ready','Sent','Accepted','Declined','Expired','Issued','Partially paid','Quoted','Agreed','To invoice','Outstanding','Overdue','Paid'] as const
export type BillingFilter=typeof billingFilters[number]
const cents=(n:number|null)=>Math.round((n||0)*100)
export function bill(v:Visit,today:string){
 if(v.kind!=='private'||v.entry_type==='followup')return null
 const draft=v.documents?.invoice?.status==='Draft'
 const total=draft?0:cents(v.invoice_amount),received=draft?0:cents(v.received_amount),balance=total-received
 const quote=quoteState(v,today)
 // A waived fee must not fall back to a previous quote.
 if(v.agreed_amount===0&&!v.invoice_amount)return null
 const price=cents(v.invoice_amount)||cents(v.agreed_amount)||cents(v.quote_amount)
 if(!price)return null
 const overdue=balance>0&&!!v.invoice_due&&v.invoice_due<today
 const stage=draft?'Draft':total?(balance===0?'Paid':overdue?'Overdue':received?'Partially paid':'Issued'):
  v.agreed_amount&&v.completed?'To invoice':quote||(v.agreed_amount?'Agreed':'Quoted')
 const detail=[stage==='Draft'?(draft?'Invoice draft':'Quote draft'):stage,formatMoney((balance||price)/100),v.invoice_amount?v.invoice_ref:v.quote_ref,
  balance>0&&received>0&&formatMoney(received/100)+' received',
  balance>0&&v.invoice_due&&'Due '+formatDate(v.invoice_due)].filter(Boolean).join(' · ')
 return {stage,detail,balance,received,overdue,due:v.invoice_due||'z',visit:v}
}
export function billingSummary(visits:Visit[],today:string){
 const records=visits.map(v=>bill(v,today)).filter(b=>b!==null)
  .sort((a,b)=>Number(b.balance>0)-Number(a.balance>0)||a.due.localeCompare(b.due))
 const pending=records.filter(b=>b.balance>0)
 const total=(items:typeof records,key:'balance'|'received')=>formatMoney(items.reduce((sum,b)=>sum+b[key],0)/100)
 const totals=[
  {label:'Outstanding',value:total(pending,'balance')},
  {label:'Overdue',value:total(pending.filter(b=>b.overdue),'balance')},
  {label:'Received',value:total(records,'received')}
 ]
 function filter(stage:BillingFilter,search:string){
  const query=search.trim().toLowerCase()
  return records.filter(b=>(stage==='All'||quoteState(b.visit,today)===stage||stage===b.stage||(stage==='Partially paid'&&b.received>0&&b.balance>0)||(stage==='Quoted'&&!!b.visit.quote_amount)||(stage==='Agreed'&&!!b.visit.agreed_amount&&!b.visit.completed&&!b.visit.invoice_amount)||(stage==='Outstanding'&&b.balance>0))
   &&[b.visit.title,b.visit.customer,b.visit.invoice_ref,b.visit.quote_ref].join(' ').toLowerCase().includes(query))
 }
 return {records,totals,filter}
}

export function billingTarget(v:Extract<Visit,{kind:'private'}>,filter:BillingFilter){
 if(v.quote_amount&&['Quoted','Accepted','Sent','Ready','Declined','Expired'].includes(filter))return 'quote'
 if(v.invoice_amount||v.completed)return 'invoice'
 return v.quote_amount?'quote':'work'
}
