import type {Customer,Diary,Visit} from './business'
import {billingSummary} from './businessBilling'
import {formatDate} from './formatting.js'

export type Site={
 id:string;revision:number;customer_id:string|null;connection_id:string|null
 name:string;location:string;entrance:string;access_notes:string;hazards:string;preferred_contact:string;requirements:string
}
export function siteDetails(site:Site){
 return [
  ['Hazards',site.hazards],['Entrance',site.entrance],['Access',site.access_notes],
  ['Preferred contact',site.preferred_contact],['Requirements',site.requirements]
 ].filter(([,text])=>text)
}
export function mapsLink(address:string){
 return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(address)
}
export function customerLinks(contact?:Customer,address?:string){
 const phone=contact?.phone?.replace(/[\s().-]/g,'')||''
 const links=[]
 if(address?.trim())links.push({label:'Directions',url:mapsLink(address.trim())})
 if(/^\+?\d{5,15}$/.test(phone))links.push({label:'Call',url:'tel:'+phone},{label:'Message',url:'sms:'+phone})
 else if(contact?.email)links.push({label:'Email',url:'mailto:'+encodeURIComponent(contact.email).replace('%40','@')})
 return links
}
export function memberNames(d:Diary){
 const members=new Map<string,string>()
 for(const v of [...d.market,...(d.past||[])])if(v.requester_id)members.set(v.requester_id,v.customer)
 for(const c of d.connections||[])members.set(c.id,c.name)
 return members
}
export function sitesFor(d:Diary,customerId?:string|null,memberId?:string|null){
 return (d.sites||[]).filter(s=>memberId?s.connection_id===memberId:!!customerId&&s.customer_id===customerId)
}
export function directory(d:Diary,query=''){
 const members=memberNames(d)
 const list=[
  ...d.customers.map(c=>({key:c.id,name:c.name,customerId:c.id,memberId:'',contact:c as Customer|undefined})),
  ...Array.from(members,([id,name])=>({key:'member-'+id,name,customerId:'',memberId:id,contact:undefined as Customer|undefined}))
 ]
 const needle=query.toLowerCase().trim()
 const byCustomer=new Map<string,Site[]>()
 for(const site of d.sites||[]){
  const key=site.connection_id?'member-'+site.connection_id:site.customer_id
  if(!key)continue
  if(!byCustomer.has(key))byCustomer.set(key,[])
  byCustomer.get(key)!.push(site)
 }
 return list.map(c=>{
  const sites=byCustomer.get(c.key)||[]
  const origin=c.memberId?'Rural Connections':'Private'
  const detail=[origin,...sites.map(s=>s.name),!sites.length&&c.contact?.location].filter(Boolean).join(' · ')
  return {...c,sites,origin,detail}
 }).filter(c=>{
  const search=[c.name,c.detail,c.contact?.phone,c.contact?.email,c.contact?.location,...c.sites.map(s=>s.location)].join(' ').toLowerCase()
  return search.includes(needle)||(/^[+\d ()-]+$/.test(needle)&&/\d/.test(needle)&&!!c.contact?.phone&&c.contact.phone.replace(/\D/g,'').includes(needle.replace(/\D/g,'')))
 }).sort((a,b)=>a.name.localeCompare(b.name,'en-NZ')||a.key.localeCompare(b.key))
}
export type Person=ReturnType<typeof directory>[number]
function date(v:Visit){return (v.kind==='private'&&v.work_date)||v.day||''}
export function customerProfile(d:Diary,all:Visit[],person:Person,today:string){
 const mine=all.filter(v=>v.kind==='private'?
  (person.memberId?v.connection_id===person.memberId:v.customer_id===person.customerId):
  !!person.memberId&&v.requester_id===person.memberId)
 const history=mine.filter(v=>v.kind==='private')
 const linked=new Set(history.filter(v=>v.completed).map(v=>v.source_job_id).filter(Boolean))
 const past=(d.past||[]).filter(v=>person.memberId&&v.requester_id===person.memberId&&!(v.kind==='job'&&linked.has(v.id)))
 const work=mine.filter(v=>v.kind!=='private'||v.entry_type==='work')
 const upcoming=work.filter(v=>v.kind!=='private'||(!v.completed&&(!v.documents?.standalone||v.day||v.started_at)&&(!v.quote_amount||v.day||v.agreed_amount||v.started_at||v.source_job_id)))
 const completed=[...work.filter(v=>v.kind==='private'&&v.completed),...past].sort((a,b)=>date(b).localeCompare(date(a)))
 const next=upcoming.find(v=>v.day&&v.day>=today)
 const last=completed.find(v=>date(v))
 const bills=billingSummary(history,today)
 const message=person.memberId?[...d.market,...(d.past||[])].find(v=>v.requester_id===person.memberId):undefined
 return {
  next:next?.day?formatDate(next.day):'None booked',last:last?formatDate(date(last)):'None recorded',
  outstanding:bills.totals[0].value,upcoming,completed,bills:bills.records,message,
  followups:history.filter(v=>v.entry_type==='followup'),
  equipment:[...new Set(history.filter(v=>v.completed||v.started_at||v.work_date).map(v=>v.machine).filter(Boolean))],
  notes:history.filter(v=>v.notes),photos:history.filter(v=>v.entry_type==='work'&&d.photoVisits?.includes(v.id)),
  links:customerLinks(person.contact,person.sites.length===1?person.sites[0].location||person.contact?.location:person.contact?.location),
  connection:d.connections?.find(c=>c.id===person.memberId)
 }
}
