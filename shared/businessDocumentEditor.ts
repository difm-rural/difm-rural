import type {BusinessModel,Field} from './business'
import {categories,taxes,lineTotal,totals,makeCopy,quoteState,type Action,type Line,type Copy} from './businessDocuments'
import {formatDate,formatMoney} from './formatting.js'
import {billingFields} from './businessBilling'

type Option={label:string;run:()=>void;selected?:boolean;primary?:boolean}
type Control=
 | {type:'title'|'note'|'preview';text:string}
 | {type:'field';field:Field}
 | {type:'options';items:Option[]}
 | {type:'copy';copy:Copy;label:string}
 | {type:'logo';value:string;change:(value:string)=>void}
 | {type:'input';label:string;value:string;size:number;change:(value:string)=>void;format?:'money'|'date'|'notes'}

export function documentEditor(m:BusinessModel,revise:boolean){
 const s=m.snapshot(),f=s.form!,data=s.data!,v=f.values,edit=f.doc!
 const {kind,details:d}=edit
 const invoice=kind==='invoice',amount=kind+'_amount'
 const row=data.work.find(w=>w.id===f.id),docs=row?.documents
 const copies=docs?.copies?.[kind]||[]
 const issued=!!copies.length||!!(invoice&&row?.invoice_amount&&d.status!=='Draft')
 const locked=issued&&!revise
 const controls:Control[]=[]
 const title=(text:string)=>controls.push({type:'title',text})
 const note=(text:string)=>controls.push({type:'note',text})
 const options=(...items:Option[])=>controls.push({type:'options',items})
 const save=(label:string,action:Action,primary=false)=>({label,primary,run:()=>void m.save('save',undefined,action)})
 const input=(label:string,value:string,size:number,change:(value:string)=>void,format?:'notes'|'money'|'date')=>controls.push({type:'input',label,value,size,change,format})
 function field(key:string){controls.push({type:'field',field:billingFields.find(b=>b.key===key)!})}
 function patch(changes:Partial<typeof d>){m.modifyDocument({...edit,details:{...d,...changes}})}
 const status=invoice?(row?.invoice_amount&&issued?(Number(v.received_amount)===Number(v.invoice_amount)?'Paid':v.invoice_due&&v.invoice_due<s.today?'Overdue':Number(v.received_amount)?'Partially paid':'Issued'):d.status):row&&quoteState(row,s.today)||d.status
 const balance=Math.round(Number(v.invoice_amount)*100)-Math.round(Number(v.received_amount)*100)
 const charge=m.jobCharge()
 if(charge){
  note(charge.text)
  if(charge.action)options({label:charge.action,run:m.applyJobCharge})
 }
 if(locked){
  title([v[kind+'_ref'],status,formatMoney(v[amount])].filter(Boolean).join(' · '))
  note(v.title)
  if(copies.length){
   const latest=copies[copies.length-1]
   controls.push({type:'preview',text:latest.text})
   if(s.sync?.pending||s.sync?.conflict||s.sync?.storageError)note('Sync your saved version before sharing.')
   else copies.slice().reverse().forEach((copy,i)=>controls.push({type:'copy',copy,label:'v'+(copies.length-i)+' · '+formatDate(copy.date)}))
  }else note('Imported invoice. Review and issue a saved copy to share it.')
  if(invoice){
   title('Balance due · '+formatMoney(balance/100))
   const payments=docs?.payments||[]
   const prior=Math.round(Number(v.received_amount)*100)-payments.reduce((sum,p)=>sum+Math.round(p.amount*100),0)
   if(prior>0)note('Previously received · '+formatMoney(prior/100))
   for(const p of payments)note(formatDate(p.date)+' · '+formatMoney(p.amount))
   if(balance>0){
    input('Amount received (NZD)',edit.payment,11,payment=>m.modifyDocument({...edit,payment}),'money')
    input('Payment date',edit.paidOn,10,paidOn=>m.modifyDocument({...edit,paidOn}),'date')
    options({label:'Use balance',run:()=>m.modifyDocument({...edit,payment:String(balance/100)})},save('Record payment','payment',true))
   }
  }else if(status==='Ready'||status==='Sent'){
   if(status==='Ready')options(save('Mark sent','Sent'))
   if(!f.completed&&!v.invoice_amount){
    controls.push({type:'field',field:{label:'Work date if accepted',key:'day',size:10,type:'date'}})
    options(save('Accept & schedule','Accepted',true),save('Mark declined','Declined'))
   }
  }
  return {controls,locked,issued}
 }
 if(!invoice&&!issued&&!v.quote_amount){
  const previous=data.work.filter(w=>w.quote_amount&&w.id!==f.id).sort((a,b)=>(b.quote_date||'').localeCompare(a.quote_date||''))
  if(previous.length){
   note('Reuse pricing and conditions. Check any customer-specific wording.')
   options(...previous.slice(0,5).map(w=>({label:'Reuse '+(w.quote_ref||w.title),run:()=>{
    const q=w.documents?.quote
    m.modifyDocument({...edit,details:{...d,lines:q?.lines||[],gst:q?.gst||'No GST',base:q?.base}},
     {quote_amount:String(w.quote_amount),quote_details:w.quote_details||'',title:v.title||w.title})
   }})))
  }
 }
 field(kind+'_ref')
 field(kind+'_date')
 if(invoice){
  field('invoice_due')
  field('work_date')
  field('work_done')
 }else input('Valid until',d.valid,10,valid=>patch({valid}),'date')
 title('Pricing · NZD')
 if(!d.lines.length)input('Fixed price',d.base??v[amount],11,base=>patch({base}),'money')
 d.lines.forEach((line,index)=>{
  function update(changes:Partial<Line>){patch({lines:d.lines.map((l,i)=>i===index?{...line,...changes}:l)})}
  title(line.category+' · '+formatMoney(lineTotal(line)/100||0))
  input('Item description',line.description,120,description=>update({description}))
  options(...[false,true].map(hourly=>({label:hourly?'Hourly':'Fixed',selected:hourly===line.hourly,run:()=>update({hourly})})))
  input(line.hourly?'Hours':'Quantity',line.quantity,9,quantity=>update({quantity}),'money')
  input(line.hourly?'Hourly rate':'Unit price',line.rate,11,rate=>update({rate}),'money')
  options({label:'Remove item',run:()=>patch({lines:d.lines.filter((_,i)=>i!==index),base:d.base||''})})
 })
 if(d.lines.length<30)options(...categories.map(category=>({label:'+ '+category,run:()=>{
  const hourly=category==='Labour'||category==='Machinery'
  patch({base:d.base??v[amount],lines:[...d.lines,{category,hourly,quantity:category==='Labour'&&v.actual_hours||'1',description:'',rate:''}]})
 }})))
 if(!d.lines.length&&v[amount])note('Adding items replaces the fixed price.')
 options(...taxes.map(gst=>({label:gst==='No GST'?gst:gst+' 15%',selected:d.gst===gst,run:()=>patch({gst,base:d.base??v[amount]})})))
 const sum=totals(d,v[amount])
 title('Total · '+formatMoney(sum.total/100||0))
 if(sum.gst)note('Excl. GST '+formatMoney(sum.net/100)+' · GST '+formatMoney(sum.gst/100))
 field(invoice?'invoice_terms':'quote_details')
 input('Business contact and GST number (if applicable)',d.contact,280,contact=>patch({contact}),'notes')
 controls.push({type:'logo',value:d.logo,change:logo=>patch({logo})})
 const preview=makeCopy(data,v,edit,copies.length+1)
 if(preview.copy){
  title('Customer preview · v'+(copies.length+1))
  controls.push({type:'preview',text:preview.copy.text})
 }else note(preview.error||'')
 note('Save a version before sharing. Nothing is sent automatically.')
 const actions:Option[]=[]
 if(!issued)actions.push(save('Save draft','draft'))
 if(invoice&&!issued&&charge&&(charge.total===0||charge.mismatch||charge.different)){
  note(charge.total===0?'This job has no charge.':'Match the agreed amount and invoice to the final job total to issue it.')
 }else actions.push(save(issued?'Issue revision':invoice?'Issue invoice':'Finalise quote','issue',true))
 options(...actions)
 return {controls,locked,issued}
}
