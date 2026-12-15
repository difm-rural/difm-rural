import {SUPPORT_AREAS} from './propertyNetwork'
import type {Asset,Context,Entry} from './maintenance'

type Preferences={tools?:string[];updates?:string}
type Answers={step:number;areas:Record<string,boolean>;equipment:string[];input:string;ai:Preferences}
type RecordRow={draft:Answers|null;preferences:Preferences|null;revision:number}
export type Setup=Answers & {revision:number}
type Reader={from(name:string):{select(fields:string):{eq(field:string,id:string):{
 maybeSingle():PromiseLike<{data:RecordRow|null;error:unknown}>
}}}}

export async function readSetup(client:unknown,owner:string){
 try{
  const {data,error}=await (client as Reader).from('property_setup').select('draft,preferences,revision').eq('owner_id',owner).maybeSingle()
  return error?undefined:data
 }catch{return undefined}
}

export function setupLabel(c:Context,assets:Asset[]){
 if(c.setup?.draft)return 'Continue setup'
 return c.setup?.preferences||c.areas.length||assets.length?'Recheck My Property':'Set up My Property'
}
export function beginSetup(row:RecordRow|null):Setup{
 const answers=row?.draft??{step:0,areas:{},equipment:[],input:'',ai:row?.preferences??{}}
 return {...answers,revision:row?.revision??0}
}

const tools=['Grok Bot','ChatGPT','Claude','Gemini','Other AI tools']
const approvals=['Yes, if I approve each update','No','Not sure yet']
const steps=[
 ['What do you look after?','Choose what belongs on your property diagram. Hiding an area keeps its services, people and history.'],
 ['What equipment do you use?','Check your existing items and add missing machinery. You can edit saved items in Assets or Map.'],
 ['Which AI tools do you use?','Optional. These private answers grant no access. No tool can read or change My Property through this setup.'],
 ['Does this look right?','Only the changes shown below will be applied. Existing equipment, map items and maintenance stay as they are.']
]
export const aiQuestion='Would you let these tools update tasks or equipment after you review each change?'
export const equipmentExamples=['Tractor','Ride-on mower','Quad bike']
const normal=(s:string)=>s.trim().toLowerCase()
export function addEquipment(d:Setup,assets:Asset[],name:string){
 const clean=name.trim()
 if(!clean||clean.length>120)return 'Enter an equipment name up to 120 characters.'
 if(d.equipment.length>=40)return 'Finish setup before adding more equipment.'
 if(assets.some(a=>normal(a.seed.asset||a.label)===normal(clean))||d.equipment.some(n=>normal(n)===normal(clean)))
  return 'Already listed. For a second machine, give it a distinct name.'
 return {...d,equipment:[...d.equipment,clean],input:normal(d.input)===normal(clean)?'':d.input}
}
export function setupView(d:Setup,c:Context,assets:Asset[],rows:Entry[]){
 const [title,hint]=steps[d.step]
 const areas=SUPPORT_AREAS.map(a=>{
  const existing=c.areas.find(v=>v.id===a.id)
  const active=d.areas[a.id]??!!existing
  const changes={...d.areas}
  if(active===!!existing)changes[a.id]=!active
  else delete changes[a.id]
  return {id:a.id,label:a.label,active,existing:!!existing,next:{...d,areas:changes}}
 })
 const selected=d.ai.tools||[]
 const toolOptions=[...tools,'None'].map(label=>{
  const active=selected.includes(label)
  const next=active?selected.filter(t=>t!==label):label==='None'?['None']:[...selected.filter(t=>t!=='None'),label]
  // A different set of tools needs a fresh answer about updates.
  return {label,active,next:{...d,ai:{tools:next}}}
 })
 const updates=selected.some(t=>tools.includes(t))?approvals.map(label=>({
  label,active:d.ai.updates===label,next:{...d,ai:{...d.ai,updates:d.ai.updates===label?undefined:label}}
 })):[]
 const tasks=rows.filter(r=>!r.completed)
 const services=c.areas.flatMap(a=>a.services.filter(s=>s.status&&s.status!=='irrelevant').map(s=>s.name))
 const summary=[
  ['Show on diagram',areas.filter(a=>a.active).map(a=>a.label).join(', ')||'No areas selected'],
  ['Hide from diagram',areas.filter(a=>a.existing&&!a.active).map(a=>a.label).join(', ')],
  ['New machinery',d.equipment.join(', ')],
  ['Existing services',services.join(', ')],
  ['Current maintenance',tasks.map(t=>t.name).join(', ')],
  ['Existing items',assets.map(a=>a.label).join(', ')],
  ['AI tools',selected.join(', ')||'Unanswered'],
  ['Updates after review',d.ai.updates||'']
 ].filter(([,value])=>value)
 return {title,hint,areas,toolOptions,updates,summary,machinery:areas.filter(a=>a.id==='machinery'),
  progress:'Step '+(d.step+1)+' of '+steps.length,
  next:['Confirm areas','Confirm items','Review','Finish setup'][d.step],
  examples:equipmentExamples.filter(name=>typeof addEquipment(d,assets,name)!=='string')}
}
