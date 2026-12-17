import {bill,billingBody,billingError,billingFields,billingSummary,hasBilling,type Billing} from './businessBilling'
import {nzCalendarDay, nzToday} from './postingDates'
import {addDays} from './requestedDate'

type Settings={daily_enabled:boolean;name:string;services:string;area:string;revision:number}
export type Customer={id:string;name:string;email:string;phone:string;location:string;notes:string;revision:number}
export type Connection={id:string;name:string;times:number;jobs_count:number;bookings_count:number;categories:string[];first_engaged_at:string;last_engaged_at:string}
type Appointment={id:string;title:string;day:string|null;start_time:string|null}
type Manual=Appointment & Billing & {entry_type:string;connection_id:string|null;repeat_rule:string;previous_id:string|null;customer_id:string|null;location:string;notes:string;completed:boolean;revision:number}
type Market=Appointment & {kind:'job'|'booking';customer:string;requested:string|null;status:string}
export type Diary={settings:Settings|null;customers:Customer[];connections:Connection[];work:Manual[];market:Market[]}
export type Visit=Market | (Manual & {kind:'private';customer:string})
export const tabs=['Today','Week','Month','Follow-ups','My Customers','Completed','Billing'] as const
type Tab=typeof tabs[number]
type Form='settings'|'work'|'customer'
type Values=Record<string,string>
type Draft={kind:Form;id:string;revision:number;values:Values;completed:boolean}
type State={data:Diary|null;today:string;tab:Tab;anchor:string;busy:boolean;error:string;notice:string;search:string;form?:Draft;parent?:Draft;confirm:boolean}
export type Field={key:string;label:string;size:number;type?:'money'|'text'|'choice'|'date'|'time'|'customer'|'notes'|'email'|'tel'}
export const choices:Record<string,Record<string,string>>={
 daily_enabled:{false:'Off',true:'On'},
 entry_type:{work:'Private work',followup:'Follow-up'},
 repeat_rule:{once:'Does not repeat',weekly:'Weekly',fortnightly:'Fortnightly',monthly:'Monthly',quarterly:'Every 3 months',halfyear:'Every 6 months',yearly:'Yearly'}
}
export const fields:Record<Form,Field[]>={
 settings:[{key:'name',label:'Business or personal name *',size:100},{key:'services',label:'What work do you do?',size:180},{key:'area',label:'Where do you work?',size:100},{key:'daily_enabled',label:'Morning notification for private work and follow-ups due today (8 am NZ)',type:'choice',size:5}],
 customer:[{key:'name',label:'Customer or business name *',size:100},{key:'phone',label:'Phone',type:'tel',size:40},{key:'email',label:'Email',type:'email',size:254},{key:'location',label:'Property or address',size:240},{key:'notes',label:'Private notes',type:'notes',size:1200}],
 work:[{key:'entry_type',label:'Type',type:'choice',size:10},{key:'title',label:'Work description *',size:120},{key:'customer_id',label:'Customer',size:36,type:'customer'},{key:'day',label:'Date',type:'date',size:10},{key:'start_time',label:'Start time (NZ)',type:'time',size:5},{key:'repeat_rule',label:'Repeat after completion',type:'choice',size:12},{key:'location',label:'Work location',size:240},{key:'notes',label:'Private notes',size:1200,type:'notes'},...billingFields]
}
export function editorFields(f:Draft){
 const visible=fields[f.kind].filter(field=>!billingFields.some(b=>b.key===field.key))

 return visible.filter(field=>!(field.key==='entry_type'&&hasBilling(f.values)&&f.values.entry_type==='work')&&!(f.values.connection_id&&['entry_type','customer_id'].includes(field.key)))
}
export function editorHelp(d:Diary,f:Draft){
 if(f.kind==='settings')return 'Private settings. For push reminders, also allow app notifications on your phone.'
 if(f.kind==='customer')return 'Private contact. No invitation or message will be sent.'
 const linked=d.connections.find(c=>c.id===f.values.connection_id)
 const next=d.work.find(w=>w.previous_id===f.id)
 const hint=next?'The next entry is separate. Reopening this one keeps it.':
  f.values.repeat_rule!=='once'?'Completing this adds one next entry from the scheduled date, without copying notes.':
  f.values.entry_type==='followup'?'Choose when to follow up.':'Leave the date blank to arrange it later.'
 return [linked?.name,'Private to you. No customer message will be sent.',hint].filter(Boolean).join(' ')
}
export function monday(day:string){
 return addDays(day,-((new Date(day+'T12:00:00Z').getUTCDay()+6)%7))
}
export function dayLabel(day:string){
 return new Date(day+'T12:00:00Z').toLocaleDateString('en-NZ',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'})
}
export function shiftMonth(day:string,step:number){
 const date=new Date(day.slice(0,7)+'-01T12:00:00Z')
 date.setUTCMonth(date.getUTCMonth()+step)
 return date.toISOString().slice(0,10)
}
export function monthGrid(anchor:string,open:Visit[]){
 const first=shiftMonth(anchor,0),start=monday(first),end=shiftMonth(first,1)
 const counts=new Map<string,number>()
 for(const v of open)if(v.day)counts.set(v.day,(counts.get(v.day)||0)+1)
 const cells=[]
 for(let day=start;day<end;day=addDays(day,1)){
  cells.push({day,number:day<first?0:Number(day.slice(-2)),count:counts.get(day)||0})
 }
 const label=new Date(first+'T12:00:00Z').toLocaleDateString('en-NZ',{month:'long',year:'numeric',timeZone:'UTC'})
 return {cells,label}
}
export function visitLabel(v:Visit,today?:string){
 const source=v.kind==='private'?(v.entry_type==='followup'?'Follow-up':'Private work'):v.kind==='job'?'Job':'Booking'
 const when=v.start_time?.slice(0,5)|| (v.day?'Time flexible':'Date to arrange')
 const info=v.kind==='private'?v.location:v.status==='cancellation_requested'?'Cancellation requested':
  !v.day&&nzCalendarDay(v.requested)?'Requested '+dayLabel(nzCalendarDay(v.requested)!):''
 const due=v.kind==='private'&&!v.completed&&v.entry_type==='followup'&&today&&v.day&&v.day<=today
 return [v.kind==='private'&&v.work_date&&'Worked '+dayLabel(v.work_date),today&&bill(v,today)?.detail,due&&(v.day===today?'Due today':'Overdue'),v.kind==='private'&&v.completed&&'Completed',when,v.customer,source,info,v.kind==='private'&&v.repeat_rule!=='once'&&choices.repeat_rule[v.repeat_rule]].filter(Boolean).join(' · ')
}
export function visits(d:Diary){
 const people=new Map(d.customers.map(c=>[c.id,c.name]))
 const members=new Map(d.connections?.map(c=>[c.id,c.name]))
 const rows:Visit[]=[...d.market,...d.work.map(w=>({...w,kind:'private' as const,customer:w.connection_id?members.get(w.connection_id)||'Former customer':people.get(w.customer_id||'')||''}))]
 return rows.sort((a,b)=>(a.day||'z').localeCompare(b.day||'z')||(a.start_time||'z').localeCompare(b.start_time||'z')||a.title.localeCompare(b.title))
}
export function schedule(d:Diary,today:string,tab:Tab,anchor:string){
 const all=visits(d),open=all.filter(v=>v.kind!=='private'||!v.completed)
 const first=tab==='Week'?monday(anchor):tab==='Month'?anchor:today
 const days=Array.from({length:tab==='Week'?7:1},(_,i)=>{
  const day=addDays(first,i)
  return {day,items:open.filter(v=>v.day===day)}
 })
 const completed=all.filter(v=>v.kind==='private'&&v.completed).reverse()
 const unscheduled=open.filter(v=>!v.day)
 const earlier=open.filter(v=>v.day&&v.day<first&&v.day<today)
 const next=open.find(v=>v.day&&v.day>days[days.length-1].day)
 const callbacks=open.filter(v=>v.kind==='private'&&v.entry_type==='followup')
 const due=callbacks.filter(v=>v.day&&v.day<=today).length
 const history=new Map<string,Visit[]>()
 for(const v of all){
  if(v.kind!=='private')continue
  const key=v.customer_id||(v.connection_id?'member-'+v.connection_id:null)
  if(key){
   if(!history.has(key))history.set(key,[])
   history.get(key)!.push(v)
  }
 }
 return {billing:billingSummary(all,today),history,due,month:monthGrid(anchor||today,open),callbacks,days,completed,unscheduled,earlier,next}
}

export function checkForm(kind:Form,v:Values){
 if(kind==='work'){
  const error=billingError(v)
  if(error)return error
  if(!v.day&&(v.entry_type==='followup'||(v.repeat_rule&&v.repeat_rule!=='once')))return 'Choose a date for follow-ups and repeating work.'
  if(!v.title?.trim())return 'Enter a work description.'
  if(v.day&&(!/^\d{4}-\d\d-\d\d$/.test(v.day)||!nzCalendarDay(v.day)||v.day<'1900-01-01'||v.day>'9900-12-31'))return 'Choose a valid date.'
  if(v.start_time&&!v.day)return 'Choose a date or clear the start time.'
  if(v.start_time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.start_time))return 'Use a 24-hour time such as 09:30.'
 }else if(!v.name?.trim())return 'Enter a name.'
 if(v.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim()))return 'Check the email address.'
 return ''
}

