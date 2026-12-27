'use client'
import {useState,type ReactNode} from 'react'
import {setProviderSaved} from '@shared/trustedLocals'
import {createClient} from '@/lib/supabase/client'
import {useRouter} from 'next/navigation'
import type {Destination} from '@shared/maintenance'

// Keep property details out of URLs, logs and persistent browser storage.
let pending:{owner:string;seed:Destination;expires:number}|undefined
export function takeSeed(owner:string){
 const item=pending
 pending=undefined
 return item?.owner===owner&&item.expires>Date.now()?item.seed:undefined
}
export function useOpenMaintenance(owner:string){
 const router=useRouter()
 return (seed:Destination)=>{
  pending={owner,seed,expires:Date.now()+30000}
  router.push('/my-property')
 }
}
export function Schedule({owner,seed}:{owner:string;seed:Destination}){
 const open=useOpenMaintenance(owner)
 return <button type="button" className="card-link" onClick={()=>open(seed)}>{'recordWork' in seed?'Save to work history':'openAsset' in seed?'View maintenance and history':'Set maintenance reminder'}</button>
}

export function SaveWork({owner,provider,history,reminder,children}:{owner:string;provider?:string|null;history?:Destination;reminder:Destination;children:ReactNode}){
 const [open,setOpen]=useState(false)
 const [state,setState]=useState<'idle'|'busy'|'saved'|'error'>('idle')
 async function savePerson(){
  if(!provider||state==='busy'||state==='saved')return
  setState('busy')
  try{await setProviderSaved(createClient(),owner,provider,true);setState('saved')}
  catch{setState('error')}
 }
 return <section className="card">
  <button type="button" className="card-link" aria-expanded={open} onClick={()=>setOpen(!open)}>Save this work {open?'−':'+'}</button>
  {open&&<>
   <p className="muted">Choose what to keep in My Property. Each choice is optional and private.</p>
   <div className="lform-actions">
    {history?<Schedule owner={owner} seed={history}/>:<span>Refresh to load the completion details for work history.</span>}
    <Schedule owner={owner} seed={reminder}/>
    {provider&&<button type="button" className="card-link" disabled={state==='busy'||state==='saved'} onClick={savePerson}>
     {state==='saved'?'Saved to My People':state==='busy'?'Saving…':'Save provider to My People'}
    </button>}
   </div>
   {children}
   {state==='error'&&<p role="alert">Could not save the provider. Try again.</p>}
  </>}
 </section>
}
