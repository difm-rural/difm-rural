type Suggestion={id:string;details:Record<string,string>;possible_duplicate?:string;related?:string}
const normal=(s:string)=>s.toLowerCase().replace(/[^a-z0-9\p{L}]+/gu,' ').trim()

// Suggestions only. The owner chooses the canonical name before review.
export function nearbyNames(value:string,names:string[]){
 const query=normal(value||'')
 if(!query)return []
 const words=query.split(' ').filter(w=>w.length>=3&&!['and','ltd','limited','the','new','zealand'].includes(w))
 const counts=new Map<string,number>()
 for(const name of names)counts.set(name.toLowerCase(),(counts.get(name.toLowerCase())||0)+1)
 return names.filter(n=>counts.get(n.toLowerCase())===1).map(name=>{
  const key=normal(name)
  const score=key===query?100:words.filter(w=>key.split(' ').includes(w)).length
  return {name,score}
 }).filter(i=>i.score>0).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)).slice(0,3).map(i=>i.name)
}

export function reviewGroups<T extends Suggestion>(pending:T[]){
 const groups=new Map<string,T[]>()
 for(const row of pending){
  const d=row.details
  const key=d.provider?.trim()?JSON.stringify([d.provider.trim().toLowerCase(),d.reference?.trim().toLowerCase()||'']):row.id
  if(!groups.has(key))groups.set(key,[])
  groups.get(key)!.push(row)
 }
 return [...groups.values()]
}

export function reviewEffect(d:Record<string,string>){
 switch(d.kind){
  case 'Provider':return 'Adds a private supplier. No invitation is sent.'
  case 'Provider update':return 'Updates the saved supplier and shared contact details.'
  case 'Asset update':return 'Changes the model on the matching saved asset.'
  case 'Reminder':return 'Creates a maintenance reminder on your calendar.'
  case 'Maintenance completed':case 'Inspection completed':case 'Repair completed':return 'Adds completed work to History.'
  case 'Invoice received':case 'Purchase':case 'Expense':return d.amount?'Records an expense unless this transaction already has one.':'Saves this activity without a cost.'
  default:return 'Adds an activity to History.'
 }
}
