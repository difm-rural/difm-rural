import {bookingChatClosed,bookingPaymentMarkedAt,jobChatClosed} from '@shared/chatWindow'
import {chatEventPreview} from '@shared/chatEvents'
import type { SupabaseClient } from '@supabase/supabase-js'
import { groupInbox, chatPreview, conversationKey, noticeMatchesConversation, validConversation, type ChatMessage, type ConversationRef, type InboxThread, type Notice } from './messaging'

async function readMessages(client: SupabaseClient, table: string, userId: string, ref?: ConversationRef) {
  const rows: ChatMessage[]=[]
  for(let offset=0;;offset+=500){
    let q=client.from(table).select('*').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    if(ref)q=q.eq(ref.kind==='booking'?'booking_id':ref.kind==='listing'?'service_id':'job_id',ref.id)
      .or(`and(sender_id.eq.${userId},receiver_id.eq.${ref.person}),and(sender_id.eq.${ref.person},receiver_id.eq.${userId})`)
    const {data,error}=await q.order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499)
    if(error)throw error
    rows.push(...(data || []));if(!data || data.length<500)return rows
  }
}
async function subjects(client:SupabaseClient,table:string,columns:string,ids:string[]){
  const unique=[...new Set(ids.filter(Boolean))], rows:Record<string,unknown>[]=[]
  for(let i=0;i<unique.length;i+=100){
    const {data,error}=await client.from(table).select(columns).in('id',unique.slice(i,i+100))
    if(error)throw error
    rows.push(...((data || []) as unknown as Record<string,unknown>[]))
  }
  return new Map(rows.map(r=>[String(r.id),r]))
}
export async function loadInbox(client:SupabaseClient,userId:string,notices:Notice[]):Promise<InboxThread[]>{
  const messages=await Promise.all([readMessages(client,'messages',userId),readMessages(client,'service_booking_messages',userId)])
  const threads=groupInbox(messages.flat(),userId)
  const [people,jobs,bookings]=await Promise.all([
    subjects(client,'profiles_public','id,full_name,display_name',threads.map(t=>t.ref.person)),
    subjects(client,'jobs_public','id,title',threads.filter(t=>t.ref.kind==='job').map(t=>t.ref.id)),
    subjects(client,'bookings','id,service_id',threads.filter(t=>t.ref.kind==='booking').map(t=>t.ref.id)),
  ])
  const listings=await subjects(client,'services_public','id,title',[...threads.filter(t=>t.ref.kind==='listing').map(t=>t.ref.id),...[...bookings.values()].map(b=>String(b.service_id))])
  return threads.map(({ref,message})=>({ ...ref,key:conversationKey(ref),
    name:String(people.get(ref.person)?.full_name || people.get(ref.person)?.display_name || 'Community member'),
    title:String((ref.kind==='job'?jobs.get(ref.id)?.title:listings.get(ref.kind==='booking'?String(bookings.get(ref.id)?.service_id):ref.id)?.title) || (ref.kind==='listing'?'Enquiry':ref.kind==='job'?'Job':'Booking')),
    preview:chatEventPreview(message.content,message.sender_id===userId,String(people.get(ref.person)?.full_name || ''))||(message.sender_id===userId?'You: ':'')+chatPreview(message.content),updatedAt:message.created_at,
    unread:notices.filter(n=>!n.read && noticeMatchesConversation(n,ref)).length,
  }))
}
export type ConversationContext = ConversationRef & {title:string;name:string;closed:boolean;privateJob?:boolean;userId:string;messages:ChatMessage[]}
export async function loadConversation(client:SupabaseClient,userId:string,ref:ConversationRef):Promise<ConversationContext|null>{
  if(!validConversation(ref) || userId===ref.person)return null
  // The messages, the other person's name and the subject below don't depend
  // on each other, so they load together (save latency: this runs on every
  // job-page render after a save).
  const messagesRead=readMessages(client,ref.kind==='booking'?'service_booking_messages':'messages',userId,ref)
  const personRead=Promise.resolve(client.from('profiles_public').select('full_name,display_name').eq('id',ref.person).maybeSingle())
  messagesRead.catch(()=>{});personRead.catch(()=>{})
  let title='',closed=false,privateJob=false
  let messages:Awaited<typeof messagesRead>
  if(ref.kind==='listing'){
    const [{data:s,error},read]=await Promise.all([client.from('services_public').select('id,title,provider_id,is_active,closed_at').eq('id',ref.id).maybeSingle(),messagesRead])
    if(error)throw error
    messages=read
    if(!messages.length && (!s || !s.is_active || s.closed_at || ![userId,ref.person].includes(s.provider_id)))return null
    // Only the owner and an enquirer may start a fresh thread.
    if(!messages.length && s?.provider_id!==ref.person)return null
    title=s?.title || 'Enquiry'
  }else if(ref.kind==='booking'){
    const [{data:b,error},read]=await Promise.all([client.from('bookings').select('requester_id,provider_id,status,requester_paid_at,payment_received_at,completed_at,service:services_public(title)').eq('id',ref.id).maybeSingle(),messagesRead])
    if(error)throw error
    messages=read
    if(!b || ![b.requester_id,b.provider_id].includes(userId) || (userId===b.requester_id?b.provider_id:b.requester_id)!==ref.person)return null
    title=(b.service as unknown as {title?:string})?.title || 'Booking'
    // Same window as job chats (shared/chatWindow).
    closed=bookingChatClosed({status:b.status,paymentReceivedAt:bookingPaymentMarkedAt(b),completedAt:b.completed_at})
  }else{
    const [{data:j,error},{data:b,error:bidError},read]=await Promise.all([
      client.from('jobs_public').select('title,requester_id,status,visibility').eq('id',ref.id).maybeSingle(),
      client.from('bids').select('provider_id,payment_sorted_at').eq('job_id',ref.id).eq('status','accepted').maybeSingle(),
      messagesRead,
    ])
    if(error || bidError)throw error || bidError
    messages=read
    let expected=j && b && (j.requester_id===userId?b.provider_id:b.provider_id===userId?j.requester_id:null)
    if(j?.status==='open'){
      const {data:allowed,error:permissionError}=await client.rpc('can_post_message',{
        p_sender:userId,p_receiver:ref.person,p_job_id:ref.id,p_service_id:null,p_booking_id:null,
      })
      if(permissionError)throw permissionError
      expected=allowed?ref.person:null
    }
    if(!j || expected!==ref.person){if(!messages.length)return null;closed=true}
    else closed=await jobThreadClosed(client,ref.id,j.status,b?.payment_sorted_at)
    title=j?.title || 'Job'
    privateJob=j?.visibility==='invite_only'
  }
  const {data:p,error}=await personRead
  if(error)throw error
  return {...ref,title,name:p?.full_name || p?.display_name || 'Community member',closed,privateJob,userId,messages:messages.reverse()}
}
// Completing a job no longer closes its chat (shared/chatWindow): it stays open
// until payment is marked received + CHAT_DAYS_AFTER_PAYMENT days. completed_at
// is read from base jobs only when that window could have ended (the caller is
// a participant here, which base jobs allows).
async function jobThreadClosed(client:SupabaseClient,jobId:string,status:string,paymentReceivedAt:string|null|undefined){
  if(status!=='completed'||!paymentReceivedAt)return jobChatClosed({status,paymentReceivedAt})
  const {data}=await client.from('jobs').select('completed_at').eq('id',jobId).maybeSingle()
  return jobChatClosed({status,paymentReceivedAt,completedAt:data?.completed_at})
}
// Whether the viewer may still send in a job or booking thread, without
// loading the conversation: one parallel round instead of loadConversation's
// messages → subject → profile chain. Same rules as loadConversation for an
// active thread (the accepted pair, not closed). null = use loadConversation.
export async function sendableThread(client:SupabaseClient,userId:string,ref:ConversationRef):Promise<{ok:boolean;closed:boolean}|null>{
  if(!validConversation(ref) || userId===ref.person)return {ok:false,closed:false}
  if(ref.kind==='booking'){
    const {data:b,error}=await client.from('bookings').select('requester_id,provider_id,status,requester_paid_at,payment_received_at,completed_at').eq('id',ref.id).maybeSingle()
    if(error)throw error
    const ok=!!b && [b.requester_id,b.provider_id].includes(userId) && (userId===b.requester_id?b.provider_id:b.requester_id)===ref.person
    return {ok,closed:!!b&&bookingChatClosed({status:b.status,paymentReceivedAt:bookingPaymentMarkedAt(b),completedAt:b.completed_at})}
  }
  if(ref.kind==='job'){
    const [{data:j,error},{data:b,error:bidError}]=await Promise.all([
      client.from('jobs_public').select('requester_id,status').eq('id',ref.id).maybeSingle(),
      client.from('bids').select('provider_id,payment_sorted_at').eq('job_id',ref.id).eq('status','accepted').maybeSingle(),
    ])
    if(error || bidError)throw error || bidError
    // Before acceptance (open-job offer threads) fall back to the full rules.
    if(!j || !b)return null
    const expected=j.requester_id===userId?b.provider_id:b.provider_id===userId?j.requester_id:null
    if(expected!==ref.person)return null
    return {ok:true,closed:await jobThreadClosed(client,ref.id,j.status,b?.payment_sorted_at)}
  }
  return null
}
export async function unreadNotices(client:SupabaseClient,userId:string){
  const rows:Notice[]=[]
  for(let offset=0;;offset+=500){
    const {data,error}=await client.from('notifications').select('id,type,body,metadata,read,created_at').eq('user_id',userId).eq('read',false).order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499)
    if(error)throw error
    rows.push(...(data || []));if(!data || data.length<500)return rows
  }
}
