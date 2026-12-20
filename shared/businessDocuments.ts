import {businessPdf} from './businessPdf'
import type {Diary,Draft} from './business'
import {formatMoney,formatDate} from './formatting.js'
import {moneyInputError} from './postingMoney'
import {nzCalendarDay} from './postingDates'
import {addDays} from './requestedDate'

export type Kind='quote'|'invoice'
export const categories=['Labour','Materials','Machinery','Travel'] as const
export const taxes=['No GST','GST included','Add GST'] as const
export type Line={category:typeof categories[number];description:string;quantity:string;rate:string;hourly:boolean}
export type PrintRow={label:string;units?:string;price:string;total?:boolean}
export type Copy={rows:Record<number,PrintRow>;version:1;ref:string;date:string;text:string;logo:string}
export type Payment={date:string;amount:number}
type Details={base?:string;lines:Line[];gst:typeof taxes[number];contact:string;logo:string;valid:string;status:'Draft'|'Ready'|'Sent'|'Accepted'|'Declined'|'Issued'}
export type Documents={standalone?:boolean;quote?:Details;invoice?:Details;copies?:Partial<Record<Kind,Copy[]>>;payments?:Payment[]}
export type Editing={kind:Kind;details:Details;payment:string;paidOn:string}
type Work=Diary['work'][number]
type Values=Draft['values']
const cents=(n:string|number)=>Math.round(Number(n)*100)
export function lineTotal(l:Line){return Math.round(cents(l.quantity)*cents(l.rate)/100)}
export function totals(d:Details,amount:string){
 const sum=d.lines.length?d.lines.reduce((n,l)=>n+lineTotal(l),0):cents(d.base??amount)
 const gst=d.gst==='No GST'?0:Math.round(sum*15/(d.gst==='Add GST'?100:115))
 const total=sum+(d.gst==='Add GST'?gst:0)
 return {net:total-gst,gst,total}
}
function suggest(data:Diary,kind:Kind){
 const refs=new Set(data.work.map(w=>w[kind==='invoice'?'invoice_ref':'quote_ref']?.toUpperCase()))
 let n=1
 const ref=()=>(kind==='invoice'?'INV-':'Q-')+String(n).padStart(4,'0')
 while(refs.has(ref()))n++
 return ref()
}
export function startDocument(data:Diary,f:Draft,kind:Kind,today:string):Draft{
 const values={...f.values}
 const docs=data.work.find(w=>w.id===f.id)?.documents
 const existing=docs?.[kind]
 const prior=data.work.filter(w=>w.documents?.[kind]).sort((a,b)=>(b[kind==='invoice'?'invoice_date':'quote_date']||'').localeCompare(a[kind==='invoice'?'invoice_date':'quote_date']||''))[0]?.documents?.[kind]
 const oldInvoice=kind==='invoice'&&!!values.invoice_amount
 const details:Details=existing||{lines:[],gst:'No GST',contact:prior?.contact||'',logo:prior?.logo||'',valid:'',status:oldInvoice?'Issued':'Draft'}
 values[kind+'_ref']||=suggest(data,kind)
 values[kind+'_date']||=today
 if(kind==='invoice'&&!oldInvoice){
  values.invoice_amount=values.agreed_amount||''
  values.invoice_due=addDays(today,14)
  const q=docs?.quote
  if(q?.status==='Accepted'&&Number(values.agreed_amount)===Number(values.quote_amount)){
   Object.assign(details,{base:q.base,lines:q.lines,contact:q.contact,logo:q.logo,gst:q.gst})
  }
 }
 if(kind==='quote'&&!existing&&!values.quote_amount)details.valid=addDays(today,30)
 return {...f,quote:kind==='quote',invoice:kind==='invoice',values,doc:{kind,details,payment:'',paidOn:today}}
}
export function quoteState(w:Work,today:string){
 const q=w.documents?.quote
 return q&&q.status!=='Accepted'&&q.status!=='Declined'&&q.valid&&q.valid<today?'Expired':q?.status
}
export function docError(v:Values,d:Details,kind:Kind){
 if(d.valid&&(!/^\d{4}-\d\d-\d\d$/.test(d.valid)||!nzCalendarDay(d.valid)||d.valid<v.quote_date))return 'Check the quote validity date.'
 if(!d.lines.length&&d.base!==undefined){
  const e=moneyInputError(d.base,'Fixed price')
  if(e)return e
 }
 if(totals(d,v[kind+'_amount']).total!==cents(v[kind+'_amount']))return 'Check the document total.'
 if(d.lines.length>30)return 'Use up to 30 items.'
 for(const l of d.lines){
  const err=moneyInputError(l.quantity,'Quantity',false,false,99999)||moneyInputError(l.rate,'Rate')
  if(err)return err
  if(!lineTotal(l))return 'Each item must total at least one cent.'
 }
 if(d.logo&&(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(d.logo)||d.logo.length>32000))return 'Choose a smaller logo.'
 return moneyInputError(v[kind+'_amount'],'Total')
}
export function makeCopy(data:Diary,v:Values,edit:Editing,revision:number):{copy?:Copy;error?:string}{
 const {kind,details:d}=edit
 const ref=v[kind+'_ref']?.trim(),date=v[kind+'_date']
 const business=data.settings?.name
 const customer=v.connection_id?(data.connections.find(c=>c.id===v.connection_id)?.name||[...data.market,...(data.past||[])].find(w=>w.requester_id===v.connection_id)?.customer):data.customers.find(c=>c.id===v.customer_id)?.name
 if(!business||!customer||!v.title.trim()||!date||!ref)return {error:'Add your business name in settings, a customer, description, date and number before issuing.'}
 const error=docError(v,d,kind)
 if(error)return {error}
 const {net,gst,total}=totals(d,v[kind+'_amount'])
 const money=(n:number)=>formatMoney(n/100)
 const lines=[kind.toUpperCase()+'   '+ref+'   /   v'+revision,business,d.contact,'For '+customer,formatDate(date),v.title.trim()]
 if(kind==='invoice')lines.push(v.work_date&&'Work date '+formatDate(v.work_date),v.work_done)
 else lines.push(v.quote_details)
 const rows:Record<number,PrintRow>={}
 const printed=lines.filter(Boolean)
 function price(label:string,value:number,units?:string,total=false){
  const price=money(value)
  rows[printed.join('\n').split('\n').length]={label,units,price,total}
  printed.push([label,units,price].filter(Boolean).join('  ·  '))
 }
 for(const l of d.lines)price([l.category,l.description].filter(Boolean).join(' · '),lineTotal(l),l.quantity+(l.hourly?' h':'')+' x '+formatMoney(l.rate))
 if(d.gst!=='No GST'){
  price('Subtotal excluding GST',net)
  price('GST 15%',gst)
 }
 price('Total NZD',total,undefined,true)
 if(kind==='quote')printed.push(d.valid&&'Valid until '+formatDate(d.valid))
 else{
  const received=cents(v.received_amount||0)
  if(received){
   price('Received',received)
   price('Balance due',total-received)
  }
  if(received<total)printed.push(v.invoice_due&&'Due '+formatDate(v.invoice_due),v.invoice_terms)
 }
 return {copy:{version:1,ref,date,rows,text:printed.filter(Boolean).join('\n'),logo:d.logo}}
}
export type Action='draft'|'issue'|'Sent'|'Accepted'|'Declined'|'payment'
export function updateDocuments(data:Diary,f:Draft,v:Values,today:string,action:Action):{error?:string;documents?:Documents}{
 const {kind,details,payment,paidOn}=f.doc!
 const original=data.work.find(w=>w.id===f.id)
 const docs={...original?.documents}
 if(!f.revision&&!v.day&&!f.source&&!f.completed)docs.standalone=true

 const copies=docs.copies?.[kind]||[]
 const error=docError(v,details,kind)
 if(error)return {error}
 const previous=docs[kind]
 const invoice=kind==='invoice'
 const issued=copies.length>0||!!(invoice&&original?.invoice_amount&&previous?.status!=='Draft')
 if(action==='draft'&&issued)return {error:'Issue a revision to change this document.'}
 if(action==='draft'||action==='issue'){
  docs[kind]={...details,status:action==='draft'?'Draft':invoice?'Issued':'Ready'}
  if(action==='issue'){
   const result=makeCopy(data,v,f.doc!,copies.length+1)
   if(!result.copy)return {error:result.error}
   try{businessPdf(result.copy)}catch{return {error:'Unable to create the PDF. Check the logo and remove unsupported characters such as emoji.'}}
   docs.copies={...docs.copies,[kind]:[...copies,result.copy]}
  }
 }else if(action==='payment'){
  const error=moneyInputError(payment,'Payment')
  if(!invoice||!issued||error)return {error:error||'Issue the invoice first.'}
  if(!/^\d{4}-\d\d-\d\d$/.test(paidOn)||!nzCalendarDay(paidOn)||paidOn>today||paidOn<'1900-01-01')return {error:'Choose a valid payment date up to today.'}
  const total=cents(v.received_amount||0)+cents(payment)
  if(total>cents(v.invoice_amount))return {error:'Payment exceeds the balance.'}
  v.received_amount=String(total/100)
  docs.payments=[...(docs.payments||[]),{date:paidOn,amount:Number(payment)}]
 }else{
  if(invoice||!previous||!copies.length||!['Ready','Sent'].includes(previous.status))return {error:'Finalise the quote first.'}
  if(action!=='Accepted')v.day=original?.day||''
  if(action==='Accepted'){
   if(previous.valid&&previous.valid<today)return {error:'Revise this expired quote before accepting.'}
   if(!v.day)return {error:'Choose the scheduled work date.'}
   v.agreed_amount=v.quote_amount
  }
  docs.quote={...previous,status:action}
 }
 if(v.day||f.completed)docs.standalone=false
 if(new TextEncoder().encode(JSON.stringify(docs)).length>1850000)return {error:'This record has reached its version limit. Remove the new logo or start another record.'}
 return {documents:docs}
}
