import {displayDate,parseDay as parse} from './propertyDate'
export {displayDate} from './propertyDate'
import {loadSuppliers,supplierMatches,supplierLinks,type Supplier} from './propertySuppliers'
import {propertyPreferences,seasonalIdea,searchHistory,type Activity,type Preferences} from './propertyWeek'
import {propertyNetworkRow} from './homeCompact'
import {SUPPORT_AREAS,propertyWorkTarget,propertyNetworkPeopleCount,loadPropertyNetwork,propertyAreas,propertyProviderName,linkedPropertyContacts,linkedPropertyProviders,type NetworkData,type PropertyService} from './propertyNetwork'
import {loadPropertyMap,FEATURE_TYPES,type Feature,type FeatureKind} from './propertyMap'
import {allRows} from './relationshipHistory'
import {readSetup,beginSetup,addEquipment,type Setup} from './propertySetup'
import {forgetPropertyNetworkCache} from './propertyNetwork'

export const repeatLabels={once:'Once',weekly:'Weekly',monthly:'Monthly',quarter:'Every 3 months',half:'Every 6 months',year:'Yearly',two:'Every 2 years',three:'Every 3 years',five:'Every 5 years'}
export const reminderLabels={off:'Off',day:'On the day',week:'1 week before',two:'2 weeks before',month:'4 weeks before'}
export const timingLabels={exact:'Exact date',month:'Whole month'}
export const basisLabels={done:'Completion date',due:'Scheduled date'}
export const statusLabels=['Overdue','Next 14 days','Planned']
export const tabs=['Upcoming','Calendar','History'] as const
export const diy='I do this myself'
export const checks={'1':'Monthly','3':'Every 3 months','6':'Every 6 months'}
export type Draft={
 description?:string;warranty?:string;followUp?:string
 hours?:string;targetHours?:string;readOn?:string;checkMonths?:keyof typeof checks
 name:string;area:string;asset:string;assetId?:string;savedAssetId?:string;who:string;day:string;notes:string;cost:string
 repeat:keyof typeof repeatLabels;reminder:keyof typeof reminderLabels;timing:keyof typeof timingLabels
 basis:keyof typeof basisLabels;anchor?:string;snooze?:string;provider?:string;contact?:string;source?:string
}
export type Entry=Draft & {id:string;revision:number;completed:boolean;series_id:string}
export type Seed=Partial<Draft>
export type Destination=Seed|{openSetup:true}|{openWeek:string}|{recordWork:Seed}|{openAreaWork:string}|{openAsset:string}|{openReminders:string}
type Action='record'|'create'|'log'|'edit'|'complete'|'remove'
type Row=Pick<Entry,'id'|'day'|'revision'|'completed'|'series_id'>&{details:Omit<Draft,'day'>}
type Query<T>={
 select(fields:string):Query<T>;eq(key:string,value:unknown):Query<T>;order(key:string):Query<T>
 range(start:number,end:number):PromiseLike<{data:T[]|null;error:unknown}>
}
type Client={from<T=Row>(table:string):Query<T>;rpc(fn:string,params:Record<string,unknown>):PromiseLike<{error:{code?:string}|null}>}
export function nzToday(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-NZ',{timeZone:'Pacific/Auckland',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now)
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-')
}

