import {nzToday} from './postingDates'
import {addDays} from './requestedDate'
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
export function homeAttentionSummary<T extends {needsAction:boolean}>(moves:readonly T[]|null, additional:number|null=0, unread:number|null=0, otherMode?:{label:string;count:number}|null, messages:number|null=0){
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
  updates?`Nothing needs your action. ${updates} unread ${updates===1?'update':'updates'} in Notifications.`:"You're all caught up."}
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

export async function businessHome(client:unknown){
 type Compact={settings:{name:string}|null;market:{day:string|null}[];work:{day:string|null;entry_type?:string}[]}
 type Reader={rpc:(name:string,args:{p_compact:boolean})=>PromiseLike<{data:Compact|null;error:unknown}>}
 try{
  const {data,error}=await (client as Reader).rpc('business_diary',{p_compact:true})
  if(error||!data)return null
  const today=nzToday(),end=addDays(today,6)
  const jobs=[...data.market,...data.work.filter(w=>w.entry_type!=='followup')]
  const due=data.work.filter(w=>w.entry_type==='followup'&&w.day&&w.day<=today).length
  const next=jobs.filter(j=>j.day&&j.day>=today&&j.day<=end).length
  const waiting=jobs.filter(j=>!j.day).length
  return [data.settings?.name,due&&due+(due===1?" follow-up due":" follow-ups due"),next&&next+' scheduled in the next 7 days',waiting&&waiting+' to arrange',
   !due&&!waiting&&!next&&'Schedule and customers'].filter(Boolean).join(' · ')
 }catch{return null}
}
