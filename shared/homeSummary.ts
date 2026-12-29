export const HOME_WORK_INDICATORS=[
 {id:'invitations',label:'Invitations to review',href:'/connections/invitations'},
 {id:'offers',label:'Offers awaiting replies',href:'/activity?focus=offers'},
 {id:'upcoming',label:'Upcoming confirmed',href:'/activity?focus=upcoming'},
 {id:'work',label:'Active work',href:'/activity?focus=work'},
] as const
type Indicator=typeof HOME_WORK_INDICATORS[number]
export type HomeWorkFocus=Exclude<Indicator['id'],'invitations'>
export function homeWorkFocus(value:unknown):HomeWorkFocus|null{
 return value==='offers'||value==='upcoming'||value==='work'?value:null
}
export const homeWorkLabel=(focus:HomeWorkFocus)=>HOME_WORK_INDICATORS.find(item=>item.id===focus)!.label
export function homeUpcoming(tone:string,kind:'job'|'booking',arrivalAt?:string|null,now=Date.now()){
 return tone==='scheduled'&&(kind==='booking'||(!!arrivalAt&&Date.parse(arrivalAt)>=now))
}
export function homeWorkSummary(counts:Record<Indicator['id'],number|null>){
 return {
  indicators:HOME_WORK_INDICATORS.flatMap(item=>{
   const count=counts[item.id]
   return count!==null&&count>0?[{...item,count}]:[]
  }),
  unavailable:HOME_WORK_INDICATORS.some(item=>counts[item.id]===null),
 }
}

// Attention comes from the existing lifecycle's needsAction flag, never from
// notification read state. Informational history stays in Notifications.
// `unread` only changes the wording: "all caught up" beside a bell showing
// unread updates reads as a contradiction, so say what is actually true.
// `otherMode` names the other Home mode when it has items waiting, so an empty
// mode doesn't claim "nothing needs your action" overall.
// `messages` (unread 'new_message' notifications: job and booking chat) are named on their own: a message waiting
// for a reply is never "nothing to do", even though it isn't a lifecycle step.
export function homeAttentionSummary<T extends {needsAction:boolean}>(moves:readonly T[]|null, additional:number|null=0, unread:number|null=0, otherMode?:{label:string;count:number}|null, messages:number|null=0,hasBusiness=false){
 const items=(moves||[]).filter(item=>item.needsAction)
 const count=moves===null||additional===null?null:items.length+additional
 const updates=unread&&unread>0?unread:0
 const unreadMessages=messages&&messages>0?messages:0
 const messageLine=unreadMessages?`${unreadMessages} unread ${unreadMessages===1?'message':'messages'} in Notifications.`:''
 const elsewhere=otherMode&&otherMode.count>0?`${otherMode.count} ${otherMode.count===1?'item needs':'items need'} you in ${otherMode.label}.`:''
 const join=(...parts:string[])=>parts.filter(Boolean).join(' ')
 return {items,count,text:count===null?'Activity summary unavailable. Refresh to try again.':
  count>0?join(`${count} ${count===1?'item needs':'items need'} your attention.`,messageLine):
  elsewhere||messageLine?join(elsewhere,messageLine):
  hasBusiness?(updates?`${updates} unread ${updates===1?'update':'updates'} in Notifications.`:''):
  updates?`No jobs or bookings need a reply. ${updates} unread ${updates===1?'update':'updates'} in Notifications.`:'No jobs or bookings need a reply.'}
}

type CountQuery={eq:(key:string,value:string)=>CountQuery;neq:(key:string,value:string)=>PromiseLike<{count:number|null;error:unknown}>}
export async function homeCustomerCount(client:unknown,owner:string){
 const db=client as {from:(table:string)=>{select:(field:string,options:{head:true;count:'exact'})=>CountQuery}}
 try{
  const {count,error}=await db.from('connections').select('requester_id',{head:true,count:'exact'})
   .eq('provider_id',owner).neq('requester_id',owner)
  return error?null:count
 }catch{return null}
}

type WorkCounts={listings:number;live:number;name?:string;today?:number;upcoming?:number;waiting?:number;due?:number;outstanding?:number}
export async function businessHome(client:unknown){
 type Reader={rpc:(name:string)=>PromiseLike<{data:WorkCounts|null;error:unknown}>}
 try{
  const {data,error}=await (client as Reader).rpc('business_home')
  if(error||!data||!Number.isInteger(data.listings)||!Number.isInteger(data.live))return null
  const {name,today,upcoming,waiting,due,outstanding}=data
  const summary=[
   today&&today+(today===1?' job today':' jobs today'),
   due&&due+(due===1?' follow-up due':' follow-ups due'),
   outstanding&&outstanding+(outstanding===1?' invoice outstanding':' invoices outstanding'),
   waiting&&waiting+' to arrange',
   upcoming&&upcoming+' in the next 7 days',
  ].filter(Boolean).join(' · ')
  return {
   firstListing:data.listings===0,
   offerings:data.listings===0?'Advertise grazing, house sitting and more':'Grazing, services and more · '+data.live+' live',
   name:name||null,
   detail:name?summary||'Schedule, customers and billing':'Optional tools for regular providers',
  }
 }catch{return null}
}


// Group by the same next move shown on each card. An unread conversation
// is separate from a decision about the work.
export function activeBucket(move:{needsAction:boolean;tone:string}|null,status:string){
 if(move?.needsAction)return 'action'
 if(status==='in_progress'||status==='awaiting_completion')return 'ongoing'
 if(move?.tone==='scheduled')return 'scheduled'
 if(move?.tone==='active'||status==='accepted'||status==='confirmed'){
  if(status==='accepted'&&move?.tone==='waiting')return 'waiting'
  return 'ongoing'
 }
 return 'waiting'
}

export function activeFilters(buckets:string[]){
 return [
  {key:'all',label:'All',count:buckets.length},
  ...Object.entries({action:'Your turn',waiting:'Waiting',scheduled:'Scheduled',ongoing:'Ongoing'})
    .map(([key,label])=>({key,label,count:buckets.filter(value=>value===key).length}))
    .filter(item=>item.count>0)
 ]
}


export async function assistantPending(client:unknown,owner:string){
 try{
  const db=client as {rpc:(name:string)=>PromiseLike<{data:{owner:string;property:number;business:number}|null;error?:unknown}>}
  const {data,error}=await db.rpc('assistant_activity')
  if(!owner||error||data?.owner!==owner)return null
  const label=(n:number)=>Number.isInteger(n)&&n>0?n+' AI suggestion'+(n===1?'':'s')+' to review':''
  return {property:label(data.property),business:label(data.business)}
 }catch{return null}
}
