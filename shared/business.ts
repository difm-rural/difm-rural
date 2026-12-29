import {formatMoney} from './formatting.js'
import {readingError} from './connectedEquipment'
import {canMove,moveConflicts,delayReview,pin,windows,visitTime,type RainPlan,type LivePoint} from './businessSchedule'
import {startDocument,totals,updateDocuments,type Action,type Kind,type Editing} from './businessDocuments'
import {memberNames,customerLinks,sitesFor,type Site,type Person} from './businessCustomers'
import {offlineDiary,type LocalStore,type SyncInfo,type Change} from './businessOffline'
import {areaPlan,monthlyReport,reminders,type Panel,type Register} from './businessOperations'
import {bill,billingBody,billingError,billingFields,billingSummary,hasBilling,type Billing} from './businessBilling'
import {nzCalendarDay, nzToday} from './postingDates'
import {addDays} from './requestedDate'

type Settings={renewal_enabled:boolean;daily_enabled:boolean;name:string;services:string;area:string;revision:number}
export type Customer={id:string;name:string;email:string;phone:string;location:string;notes:string;revision:number}
export type Connection={id:string;name:string;times:number;jobs_count:number;bookings_count:number;categories:string[];first_engaged_at:string;last_engaged_at:string}
type Appointment={work_area?:string;id:string;title:string;day:string|null;start_time:string|null}
type Manual=Appointment & Billing & {machine_use?:{hours:number|null;meter:number|null;asset:string|null}|null;timing?:string;week_of?:string|null;map_pin?:string;site_id?:string|null;source_job_id?:string|null;started_at?:string|null;actual_hours?:number|null;materials?:string|null;equipment_id:string|null;entry_type:string;connection_id:string|null;repeat_rule:string;previous_id:string|null;customer_id:string|null;location:string;notes:string;completed:boolean;revision:number}
type Market=Appointment & {requester_id?:string;agreed?:number|null;final_total?:number|null;kind:'job'|'booking';customer:string;requested:string|null;status:string}
export type Diary=Register & {sites?:Site[];past?:Market[];photoVisits?:string[];settings:Settings|null;customers:Customer[];connections:Connection[];work:Manual[];market:Market[]}
export type Visit=Market | (Manual & {kind:'private';customer:string;machine?:string;unavailable?:string|null})
export const tabs=['Today','Week','Month','Map','Rain delay','Follow-ups','My Customers','Completed','Billing','Operations'] as const
type Tab=typeof tabs[number]
export const mainNav=[
 {label:'Today',target:'Today'},
 {label:'Schedule',target:'Week'},
 {label:'Customers',target:'My Customers'},
 {label:'Billing',target:'Billing'},
 {label:'More',target:'Operations'},
] as const
export function navigation(tab:Tab){
 const secondary:Tab[]=tab==='Week'||tab==='Month'||tab==='Completed'||tab==='Map'||tab==='Rain delay'?['Week','Month','Map','Rain delay','Completed']:
  tab==='My Customers'||tab==='Follow-ups'?['My Customers','Follow-ups']:[]
 return {secondary,active:secondary[0]||tab}
}
type Quick='Finish visit'|'Rain delay'|'Field notes'|'Reschedule'
type FinishAction='invoice'|'next'
export const fieldDetails:Field[]=[
 {key:'actual_hours',label:'Actual hours · decimal',type:'money',size:7},
 {key:'materials',label:'Materials used · private',type:'notes',size:600}
]
export function startedLabel(iso:string){
 return 'Started '+new Intl.DateTimeFormat('en-NZ',{timeZone:'Pacific/Auckland',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}).format(new Date(iso))
}
export function fieldLinks(v:Visit,d:Diary){
 if(v.kind!=='private')return []
 const customer=d.customers.find(c=>c.id===v.customer_id)
 return customerLinks(customer,pin(v.map_pin)?v.map_pin!.trim():v.location?.trim()||customer?.location)
}
type Form='site'|'equipment'|'compliance'|'settings'|'work'|'customer'
type Values=Record<string,string>
export type Draft={machine?:{name:string;asset:string|null};doc?:Editing;quote?:boolean;photos?:boolean;source?:string;invoice?:boolean;previous?:string;quick?:Quick;kind:Form;id:string;revision:number;values:Values;completed:boolean}
type State={permissionStart?:boolean|string;rainId?:string;person?:string;dirty?:boolean;draftSaved?:boolean;sync?:SyncInfo;panel:Panel;data:Diary|null;today:string;tab:Tab;anchor:string;busy:boolean;error:string;notice:string;search:string;form?:Draft;parent?:Draft;confirm:boolean}
export type Field={key:string;label:string;size:number;type?:'site'|'equipment'|'money'|'text'|'choice'|'date'|'time'|'customer'|'notes'|'email'|'tel'}
export const choices:Record<string,Record<string,string>>={
 timing:windows,
 renewal_enabled:{false:'Off',true:'On'},
 daily_enabled:{false:'Off',true:'On'},
 entry_type:{work:'Private work',followup:'Follow-up'},
 repeat_rule:{once:'Does not repeat',weekly:'Weekly',fortnightly:'Fortnightly',monthly:'Monthly',quarterly:'Every 3 months',halfyear:'Every 6 months',yearly:'Yearly'}
}
export const fields:Record<Form,Field[]>={
 site:[{key:'name',label:'Property name *',size:100},{key:'location',label:'Address for directions',size:240},
  {key:'entrance',label:'Entrance or meeting point',size:240},{key:'access_notes',label:'Access instructions',size:600,type:'notes'},
  {key:'hazards',label:'Hazards',size:600,type:'notes'},{key:'preferred_contact',label:'Preferred contact',size:100},
  {key:'requirements',label:'Specific requirements',size:600,type:'notes'}],
 equipment:[{key:'name',label:'Equipment name *',size:100},{key:'reference',label:'Model, plate or serial number',size:100},
  {key:'unavailable_until',label:'Unavailable through (optional)',type:'date',size:10},{key:'due_date',label:'Next service',type:'date',size:10},{key:'notes',label:'Private service notes',type:'notes',size:1200}],
 compliance:[{key:'name',label:'Licence, insurance or inspection *',size:100},{key:'reference',label:'Reference',size:100},
  {key:'equipment_id',label:'Related equipment',type:'equipment',size:36},{key:'due_date',label:'Renewal date *',type:'date',size:10},
  {key:'notes',label:'Private notes',type:'notes',size:1200}],
 settings:[{key:'name',label:'Business or personal name *',size:100},{key:'services',label:'What work do you do?',size:180},{key:'area',label:'Where do you work?',size:100},{key:'daily_enabled',label:'Morning notification for private work and follow-ups due today (8 am NZ)',type:'choice',size:5},
  {key:'renewal_enabled',label:'Service and renewal reminders · 30 days before, 7 days before and on the day',type:'choice',size:5}],
 customer:[{key:'name',label:'Customer or business name *',size:100},{key:'phone',label:'Phone',type:'tel',size:40},{key:'email',label:'Email',type:'email',size:254},{key:'location',label:'Property or address',size:240},{key:'notes',label:'Private notes',type:'notes',size:1200}],
 work:[{key:'entry_type',label:'Type',type:'choice',size:10},{key:'title',label:'Work description *',size:120},{key:'customer_id',label:'Customer',size:36,type:'customer'},{key:'site_id',label:'Customer property',size:36,type:'site'},{key:'timing',label:'Timing',type:'choice',size:12},{key:'day',label:'Date',type:'date',size:10},{key:'start_time',label:'Start time (NZ)',type:'time',size:5},{key:'repeat_rule',label:'Repeat after completion',type:'choice',size:12},{key:'work_area',label:'Town or area for scheduling',size:100},{key:'equipment_id',label:'Equipment',type:'equipment',size:36},{key:'location',label:'Work location',size:240},{key:'map_pin',label:'Private map pin · latitude, longitude',size:48},{key:'notes',label:'Private notes',size:1200,type:'notes'},...billingFields]
}
export function editorFields(f:Draft){
 if(f.doc)return fields.work.filter(field=>field.key==='title'||(!f.source&&field.key==='customer_id')||field.key==='site_id')
 if(f.invoice)return []
 if(f.quote)return fields.work.filter(field=>['title','site_id'].includes(field.key))
 if(f.quick==='Finish visit')return [...billingFields.filter(field=>['work_date','work_done'].includes(field.key)),...fieldDetails,...(f.machine?[
  {key:'machine_hours',label:f.machine.name+' · Machine hours used (optional)',type:'money' as const,size:9},
  {key:'meter_end',label:'End meter in hours'+(f.machine.asset?' · Updates My Property after sync':'')+' (optional)',type:'money' as const,size:11}
 ]:[]),{key:'agreed_amount',label:'Final agreed charge (NZD)',size:11,type:'money' as const}]
 if(f.quick==='Field notes')return [...fields.work.filter(field=>field.key==='notes'),...fieldDetails]
 if(f.previous||f.quick==='Reschedule'||f.quick==='Rain delay')return fields.work.filter(field=>['day','start_time'].includes(field.key))
 const visible=fields[f.kind].filter(field=>!billingFields.some(b=>b.key===field.key))

 const weekly=f.values.timing==='week'
 return visible.filter(field=>{
  if(field.key==='timing'&&f.values.entry_type==='followup')return false
  if(field.key==='start_time'&&f.values.timing&&f.values.timing!=='date')return false
  if(field.type==='equipment'&&f.values.entry_type==='followup'&&!f.values.equipment_id)return false
  if(field.key==='entry_type'&&hasBilling(f.values)&&f.values.entry_type==='work')return false
  return !f.source||!['entry_type','customer_id'].includes(field.key)
 }).map(field=>weekly&&field.key==='day'?{...field,label:'Choose any date in the week'}:field)
}
export function saveLabel(f:Draft){
 if(f.quote)return 'Save quote'
 if(f.previous)return 'Save next visit'
 if(f.invoice)return 'Save invoice'
 if(f.quick==='Finish visit')return 'Save and finish'
 if(f.quick==='Field notes')return 'Save notes and hours'
 return f.quick?'Move visit':'Save'
}
export function editorTitle(f:Draft){
 if(f.kind==='site')return f.revision?'Edit property':'Add property'
 if(f.doc)return f.invoice?'Invoice':'Quote'
 if(f.quote)return 'New quote'
 if(f.source)return f.revision?'Business record':'Create business record'
 if(f.previous)return 'Next visit · '+f.values.title
 if(f.quick==='Finish visit')return 'Finish work · '+f.values.title
 if(f.invoice)return 'Prepare invoice · '+f.values.title
 if(f.quick)return f.quick+' · '+f.values.title
 if(f.kind==='settings')return 'Set up my business'
 const what=f.kind==='compliance'?'renewal':f.kind==='work'&&f.values.entry_type==='followup'?'follow-up':f.kind
 return (f.revision?'Edit ':'Add ')+what
}
export function moveWarnings(d:Diary,f:Draft){
 if((f.quick!=='Reschedule'&&f.quick!=='Rain delay')||!nzCalendarDay(f.values.day))return []
 const all=visits(d)
 const v=all.find(v=>v.kind==='private'&&v.id===f.id)
 if(!v||!canMove(v))return []
 return moveConflicts(all,[{...v,start_time:f.values.start_time,timing:f.values.start_time?'date':f.values.timing}],f.values.day).conflicts
}
export function equipmentWarning(d:Diary,f:Draft){
 const {equipment_id,day}=f.values
 if(f.kind!=='work'||!equipment_id||!day||f.completed)return ''
 const other=d.work.find(w=>w.id!==f.id&&w.equipment_id===equipment_id&&w.day===day&&!w.completed)
 const until=d.equipment?.find(e=>e.id===equipment_id)?.unavailable_until
 return [until&&until>=day&&'Equipment unavailable through '+dayLabel(until),other&&'Also assigned that day · '+other.title].filter(Boolean).join(' · ')
}
export function editorHelp(d:Diary,f:Draft){
 if(f.previous)return 'Same customer, location and equipment. Choose a date and optional time. Confirm directly with the customer.'
 if(f.invoice)return 'Review and save your invoice. Nothing is sent automatically.'
 if(f.quick==='Field notes')return 'Private visit notes and hours. Photos are saved separately.'
 if(f.quick==='Reschedule'){
  const w=d.work.find(w=>w.id===f.id)
  const from=w?.day?dayLabel(w.day):w?.week_of?'Week of '+dayLabel(w.week_of):'To arrange'
  const window=!f.values.start_time&&['morning','afternoon'].includes(f.values.timing)?' · '+windows[f.values.timing]:''
  return 'From '+from+' → '+(f.values.day?dayLabel(f.values.day):'Choose a day')+window+'. Confirm directly with the customer.'+(f.values.repeat_rule!=='once'?' Future repeats will use the new date.':'')
 }
 if(f.quick==='Finish visit')return (f.source?'This finishes your private visit. Open the original job to complete it with the customer. ':'This finishes your private visit. ')+'Nothing is sent or marked paid.'+(f.values.repeat_rule!=='once'?' Completing this visit schedules the next one.':'')
 if(f.quick==='Rain delay')return 'Choose a later date for this private visit. Confirm it with the customer separately.'+(f.values.repeat_rule!=='once'?' Future repeats will use the new date when completed.':'')
 if(f.kind==='site')return 'Private to your business. Access details stay out of quotes and invoices.'
 if(f.kind==='equipment')return 'Private equipment register. Update the next service date after servicing.'
 if(f.kind==='compliance')return 'Track your own renewal dates. Update this record after renewal.'
 if(f.kind==='settings')return 'Private settings. For push reminders, also allow app notifications on your phone.'
 if(f.kind==='customer')return 'Private contact. No invitation or message will be sent.'
 const linked=memberNames(d).get(f.values.connection_id)||d.customers.find(c=>c.id===f.values.customer_id)?.name
 if(f.source)return [linked,'Private work record. Changes here do not change the original job or notify the customer.'].filter(Boolean).join(' · ')
 const next=d.work.find(w=>w.previous_id===f.id)
 const hint=next?'The next entry is separate. Reopening this one keeps it.':
  f.values.repeat_rule!=='once'?'Completing this adds one next entry from the scheduled date, without copying notes.':
  f.values.entry_type==='followup'?'Choose when to follow up.':'Leave the date blank to arrange it later.'
 return [linked,'Private to you. No customer message will be sent.',hint].filter(Boolean).join(' ')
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
export function monthGrid(anchor:string,open:{day:string|null}[]){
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
 if(v.kind!=='private'&&v.status==='completed')return [source,'Completed',v.customer,v.work_area].filter(Boolean).join(' · ')
 const when=visitTime(v)
 const info=v.kind==='private'?v.location:v.status==='cancellation_requested'?'Cancellation requested':
  !v.day&&nzCalendarDay(v.requested)?'Requested '+dayLabel(nzCalendarDay(v.requested)!):''
 const due=v.kind==='private'&&!v.completed&&v.entry_type==='followup'&&today&&v.day&&v.day<=today
 return [v.kind==='private'&&v.work_date&&'Worked '+dayLabel(v.work_date),today&&bill(v,today)?.detail,due&&(v.day===today?'Due today':'Overdue'),v.kind==='private'&&v.completed&&'Completed',when,v.customer,source,v.work_area,v.kind==='private'&&v.machine,info,v.kind==='private'&&v.repeat_rule!=='once'&&choices.repeat_rule[v.repeat_rule]].filter(Boolean).join(' · ')
}
export function visits(d:Diary){
 const people=new Map(d.customers.map(c=>[c.id,c.name]))
 const members=memberNames(d)
 const machines=new Map(d.equipment?.map(e=>[e.id,e]))
 const linked=new Map(d.work.filter(w=>!w.completed&&w.source_job_id).map(w=>[w.source_job_id,w]))
 const rows:Visit[]=[...d.market.filter(v=>v.kind!=='job'||!linked.has(v.id)||!!v.day&&linked.get(v.id)?.day!==v.day),...d.work.map(w=>({...w,kind:'private' as const,machine:machines.get(w.equipment_id||'')?.name,unavailable:machines.get(w.equipment_id||'')?.unavailable_until,customer:w.connection_id?members.get(w.connection_id)||'Former customer':people.get(w.customer_id||'')||''}))]
 const order=(v:Visit)=>v.start_time||(v.kind==='private'&&v.timing==='morning'?'08:00':v.kind==='private'&&v.timing==='afternoon'?'13:00':'z')
 return rows.sort((a,b)=>(a.day||'z').localeCompare(b.day||'z')||order(a).localeCompare(order(b))||a.title.localeCompare(b.title))
}
export function schedule(d:Diary,today:string,tab:Tab,anchor:string){
 const all=visits(d),open=all.filter(v=>v.kind!=='private'||(!v.completed&&(!v.documents?.standalone||v.day||v.started_at)))
 const first=tab==='Week'?monday(anchor):tab==='Month'?anchor:today
 const dueItems=reminders(d,today)
 const days=Array.from({length:tab==='Week'?7:1},(_,i)=>{
  const day=addDays(first,i)
  return {day,items:open.filter(v=>v.day===day),checks:dueItems.filter(e=>e.due_date===day)}
 })
 const completed=all.filter(v=>v.kind==='private'&&v.completed).reverse()
 const unscheduled=open.filter(v=>!v.day&&(tab!=='Week'||v.kind!=='private'||!v.week_of||v.week_of===first))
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
 const plan=tab==='Operations'?areaPlan(open,monday(anchor),today):null
 const report=tab==='Operations'?monthlyReport(all,anchor):null
 return {dueItems,soon:dueItems.filter(e=>e.soon),plan,report,all,billing:billingSummary(all,today),history,due,month:monthGrid(anchor||today,[...open,...dueItems.map(e=>({day:e.due_date}))]),callbacks,days,completed,unscheduled,earlier,next}
}

export function visitSummary(v:Visit){
 const source=v.kind==='private'?v.machine:v.kind==='job'?'Rural Connections job':v.status==='cancellation_requested'?'Cancellation requested':'Service booking'
 return [...new Set([v.customer,v.work_area,v.kind==='private'&&v.location,source].filter(Boolean))].join(' · ')
}
export function todayView(agenda:ReturnType<typeof schedule>,today:string,now=new Date()){
 const time=new Intl.DateTimeFormat('en-NZ',{timeZone:'Pacific/Auckland',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now)
 const isVisit=(v:Visit)=>v.kind!=='private'||v.entry_type!=='followup'
 const active=(v:Visit)=>v.kind==='private'&&!!v.started_at
 const jobs=[...agenda.earlier.filter(active),...agenda.days[0].items.filter(isVisit)]
 const underway=jobs.find(active)
 const upcoming=jobs.find(v=>v.start_time&&v.start_time.slice(0,5)>=time)
 const lead=underway||upcoming||jobs.find(v=>!v.start_time)||jobs.at(-1)
 const earlier=agenda.earlier.filter(v=>isVisit(v)&&!active(v))
 const due=agenda.callbacks.filter(v=>v.day&&v.day<=today)
 const urgent=agenda.soon.filter(e=>e.due_date&&e.due_date<=today)
 const later=agenda.soon.filter(e=>e.due_date&&e.due_date>today)
 const billing=(['To invoice','Overdue'] as const).map(stage=>({stage,label:stage==='Overdue'?'Overdue invoices':'To invoice',count:agenda.billing.filter(stage,'').length})).filter(b=>b.count)
 const next=agenda.all.find(v=>isVisit(v)&&v.day&&v.day>today&&(v.kind!=='private'||!v.completed))
 return {lead,label:underway?'Current visit':upcoming?'Next visit':lead?.start_time?'Earlier today':'Flexible today',
  secondaryLabel:(v:Visit)=>v.start_time&&v.start_time.slice(0,5)<time?'Earlier today':v.kind==='private'?'Private work':'Rural Connections',
  rest:jobs.filter(v=>v!==lead),earlier,due,urgent,later,billing,next,
  count:jobs.length+(jobs.length===1?' visit':' visits')+' · '+due.length+(due.length===1?' follow-up due':' follow-ups due')}
}

export function checkForm(kind:Form,v:Values){
 if(kind==='work'){
  if(v.map_pin&&!pin(v.map_pin))return 'Enter a pin like -35.72, 174.31 or clear the pin.'
  if(v.timing==='week'&&(!v.day||v.repeat_rule!=='once'))return 'Choose a week for a one-off visit.'
  if(v.timing&&v.timing!=='date'&&v.start_time)return 'Clear the exact time before choosing flexible timing.'
  const error=billingError(v)
  if(error)return error
  if(!v.day&&(v.entry_type==='followup'||(v.repeat_rule&&v.repeat_rule!=='once')))return 'Choose a date for follow-ups and repeating work.'
  if(!v.title?.trim())return 'Enter a work description.'
  if(v.day&&(!/^\d{4}-\d\d-\d\d$/.test(v.day)||!nzCalendarDay(v.day)||v.day<'1900-01-01'||v.day>'9900-12-31'))return 'Choose a valid date.'
  if(v.start_time&&!v.day)return 'Choose a date or clear the start time.'
  if(v.start_time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.start_time))return 'Use a 24-hour time such as 09:30.'
 }else if(!v.name?.trim())return 'Enter a name.'
 if(v.unavailable_until&&(!nzCalendarDay(v.unavailable_until)||v.unavailable_until<'1900-01-01'||v.unavailable_until>'9900-12-31'))return 'Choose a valid availability date.'
 if(kind==='compliance'&&!v.due_date)return 'Choose a renewal date.'
 if(v.due_date&&(!/^\d{4}-\d\d-\d\d$/.test(v.due_date)||!nzCalendarDay(v.due_date)||v.due_date<'1900-01-01'||v.due_date>'9900-12-31'))return 'Choose a valid service or renewal date.'
 if(v.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email.trim()))return 'Check the email address.'
 return ''
}