function iso(d:Date){return d.toISOString().slice(0,10)}
export function plusDays(s:string,n:number){return iso(new Date(parse(s).getTime()+n*86400000))}
export function monthStart(s:string){return s.slice(0,7)+'-01'}
export function plusMonths(s:string,n:number,end=false){
 const d=parse(s)
 const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+n+1,0))
 if(!end)last.setUTCDate(Math.min(last.getUTCDate(),d.getUTCDate()))
 return iso(last)
}
export function calendarDays(month:string){
 const start=monthStart(month)
 return [...Array<string>((parse(start).getUTCDay()+6)%7).fill(''),
  ...Array.from({length:parse(plusMonths(start,0,true)).getUTCDate()},(_,i)=>plusDays(start,i))]
}
export function dueLabel(t:Draft){return displayDate(t.day,t.timing==='month')+(t.timing==='month'?' · flexible':'')}
export function nextDate(t:Draft,done:string){
 if(t.repeat==='once')return null
 // Preserve the original day through short months (31 Jan, 28 Feb, 31 Mar).
 const base=t.basis==='due'?t.anchor||t.day:done
 const cutoff=t.basis==='due'&&t.day>done?t.day:done
 if(t.repeat==='weekly')return plusDays(base,7*Math.max(1,Math.floor((+parse(cutoff)- +parse(base))/604800000)+1))
 const step={monthly:1,quarter:3,half:6,year:12,two:24,three:36,five:60}[t.repeat]
 const a=parse(base),b=parse(cutoff)
 const distance=(b.getUTCFullYear()-a.getUTCFullYear())*12+b.getUTCMonth()-a.getUTCMonth()
 const n=Math.max(1,Math.floor(distance/step))
 const next=plusMonths(base,n*step,t.timing==='month')
 return next>cutoff?next:plusMonths(base,(n+1)*step,t.timing==='month')
}
export function serviceReached(t:Draft){
 return !!t.checkMonths&&Number(t.hours)>=Number(t.targetHours)
}
export function meterText(t:Draft){
 if(!t.hours)return ''
 const reading=t.hours+' h'+(t.readOn?' on '+displayDate(t.readOn):'')
 if(!t.checkMonths)return reading
 const left=Math.round((Number(t.targetHours)-Number(t.hours))*100)/100
 return 'Last reading '+reading+' · Next service '+t.targetHours+' h · '+(left>0?left+' h remaining':'Target reached')
}
function checkDay(t:Draft){
 return t.checkMonths&&Object.hasOwn(checks,t.checkMonths)&&t.readOn&&Number.isFinite(+parse(t.readOn))?plusMonths(t.readOn,Number(t.checkMonths)):''
}
export function reminderText(t:Draft,today:string){
 if(!t.checkMonths)return dueLabel(t)
 if(serviceReached(t))return 'Service due at '+t.targetHours+' h'
 if(t.day<=today)return 'Review service estimate · '+dueLabel(t)
 return checkDay(t)<=today?'Check meter · last reading '+t.hours+' h':'Estimated service · '+dueLabel(t)
}
export function reminderDay(t:Draft){
 if(serviceReached(t))return t.readOn||t.day
 const check=checkDay(t)
 let day=!t.reminder||t.reminder==='off'?check:plusDays(t.day,-({day:0,week:7,two:14,month:28}[t.reminder]))
 if(!day)return ''
 if(check&&check<day)day=check
 return t.snooze&&t.snooze>day?t.snooze:day
}
// Keep service estimates on the record. Schedule the next actionable step.
export function actionDay(t:Draft,today:string){
 if(serviceReached(t))return today
 const check=checkDay(t)
 if(!check)return t.day
 const next=t.snooze&&t.snooze>check?t.snooze:check
 return next<t.day?next:t.day
}
export function status(t:Draft,today:string){
 const day=actionDay(t,today)
 return day<today?0:day<=plusDays(today,14)?1:2
}
export function areaFor(t:Seed){return SUPPORT_AREAS.find(a=>a.id===t.area)}
// Septic pump-outs start at every 3 years, a common council guide. The right gap
// depends on the tank and the household, so it stays editable with this hint.
const PUMP_OUT='network:septic:suggested-1'
export const septicHint='Every 3 years is a common guide for pump-outs. A small tank or a full house may need it sooner. Check your council’s rules, and count from your last pump-out.'
// Choosing a suggestion fills the form; leaving the pump-out drops its repeat.
export function applyTemplate(draft:Draft,template:Seed):Seed{
 return {provider:undefined,contact:undefined,...(draft.source===PUMP_OUT&&draft.repeat==='three'?{repeat:'once' as const}:{}),...template}
}
export function serviceSeed(data:NetworkData,s:PropertyService):Seed{
 const person=linkedPropertyProviders(data,s)[0],contact=linkedPropertyContacts(data,s)[0]
 return {area:s.area,name:s.name,source:'network:'+s.area+':'+s.service_key,
  ...(s.area==='septic'&&s.service_key==='suggested-1'?{repeat:'three' as const}:{}),
  ...(person?{who:propertyProviderName(person),provider:person.id}:contact?{who:contact.name,contact:contact.id}:{who:s.status==='self'?diy:'To arrange'})}
}
export function originalWork(source?:string){
 const match=/^(?:record:)?(job|booking):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(source||'')
 return match?{kind:match[1].toLowerCase(),id:match[2]}:null
}
export function linkedReminder(rows:Entry[],record:Entry){
 const original=record.source?.startsWith('record:')?record.source.slice(7):null
 return rows.find(row=>!row.completed&&(row.source==='follow:'+record.id||row.source===original))
   ||rows.find(row=>row.source==='follow:'+record.id)
}
export function workSeed(kind:'job'|'booking',id:string,name:string|null,provider?:string|null,who?:string|null,category?:string|null):Seed{
 const target=propertyWorkTarget({category,title:name}),septic=target?.area==='septic',pumpOut=septic&&target?.service_key==='suggested-1'
 return {name:(name||'').slice(0,100),provider:provider||undefined,who:who||'To arrange',
  area:septic?'septic':SUPPORT_AREAS.find(a=>a.category===category)?.id||'',source:kind+':'+id,
  repeat:pumpOut?'three':'year',day:plusMonths(nzToday(),pumpOut?36:12)}
}
export function historySeed(seed:Seed,price?:string|number|null,done?:string|null,description?:string|null):Destination{
 const {source,name,provider,area,who}=seed
 const day=done&&/^\d{4}-\d{2}-\d{2}$/.test(done)?done:done&&Number.isFinite(Date.parse(done))?nzToday(new Date(done)):nzToday()
 return {recordWork:{name,provider,who:who==='To arrange'?'':who,area,source:'record:'+source,day,
  description:description?.slice(0,1200)||'',cost:price==null?'':String(price)}}
}
export function fresh(seed:Seed={}):Draft{
 return {name:'',area:'',asset:'',who:diy,day:nzToday(),repeat:'once',timing:'exact',basis:'done',reminder:'week',notes:'',cost:'',...seed}
}
export function validate(t:Draft,past:boolean,today:string){
 if(!t.name.trim()||t.name.trim().length>100)return 'Enter a task name up to 100 characters.'
 if(!/^\d{4}-\d{2}-\d{2}$/.test(t.day)||!Number.isFinite(+parse(t.day))||iso(parse(t.day))!==t.day||t.day<'1900-01-01'||t.day>'9900-12-31')return 'Choose a valid date.'
 if(past&&t.day>today)return 'Choose today or an earlier completion date.'
 const validHours=(value?:string)=>/^\d{1,8}(\.\d{1,2})?$/.test(value||'')
 if((t.hours||t.checkMonths)&&!validHours(t.hours))return 'Enter the meter reading in hours, for example 250 or 250.5.'
 if(t.checkMonths&&(!validHours(t.targetHours)||Number(t.targetHours)<=0))return 'Enter the next service hours, for example 500.'
 if(t.checkMonths&&(!Object.hasOwn(checks,t.checkMonths)||t.repeat!=='once'))return 'Choose a meter check interval for this service.'
 if(past&&t.followUp&&(!/^\d{4}-\d{2}-\d{2}$/.test(t.followUp)||!Number.isFinite(+parse(t.followUp))||iso(parse(t.followUp))!==t.followUp||t.followUp<=t.day||t.followUp>'9900-12-31'))return 'Choose a follow-up date after the work was completed.'
 if(past&&t.cost&&!/^\d{1,9}(\.\d{1,2})?$/.test(t.cost))return 'Enter a positive cost with up to two decimal places, or leave it blank.'
 return ''
}
export const money=(n:number)=>'$'+n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g,',')
export async function entries(client:unknown,owner:string,activeOnly=false){
 const records=await allRows<Row>(()=>{
  const query=(client as Client).from('property_maintenance').select('id,day,revision,completed,series_id,details,maintenance_properties!inner(is_primary)').eq('owner_id',owner).eq('maintenance_properties.is_primary',true)
  return (activeOnly?query.eq('completed',false):query).order('day').order('id')
 })
 return records.map(({details,id,day,revision,completed,series_id})=>({...details,id,day,revision,completed,series_id}))
}
type HomeProperty={
 name:string;started:boolean;draft:boolean;pending:number;assets:number;suppliers:number;tasks:Draft[]
}
export function propertyAction(data:HomeProperty,today=nzToday()){
 const {started,draft,pending,assets,suppliers,tasks}=data
 const name=data.name.trim()
 const count=(n:number,label:string)=>n+' '+label+(n===1?'':'s')
 const inbox=pending?count(pending,'suggestion')+' to review':''
 const manage=(first:string,second='')=>({
  title:'Manage my property',setup:false,
  text:[[name,first].filter(Boolean).join(' · '),second].filter(Boolean).join('\n'),
 })
 const due=tasks.filter(t=>!t.snooze||t.snooze<=today||serviceReached(t))
  .map(t=>({t,day:actionDay(t,today),remind:reminderDay(t)}))
  .filter(({day,remind})=>day<=plusDays(today,6)||(remind&&remind<=today))
  .sort((a,b)=>a.day.localeCompare(b.day))
 if(due.length){
  const {t,day}=due[0]
  const detail=t.checkMonths?reminderText(t,today):t.timing==='month'?dueLabel(t)
   :day===today?'due today':day<today?'overdue':'due '+displayDate(day)
  return manage(inbox||count(due.length,'maintenance reminder'),t.name+' · '+detail)
 }
 if(inbox)return manage(inbox,'Open Property Inbox to review')
 if(draft)return {title:'Continue property setup',text:[name,'Pick up where you left off'].filter(Boolean).join(' · '),setup:true}
 if(!started&&!name&&!tasks.length&&!suppliers&&!assets)
  return {title:'Set up my property',text:'Organise your maintenance, equipment and suppliers',setup:true}
 const totals=[assets&&count(assets,'asset'),suppliers&&count(suppliers,'supplier')].filter(Boolean).join(' · ')
 return manage('Nothing due this week',totals||'Maintenance, people and map')
}
export async function homeMaintenance(client:unknown){
 type Reader={rpc(name:string):PromiseLike<{data:HomeProperty|null;error:unknown}>}
 const {data,error}=await (client as Reader).rpc('home_property_summary')
 return !error&&data?propertyAction(data):null
}
const assetAreas:Record<FeatureKind,string>={tank:'water',pump:'water',trough:'water',gate:'fencing',building:'upkeep',driveway:'access'}
export type SavedAsset={id:string;name:string;area:string;model:string;notes:string;revision:number}
export {equipmentExamples} from './propertySetup'
export type Asset={key:string;label:string;subtitle:string;seed:Seed;saved?:SavedAsset}
export function assetKey(t:Seed){
 if(t.savedAssetId)return 'saved:'+t.savedAssetId
 return t.assetId?'map:'+t.assetId:t.asset?.trim()?'name:'+t.asset.trim().toLocaleLowerCase('en-NZ'):''
}
// Never infer a relationship from a matching name. Older records can represent
// different equipment, even if a new map point has exactly the same label.
export function propertyAssets(features:Pick<Feature,'id'|'name'|'kind'>[],rows:Entry[],mapAvailable=true,saved:SavedAsset[]=[]){
 const items=new Map<string,Asset>()
 for(const item of saved){
  const seed={savedAssetId:item.id,asset:item.name,area:item.area}
  const key=assetKey(seed)
  const subtitle=[areaFor(seed)?.label||'Other',item.model].filter(Boolean).join(' · ')
  items.set(key,{key,label:item.name,subtitle,seed,saved:item})
 }
 for(const feature of features){
  const {id,kind}=feature
  const name=feature.name.trim()||FEATURE_TYPES[kind].label
  const seed={assetId:id,asset:name,area:assetAreas[kind]}
  const key=assetKey(seed)
  items.set(key,{key,label:name,subtitle:FEATURE_TYPES[kind].label+' · Property Map',seed})
 }
 for(const t of [...rows].reverse()){
  const key=assetKey(t)
  if(!key||items.has(key))continue
  const subtitle=t.savedAssetId?'Asset unavailable':t.assetId?(mapAvailable?'Removed from map':'Map unavailable'):'Name only'
  items.set(key,{key,label:t.asset,subtitle,seed:{asset:t.asset,assetId:t.assetId,savedAssetId:t.savedAssetId,area:t.area}})
 }
 const counts=new Map<string,number>()
 for(const a of items.values())counts.set(a.label,(counts.get(a.label)||0)+1)
 const seen=new Map<string,number>()
 return Array.from(items.values(),a=>{
  if(counts.get(a.label)===1)return a
  const index=(seen.get(a.label)||0)+1
  seen.set(a.label,index)
  return {...a,label:a.label+' ('+index+')'}
 })
}
export function assetWork(rows:Entry[],key:string){
 const matches=rows.filter(t=>assetKey(t)===key)
 const today=nzToday()
 const active=matches.filter(t=>!t.completed).sort((a,b)=>actionDay(a,today).localeCompare(actionDay(b,today)))
 const history=matches.filter(t=>t.completed).reverse()
 const costs=history.filter(t=>t.cost!==''&&t.cost!=null)
 const total=costs.length?money(costs.reduce((n,t)=>n+Math.round(Number(t.cost)*100),0)/100):null
 return {active,history,total}
}
// Display current names on the calendar. Keep completed work as it was logged.
export function taskAsset(t:Entry,assets:Asset[]){
 if(t.completed||(!t.assetId&&!t.savedAssetId))return t.asset
 return assets.find(a=>a.key===assetKey(t))?.label||t.asset
}
export type ActivityPreview={id:string;day:string;title:string;kind:string}
async function recentActivities(client:unknown,owner:string):Promise<ActivityPreview[]>{
 // Linked completions already appear in work history. Fetch only the three
 // dated, accepted summaries that could appear alongside them.
 type Query={
  eq(key:string,value:string):Query;is(key:string,value:null):Query
  lte(key:string,value:string):Query;order(key:string,options:{ascending:boolean}):Query
  limit(n:number):PromiseLike<{data:ActivityPreview[]|null;error:unknown}>
 }
 type Reader={from(name:string):{select(columns:string):Query}}
 const {data,error}=await (client as Reader).from('property_inbox')
  .select('id,day:details->>day,title:details->>title,kind:details->>kind')
  .eq('owner_id',owner).eq('status','accepted').is('work_id',null)
  .lte('details->>day',nzToday()).order('details->>day',{ascending:false})
  .order('submitted',{ascending:false}).limit(3)
 if(error||!data)throw new Error('Activity unavailable')
 return data
}
async function loadContext(client:unknown,owner:string){
 const [network,map,saved,setup,inboxCount,activities,preferences]=await Promise.all([
  loadPropertyNetwork(client,owner).catch(()=>null),loadPropertyMap(client,owner).catch(()=>null),
  allRows<SavedAsset>(()=>(client as Client).from<SavedAsset>('property_assets')
   .select('id,name,area,model,notes,revision,maintenance_properties!inner(is_primary)')
   .eq('owner_id',owner).eq('maintenance_properties.is_primary',true).order('created_at').order('id')).catch(()=>null),
  readSetup(client,owner),
  pendingCount(client,owner),recentActivities(client,owner).catch(()=>null),propertyPreferences(client,owner).catch(()=>null)
 ])
 const profile=map?.profile
 const people:Seed[]=[{who:diy},{who:'To arrange'},
  ...(network?.people||[]).map(p=>({who:propertyProviderName(p),provider:p.id})),
  ...(network?.contacts||[]).map(c=>({who:c.name,contact:c.id}))]
 const features=(profile?.features||[]).map(({id,name,kind})=>({id,name,kind}))
 const areas=network?propertyAreas(network).filter(a=>a.active):[]
 const templates=network?areas.flatMap(a=>a.services.filter(s=>s.status!=='irrelevant').map(s=>serviceSeed(network,s))):[]
 return {people,features,saved,setup,inboxCount,activities,preferences,mapAvailable:!!map,templates,areas,areasAvailable:!!network,networkLabel:network?propertyNetworkRow(propertyNetworkPeopleCount(network)):'Property areas',contacts:network?.contacts||[],title:profile?.name||'My Property',
  subtitle:[profile?.propertyType,profile?.areaHa&&profile.areaHa+' ha'].filter(Boolean).join(' · '),partial:!map||!network}
}
async function pendingCount(client:unknown,owner:string){
 type Count=PromiseLike<{count:number|null;error:unknown}>&{eq(key:string,value:string):Count}
 type Reader={from(table:string):{select(columns:string,options:{count:'exact';head:true}):Count}}
 try{
  const {count,error}=await (client as Reader).from('property_inbox').select('id',{count:'exact',head:true})
    .eq('owner_id',owner).eq('status','pending')
  return error?undefined:count??undefined
 }catch{return undefined}
}
export type Context=Awaited<ReturnType<typeof loadContext>>
export type Panel=Action|'week'|'quickDone'|'reschedule'|'attention'|'areaWork'|'detail'|'day'|'alerts'|'assets'|'asset'|'newAsset'|'editAsset'|'removeAsset'|''
type State={
 historyQuery:string;historyFilter:string;activities?:Activity[]|null;suppliers?:Supplier[]|null;preferenceBusy?:boolean;preferenceError?:string
 setup?:Setup
 assetDraft?:SavedAsset
 rows:Entry[];context?:Context;today:string;month:string;selected:string;tab:typeof tabs[number]|'Home'
 filter:number;panel:Panel;draft:Draft;entry?:Entry;busy:boolean;error:string;message:string;failed:boolean;assets:Asset[];asset?:Asset
}

