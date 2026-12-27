import {nzCalendarDay,nzToday} from './postingDates'
import {formatDate,formatMoney} from './formatting.js'

type Choice={id:string;name:string;reference:string}
type Machine=Choice & {asset:string|null;revision:number;due:string|null;until:string|null}
type Log={linked?:boolean;day:string;side:'Business'|'Property';category:string;hours:number|null;meter:number|null;cost:number|null}
type Task={day:string;done:boolean;meter?:string;target?:string;check?:string;readOn?:string;cost?:string}
export type Overview={owner:string;machine:string|null;asset:string|null;machines:Machine[];assets:Choice[];tasks:Task[];log:Log[];renewals:{name:string;day:string}[]}
export type EquipmentTarget={machine?:string;asset?:string}
type Use={hours?:string;meter?:string;cost?:string}
export function readingError({hours,meter,cost}:Use){
 if(hours&&(!/^\d{1,6}(\.\d{1,2})?$/.test(hours)||!Number(hours)))return 'Enter positive machine hours, for example 2.5.'
 if(meter&&!/^\d{1,8}(\.\d{1,2})?$/.test(meter))return 'Enter a non-negative meter reading, for example 286.5.'
 if(cost&&(!/^\d{1,9}(\.\d{1,2})?$/.test(cost)||!Number(cost)))return 'Enter a positive cost in NZD, for example 72.50.'
 return ''
}
export function logSummary(d:Overview,today:string){
 const machine=d.machines.find(e=>e.id===d.machine)
 const asset=d.assets.find(a=>a.id===d.asset)
 const current=[...d.log.filter(l=>!asset||l.linked!==false).filter(l=>!d.tasks.some(t=>!t.done&&t.check&&t.readOn&&t.readOn>l.day&&t.meter)).map(l=>l.meter),...d.tasks.map(t=>t.meter)]
  .filter(n=>n!=null&&n!==''&&Number.isFinite(Number(n))).map(Number).sort((a,b)=>b-a)[0]
 const periods=d.log.filter(l=>l.day.slice(0,7)===today.slice(0,7))
 const hours=(side:string)=>periods.filter(l=>l.side===side).reduce((n,l)=>n+Math.round(Number(l.hours||0)*100),0)/100
 const costs=periods.reduce((n,l)=>n+Math.round(Number(l.cost||0)*100),0)/100
 const services=d.tasks.filter(t=>!t.done).sort((a,b)=>a.day.localeCompare(b.day)).map(t=>{
  if(!t.check||!Number(t.target))return 'Maintenance · '+formatDate(t.day)
  const left=Math.round((Number(t.target)-Number(current??0))*100)/100
  return [left<=0?'Service due':'Next service',t.target+' h',left>0&&current!=null&&left+' h remaining','Estimate '+formatDate(t.day)].filter(Boolean).join(' · ')
 })
 const history=[
  ...d.log.map(l=>({day:l.day,text:[l.side,l.category,l.hours&&l.hours+' h used',l.meter!=null&&'Meter '+l.meter+' h',l.cost&&formatMoney(l.cost)].filter(Boolean).join(' · ')})),
  ...d.tasks.filter(t=>t.done).map(t=>({day:t.day,text:['Property maintenance',t.meter&&t.meter+' h',t.cost&&formatMoney(t.cost)].filter(Boolean).join(' · ')}))
 ].sort((a,b)=>b.day.localeCompare(a.day))
 return {asset,machine,current,hours,costs,services,history}
}
type Draft={day:string;category:string;side:string;hours:string;meter:string;cost:string;id:string}
type State={data?:Overview;busy:boolean;error:string;notice:string;pick?:EquipmentTarget;draft?:Draft;showAll?:boolean}
type Api={rpc:(name:string,args:object)=>PromiseLike<{data:unknown;error?:{code?:string}|null}>}
export function equipmentModel(client:unknown,owner:string,target:EquipmentTarget,newId:()=>string,reload:()=>Promise<unknown>){
 const api=client as Api
 let s:State={busy:false,error:'',notice:''}
 const listeners=new Set<()=>void>()
 function set(change:Partial<State>){s={...s,...change};listeners.forEach(fn=>fn())}
 async function read(t:EquipmentTarget){
  const {data,error}=await api.rpc('equipment_overview',{p_machine:t.machine||null,p_asset:t.asset||null})
  const result=data as Overview
  if(error||!result||result.owner!==owner||t.machine&&result.machine!==t.machine||t.asset&&!result.assets.some(a=>a.id===t.asset))throw Error()
  return result
 }
 async function load(){
  if(s.busy)return
  set({busy:true,error:'',data:undefined,draft:undefined,pick:undefined,notice:'',showAll:false})
  try{set({data:await read(target),notice:'',pick:undefined,draft:undefined})}
  catch{set({error:'Connect and refresh to load equipment.'})}
  finally{set({busy:false})}
 }
 function log(){
  if(s.busy||!s.data?.machine)return
  set({draft:{id:newId(),day:nzToday(),category:'Usage',side:target.asset?'Property':'Business',hours:'',meter:'',cost:''},pick:undefined,notice:'',error:''})
 }
 function change(key:keyof Draft,value:string){
  if(!s.busy&&s.draft)set({draft:{...s.draft,[key]:value},error:''})
 }
 function pick(choice?:EquipmentTarget){
  if(!s.busy)set({pick:choice,draft:undefined,error:'',notice:''})
 }
 async function save(){
  const {pick,draft,data:d}=s
  if(!d||s.busy||(!pick&&!draft))return
  const t=pick||{machine:d.machine||undefined,asset:d.asset||undefined}
  const machine=d.machines.find(e=>e.id===t.machine)
  if(draft){
   const error=readingError(draft)
   if(!nzCalendarDay(draft.day)||draft.day>nzToday()||draft.day<'1900-01-01'){set({error:'Choose today or a past date.'});return}
   if(error){set({error});return}
   if(!draft.hours&&!draft.meter&&!draft.cost){set({error:'Add hours, a meter reading or a cost.'});return}
  }
  set({busy:true,error:''})
  let saved=false
  try{
   const {data,error}=draft?await api.rpc('add_equipment_log',{
    p_id:draft.id,p_machine:d.machine,p_asset:d.asset,p_day:draft.day,p_side:draft.side,p_category:draft.category,
    p_hours:draft.hours||null,p_meter:draft.meter||null,p_cost:draft.cost||null
   }):await api.rpc('link_business_equipment',{p_machine:machine?.id||null,p_asset:t.asset||null,p_revision:machine?.revision||0})
   if(error){
    set({error:error.code==='23505'?'Already saved or linked. Close and reopen to check.':error.code==='40001'||error.code==='P0801'?'The link changed. Close and reopen equipment.':'Could not confirm the save. Check your connection and refresh.'})
    return
   }
   saved=true
   set({pick:undefined,draft:undefined,notice:draft?'Entry saved.':t.asset?'Equipment linked.':'Equipment unlinked.'})
   await reload()
   set({data:await read(target.asset?target:{machine:draft?d.machine!:String(data)})})
  }catch{set({error:saved?'Saved. Reopen equipment to refresh.':'Could not confirm the save. Reopen equipment to check.'})}
  finally{set({busy:false})}
 }
 return {load,save,log,change,pick,more:()=>set({showAll:!s.showAll}),snapshot:()=>s,subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}}}
}
type Button={text:string;run:()=>void;primary?:boolean;selected?:boolean}
type Control={type:'heading'|'text';text:string}|{type:'actions';buttons:Button[]}|{type:'field';key:'day'|'hours'|'meter'|'cost';label:string;value:string}
function label(e?:Choice){return [e?.name,e?.reference].filter(Boolean).join(' · ')}
export function equipmentControls(m:ReturnType<typeof equipmentModel>){
 const {data:d,draft,pick,showAll}=m.snapshot()
 const items:Control[]=[]
 if(!d)return items
 const title=(text:string)=>items.push({type:'heading',text})
 const note=(text:string)=>items.push({type:'text',text})
 const actions=(...buttons:Button[])=>items.push({type:'actions',buttons})
 const {asset,machine,current,hours,costs,services,history}=logSummary(d,nzToday())
 const cancel={text:'Cancel',run:()=>m.pick()}
 if(draft){
  title('Record use or cost')
  if(asset)actions(...['Business','Property'].map(side=>({text:side,selected:draft.side===side,run:()=>m.change('side',side)})))
  actions(...['Usage','Fuel','Repair','Service','Other'].map(category=>({text:category,selected:draft.category===category,run:()=>m.change('category',category)})))
  for(const [key,label] of [['day','Date'],['hours','Machine hours used'],['meter','End meter (hours)'],['cost','Cost (NZD)']] as const)
   items.push({type:'field',key,label,value:draft[key]})
  if(current!=null)note('Current meter · '+current+' h')
  if(draft.meter&&current!=null&&Number(draft.meter)<current)note('This lower reading will stay in history. It won’t reduce the meter.')
  note('Check before saving. Entries are permanent. Record a cost once. A service expense won’t mark maintenance complete.')
  actions({text:'Save entry',primary:true,run:m.save},cancel)
  return items
 }
 if(pick){
  const link=d.assets.find(a=>a.id===pick.asset),existing=d.machines.find(e=>e.id===pick.machine)
  title(link?'Confirm equipment link':'Unlink equipment?')
  if(link)note(label(link)+' → '+(existing?label(existing):'Create in My Business'))
  note(link?'Share usage, costs and service readings between your own records. Meter updates advance active service reminders. Customer details and private notes stay separate.':'Both records and existing readings stay saved. Future work won’t update My Property.')
  if(link&&!existing&&!asset){
   for(const e of d.machines.filter(e=>!e.asset))actions({text:'Link to existing '+label(e),run:()=>m.pick({machine:e.id,asset:link.id})})
  }
  actions({text:link?(existing?'Confirm link':'Create and link equipment'):'Unlink',primary:true,run:m.save},cancel)
  return items
 }
 if(machine){
  title(machine.name+(asset?' · Linked to '+asset.name:' · Business only'))
  if(current!=null)title('Meter · '+current+' h')
  if(machine.until&&machine.until>=nzToday())note('Unavailable through '+formatDate(machine.until))
  note('This month · Business '+hours('Business')+' h'+(asset?' · Property '+hours('Property')+' h':''))
  note('Logged running costs this month · '+formatMoney(costs))
  actions({text:'Record use or cost',primary:true,run:m.log})
  const last=d.tasks.find(t=>t.done&&t.check)
  if(last)note(['Last meter service',formatDate(last.day),last.meter&&last.meter+' h'].filter(Boolean).join(' · '))
  if(machine.due)note('Business service · '+formatDate(machine.due))
  for(const service of services)note(service)
  for(const r of d.renewals)note(r.name+' · '+formatDate(r.day))
  if(asset)note('Manage service targets and maintenance dates in My Property. Business renewals stay separate.')
  if(history.length){
   title('Equipment history')
   for(const row of history.slice(0,showAll?undefined:5))note(formatDate(row.day)+' · '+row.text)
   if(history.length>5)actions({text:showAll?'Show less':'Show all entries',run:m.more})
  }
  if(asset){actions({text:'Unlink equipment',run:()=>m.pick({machine:machine.id})});return items}
 }
 if(!machine){
  title('Use in My Business')
  note('Choose an existing machine or create a business record using the asset name and model.')
  if(asset){
   actions({text:'Create equipment from '+asset.name,run:()=>m.pick({asset:asset.id})})
   for(const e of d.machines.filter(e=>!e.asset))actions({text:'Link to '+label(e),run:()=>m.pick({machine:e.id,asset:asset.id})})
   return items
  }
 }
 const free=d.assets.filter(a=>!d.machines.some(e=>e.asset===a.id))
 title('Link a My Property asset')
 if(!free.length)note('No unlinked assets. Add a saved asset in My Property first.')
 for(const a of free)actions({text:label(a),run:()=>m.pick({machine:machine?.id,asset:a.id})})
 return items
}
