'use client'
import {useEffect,useId,useRef,useState} from 'react'
import {CONTACT_WARNING,contactKinds,findContactDetails} from '@shared/contactDetails'
import {createClient} from '@/lib/supabase/client'

export type ContactWarningContext={context:'question'|'answer';jobId:string}
type Choice='shown'|'edit'|'post'

// Same columns and RLS ("Users can insert own activity") as the app's trackEvent.
// Only the kinds found are logged, never the text or the details themselves.
async function logChoice(where:ContactWarningContext,kinds:string[],action:Choice){
  try{
    const supabase=createClient()
    const {data:{session}}=await supabase.auth.getSession()
    if(!session?.user)return
    await supabase.from('user_activity').insert({user_id:session.user.id,event_type:CONTACT_WARNING.event,metadata:{context:where.context,job_id:where.jobId,kinds,action,platform:'web'}})
  }catch{}
}

// Warn, never block: returns null when the text is fine, otherwise a promise
// that resolves true for "Post anyway" and false for "Edit".
export function useContactDetailsWarning(where:ContactWarningContext|undefined){
  const [open,setOpen]=useState(false),answer=useRef<((value:boolean)=>void)|null>(null),dialog=useRef<HTMLDialogElement>(null),kinds=useRef<string[]>([]),titleId=useId()
  useEffect(()=>{
    if(open)dialog.current?.showModal()
    else dialog.current?.close()
  },[open])
  useEffect(()=>()=>{answer.current?.(false)},[])
  function respond(post:boolean){
    if(where)void logChoice(where,kinds.current,post?'post':'edit')
    answer.current?.(post);answer.current=null;setOpen(false)
  }
  function check(text:string):Promise<boolean>|null{
    if(!where)return null
    const found=contactKinds(findContactDetails(text))
    if(!found.length)return null
    kinds.current=found
    void logChoice(where,found,'shown')
    return new Promise<boolean>(done=>{answer.current=done;setOpen(true)})
  }
  const prompt=where?<dialog className="publishing-location-dialog" ref={dialog} aria-labelledby={titleId} onCancel={e=>{e.preventDefault();respond(false)}}><h2 id={titleId}>{CONTACT_WARNING.title}</h2><p>{CONTACT_WARNING.body}</p><div className="lform-actions"><button type="button" className="lform-cancel" onClick={()=>respond(false)} autoFocus>{CONTACT_WARNING.edit}</button><button type="button" className="lform-save" onClick={()=>respond(true)}>{CONTACT_WARNING.post[where.context]}</button></div></dialog>:null
  return {check,prompt}
}