// One next action per task. A meter check can precede the estimated service
// by years. Snoozing a check never postpones a service date or a reached target.
export function lastService(task:Entry|undefined,rows:Entry[]){
 if(!task?.checkMonths||task.completed)return
 const key=assetKey(task)
 return rows.filter(t=>t.completed&&((task.series_id&&task.series_id===t.series_id)||
   (key&&!key.startsWith('name:')&&key===assetKey(t)&&task.name===t.name))).sort((a,b)=>b.day.localeCompare(a.day))[0]
}
export function nextAction(task:Entry,today:string,soon=plusDays(today,14)){
 const reached=serviceReached(task)
 const day=actionDay(task,today)
 const meter=!reached&&day<task.day
 const urgent=day<=today
 const label=reached?'Service due':meter?(urgent?'Check meter':'Meter check'):task.checkMonths?(urgent?'Review date':'Estimate'):
  day<today?'Overdue':day===today?'Due today':day<=soon?'Due soon':'Planned'
 const detail=reached?'Service due at '+task.targetHours+' h':
  meter?'Check meter · '+displayDate(day)+' · Last reading '+task.hours+' h':
  task.checkMonths?'Estimated service · '+dueLabel(task):label+' · '+dueLabel(task)
 return {task,day,urgent,label,detail,meter,
  date:reached?'Today':meter?displayDate(day):dueLabel(task)}
}
type DiagramAction=ReturnType<typeof nextAction>
export type DiagramWork={
 id:string;label:string;items:DiagramAction[];help:string[]
 tone:'urgent'|'soon'|'planned';badge:string;next:string
}
export function workDescription(group:DiagramWork){
 const count=group.items.length
 return [group.label,group.items[0]?.detail,count+' maintenance '+(count===1?'task':'tasks'),
  group.help.length?'Needs help with '+group.help.join(', '):''].filter(Boolean).join(', ')
}
export function diagramWork(areas:Context['areas'],rows:Entry[],assets:Asset[],today:string){
 const soon=plusDays(today,14)
 const groups=new Map<string,DiagramWork>()
 for(const area of areas){
  const help=area.services.filter(s=>s.status==='needs_help').map(s=>s.name)
  groups.set(area.id,{id:area.id,label:area.label,items:[],help,tone:'planned',badge:'',next:''})
 }
 const other:DiagramWork={id:'',label:'Other maintenance',items:[],help:[],tone:'planned',badge:'',next:''}
 const byAsset=new Map(assets.map(a=>[a.key,a.seed.area]))
 for(const task of rows){
  if(task.completed)continue
  const id=task.area||byAsset.get(assetKey(task))||''
  const group=groups.get(id)||other
  group.items.push(nextAction(task,today,soon))
 }
 if(other.items.length)groups.set('',other)
 for(const group of groups.values()){
  const {items,help}=group
  items.sort((a,b)=>a.day.localeCompare(b.day))
  const first=items[0]
  if(!first)continue
  const urgent=items.filter(i=>i.urgent).length
  const next=items[urgent]
  group.tone=urgent?'urgent':help.length||first.day<=soon?'soon':'planned'
  group.badge=urgent>1?urgent+' due':urgent?first.label:help.length?'Needs help':first.label
  if(next){
   const far=next.day>plusMonths(today,11)
   const date=parse(next.day).toLocaleDateString('en-NZ',{timeZone:'UTC',month:'short',
    day:far?undefined:'numeric',year:far?'numeric':undefined})
   group.next=(urgent||help.length?'Next ':'')+date
  }else if(help.length)group.next='Needs help'
 }
 return groups
}