type Result={error:{code?:string}|null;data:{owner_id:string}|null}
type Write={eq:(k:string,v:unknown)=>Write;select:(s:string)=>{maybeSingle:()=>PromiseLike<Result>}}
export type DB={
 auth?:{getSession?:()=>PromiseLike<{data:{session:{user:{id:string}}|null}}>}
 rpc:(name:string,args:{p_compact:boolean})=>PromiseLike<{data:Diary|null;error:unknown}>
 from:(table:string)=>{insert:(row:object)=>Write;update:(row:object)=>Write;delete:()=>Write}
}
export function businessModel(client:unknown,owner:string,newId:()=>string,local?:LocalStore){
 const db=client as DB
 const disk=local&&offlineDiary(db,owner,local)
 let draftWrite:Promise<void>|undefined
 let initialized=false,draftTimer:ReturnType<typeof setTimeout>|undefined
 let s:State={panel:'Equipment',data:null,tab:'Today',today:nzToday(),anchor:nzToday(),busy:false,error:'',notice:'',search:'',confirm:false}
 const listeners=new Set<()=>void>()
 function set(change:Partial<State>){
  s={...s,...change}
  listeners.forEach(fn=>fn())
 }
 function fromDisk(){
  if(!disk)return
  set({sync:disk.info(),data:disk.current().data,today:nzToday()})
 }
 function localFailure(){
  set({sync:disk?.info(),error:'Could not save on this device. Check available storage and close other diary tabs. Keep unsaved work open.'})
 }
 function persistDraft(){
  clearTimeout(draftTimer)
  draftTimer=undefined
  if(!disk||!initialized)return
  const {form,parent}=s
  return draftWrite=disk.draft(form?{form,parent}:undefined).then(()=>{
   if(s.form===form)set({draftSaved:!!form,sync:disk.info()})
  }).catch(localFailure)
 }
 function edited(){
  set({dirty:true,draftSaved:false})
  if(!disk)return
  clearTimeout(draftTimer)
  draftTimer=setTimeout(persistDraft,180)
 }
 function flushDraft(){return draftTimer?persistDraft():draftWrite}
 async function reconnect(){
  if(!disk||s.busy||!initialized||disk.info().conflict)return
  if(disk.info().offline&&!await disk.reachable())return
  await retry()
 }
 async function store(change:Change){
  if(!disk)return
  clearTimeout(draftTimer)
  draftTimer=undefined
  const parent=s.parent
  const resumed=parent?{...parent,values:{...parent.values,customer_id:change.id,location:parent.values.location||String(change.body.location||'')}}:undefined
  await disk.queue(change,resumed?{form:resumed}:undefined)
  fromDisk()
  set({dirty:!!parent,draftSaved:!!parent})
  if(!disk.info().offline&&!disk.info().conflict)await disk.sync()
  fromDisk()
 }
 async function retry(useDevice?:boolean|'skipUsage'){
  if(!disk||s.busy||!initialized)return
  set({busy:true})
  try{
   if(useDevice!==undefined)await disk.resolve(useDevice)
   await disk.sync()
   fromDisk()
   if(s.data&&!disk.info().offline)set({error:''})
  }catch{localFailure()}finally{set({busy:false})}
 }
 const uploads=disk?{
  list:disk.photos,
  async add(id:string,name:string,type:string,bytes:ArrayBuffer){
   await disk.addPhoto({id,name,type},bytes)
   fromDisk()
   if(!disk.info().offline&&!disk.info().conflict)await retry()
  },
  async remove(name:string){
   const removed=await disk.removePhoto(name)
   fromDisk()
   return removed
  },
  offline:()=>disk.info().offline
 }:undefined
 async function refresh(){
  const {data,error}=await db.rpc('business_diary',{p_compact:false})
  if(error||!data)throw Error()
  set({data,today:nzToday()})
 }
 async function load(){
  if(s.busy)return
  if(disk){
   if(initialized)return retry()
   set({busy:true,error:''})
   try{
    await disk.restore()
    initialized=true
    fromDisk()
    const saved=disk.current().draft
    if(saved)set({...saved,dirty:true,draftSaved:true,notice:'Restored a draft saved on this device.'})
    await disk.sync()
    fromDisk()
    if(!s.data)set({error:'Connect once to download your private diary on this device.'})
   }catch{localFailure()}finally{set({busy:false})}
   return
  }
  if(s.form)return
  set({busy:true,error:''})
  try{await refresh()}catch{set({error:'Could not refresh My Business. Check your connection and try again.'})}
  finally{set({busy:false})}
 }
 function tab(tab:Tab,anchor=nzToday(),rainId?:string){
  if(!s.busy&&!s.form)set({tab,anchor,rainId,permissionStart:false,person:undefined,today:nzToday(),search:'',notice:'',error:''})
 }
 async function points():Promise<LivePoint[]>{
  const api=client as {rpc:(name:string)=>PromiseLike<{data:LivePoint[]|null;error:unknown}>}
  const result=await api.rpc('business_schedule_points')
  if(result.error||!Array.isArray(result.data))throw Error('Map unavailable')
  return result.data
 }
 async function rain(plan:RainPlan){
  if(s.busy||s.form||!s.data||s.tab!=='Rain delay')return false
  const review=delayReview(visits(s.data),plan,nzToday())
  if(review.error){set({error:review.error});return false}
  if(s.sync?.pending||s.sync?.conflict||s.sync?.offline){
   set({error:'Connect and sync first to move these visits together.'});return false
  }
  set({busy:true,error:'',notice:''})
  let moved=false
  try{
   // Check the destination again as another device or marketplace appointment may have changed it.
   if(disk){await disk.sync();fromDisk()}else await refresh()
   if(disk?.info().offline||!s.data||delayReview(visits(s.data),plan,nzToday()).signature!==review.signature){
    set({error:'Check your connection and review the latest schedule. No visits moved.'})
    return false
   }
   const api=client as {rpc:(name:string,args:object)=>PromiseLike<{data:number|null;error:unknown}>}
   const result=await api.rpc('business_rain_delay',{p_from:plan.from,p_to:plan.to,p_visits:plan.selected})
   moved=!result.error&&result.data===plan.selected.length
   if(disk){await disk.sync();fromDisk()}else await refresh()
   if(!moved)throw Error()
   set({notice:'Moved '+plan.selected.length+' to '+dayLabel(plan.to)+'. No messages sent.'+(disk?.info().offline?' Refresh when connected to see the updated diary.':'')})
  }catch{set({error:'Refresh to check the schedule before trying again.'})}
  finally{set({busy:false})}
  return moved
 }
 function operations(panel:Panel,anchor=nzToday(),permissionStart:boolean|string=false){
  if(!s.busy&&!s.form)set({person:undefined,tab:'Operations',panel,permissionStart,anchor,today:nzToday(),search:'',notice:'',error:''})
 }
 function edit(kind:Form,id='',customerId='',day?:string,connectionId=''){
  if(s.busy||!s.data)return
  const record=kind==='site'?s.data.sites?.find(site=>site.id===id):kind==='equipment'||kind==='compliance'?s.data[kind]?.find(e=>e.id===id):kind==='settings'?s.data.settings:kind==='customer'?s.data.customers.find(c=>c.id===id):s.data.work.find(w=>w.id===id)
  const values:Values={}
  for(const f of fields[kind])values[f.key]=String((record as unknown as Values)?.[f.key]??'')
  if(kind==='work'){
   values.entry_type||='work'
   values.repeat_rule||='once'
   values.connection_id=(record&&'connection_id' in record?record.connection_id:connectionId)||''
   values.start_time=values.start_time.slice(0,5)
   if(!record){values.day=day??s.today;values.customer_id=customerId;values.location=s.data.customers.find(c=>c.id===customerId)?.location||''}
  }
  if(kind==='site'){
   const site=s.data.sites?.find(v=>v.id===id)
   values.customer_id=site?.customer_id||customerId
   values.connection_id=site?.connection_id||connectionId
  }
  if(kind==='settings'){values.daily_enabled||='false';values.renewal_enabled||='false'}
  if(kind==='work'){
   const visit=s.data.work.find(w=>w.id===id)
   values.timing||='date'
   if(visit?.week_of)values.day=visit.week_of
   values.actual_hours=String(visit?.actual_hours??'')
   values.materials=visit?.materials||''
  }
  const source=kind==='work'?s.data.work.find(v=>v.id===id)?.source_job_id||undefined:undefined
  const parent=kind==='customer'&&s.form?.kind==='work'?s.form:undefined
  set({parent,form:{kind,source,id:id||newId(),values,revision:record?.revision||0,completed:!!(record&&'completed' in record&&record.completed)},confirm:false,error:'',notice:''})
  if(parent)edited()
  return s.form
 }
 function profile(key:string){
  if(!s.form&&!s.busy)set({person:key,notice:'',error:''})
 }
 function property(person:Person,id=''){
  if(!s.form)edit('site',id,person.customerId,undefined,person.memberId)
 }
 function customerAction(person:Person,action:'work'|'quote'|'followup',site?:Site){
  if(s.form)return
  const f=edit('work','',person.customerId,action==='quote'?'':action==='followup'?addDays(s.today,7):s.today,person.memberId)
  if(!f)return
  const values={...f.values}
  if(action==='quote'){openDocument('quote');return}
  if(action==='followup'){values.entry_type='followup';values.title='Follow up'}
  if(site){values.site_id=site.id;values.location=site.location}
  set({form:{...f,values}})
 }
 function documentFields(f:Draft){
  const work=s.data?.work.find(w=>w.id===f.id)
  const locked=work?.documents?.copies
  return editorFields(f).filter(field=>(!locked||field.key!=='customer_id')&&(!work?.machine_use||field.key!=='equipment_id'))
 }
 function openDocument(kind:Kind,id?:string){
  if(s.busy||!s.data)return
  const form=s.form||edit('work',id||'','','')
  if(!form||form.kind!=='work'||form.quick||form.doc)return
  if(kind==='invoice'&&!form.values.invoice_amount&&(jobCharge()?.total===0||form.values.agreed_amount==='0')){
   set({notice:'No charge. No invoice is needed.'})
   return
  }
  set({form:startDocument(s.data,form,kind,s.today),error:'',notice:''})
  if(s.dirty)edited()
 }
 function modifyDocument(edit:Editing,changes:Values={}){
  const f=s.form
  if(!f?.doc||s.busy)return
  const values={...f.values,...changes}
  if(edit.details.lines.length||edit.details.base!==undefined){
   const total=totals(edit.details,'').total
   values[edit.kind+'_amount']=Number.isFinite(total)?String(total/100):''
  }
  set({form:{...f,doc:edit,values},error:'',notice:''})
  edited()
 }
 // Look up the completion on every edit, including direct Billing opens and
 // restored drafts. Never silently change an existing record or a saved copy.
 function jobCharge(){
  const f=s.form
  if(!f?.source||f.kind!=='work'||!s.data||f.previous)return
  const job=s.data.past?.find(j=>j.kind==='job'&&j.id===f.source)
  if(job?.final_total==null)return
  const total=job.final_total
  const row=s.data.work.find(w=>w.id===f.id)
  const docs=row?.documents
  const locked=!!(docs?.copies?.invoice?.length||docs?.payments?.length||row?.received_amount||
   (row?.invoice_amount&&docs?.invoice?.status!=='Draft'))
  const invoice=f.doc?.kind==='invoice'
  const v=f.values
  const different=!v.agreed_amount||Number(v.agreed_amount)!==total
  const mismatch=!!v.invoice_amount&&Number(v.invoice_amount)!==total
  const label=formatMoney(total)
  const lines=['Final job total · '+label+' · Recorded by the provider']
  if(different)lines.push('Business record · '+(v.agreed_amount?formatMoney(v.agreed_amount):'No charge entered yet'))
  if(mismatch)lines.push((locked?'Issued invoice':'Invoice draft')+' · '+formatMoney(v.invoice_amount))
  const simple=invoice&&!f.doc?.details.lines.length&&f.doc?.details.gst!=='Add GST'
  const alignInvoice=invoice&&mismatch&&simple&&total>0
  if(locked&&(different||mismatch))lines.push('Review the issued invoice separately. Saved copies and payments are unchanged.')
  else if(!locked&&total===0)lines.push('No charge. No invoice is needed.')
  else if(mismatch&&!locked&&!alignInvoice)lines.push(invoice?'Review the items and GST before issuing.':'Open the invoice draft to reconcile its total.')
  const canApply=!locked&&(!f.doc||invoice)&&(!f.quick||f.quick==='Finish visit')&&(different||alignInvoice)
  return {text:lines.join('\n'),total,locked,mismatch,different,alignInvoice,
   action:canApply?'Use '+label+(alignInvoice?' for record and invoice draft':' for business record'):''}
 }
 function applyJobCharge(){
  const f=s.form,price=jobCharge()
  if(!f||s.busy||!price?.action)return
  const amount=String(price.total)
  if(price.alignInvoice&&f.doc){
   modifyDocument({...f.doc,details:{...f.doc.details,base:amount}},{agreed_amount:amount})
  }else change('agreed_amount',amount)
 }
 function jobRecord(id:string){
  if(!s.data||s.busy||s.form)return false
  const saved=s.data.work.find(w=>w.source_job_id===id)
  if(saved){edit('work',saved.id);set({notice:'Opened the existing business record for this job.'});return true}
  const job=[...s.data.market,...(s.data.past||[])].find(v=>v.kind==='job'&&v.id===id)
  if(!job?.requester_id||!['accepted','in_progress','awaiting_completion','completed'].includes(job.status)){
   set({error:'No authorised job available. Refresh the diary or open the original job.'})
   return true
  }
  const f=edit('work','','',job.day||'',job.requester_id)
  if(!f)return false
  const completed=job.status==='completed'
  const values={...f.values,title:job.title.slice(0,120),work_area:(job.work_area||'').slice(0,100),
   start_time:job.day?job.start_time?.slice(0,5)||'':'',work_date:completed?job.day||'':'',agreed_amount:String(job.final_total??job.agreed??'')}
  set({form:{...f,source:id,values,completed}})
  return true
 }
 function showPhotos(id:string){
  const f=edit('work',id)
  if(f)set({form:{...f,photos:true}})
 }
 async function start(id:string){
  const w=s.data?.work.find(w=>w.id===id)
  if(!w||s.busy||s.form||s.sync?.conflict||w.started_at||w.completed||w.day!==s.today||w.entry_type!=='work')return
  set({busy:true,error:'',notice:''})
  try{
   const started_at=new Date().toISOString()
   if(disk){
    await store({table:'business_work',id,revision:w.revision,body:{started_at,revision:w.revision+1}})
    return
   }
   const result=await db.from('business_work').update({started_at,revision:w.revision+1})
    .eq('owner_id',owner).eq('revision',w.revision).eq('id',id).select('owner_id').maybeSingle()
   if(result.error||!result.data)throw Error()
   await refresh()
  }catch{if(disk?.info().storageError)localFailure();else set({error:'Could not confirm the start. Refresh the diary before trying again.'})}
  finally{set({busy:false})}
 }
 function proposeMove(id:string,revision:number,day:string){
  if(!s.data||s.form||s.busy||s.sync?.conflict)return
  const v=visits(s.data).find(x=>x.kind==='private'&&x.id===id)
  if(!v||!canMove(v)||v.revision!==revision){set({error:'This visit changed. Review the schedule and try again.'});return}
  if(!nzCalendarDay(day)||day<nzToday()||day===v.day){set({error:'Choose a different day from today onwards.'});return}
  const draft=edit('work',id)
  if(!draft)return
  set({form:{...draft,quick:'Reschedule',values:{...draft.values,timing:['morning','afternoon'].includes(v.timing||'')?v.timing!:'date'}}})
  change('day',day)
 }
 function quick(id:string,action:Quick){
  if(s.busy||s.form||!s.data?.work.some(w=>w.id===id&&!w.completed&&w.entry_type==='work'&&(w.day===s.today||w.started_at)))return
  if((action==='Rain delay'||action==='Reschedule')&&s.data.work.some(w=>w.id===id&&(w.started_at||w.source_job_id)))return
  const draft=edit('work',id)
  if(!draft)return
  const values={...draft.values}
  if(action==='Finish visit')values.work_date||=s.today
  else if(action==='Rain delay')values.day=addDays(s.today,1)
  const equipment=action==='Finish visit'&&!s.data.work.find(w=>w.id===id)?.machine_use&&s.data.equipment?.find(e=>e.id===values.equipment_id)
  if(equipment){values.machine_hours='';values.meter_end=''}
  set({form:{...draft,quick:action,values,machine:equipment?{name:equipment.name,asset:equipment.asset_id||null}:undefined}})
 }
 function tick(){if(!s.busy&&!s.form&&s.tab==='Today')set({today:nzToday()})}
 function assign(kind:'work'|'compliance',equipmentId:string){
  if(s.busy||s.form)return
  edit(kind)
  change('equipment_id',equipmentId)
 }
 function proposeDay(id:string,day:string){
  if(s.busy||s.form||!s.data?.work.some(w=>w.id===id&&!w.day&&!w.completed))return
  const proposal=edit('work',id)
  if(!['morning','afternoon'].includes(proposal?.values.timing||''))change('timing','date')
  change('day',day)
  set({notice:'Suggested date based on another visit in this area. Review and save to confirm.'})
 }
 function period(step:number){
  operations(s.panel,s.panel==='Reports'?shiftMonth(s.anchor,step):addDays(s.anchor,step*7))
 }
 // Available both at completion and later from Completed. Only carry
 // scheduling details into a fresh draft. Keep the original billing separate.
 function nextVisit(id:string){
  if(!s.data||s.busy||s.form)return
  const saved=s.data.work.find(w=>w.id===id)
  if(!saved?.completed)return
  const next=s.data.work.find(w=>w.previous_id===id)
  if(next){
   const existing=edit('work',next.id)
   if(existing)set({form:next.completed?existing:{...existing,quick:'Reschedule'},notice:'Opened the existing next visit.'})
  }else if(disk?.info().pending&&saved.repeat_rule!=='once'){
   set({notice:'Completion saved on this device. The repeating visit will appear after sync.'})
  }else{
   const draft=edit('work','',saved.customer_id||'','',saved.connection_id||'')
   if(!draft)return
   const values={...draft.values,title:saved.title,location:saved.location||'',work_area:saved.work_area||'',
    equipment_id:saved.equipment_id||'',site_id:saved.site_id||'',map_pin:saved.map_pin||'',start_time:saved.start_time?.slice(0,5)||''}
   set({form:{...draft,values,previous:id},notice:'Choose a date and save the next visit.'})
  }
  if(s.form)edited()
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
  if(key==='timing'&&value!=='date'){
   values.start_time=''
   if(value==='week')values.day||=s.today
   if(['ground','area','customer','materials'].includes(value)&&values.repeat_rule==='once')values.day=''
  }
  if(key==='entry_type'&&value==='followup')values.timing='date'
  if(key==='timing'&&['morning','afternoon'].includes(value)&&!values.day)values.day=s.today
  if(key==='customer_id'||key==='site_id'||key==='location')values.map_pin=''
  if(key==='site_id'){
   const site=sitesFor(s.data!,values.customer_id,values.connection_id).find(v=>v.id===value)
   values.location=site?.location||s.data?.customers.find(c=>c.id===values.customer_id)?.location||''
  }
  if(key==='customer_id'){
   const member=value.startsWith('member-')?value.slice(7):''
   if(member)values.customer_id=''
   if(values.site_id)values.location=''
   values.site_id=''
   values.connection_id=member
   const old=s.data?.customers.find(c=>c.id===s.form?.values.customer_id)
   if(!values.location||values.location===old?.location)values.location=s.data?.customers.find(c=>c.id===value)?.location||''
  }
  set({form:{...s.form,values},confirm:false,error:''})
  edited()
 }
 function cancel(){
  if(s.busy)return
  set({form:s.parent,parent:undefined,dirty:!!s.parent,draftSaved:false,error:'',notice:'',confirm:false})
  void persistDraft()
 }
 async function save(action:'save'|'toggle'|'delete'='save',after?:FinishAction,documentAction:Action='draft'){
  const f=s.form
  if(!f||s.busy)return
  const {kind,id,revision}=f
  const table={site:'business_sites',equipment:'business_equipment',compliance:'business_compliance',settings:'business_settings',customer:'business_customers',work:'business_work'}[kind]
  const values=Object.fromEntries(Object.entries(f.values).map(([k,v])=>[k,v.trim()]))
  if(kind==='work'&&(documentAction==='Accepted'||f.quick==='Reschedule'||f.quick==='Rain delay')&&
     (values.start_time||!['morning','afternoon'].includes(values.timing)))values.timing='date'
  const price=jobCharge()
  if(price&&!price.locked&&f.doc?.kind==='invoice'&&documentAction==='issue'&&
    (price.total===0||price.mismatch||price.different)){
   set({error:'Review the business charge and invoice against the final job total before issuing.'})
   return
  }
  const document=f.doc?updateDocuments(s.data!,f,values,s.today,documentAction):undefined
  if(documentAction==='Accepted'&&price)values.agreed_amount=f.values.agreed_amount
  if(document?.error){set({error:document.error});return}
  if(f.quote&&values.quote_ref&&s.data?.work.some(w=>w.id!==id&&w.quote_ref?.trim().toLowerCase()===values.quote_ref.toLowerCase())){
   set({error:'This quote number is already in use.'});return
  }
  if(f.quote&&!values.quote_amount){set({error:'Enter the quoted amount.'});return}
  if(f.previous&&(!values.day||values.day<=s.today)){set({error:'Choose a future date for the next visit.'});return}
  const moving=f.quick==='Rain delay'||f.quick==='Reschedule'
  const details={actual_hours:values.actual_hours?Number(values.actual_hours):null,materials:values.materials||null}
  if(action!=='delete'&&kind==='work'&&values.actual_hours&&(!/^\d{1,4}(\.\d{1,2})?$/.test(values.actual_hours)||!Number(values.actual_hours))){
   set({error:'Enter hours from 0.01 to 9999.99, for example 1.5.'});return
  }
  if(f.quick==='Reschedule'&&values.day<nzToday()){set({error:'Choose today or a later date.'});return}
  if(f.quick==='Rain delay'&&values.day<=s.today){set({error:'Choose a date after today.'});return}
  const usage=f.quick==='Finish visit'&&f.machine&&(values.machine_hours||values.meter_end)?{
   machine_use:{asset:f.machine.asset,hours:values.machine_hours?Number(values.machine_hours):null,meter:values.meter_end?Number(values.meter_end):null}
  }:{}
  if(f.quick==='Finish visit'){
   const invalid=readingError({hours:values.machine_hours,meter:values.meter_end})
   if(invalid){set({error:invalid});return}
   if(!values.work_date||values.work_date>s.today){set({error:'Choose today or an earlier work date.'});return}
   action='toggle'
  }
  if(action!=='delete'&&kind==='work'&&values.entry_type==='followup'&&(values.materials||values.actual_hours||s.data?.work.find(w=>w.id===id)?.started_at)){
   set({error:'Keep fieldwork as a work entry. Add a separate follow-up.'});return
  }
  const error=checkForm(kind,values)
  if(action!=='delete'&&error){set({error});return}
  if(action==='delete'&&!s.confirm){set({confirm:true});return}
  const completed=action==='toggle'?!f.completed:f.completed
  if(kind==='work'&&values.invoice_ref&&s.data?.work.some(w=>w.id!==id&&w.invoice_ref?.trim().toLowerCase()===values.invoice_ref.toLowerCase())){
   set({error:'This invoice number is already in use.'});return
  }
  const body=f.quick==='Field notes'?{...details,notes:values.notes,revision:revision+1}:
   moving?{day:values.day,timing:values.timing,week_of:null,start_time:values.start_time||null,revision:revision+1}:
   f.quick==='Finish visit'?{...details,...usage,agreed_amount:values.agreed_amount?Number(values.agreed_amount):null,work_date:values.work_date,work_done:values.work_done||null,completed:true,revision:revision+1}:
   {...values,...(document?.documents?{documents:document.documents}:{}),...(kind==='site'?{customer_id:values.customer_id||null,connection_id:values.connection_id||null}:{}),
   ...(kind==='work'?{...details,site_id:values.site_id||null,...(f.source?{source_job_id:f.source}:{}),...(f.previous?{previous_id:f.previous}:{})}:{}),
   ...(kind==='equipment'?{unavailable_until:values.unavailable_until||null}:{}),
   ...(kind==='equipment'||kind==='compliance'?{due_date:values.due_date||null}:{}),
   ...(kind==='work'||kind==='compliance'?{equipment_id:values.equipment_id||null}:{}),
   ...(kind==='settings'?{renewal_enabled:values.renewal_enabled==='true',daily_enabled:values.daily_enabled==='true'}:{}),...(kind==='work'?{...billingBody(values),connection_id:values.connection_id||null,timing:values.timing||'date',week_of:values.timing==='week'?monday(values.day):null,day:values.timing==='week'?null:values.day||null,start_time:values.start_time||null,customer_id:values.customer_id||null,completed}:{}),revision:revision+1}
  set({busy:true,error:''})
  try{
   if(disk?.info().conflict){
    set({error:'Resolve the sync conflict above before saving more changes.'})
    return
   }
   if(disk&&action!=='delete'){
    await store({table,id,revision,body})
   }else{
    if(disk&&(disk.info().offline||disk.info().pending)){
     set({error:'Connect and sync your changes before deleting a record.'});return
    }
    const target=db.from(table)
    let q:Write
    if(!revision)q=target.insert({...body,owner_id:owner,...(kind==='settings'?{}:{id})})
    else{
     q=(action==='delete'?target.delete():target.update(body)).eq('owner_id',owner).eq('revision',revision)
     if(kind!=='settings')q=q.eq('id',id)
    }
    const result=await q.select('owner_id').maybeSingle()
    if(result.error?.code==='P0801'){set({error:'The equipment link changed. Refresh before recording the meter.'});return}
    if(result.error?.code==='P0701'){set({error:'Remove the visit photos first.'});return}
    if(result.error?.code==='23503'){set({error:kind==='site'?'This property is linked to work. Remove those links first.':kind==='equipment'?'Equipment with usage history must be kept. Check linked work and renewals.':'Check the linked customer or equipment. Check linked properties and work before deleting a customer.'});return}
    if(result.error?.code==='23505'&&f.previous){set({error:'A next visit already exists. Cancel and refresh the schedule.'});return}
    if(result.error?.code==='23505'&&values.invoice_ref){set({error:'This invoice number may already be in use. Check your invoices and refresh.'});return}
    if(result.error&&result.error.code!=='23505')throw Error()
    if(!result.data){set({error:'This record changed. Close the form and refresh before editing again.'});return}
    if(disk){clearTimeout(draftTimer);draftTimer=undefined;await disk.deleted(table,id)}
   }
   const parent=s.parent
   set({dirty:!!parent,draftSaved:false,form:parent,parent:undefined,confirm:false,search:'',notice:action==='delete'?'Deleted.':'Saved privately.'})
   if(parent)changeAfterSave(parent,id,values.location)
   if(moving&&s.tab==='Week')set({anchor:values.day})
   if(f.quick)set({notice:f.quick==='Field notes'?'Field notes saved.':moving?'Visit moved to '+dayLabel(values.day)+'. Customer not notified.':'Visit completed.'})
   if(!s.person&&!f.quick&&kind==='work'&&action!=='delete'&&s.tab!=='Operations'){
    const day=values.day||nzToday()
    set({tab:s.tab==='Billing'&&hasBilling(values)?'Billing':completed?'Completed':day===nzToday()?'Today':'Week',anchor:day})
   }
   if(kind==='equipment'||kind==='compliance')set({tab:'Operations',panel:kind==='equipment'?'Equipment':'Compliance'})
   if(kind==='customer'&&!parent)set({tab:'My Customers',person:action==='delete'?undefined:id})
   if(kind==='site'||(s.person&&s.tab==='My Customers'&&kind==='work'))set({tab:'My Customers'})
   if(disk){
    if(action==='delete'){await disk.sync();fromDisk()}
    if(disk.info().pending)set({notice:''})
    if(disk.info().conflict)return
   }else await refresh()
   if(f.doc&&documentAction==='draft'&&!s.person)set({tab:'Billing'})
   if(f.doc&&documentAction!=='draft'&&documentAction!=='Accepted'){
    set({busy:false})
    openDocument(f.doc.kind,id)
    set({notice:documentAction==='issue'?'Version saved. Nothing sent.':documentAction==='payment'?'Payment recorded.':'Quote updated.'})
    return
   }
   if(f.doc&&documentAction==='Accepted')set({notice:'Quote accepted. Work scheduled for '+dayLabel(values.day)+'.'})
   if(kind==='work'&&action==='toggle'&&completed){
    const next=s.data?.work.find(w=>w.previous_id===id)
    if(f.quick==='Finish visit'&&after){
     set({busy:false})
     const saved=s.data?.work.find(w=>w.id===id)
     if(!saved?.completed){set({error:'Refresh the diary to check the saved visit.'});return}
     if(after==='invoice'){
      openDocument('invoice',id)
      set({notice:'Work completed. Review the invoice before saving.'})
      if(s.form)edited()
     }else nextVisit(id)
     return
    }
    if(next?.day&&!next.completed)set({notice:'Completed. Next entry · '+dayLabel(next.day)+' '+next.day.slice(0,4)})
   }
  }catch{if(disk?.info().storageError)localFailure();else set({error:s.form===f?'Save failed. Check your connection and try again.':'Saved. Refresh to see the latest changes.'})}
  finally{set({busy:false})}
 }
 function changeAfterSave(parent:Draft,id:string,location:string){
  set({form:{...parent,values:{...parent.values,customer_id:id,location:parent.values.location||location}}})
  edited()
 }
 return {snapshot:()=>s,subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},
  owner,points,rain,documentFields,openDocument,modifyDocument,profile,property,customerAction,jobRecord,jobCharge,applyJobCharge,showPhotos,retry,reconnect,flushDraft,uploads,start,load,tab,quick,tick,operations,period,proposeDay,proposeMove,assign,edit,nextVisit,followUp,change,save,cancel,search:(search:string)=>set({search}),keep:()=>set({confirm:false})}
}
export type BusinessModel=ReturnType<typeof businessModel>
