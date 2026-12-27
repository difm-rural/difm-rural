import type {BusinessModel,Diary,Visit} from './business'
import {formatDate} from './formatting.js'
import {addDays} from './requestedDate'
import {nzCalendarDay} from './postingDates'
import type {AreaPoint} from './publicJobArea'

export const windows:Record<string,string>={
 date:'Date / exact time',morning:'Morning',afternoon:'Afternoon',week:'Any time this week',
 ground:'When ground conditions allow',area:"Next time I’m in the area",customer:'Customer to confirm',materials:'Waiting for materials'
}
export function visitTime(v:Visit){
 if(v.kind==='private'&&v.timing&&v.timing!=='date'){
  if(v.week_of)return 'Week of '+formatDate(v.week_of)
  return windows[v.timing]
 }
 return v.start_time?.slice(0,5)||(v.day?'Time flexible':'Date to arrange')
}
type Private=Extract<Visit,{kind:'private'}>
export type RainPlan={from:string;to:string;selected:{id:string;revision:number}[]}
export function canMove(v:Visit):v is Private{
 return v.kind==='private'&&v.entry_type==='work'&&!v.completed&&!v.started_at&&!v.source_job_id&&(!v.documents?.standalone||!!v.day)
}
export function delayOptions(all:Visit[],day:string){
 return all.filter((v):v is Private=>canMove(v)&&v.day===day)
}
function slot(v:Visit){
 if(v.start_time)return v.start_time<'12:00'?'morning':'afternoon'
 return v.kind==='private'&&['morning','afternoon'].includes(v.timing||'')?v.timing:''
}
export function moveConflicts(all:Visit[],moving:Private[],to:string){
 const existing=all.filter(v=>v.day===to&&(v.kind!=='private'||(!v.completed&&v.entry_type==='work'&&!moving.some(a=>a.id===v.id))))
 const conflicts:string[]=[]
 moving.forEach((a,i)=>{
  if(a.unavailable&&a.unavailable>=to)conflicts.push((a.machine||'Equipment')+' unavailable through '+formatDate(a.unavailable)+' · '+a.title)
  for(const b of [...existing,...moving.slice(0,i)]){
   const pair=a.title+' / '+b.title
   if(a.equipment_id&&b.kind==='private'&&a.equipment_id===b.equipment_id)
    conflicts.push((a.machine||'Same equipment')+' · '+pair)
   if(a.start_time&&b.start_time){
    if(a.start_time.slice(0,5)===b.start_time.slice(0,5))conflicts.push('Same start time · '+pair)
   }else if(!slot(a)||!slot(b)||slot(a)===slot(b))conflicts.push('Check time overlap · '+pair)
  }
 })
 return {existing,conflicts}
}
export function delayReview(all:Visit[],plan:RainPlan,today:string){
 const {from,to,selected}=plan
 const moving=delayOptions(all,from).filter(v=>selected.some(x=>x.id===v.id&&x.revision===v.revision))
 const error=selected.length>100?'Move up to 100 visits at once.':!selected.length?'Select at least one private visit.':
  moving.length!==selected.length?'Visits changed. Select the affected work again.':
  !nzCalendarDay(to)||to<=from||to<=today?'Choose a replacement day after today and the original date.':''
 const {existing,conflicts}=moveConflicts(all,moving,to)
 const messages=moving.map(v=>{
  const when=v.start_time?' at '+v.start_time.slice(0,5):slot(v)?' in the '+slot(v):''
  return {id:v.id,customer:v.customer||'No customer selected',text:'Hi, the weather has delayed our visit on '+formatDate(from)+'. Would '+formatDate(to)+when+' work for you? Please confirm. Thanks.'}
 })
 const signature=JSON.stringify([error,messages,conflicts,[...moving,...existing].map(v=>[v.kind,v.id,v.title,v.day,visitTime(v),v.kind==='private'?v.revision:v.status])])
 return {moving,error,existing,conflicts,messages,signature}
}
export const colours=['#16665a','#315fb2','#944392','#ab540e','#00758a','#9f3342','#5441ae','#616970']
export function pin(text?:string|null):AreaPoint|null{
 const match=text?.trim().match(/^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/)
 if(!match)return null
 const latitude=Number(match[1]),longitude=Number(match[2])
 return latitude&&longitude&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180?{latitude,longitude}:null
}
export type LivePoint=AreaPoint & {kind:'job'|'booking';id:string}
export const areaKey=(v:Visit)=>v.work_area?.trim().replace(/\s+/g,' ').toLowerCase()||''
export function weekVisits(all:Visit[],first:string){
 const last=addDays(first,6)
 return all.filter(v=>{
  if(v.kind==='private'&&(v.completed||v.entry_type==='followup'||(!v.day&&v.documents?.standalone&&!v.started_at)||(v.week_of&&v.week_of!==first)))return false
  return !v.day||v.day>=first&&v.day<=last
 })
}
export function townNames(list:Visit[]){
 return [...new Set(list.map(areaKey).filter(a=>/^[\p{L} .’'-]{2,80}$/u.test(a)&&!/\b(road|street|lane|drive|avenue|highway|rd|st|ln|dr)\b/i.test(a)))]
}
function distance(a:AreaPoint,b:AreaPoint){
 const dx=(a.longitude-b.longitude)*Math.cos((a.latitude+b.latitude)*Math.PI/360)
 return Math.hypot(a.latitude-b.latitude,dx)*111.2
}
export function mapRows(data:Diary,list:Visit[],first:string,live:LivePoint[],areas:Record<string,AreaPoint>){
 const days=Array.from({length:7},(_,i)=>addDays(first,i))
 return list.map((v,i)=>{
  const job=v.kind==='private'?v.source_job_id:v.id
  const found=job&&live.find(p=>p.kind===(v.kind==='booking'?'booking':'job')&&p.id===job)
  const address=v.kind==='private'?(v.location||data.customers.find(c=>c.id===v.customer_id)?.location||''):''
  const exact=(found&&pin(found.latitude+','+found.longitude))||(v.kind==='private'&&(pin(v.map_pin)||pin(address)))||null
  const point=exact||(Object.prototype.hasOwnProperty.call(areas,areaKey(v))?areas[areaKey(v)]:null)
  const destination=exact?exact.latitude+','+exact.longitude:address
  const day=v.day||''
  return {v,day,key:v.kind+v.id,number:i+1,point,approx:!!point&&!exact,destination,colour:colours[day?days.indexOf(day):7]}
 })
}
export type MapRow=ReturnType<typeof mapRows>[number]
export function trips(rows:MapRow[],today:string){
 return rows.filter(r=>!r.day&&r.v.kind==='private'&&!r.v.source_job_id&&!r.v.started_at).flatMap(waiting=>{
  const candidates=rows.filter(other=>other.day>=today&&!(other.v.kind==='booking'&&other.v.status==='cancellation_requested'))
  const nearby=candidates.find(r=>r.point&&waiting.point&&!r.approx&&!waiting.approx&&distance(r.point,waiting.point)<=15)
  const match=nearby||candidates.find(r=>areaKey(r.v)&&areaKey(r.v)===areaKey(waiting.v))
  if(!match)return []
  return [{waiting,match,reason:nearby?'Within 15 km in a straight line':'Same area · '+match.v.work_area}]
 })
}
export function mapGroups(rows:MapRow[]){
 const groups=new Map<string,MapRow[]>()
 for(const r of rows){
  if(!r.point)continue
  const key=r.point.latitude+','+r.point.longitude
  if(!groups.has(key))groups.set(key,[])
  groups.get(key)!.push(r)
 }
 return [...groups.values()]
}

export function rainPlanner(m:BusinessModel,initial:string){
 const today=m.snapshot().today
 const from=initial<today?today:initial
 type Review=ReturnType<typeof delayReview>
 type State={plan:RainPlan;review?:Review;done?:boolean;drafts?:Record<string,string>}
 const initialVisit=m.snapshot().data?.work.find(v=>v.id===m.snapshot().rainId&&v.day===from&&!v.completed&&!v.started_at&&!v.source_job_id)
 let state:State={plan:{from,to:addDays(from,1),selected:initialVisit?[{id:initialVisit.id,revision:initialVisit.revision}]:[]}}
 const listeners=new Set<()=>void>()
 function set(next:State){
  state=next
  listeners.forEach(fn=>fn())
 }
 function date(key:'from'|'to',value:string){
  if(!value||value<'1900-01-01'||value>'9900-12-31'||!nzCalendarDay(value)||m.snapshot().busy)return
  if(key==='from')set({plan:{from:value,to:addDays(value,1),selected:[]}})
  else set({plan:{...state.plan,to:value}})
 }
 function choose(v:Private){
  if(m.snapshot().busy)return
  const {plan}=state
  const selected=plan.selected.some(x=>x.id===v.id)?plan.selected.filter(x=>x.id!==v.id):[...plan.selected,{id:v.id,revision:v.revision}]
  set({plan:{...plan,selected}})
 }
 function display(all:Visit[]){
  const {plan,review,done}=state
  const options=delayOptions(all,plan.from)
  const other=all.filter(v=>v.day===plan.from&&(v.kind!=='private'||(v.source_job_id&&!v.completed)))
  const result=delayReview(all,plan,m.snapshot().today)
  const changed=review&&!done&&review.signature!==result.signature
  const messages=(review?.messages||[]).map(msg=>({...msg,text:state.drafts?.[msg.id]??msg.text}))
  function write(id:string,text:string){
   set({...state,drafts:{...state.drafts,[id]:text}})
  }
  return {plan,options,other,result:review||result,review,done,changed,messages,write,
   preview:()=>set({plan,review:result}),
   back:()=>set({plan:done?{...plan,selected:[]}:plan}),
   confirm:async()=>{if(review&&!done&&!changed&&await m.rain(plan))set({...state,done:true})}}
 }
 return {subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},snapshot:()=>state,date,choose,display}
}

export function mapPlanner(m:BusinessModel,first:string,lookup:(area:string)=>Promise<AreaPoint|null>){
 type State={live:LivePoint[];areas:Record<string,AreaPoint>;filter?:string;selected?:string;warning?:string;loading?:boolean}
 let state:State={live:[],areas:{}}
 const listeners=new Set<()=>void>()
 function set(change:Partial<State>){
  state={...state,...change}
  listeners.forEach(fn=>fn())
 }
 let seq=0
 async function refresh(){
  const request=++seq
  set({live:[],warning:''})
  try{
   const live=await m.points()
   if(request===seq)set({live})
  }catch{if(request===seq)set({warning:'Live job pins unavailable. Refresh when connected.'})}
 }
 function display(all:Visit[]){
  const visits=weekVisits(all,first)
  const rows=mapRows(m.snapshot().data!,visits,first,state.live,state.areas)
  const visible=rows.filter(r=>state.filter===undefined||r.day===state.filter)
  const groups=mapGroups(visible)
  const selected=groups.find(g=>g[0].key===state.selected)
  const days=[...new Set(rows.map(r=>r.day))].map(day=>({day,colour:rows.find(r=>r.day===day)!.colour}))
  const towns=townNames(rows.filter(r=>!r.point).map(r=>r.v)).slice(0,30)
  async function locate(){
   set({loading:true})
   const areas={...state.areas}
   const pending=towns.slice()
   await Promise.all(Array.from({length:3},async()=>{
    while(pending.length){
     const town=pending.shift()!
     const point=await lookup(town).catch(()=>null)
     if(point)areas[town]=point
    }
   }))
   set({areas,loading:false,warning:towns.some(a=>!areas[a])?'Some towns could not be located. Check spelling or add a pin.':''})
  }
  return {...state,days,groups,shown:selected||visible,nearby:trips(rows,m.snapshot().today),towns,locate,
   pick:(key?:string)=>set({selected:key}),choose:(filter?:string)=>set({filter,selected:undefined})}
 }
 return {subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},snapshot:()=>state,display,refresh}
}
