'use client'
import {useEffect,useState,useSyncExternalStore} from 'react'
import {CheckCircle2} from 'lucide-react'

// The confirmation after sending a booking request (tester feedback: there was
// none to speak of). It used to be shown once and could vanish straight away:
// React runs effects twice in development, and a live refresh drops ?sent=1.
// Now it stays for this tab until dismissed or the booking moves on.
const key=(id:string)=>'rc:booking-sent:'+id
// The tab's saved state is read with useSyncExternalStore (not setState in an
// effect). Server render and hydration use justSent; the live page reads
// sessionStorage, treating a just-sent request as shown until it is dismissed.
const listeners=new Set<()=>void>()
function subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}}
function stored(id:string){try{return window.sessionStorage.getItem(key(id))}catch{return null}}
export function BookingSentNotice({id,provider,justSent=false}:{id:string;provider:string;justSent?:boolean}){
 const saved=useSyncExternalStore(subscribe,()=>stored(id),()=>null)
 // Dismissed in this render tree; also hides it when storage is unavailable.
 const [dismissed,setDismissed]=useState(false)
 const visible=!dismissed&&(saved==='show'||(justSent&&saved!=='dismissed'))
 useEffect(()=>{
  try{
   if(justSent){window.sessionStorage.setItem(key(id),'show');listeners.forEach(listener=>listener())}
  }catch{/* Shown from justSent while this page is open. */}
  if(justSent){
   const url=new URL(window.location.href);url.searchParams.delete('sent')
   window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash)
  }
 },[id,justSent])
 const dismiss=()=>{try{window.sessionStorage.setItem(key(id),'dismissed')}catch{}setDismissed(true);listeners.forEach(listener=>listener())}
 return visible?<section className="card booking-sent" role="status">
  <h2><CheckCircle2 size={20} aria-hidden="true"/> Booking request sent</h2>
  <p>Your request has gone to {provider}. Nothing is booked or paid yet.</p>
  <ul>
   <li>{provider} will accept or decline it. You&apos;ll get a notification either way.</li>
   <li>Message them below if anything needs explaining.</li>
   <li>You can withdraw the request until it&apos;s accepted.</li>
  </ul>
  <button type="button" className="lform-cancel" onClick={dismiss}>Got it</button>
 </section>:null
}
