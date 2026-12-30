'use client'
import { UnreadContext } from '../unread-messages'
import {formatDateTime as nzDateTime} from '@shared/formatting'
import {chatEventText,isChatEvent} from '@shared/chatEvents'
import Link from '@/components/navigation-link'
import { useRouter } from 'next/navigation'
import { useContext, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ImagePlus, MapPin, Send, X } from 'lucide-react'
import { createClient, refreshRealtimeAuth } from '@/lib/supabase/client'
import { attachment, canReadConversation, matchesConversation, workManageHref, type ChatMessage, type ConversationRef } from '@/lib/messaging'
import { liveChannel, showThreadLive } from '@/lib/realtime'
import { uploadPhoto } from '@/lib/photo-thumbs'
import {quoteRequests} from '@shared/offers'
import type { ConversationContext } from '@/lib/messaging-data'
import { readConversation, sendChatMessage } from './actions'

export function OpenQuoteChat(){
  return <button type="button" className="lform-save" aria-controls="quote-chat" onClick={()=>{
    const chat=document.querySelector<HTMLDetailsElement>('#quote-chat')
    if(!chat)return
    chat.open=true
    chat.querySelector('textarea')?.focus()
  }}>Message privately</button>
}

export function Conversation({context,compact=false,heading,quoteHelp=false}:{context:ConversationContext;quoteHelp?:boolean;compact?:boolean;heading?:string}){
  const [text,setText]=useState(''),[sending,setSending]=useState(false),[error,setError]=useState(''),[readError,setReadError]=useState('')
  const [local,setLocal]=useState<ChatMessage[]>([]),[file,setFile]=useState<File|null>(null)
  const [location,setLocation]=useState<{latitude:number;longitude:number}|null>(null),[locating,setLocating]=useState(false)
  const [photoPreview,setPhotoPreview]=useState('')
  const [pendingIds,setPendingIds]=useState<Set<string>>(()=>new Set())
  const ref=useMemo<ConversationRef>(()=>({kind:context.kind,id:context.id,person:context.person}),[context.kind,context.id,context.person])
  const attempt=useRef<{id:string;content:string}|null>(null),uploaded=useRef<{file:File;url:string}|null>(null),busyRef=useRef(false)
  const endRef=useRef<HTMLDivElement>(null),scrollRef=useRef<HTMLDivElement>(null),nearBottom=useRef(true)
  const messages=useMemo(()=>{
    const map=new Map(context.messages.map(m=>[m.id,m]));for(const m of local)map.set(m.id,m)
    return [...map.values()].sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id))
  },[context.messages,local])
  const latestIncoming=[...messages].reverse().find(m=>m.sender_id===context.person)
  const latestIncomingId=latestIncoming?.id
  const container=useRef<HTMLElement>(null)
  const unread=useContext(UnreadContext)?.some(t=>t.kind===ref.kind && t.id===ref.id && t.person===ref.person)
  const visible=useRef(false)
  useEffect(()=>{
    const disclosure=container.current?.closest('details')
    if(unread && disclosure && !disclosure.open){
      disclosure.open=true
      const el=scrollRef.current
      if(el)el.scrollTop=el.scrollHeight
    }
  },[unread,latestIncomingId])
  const markRead=useCallback(()=>{
    if(!visible.current || container.current?.closest('details:not([open])'))return
    if(!canReadConversation(document.visibilityState,document.hasFocus(),latestIncomingId))return
    void readConversation(ref,latestIncomingId!).then(result=>{
      setReadError(result.error || '')
      if(!result.error)window.dispatchEvent(new Event('rural-read-change'))
    }).catch(()=>setReadError('Could not update the read status. Return to Messages and reopen this conversation to retry.'))
  },[ref,latestIncomingId])
  useEffect(()=>{
    const disclosure=container.current?.closest('details')
    const incoming=container.current?.querySelector('[data-latest-incoming]')
    const observer=new IntersectionObserver(entries=>{
      visible.current=entries.some(entry=>entry.isIntersecting && entry.intersectionRect.height>0)
      if(visible.current)markRead()
    })
    if(incoming)observer.observe(incoming)
    const onToggle=()=>{
      const el=scrollRef.current
      if(disclosure?.open && el && nearBottom.current)el.scrollTop=el.scrollHeight
      markRead()
    }
    disclosure?.addEventListener('toggle',onToggle)
    markRead();window.addEventListener('focus',markRead);document.addEventListener('visibilitychange',markRead)
    return ()=>{observer.disconnect();visible.current=false;disclosure?.removeEventListener('toggle',onToggle);window.removeEventListener('focus',markRead);document.removeEventListener('visibilitychange',markRead)}
  },[markRead])
  useEffect(()=>{const el=scrollRef.current;if(el && nearBottom.current)el.scrollTop=el.scrollHeight},[messages.length])
  const router=useRouter()
  // Live: new messages in this thread appear in place, like the app's chat —
  // INSERTs on the thread's table for its job / listing / booking, keeping only
  // messages between the two of you (a listing has many enquirers). Reading is
  // handled by markRead above once the newest incoming message changes. While
  // this is open, web-alerts skips its page refresh for this thread's messages;
  // its 15s poll stays as the backup.
  useEffect(()=>{
    // Also while read-only: a closed arrangement can still receive a last message.
    const client=createClient()
    const table=ref.kind==='booking'?'service_booking_messages':'messages'
    const column=ref.kind==='booking'?'booking_id':ref.kind==='listing'?'service_id':'job_id'
    const stopLive=showThreadLive({kind:ref.kind,id:ref.id})
    const stopChannel=liveChannel(client,'thread-'+ref.kind+'-'+ref.id,channel=>channel.on('postgres_changes',
      {event:'INSERT',schema:'public',table,filter:column+'=eq.'+ref.id},
      payload=>{
        const message=payload.new as ChatMessage
        if(!message?.id || !matchesConversation(message,ref,context.userId))return
        setLocal(rows=>rows.some(m=>m.id===message.id)?rows:[...rows,message])
        // A status line from the other person (arrival time set, payment, completion…)
        // means the page around the chat has changed too: refresh it.
        if(message.sender_id!==context.userId&&isChatEvent(message.content))router.refresh()
      }),{refreshAuth:()=>refreshRealtimeAuth(client)})
    return ()=>{stopChannel();stopLive()}
  },[ref,context.userId,router])
  useEffect(()=>{
    if(!file)return
    const url=URL.createObjectURL(file)
    const timer=setTimeout(()=>setPhotoPreview(url),0)
    return ()=>{clearTimeout(timer);URL.revokeObjectURL(url)}
  },[file])
  async function send(event:FormEvent){
    event.preventDefault();if(busyRef.current || (!text.trim() && !file && !location))return
    busyRef.current=true;setSending(true);setError('')
    try{
      let content=text.trim()
      if(file&&context.privateJob)throw new Error('The requester can add photos in the private job gallery.')
      if(file){
        let url=uploaded.current?.file===file?uploaded.current.url:''
        if(!url){
          // 1600px JPEG + 400px thumbnail (shared/photos.ts), under the sender's
          // own folder — storage only allows uploads there.
          const path=context.userId+'/'+context.id+'/'+crypto.randomUUID()+'.jpg'
          const result=await uploadPhoto(createClient(),'job-photos',path,file)
          if(!result.publicUrl)throw new Error('The photo could not be uploaded. Check your connection and try again.')
          url=result.publicUrl;uploaded.current={file,url}
        }
        content=JSON.stringify({type:'photo',url:uploaded.current!.url,caption:text.trim() || 'Photo'})
      }else if(location)content=JSON.stringify({type:'location',...location,text:(text.trim()?text.trim()+'\n':'')+'📍 '+location.latitude.toFixed(6)+', '+location.longitude.toFixed(6)})
      if(attempt.current?.content!==content)attempt.current={id:crypto.randomUUID(),content}
      // Show it straight away under its final id; the saved row replaces it.
      const optimisticId=attempt.current!.id
      nearBottom.current=true
      setPendingIds(ids=>new Set(ids).add(optimisticId))
      setLocal(rows=>rows.some(m=>m.id===optimisticId)?rows:[...rows,{id:optimisticId,sender_id:context.userId,receiver_id:ref.person,content,created_at:new Date().toISOString(),[ref.kind==='booking'?'booking_id':ref.kind==='listing'?'service_id':'job_id']:ref.id} as ChatMessage])
      let result:Awaited<ReturnType<typeof sendChatMessage>>
      try{result=await sendChatMessage(ref,content,optimisticId)}
      finally{setPendingIds(ids=>{const next=new Set(ids);next.delete(optimisticId);return next})}
      if(result.error || !result.message){setLocal(rows=>rows.filter(m=>m.id!==optimisticId));throw new Error(result.error || 'Your message could not be sent.')}
      setLocal(rows=>[...rows.filter(m=>m.id!==result.message!.id),result.message!])
      setText('');setFile(null);setLocation(null);uploaded.current=null;attempt.current=null
    }catch(e){setError(e instanceof Error?e.message:'Could not send. Your draft has been kept. Please try again.')}
    finally{busyRef.current=false;setSending(false)}
  }
  function choosePhoto(selected:File|null){
    if(!selected)return
    if(!['image/jpeg','image/png','image/webp'].includes(selected.type) || selected.size>8*1024*1024){setError('Choose a JPG, PNG or WebP photo smaller than 8 MB.');return}
    setFile(selected);setLocation(null);uploaded.current=null;setError('')
  }
  function chooseLocation(){
    if(!navigator.geolocation){setError('Your browser does not support location sharing. You can type the location in a message.');return}
    setLocating(true);setError('')
    navigator.geolocation.getCurrentPosition(p=>{setLocation({latitude:p.coords.latitude,longitude:p.coords.longitude});setFile(null);setLocating(false)},e=>{setLocating(false);setError(e.code===1?'Location permission was denied. Allow it in your browser settings or type the location in a message.':'Could not get your location. Try again or type the location in a message.')},{enableHighAccuracy:true,timeout:15000,maximumAge:30000})
  }
  const counterpartFirst=context.name && context.name!=='Community member'?context.name.trim().split(/\s+/)[0]:'the other person'
  return <section ref={container} className={'message-conversation'+(compact?' compact':'')} aria-label={'Conversation with '+context.name}>
    {compact && heading && <header className="conversation-compact-head"><h2>{heading}</h2><p className="muted">Only you and {counterpartFirst} can see these messages.</p></header>}
    {!compact && <header className="enq-thread-head"><Link href="/activity" className="card-link">← Activity</Link><h2>{context.name} <span className={'lcard-sidetag '+(context.kind==='job'?'job':'listing')}>{context.kind==='job'?'Job':'Offering'}</span></h2><span>{context.title} · {context.kind==='listing'?'Enquiry':context.kind==='job'?'Job':'Booking'}</span>
      <Link href={'/people/'+context.person} className="card-link">Profile & reviews →</Link>
      {context.kind!=='listing' && <Link className="card-link" href={workManageHref(context.kind,context.id)}>Arrangement details & reviews →</Link>}
    </header>}
    {readError && <p className="form-error" role="alert">{readError}</p>}
    <div className="enq-messages message-scroll" ref={scrollRef} onScroll={()=>{const el=scrollRef.current;if(el)nearBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<120}}>
      {!messages.length && <p className="empty">No messages yet. Send a message to get started.</p>}
      {messages.map(m=>{const event=chatEventText(m.content,m.sender_id===context.userId,context.name)
        if(event)return <p key={m.id} data-latest-incoming={m.id===latestIncomingId || undefined} className="chat-event" role="note">{event} <time className="bubble-time" dateTime={m.created_at}>{nzDateTime(new Date(m.created_at))}</time></p>
        const body=attachment(m.content);return <article key={m.id} data-latest-incoming={m.id===latestIncomingId || undefined} className={m.sender_id===context.userId?'bubble mine':'bubble theirs'}>
        <span className="sr-only">{m.sender_id===context.userId?'You':context.name}:</span>
        {body.type==='photo'?<><a href={body.url} target="_blank" rel="noopener noreferrer"><img className="message-photo" src={body.url} alt={body.caption || 'Shared photo'} loading="lazy"/></a>{body.caption && <p>{body.caption}</p>}</>
        :body.type==='location'?<><p>{body.text}</p>{body.latitude!==null && body.longitude!==null && <a className="message-map" target="_blank" rel="noopener noreferrer" href={'https://www.google.com/maps/search/?api=1&query='+body.latitude+','+body.longitude}>Open shared location in Maps ↗</a>}</>
        :<p>{body.text}</p>}
        <time className="bubble-time" dateTime={m.created_at}>{pendingIds.has(m.id)?'Sending…':nzDateTime(new Date(m.created_at))}</time>
      </article>})}<div ref={endRef}/>
    </div>
    {context.closed?<p className="message-closed">This arrangement has ended. You can still read its messages.</p>:<form className="reply message-compose" onSubmit={send}>
      {(file || location) && <div className="message-preview">{file?<>{photoPreview && <img src={photoPreview} alt="Photo ready to send"/>}<span>{file.name}</span></>:<span>Share current location: {location?.latitude.toFixed(6)}, {location?.longitude.toFixed(6)}</span>}<button type="button" onClick={()=>{setFile(null);setLocation(null);uploaded.current=null}} disabled={sending} aria-label="Remove attachment"><X size={16}/></button></div>}
      {quoteHelp&&context.kind==='job'&&!sending&&!text&&!file&&!location&&<div>
        <small>Start a private draft. Edit it before sending.</small>
        <div className="message-tools">{quoteRequests.map(request=>
          <button key={request.label} type="button" className="message-attach" onClick={event=>{
            setText(request.draft)
            event.currentTarget.form?.querySelector('textarea')?.focus()
          }}>{request.label}</button>)}</div>
      </div>}
      <textarea value={text} onChange={e=>setText(e.target.value)} maxLength={1000} disabled={sending} placeholder={file?'Add a photo caption (optional)…':'Write a message…'} rows={3} aria-label="Message"/>
      <div className="message-tools">{context.privateJob?<small>Photos can be added in the private job gallery.</small>:<label className="message-attach"><ImagePlus size={18}/> Photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={sending} onChange={e=>{choosePhoto(e.target.files?.[0] || null);e.target.value=''}}/></label>}
        <button type="button" className="message-attach" onClick={chooseLocation} disabled={sending || locating}><MapPin size={18}/>{locating?'Finding location…':'Share location'}</button>
        <button type="submit" disabled={sending || (!text.trim() && !file && !location)}><Send size={16}/>{sending?'Sending…':'Send'}</button>
      </div>{error && <p className="form-error" role="alert">{error}</p>}
    </form>}
  </section>
}
