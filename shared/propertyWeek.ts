import type {Entry} from './maintenance'

export type Preferences={weekly_enabled:boolean;dismissed_season:string|null}
type Result=PromiseLike<{data:Preferences|null;error:unknown}>
type Read={eq(k:string,v:string):{maybeSingle():Result}}
type Table={
 select(f:string):Read
 upsert(v:Partial<Preferences>&{owner_id:string}):{select(f:string):{single():Result}}
}
export async function propertyPreferences(client:unknown,owner:string,change?:Partial<Preferences>){
 const table=(client as {from(name:string):Table}).from('maintenance_push_settings')
 const fields='weekly_enabled,dismissed_season'
 const {data,error}=await (change?table.upsert({...change,owner_id:owner}).select(fields).single():
  table.select(fields).eq('owner_id',owner).maybeSingle())
 if(error)throw error
 return data||{weekly_enabled:false,dismissed_season:null}
}

const seasons=[
 {name:'Summer',ideas:[['water','Check troughs and water supply'],['livestock','Check shade and drinking water'],['trees','Check firewood storage']]},
 {name:'Autumn',ideas:[['trees','Organise winter firewood'],['upkeep','Clear gutters before winter'],['access','Check driveway drainage']]},
 {name:'Winter',ideas:[['access','Check tracks after heavy rain'],['feed','Check winter feed supplies'],['machinery','Check machinery service dates']]},
 {name:'Spring',ideas:[['fencing','Walk the fence line'],['land','Review spring grazing areas'],['machinery','Check the mower before spring use'],['water','Check water filters']]}
]
export function seasonalIdea(today:string,areas:{id:string}[],rows:Entry[],dismissed?:string|null){
 const month=Number(today.slice(5,7))
 const season=seasons[Math.floor(month%12/3)]
 const key=season.name+'-'+(Number(today.slice(0,4))+(month===12?1:0))
 if(key===dismissed||rows.some(t=>t.source==='season:'+key))return
 const idea=season.ideas.find(([area,name])=>areas.some(a=>a.id===area)&&
  !rows.some(t=>!t.completed&&t.name.toLowerCase()===name.toLowerCase()))
 return idea&&{key,season:season.name,area:idea[0],name:idea[1],source:'season:'+key}
}

export function equipmentProgress(task:Entry,history:Entry[]){
 const current=Number(task.hours),target=Number(task.targetHours)
 const last=history.find(h=>h.hours&&h.day<=(task.readOn||task.day)&&Number(h.hours)<=current&&Number(h.hours)<target)
 const base=Number(last?.hours||0)
 if(!task.checkMonths||!Number.isFinite(current)||!(target>base))return
 return {percent:Math.min(current>=target?100:99,Math.round(100*(current-base)/(target-base))),
  caption:last?'Since '+last.hours+' h recorded on '+last.day:'Hours towards target',last}
}

export type Activity={id:string;contact_id?:string;details:Record<string,string>;work_id?:string}
export function searchHistory(work:Entry[],activities:Activity[],query:string,filter:string,contacts:ReadonlySet<string>=new Set()){
 const words=query.toLowerCase().trim().split(/\s+/)
 const items=[
  ...work.map(t=>({record:t,day:t.day,type:'Work',text:[t.name,t.day,t.asset,t.who,t.notes,t.warranty,t.description,t.hours,t.cost].join(' ')})),
  ...activities.filter(a=>!a.work_id&&a.details.day).map(a=>({
   record:a,day:a.details.day,type:['Purchase','Delivery completed','Invoice received','Expense','Payment confirmed'].includes(a.details.kind)?'Supplies':'Other',
   text:Object.values(a.details).join(' ')
  }))
 ]
 return items.filter(i=>(filter==='All'||filter===i.type)&&(words.every(w=>i.text.toLowerCase().includes(w))||
    contacts.has(('completed' in i.record?i.record.contact:i.record.contact_id)||'')))
  .sort((a,b)=>b.day.localeCompare(a.day)).map(i=>i.record)
}
export const historyFilters=['All','Work','Supplies','Other']