type Result={error:{code?:string}|null;data:{owner_id:string}|null}
type Write={eq:(k:string,v:unknown)=>Write;select:(s:string)=>{maybeSingle:()=>PromiseLike<Result>}}
type DB={
 rpc:(name:string,args:{p_compact:boolean})=>PromiseLike<{data:Diary|null;error:unknown}>
 from:(table:string)=>{insert:(row:object)=>Write;update:(row:object)=>Write;delete:()=>Write}
}
export function businessModel(client:unknown,owner:string,newId:()=>string){
 const db=client as DB
 let s:State={data:null,tab:'Today',today:nzToday(),anchor:nzToday(),busy:false,error:'',notice:'',search:'',confirm:false}
 const listeners=new Set<()=>void>()
 function set(change:Partial<State>){s={...s,...change};listeners.forEach(fn=>fn())}
 async function refresh(){
  const {data,error}=await db.rpc('business_diary',{p_compact:false})
  if(error||!data)throw Error()
  set({data,today:nzToday()})
 }
 async function load(){
  if(s.busy||s.form)return
  set({busy:true,error:''})
  try{await refresh()}catch{set({error:'Could not refresh My Business. Check your connection and try again.'})}
  finally{set({busy:false})}
 }
 function tab(tab:Tab,anchor=nzToday()){
  if(!s.busy&&!s.form)set({tab,anchor,today:nzToday(),search:'',notice:'',error:''})
 }
 function edit(kind:Form,id='',customerId='',day?:string,connectionId=''){
  if(s.busy||!s.data)return
  const record=kind==='settings'?s.data.settings:kind==='customer'?s.data.customers.find(c=>c.id===id):s.data.work.find(w=>w.id===id)
  const values:Values={}
  for(const f of fields[kind])values[f.key]=String((record as unknown as Values)?.[f.key]??'')
  if(kind==='work'){
   values.entry_type||='work'
   values.repeat_rule||='once'
   values.connection_id=(record&&'connection_id' in record?record.connection_id:connectionId)||''
   values.start_time=values.start_time.slice(0,5)
   if(!record){values.day=day??s.today;values.customer_id=customerId;values.location=s.data.customers.find(c=>c.id===customerId)?.location||''}
  }
  if(kind==='settings')values.daily_enabled||='false'
  const parent=kind==='customer'&&s.form?.kind==='work'?s.form:undefined
  set({parent,form:{kind,id:id||newId(),values,revision:record?.revision||0,completed:!!(record&&'completed' in record&&record.completed)},confirm:false,error:'',notice:''})
 }
 function followUp(customerId='',connectionId='',title='Follow up'){
  if(s.busy||!s.data)return
  edit('work','',customerId,addDays(s.today,7),connectionId)
  change('entry_type','followup')
  change('title',title.slice(0,120))
 }
 function change(key:string,value:string){
  if(!s.form||s.busy)return
  const values={...s.form.values,[key]:value}
  if(key==='customer_id'){
   values.connection_id=''
   const old=s.data?.customers.find(c=>c.id===s.form?.values.customer_id)
   if(!values.location||values.location===old?.location)values.location=s.data?.customers.find(c=>c.id===value)?.location||''
  }
  set({form:{...s.form,values},confirm:false,error:''})
 }
 function cancel(){if(!s.busy)set({form:s.parent,parent:undefined,error:'',confirm:false})}
 async function save(action:'save'|'toggle'|'delete'='save'){
  const f=s.form
  if(!f||s.busy)return
  const {kind,id,revision}=f
  const table={settings:'business_settings',customer:'business_customers',work:'business_work'}[kind]
  const values=Object.fromEntries(Object.entries(f.values).map(([k,v])=>[k,v.trim()]))
  const error=checkForm(kind,values)
  if(action!=='delete'&&error){set({error});return}
  if(action==='delete'&&!s.confirm){set({confirm:true});return}
  const completed=action==='toggle'?!f.completed:f.completed
  if(kind==='work'&&values.invoice_ref&&s.data?.work.some(w=>w.id!==id&&w.invoice_ref?.trim().toLowerCase()===values.invoice_ref.toLowerCase())){
   set({error:'This invoice number is already in use.'});return
  }
  const body={...values,...(kind==='settings'?{daily_enabled:values.daily_enabled==='true'}:{}),...(kind==='work'?{...billingBody(values),connection_id:values.connection_id||null,day:values.day||null,start_time:values.start_time||null,customer_id:values.customer_id||null,completed}:{}),revision:revision+1}
  set({busy:true,error:''})
  try{
   const target=db.from(table)
   let q:Write
   if(!revision)q=target.insert({...body,owner_id:owner,...(kind==='settings'?{}:{id})})
   else{
    q=(action==='delete'?target.delete():target.update(body)).eq('owner_id',owner).eq('revision',revision)
    if(kind!=='settings')q=q.eq('id',id)
   }
   const result=await q.select('owner_id').maybeSingle()
   if(result.error?.code==='23503'){set({error:'Check the linked customer. A customer with work records cannot be deleted.'});return}
   if(result.error?.code==='23505'&&values.invoice_ref){set({error:'This invoice number may already be in use. Check your invoices and refresh.'});return}
   if(result.error&&result.error.code!=='23505')throw Error()
   if(!result.data){set({error:'This record changed. Close the form and refresh before editing again.'});return}
   const parent=s.parent
   set({form:parent,parent:undefined,confirm:false,search:'',notice:action==='delete'?'Deleted.':'Saved privately.'})
   if(parent)changeAfterSave(parent,id,values.location)
   if(kind==='work'&&action!=='delete'){
    const day=values.day||nzToday()
    set({tab:s.tab==='Billing'&&hasBilling(values)?'Billing':completed?'Completed':day===nzToday()?'Today':'Week',anchor:day})
   }
   if(kind==='customer'&&!parent)set({tab:'My Customers'})
   await refresh()
   if(kind==='work'&&action==='toggle'&&completed){
    const next=s.data?.work.find(w=>w.previous_id===id)
    if(next?.day&&!next.completed)set({notice:'Completed. Next entry · '+dayLabel(next.day)+' '+next.day.slice(0,4)})
   }
  }catch{set({error:s.form===f?'Save failed. Check your connection and try again.':'Saved. Refresh to see the latest changes.'})}
  finally{set({busy:false})}
 }
 function changeAfterSave(parent:Draft,id:string,location:string){
  set({form:{...parent,values:{...parent.values,customer_id:id,location:parent.values.location||location}}})
 }
 return {snapshot:()=>s,subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},
  load,tab,edit,followUp,change,save,cancel,search:(search:string)=>set({search}),keep:()=>set({confirm:false})}
}
export type BusinessModel=ReturnType<typeof businessModel>