export function view(s:State){
 const active=s.rows.filter(t=>!t.completed).sort((a,b)=>actionDay(a,s.today).localeCompare(actionDay(b,s.today))), history=s.rows.filter(t=>t.completed).reverse()
 const visible=s.tab==='History'?history:s.tab==='Calendar'?active.filter(t=>monthStart(actionDay(t,s.today))===s.month):s.filter<0?active:active.filter(t=>status(t,s.today)===s.filter)
 const alerts=active.filter(t=>reminderDay(t)&&reminderDay(t)<=s.today)
 const needsAttention=new Set([...alerts,...active.filter(t=>actionDay(t,s.today)<=s.today)])
 const attention=active.filter(t=>needsAttention.has(t)).sort((a,b)=>Number(serviceReached(b))-Number(serviceReached(a)))
 const coming=active.filter(t=>!needsAttention.has(t)).slice(0,4)
 const focusTask=attention[0]||coming[0]
 const overview=[...attention,...coming].slice(1,5)
 const recent=[...history.slice(0,3),...(s.context?.activities||[])]
  .sort((a,b)=>b.day.localeCompare(a.day)).slice(0,3)
 const end=plusDays(s.today,6)
 const week=active.filter(t=>actionDay(t,s.today)<=end)
 const idea=seasonalIdea(s.today,s.context?.areas||[],s.rows,s.context?.preferences?.dismissed_season)
 const matches=s.tab==='History'&&s.historyQuery.trim()&&['All','Supplies'].includes(s.historyFilter)
  ?(s.suppliers||[]).filter(v=>supplierMatches(v,s.historyQuery)):[]
 const suppliers=matches.map(v=>({id:v.id,name:v.details.provider,links:supplierLinks(v.details).filter(l=>l.label==='Call'||l.label==='Email')}))
 const timeline=s.tab==='History'?searchHistory(history,s.activities||[],s.historyQuery,s.historyFilter,new Set(matches.map(v=>v.id))):[]
 return {focusTask,overview,suppliers,active,history,visible,alerts,attention,coming,recent,week,idea,timeline,
  counts:statusLabels.map((_,i)=>active.filter(t=>status(t,s.today)===i).length),
  total:money(history.reduce((sum,t)=>sum+Number(t.cost||0),0)),
  related:history.filter(t=>t.series_id===s.entry?.series_id),
  past:s.panel==='record'||s.panel==='log'||s.panel==='complete'}
}
export function moveOptions(today:string){
 const saturday=(6-parse(today).getUTCDay()+7)%7
 return [1,...(saturday>1?[saturday]:[]),7].map(n=>({
  day:plusDays(today,n),label:n===1?'Tomorrow':n===7?'In a week':'Saturday'
 }))
}
export const titles={week:'This week',quickDone:'Mark done',reschedule:'Reschedule',attention:'Needs attention',record:'Edit work record',areaWork:"Area maintenance",newAsset:'Add asset',editAsset:'Edit asset',removeAsset:'Remove asset?',assets:'Property assets',asset:'Asset details',alerts:'Maintenance reminders',create:'Add maintenance',detail:'Maintenance details',day:'Selected day',edit:'Edit maintenance',log:'Log past work',complete:'Complete maintenance',remove:'Remove task?', '':''}
export function maintenanceModel(client:unknown,owner:string,newId:()=>string){
 let state:State={historyQuery:'',historyFilter:'All',rows:[],assets:[],today:nzToday(),month:monthStart(nzToday()),selected:'',filter:-1,tab:'Home',draft:fresh(),panel:'',error:'',message:'',busy:false,failed:false}
 const listeners=new Set<()=>void>()
 function set(change:Partial<State>){state={...state,...change};listeners.forEach(fn=>fn())}
 let generation=0,requestId='',pending:Destination|undefined
 let historyVersion=0
 async function loadHistory(){
  const version=++historyVersion
  set({activities:undefined,suppliers:undefined})
  const [suppliers,activities]=await Promise.all([loadSuppliers(client,owner).catch(()=>null),allRows<Activity>(()=>(client as Client).from<Activity>('property_inbox')
   .select('id,work_id,contact_id,details').eq('owner_id',owner).eq('status','accepted').order('id')).catch(()=>null)])
  if(version===historyVersion)set({activities,suppliers})
 }
 async function preferences(change:Partial<Preferences>){
  if(state.preferenceBusy||!state.context)return
  set({preferenceBusy:true,preferenceError:''})
  try{
   const saved=await propertyPreferences(client,owner,change)
   set({context:{...state.context,preferences:saved}})
  }catch{set({preferenceError:'Could not save this preference. Refresh and try again.'})}
  finally{set({preferenceBusy:false})}
 }
 function openAsset(key?:string){
  const asset=state.assets.find(a=>a.key===key)
  set({asset,entry:undefined,panel:asset?'asset':'assets',error:key&&!asset?'This asset could not be found. Refresh and try again.':''})
 }
 function chooseAsset(key:string){
  const seed=state.assets.find(a=>a.key===key)?.seed
  set({draft:{...state.draft,assetId:seed?.assetId,savedAssetId:seed?.savedAssetId,asset:seed?.asset||'',area:state.draft.area||seed?.area||''}})
 }
 function assetForm(panel:'newAsset'|'editAsset'|'removeAsset'){
  const assetDraft=panel==='newAsset'?{id:newId(),name:'',area:'machinery',model:'',notes:'',revision:0}:state.asset?.saved
  if(assetDraft)set({assetDraft,panel,error:'',message:''})
 }
 async function saveAsset(){
  const a=state.assetDraft,remove=state.panel==='removeAsset'
  if(!a||state.busy)return
  if(!a.name.trim()||a.name.trim().length>120){set({error:'Enter an asset name up to 120 characters.'});return}
  ++generation
  set({busy:true,error:''})
  try{
   const {error}=await (client as Client).rpc('save_property_asset',{
    p_owner:owner,p_id:a.id,p_revision:a.revision,p_name:a.name.trim(),p_area:a.area,
    p_model:a.model.trim(),p_notes:a.notes.trim(),p_remove:remove
   })
   if(error)throw error
  }catch(e){
   const code=(e as {code?:string})?.code
   set({busy:false,error:code==='23503'?'Check the My Business link. Assets with maintenance or history must be kept.':
    code==='P0002'||code==='23505'?'This asset changed or was already saved. Close and refresh.':'Could not confirm the save. Refresh before trying again.'})
   return
  }
  set({busy:false,assetDraft:undefined,panel:'',message:remove?'Asset removed':'Asset saved'})
  await load()
  if(!state.failed&&!state.panel)openAsset(remove?undefined:'saved:'+a.id)
 }
 function start(seed:Seed={},past=false){
  requestId=newId()
  set({draft:fresh(seed),panel:past?'log':'create',entry:undefined,error:'',message:''})
 }
 function trackHours(asset:Asset){
  const last=assetWork(state.rows,asset.key).history.find(t=>t.hours)
  start({...asset.seed,name:('Service '+asset.label).slice(0,100),who:last?.who||'To arrange',
   hours:last?.hours||'',targetHours:'',checkMonths:'3',day:plusMonths(nzToday(),24)})
 }
 function updateHours(){
  const t=state.entry
  if(!t?.checkMonths||t.completed)return
  return save('edit',{...state.draft,readOn:nzToday(),snooze:undefined})
 }
 function show(entry:Entry,panel:Panel='detail'){
  const {id,revision,series_id,completed,...draft}=entry
  set({entry,panel,error:'',message:'',draft:panel==='complete'||panel==='quickDone'?{...draft,day:nzToday(),cost:'',notes:'',timing:'exact'}:draft})
 }
 async function load(seed?:Destination){
  if(state.busy)return
  if(seed)pending=seed
  const version=++generation
  try{
   const [rows,context]=await Promise.all([entries(client,owner),loadContext(client,owner)])
   if(version!==generation)return
   const assets=propertyAssets(context.features,rows,context.mapAvailable,context.saved||[])
   set({rows,context,assets,asset:assets.find(a=>a.key===state.asset?.key),today:nzToday(),failed:false,error:''})
   if(state.tab==='History')void loadHistory()
   if(pending){
    const target=pending
    pending=undefined
    if('openSetup' in target)openSetup()
    else if('recordWork' in target){
     const seed=target.recordWork
     const existing=rows.find(t=>t.completed&&seed.source&&t.source===seed.source)
     if(existing)show(existing)
     else start(seed,true)
    }
    else if('openAreaWork' in target){
     if(state.panel)return
     const group=diagramWork(context.areas,rows,assets,state.today).get(target.openAreaWork)
     set({tab:'Home',filter:-1,selected:target.openAreaWork,panel:group?.items.length?'areaWork':'',
      message:group?.items.length?'':'No outstanding maintenance for this area.',asset:undefined,entry:undefined})
    }
    else if('openWeek' in target){
     if(!state.panel)set({tab:'Home',panel:'week',message:'',error:'',filter:-1})
    }
    else if('openReminders' in target){
     if(state.panel)return
     const {alerts}=view(state)
     set({tab:'Home',filter:-1,message:alerts.length?'':'No outstanding reminders.'})
     if(alerts.length===1)show(alerts[0])
     else if(alerts.length)set({panel:'alerts'})
    }
    else if('openAsset' in target)openAsset('map:'+target.openAsset)
    else{
     const record=target.source?rows.find(t=>t.completed&&t.source==='record:'+target.source):undefined
     const match=record?linkedReminder(rows,record):rows.find(t=>!t.completed&&target.source&&t.source===target.source)
     if(match)show(match)
     else if(record?.followUp)start({...target,day:record.followUp,repeat:'once'})
     else start(target)
    }
   }
  }catch{if(version===generation)set({failed:true,error:'Could not load maintenance. Refresh and try again.'})}
 }
 function openSetup(){
  if(state.busy)return
  const c=state.context
  if(!c||c.partial||!c.saved||c.setup===undefined){
   set({message:'Could not load all your property details. Refresh before starting setup.'})
   return
  }
  set({setup:beginSetup(c.setup),error:'',message:''})
 }
 function changeSetup(value:Setup|string){
  if(state.busy||!state.setup)return
  set(typeof value==='string'?{error:value}:{setup:value,error:''})
 }
 async function advanceSetup(direction:'back'|'next'|'exit'){
  const current=state.setup
  if(!current||state.busy)return
  const finish=direction==='next'&&current.step===3
  const next=direction==='next'&&current.step===1&&current.input.trim()
   ?addEquipment(current,state.assets,current.input):current
  if(typeof next==='string'){changeSetup(next);return}
  const {revision,...draft}=next
  if(!finish&&direction!=='exit')draft.step+=direction==='next'?1:-1
  set({busy:true,error:''})
  try{
   const {error}=await (client as Client).rpc('save_property_setup',{p_owner:owner,p_revision:revision,p_draft:draft,p_finish:finish})
   if(error)throw error
  }catch(e){
   const code=(e as {code?:string})?.code
   set({busy:false,error:code==='P0002'?'Setup changed on another device. Close and refresh to load the latest answers.':
    code==='23505'?'Equipment already exists. Go back and remove the duplicate.':'Could not save setup. Check your connection and try again.'})
   return
  }
  if(finish||direction==='exit'){
   if(finish)forgetPropertyNetworkCache()
   const context=state.context
   const setup={revision:revision+1,draft:finish?null:draft,preferences:finish?draft.ai:context?.setup?.preferences??null}
   set({busy:false,setup:undefined,context:context&&{...context,setup},
    message:finish?'My Property updated. Choose Add maintenance to schedule your next task.':'Progress saved. Choose Continue setup to pick up here.'})
   await load()
  }else set({busy:false,setup:{...draft,revision:revision+1}})
 }
 async function save(action:Action,draft=state.draft){
  if(state.busy)return
  const t=state.entry,past=action==='record'||action==='log'||action==='complete'
  const quick=state.panel==='quickDone'||state.panel==='reschedule'
  const returnKey=state.asset&&assetKey(draft)
  const oldIds=new Set(state.rows.map(row=>row.id))
  const problem=validate(draft,past,nzToday())
  if(problem&&action!=='remove'){set({error:problem});return}
  if(action==='edit'&&t?.checkMonths&&Number(draft.hours)<Number(t.hours)){
   set({error:'The meter reading cannot be lower than the last reading.'});return
  }
  const {day,...details}=draft
  if(details.checkMonths&&(!t||details.hours!==t.hours)){
   details.readOn=nzToday()
   delete details.snooze
  }
  const when=!past&&draft.timing==='month'?plusMonths(day,0,true):day
  if(!past&&(!details.anchor||t?.day!==when||t?.repeat!==draft.repeat||t?.basis!==draft.basis||t?.timing!==draft.timing))details.anchor=when
  const next=action==='complete'&&t?nextDate(t,day):null
  const id=t?.id||requestId
  ++generation
  set({busy:true,error:''})
  try{
   const {error}=await (client as Client).rpc('save_property_maintenance',{
    p_owner:owner,p_action:action,p_id:id,p_revision:t?.revision||0,p_day:when,p_next:next,
    p_details:{...details,name:details.name.trim(),who:details.who.trim()||(past?'':'To arrange'),notes:details.notes.trim(),asset:details.asset.trim()}
   })
   if(error)throw error
   set({panel:'',filter:-1,tab:quick?'Home':past?'History':state.tab==='Calendar'?'Calendar':'Upcoming',month:monthStart(when),
    message:next?'Completed. Next due '+displayDate(next,t?.timing==='month'):past?'Saved to work history':action==='remove'?'Task removed':'Maintenance saved'})
  }catch(e){
   const code=(e as {code?:string})?.code
   set({busy:false,error:code==='P0002'||code==='23505'?'This task changed or was already saved. Close and refresh.':'Could not confirm the save. Check your connection and refresh.'})
   return
  }
  set({busy:false})
  await load()
  if(!quick&&past&&!returnKey&&!state.panel&&!state.failed){
   const record=state.rows.find(row=>row.completed&&(action==='complete'?row.series_id===id&&!oldIds.has(row.id):row.id===id))
   if(record)show(record)
  }
  if(returnKey&&!state.panel&&!state.failed&&state.assets.some(a=>a.key===returnKey))openAsset(returnKey)
 }
 return {
  followUp:(t:Entry)=>{
   const source='follow:'+t.id
   const existing=linkedReminder(state.rows,t)
   if(existing)show(existing)
   else start({name:('Follow up · '+t.name).slice(0,100),day:t.followUp,area:t.area,asset:t.asset,assetId:t.assetId,savedAssetId:t.savedAssetId,who:t.who,contact:t.contact,provider:t.provider,source})
  },
  subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},
  snapshot:()=>state,owner,load,start,trackHours,updateHours,show,save,openAsset,chooseAsset,assetForm,saveAsset,
  openSetup,changeSetup,advanceSetup,
  leaveSetup:()=>{if(!state.busy){set({setup:undefined,error:''});void load()}},
  patchAsset:(change:Partial<Pick<SavedAsset,'name'|'model'|'area'|'notes'>>)=>{
   if(state.assetDraft&&!state.busy)set({assetDraft:{...state.assetDraft,...change},error:''})
  },
  tick:()=>set({today:nzToday()}),
  close:()=>{if(!state.busy)set({panel:'',asset:undefined,error:''})},
  tab:(tab:State['tab'])=>{
   set({tab,filter:-1,message:'',historyQuery:'',historyFilter:'All'})
   if(tab==='History')void loadHistory()
  },
  search:(historyQuery:string,historyFilter=state.historyFilter)=>set({historyQuery,historyFilter}),
  preferences,loadHistory,
  week:()=>set({panel:'week',error:''}),
  filter:(i:number)=>set({filter:state.filter===i?-1:i}),
  month:(step:number)=>set({month:step?plusMonths(state.month,step):monthStart(nzToday())}),
  areaWork:(selected:string)=>set({panel:'areaWork',selected,error:'',entry:undefined,asset:undefined}),
  moveTo:(day:string)=>save('edit',{...state.draft,day,timing:'exact',snooze:undefined}),
  attention:()=>set({panel:'attention',error:''}),
  alerts:()=>set({panel:'alerts',error:''}),
  day:(selected:string)=>set({selected,panel:'day',error:''}),
  patch:(change:Seed)=>set({draft:{...state.draft,...change},error:''}),
  snooze:()=>save('edit',{...state.draft,hours:state.entry?.hours,snooze:plusDays(nzToday(),7)})
 }
}
export type Model=ReturnType<typeof maintenanceModel>
