import {allRows} from './relationshipHistory'
import {displayDate} from './propertyDate'
import {propertyContactPhoneHref} from './propertyNetwork'

type Details=Record<string,string>
type SupplierRow={
 contact_id:string;registered:string|null;preferred_for:string|null;info:Details
 person:{name:string;email:string|null;phone:string|null;note:string|null}
}
type Query<T>={order(field:string):Query<T>;range(start:number,end:number):PromiseLike<{data:T[]|null;error:unknown}>}
type Reader={from(name:string):{select(fields:string):{eq(field:string,value:string):Query<SupplierRow>}}}
export type Supplier={id:string;registered:string|null;details:Details}
export type SupplierEvent={id:string;contact_id?:string;work_id?:string;expense?:number;status:string;details:Details}
export type SupplierWork={id:string;name:string;day:string;completed:boolean;source?:string;contact?:string;provider?:string;asset?:string}
export type SupplierLink={label:string;href:string}

// Only approved suppliers have a property_suppliers record. Use live contact
// values from My People rather than stale phone/email copies from suggestions.
export async function loadSuppliers(client:unknown,owner:string):Promise<Supplier[]>{
 const rows=await allRows<SupplierRow>(()=>(client as Reader).from('property_suppliers')
  .select('contact_id,registered,preferred_for,info,person:property_network_contacts!inner(name,email,phone,note)')
  .eq('owner_id',owner).order('contact_id'))
 return rows.map(({contact_id,registered,preferred_for,person,info})=>({
  id:contact_id,registered,details:{
   provider:person.name,email:person.email||'',phone:person.phone||'',description:person.note||'',
   preferred:preferred_for||'',category:info.category||'',account:info.account||info.reference||'',
   contact:info.contact||'',website:info.website||'',method:info.method||'',asset:info.asset||''
  }
 })).sort((a,b)=>a.details.provider.localeCompare(b.details.provider,'en-NZ'))
}

export function supplierMatches({details:d}:Supplier,query:string){
 const text=[d.provider,d.category,d.preferred,d.account,d.contact,d.asset,d.email,d.phone].join(' ').toLowerCase()
 return query.toLowerCase().trim().split(/\s+/).every(word=>text.includes(word))
}

// Reorder only from this contact's confirmed item history. Keep different
// products and delivery/purchase dates separate when estimating intervals.
export function supplies(supplier:Supplier,events:SupplierEvent[],today:string){
 const groups=new Map<string,Details[]>()
 for(const r of events){
  const d=r.details
  if(r.contact_id!==supplier.id||r.status!=='accepted'||!d.day||d.day>today||
    !['Purchase','Delivery completed'].includes(d.kind)||!d.title)continue
  const key=d.kind+'|'+d.title.trim().toLowerCase()
  if(!groups.has(key))groups.set(key,[])
  groups.get(key)!.push(d)
 }
 return [...groups.values()].map(group=>{
  group.sort((a,b)=>b.day.localeCompare(a.day))
  const latest=group[0]
  const days=[...new Set(group.map(d=>Date.parse(d.day)).filter(Number.isFinite))]
  const interval=days.length>=3?Math.round((days[0]-days.at(-1)!)/(days.length-1)/86400000):0
  const estimate=interval?new Date(days[0]+interval*86400000).toISOString().slice(0,10):''
  return {latest,estimate,interval}
 }).sort((a,b)=>b.latest.day.localeCompare(a.latest.day))
}
export function supplierLinks(d:Details,item?:Details):SupplierLink[]{
 const links:SupplierLink[]=[]
 if(d.phone)links.push({label:'Call',href:propertyContactPhoneHref(d.phone)})
 // Only use an explicitly saved mailbox. Never accept mailto parameters from a suggestion.
 if(/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(d.email)){
  const href='mailto:'+d.email
  links.push({label:'Email',href})
  const body=['Hello,','', 'I’d like to reorder '+(item?[item.title,item.quantity].filter(Boolean).join(' · ').replace(/[\r\n]+/g,' '):'[item and quantity]')+'.',d.account?'My account reference is '+d.account+'.':'','Please confirm pricing and availability.','Thank you.'].join('\n')
  links.push({label:item?'Draft repeat order':'Draft reorder',href:href+'?subject=Reorder&body='+encodeURIComponent(body)})
 }
 return links
}

export function supplierActivity(supplier:Supplier,rows:SupplierEvent[],history:SupplierWork[]){
 const totals=new Map<string,number>()
 const linked=new Set<string>()
 const entries:{title:string;day:string;tag:string;text:string;work?:string}[]=[]
 for(const r of rows){
  const d=r.details
  if(r.status!=='accepted'||r.contact_id!==supplier.id||['Provider','Provider update'].includes(d.kind))continue
  if(r.work_id)linked.add(r.work_id)
  if(r.expense!=null&&d.currency)totals.set(d.currency,(totals.get(d.currency)||0)+Math.round(Number(r.expense)*100))
  entries.push({title:d.title,day:d.day||'',tag:d.kind,work:r.work_id,
   text:[d.asset,d.quantity,d.reference&&'Ref '+d.reference,d.amount&&[d.currency,d.amount].join(' '),d.description].filter(Boolean).join(' · ')})
 }
 for(const w of history){
  if(!w.completed||linked.has(w.id))continue
  if(w.contact!==supplier.id&&(!supplier.registered||w.provider!==supplier.registered))continue
  entries.push({title:w.name,day:w.day,tag:'Work history',text:w.asset||'',work:w.id})
 }
 return {entries:entries.sort((a,b)=>b.day.localeCompare(a.day)).map(e=>({...e,tag:e.day?displayDate(e.day)+' · '+e.tag:e.tag})),
  spending:Array.from(totals,([currency,cents])=>currency+' '+(cents/100).toFixed(2)).join(' · ')}
}
