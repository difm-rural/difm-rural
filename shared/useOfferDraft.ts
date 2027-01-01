// Use the host's React instance. Expo and Next install React separately.
type Hooks={
 useState:<T>(initial:T)=>[T,(next:T|((old:T)=>T))=>void]
 useRef:<T>(value:T)=>{current:T}
 useEffect:(fn:()=>void|(()=>void),deps:unknown[])=>void
}
import {offerFields,offerWriter,offerDraftError,type DraftClient,type OfferFields} from './offerDraft'

type Session={key:string;writer:ReturnType<typeof offerWriter>;initial:string;restored:boolean;started:boolean;sequence:number}
export function useOfferDraft({useState,useRef,useEffect}:Hooks,owner:string|undefined,job:string,client:()=>DraftClient,uuid:()=>string,
 fields:OfferFields,restore:(value:OfferFields)=>void){
 const key=owner?owner+'/'+job:''
 const snapshot=key?JSON.stringify(offerFields(fields)):''
 const [session,setSession]=useState<Session|null>(null)
 const [failure,setFailure]=useState('')
 const [status,setStatus]=useState('')
 const [reload,setReload]=useState(0)
 const [busy,setBusy]=useState(false)
 const lock=useRef(false)
 const unsaved=useRef<null|(()=>void)>(null)
 useEffect(()=>()=>{unsaved.current?.()},[key])
 const ready=!!key&&session?.key===key
 const active=ready&&(session.started||session.restored||snapshot!==session.initial)

 useEffect(()=>{
   let current=true
   async function load(){
    if(!owner){setSession(null);return}
    setFailure('');setStatus('');setSession(null)
    try{
     const db=client()
     const {data,error}=await db.from('private_offer_drafts').select('revision,body').eq('owner_id',owner).eq('job_id',job).maybeSingle()
     if(!current)return
     if(error)throw error
     const value=data?.body?offerFields(data.body):null
     if(value){restore(value);setStatus('Private draft restored. Check the details before sending.')}
     setSession({key,restored:!!value,initial:value?JSON.stringify(value):snapshot,started:false,sequence:0,
       writer:offerWriter(db,owner,job,data?.revision||0,uuid)})
    }catch{if(current)setFailure('Could not load your private draft. Retry before editing.')}
   }
   void load()
   return ()=>{current=false}
 // Load once per editor. Form edits must never reload an older server copy.
 },[key,reload])
 async function write(action:'save'|'post'|'discard',automatic=false){
   if(!ready||lock.current)return false
   if(!automatic){lock.current=true;setBusy(true)}
   unsaved.current=null
   const seq=++session.sequence
   session.started=true
   setStatus('Saving privately…')
   try{
     const result=await session.writer.write(action,JSON.parse(snapshot))
     if(seq===session.sequence)setStatus('Private draft saved · Only you can see it.')
     return result
   }catch(e){
     if(seq===session.sequence){
       setStatus(offerDraftError(e))
       if((e as {code?:string})?.code!=='P0D01'&&(e as {code?:string})?.code!=='P0D02')
         unsaved.current=()=>void write('save',true)
     }
     return false
   }finally{
     if(!automatic){lock.current=false;setBusy(false)}
   }
 }
 useEffect(()=>{
   if(!ready||(!session.started&&snapshot===session.initial))return
   session.started=true
   setStatus('Saving privately…')
   session.sequence++
   unsaved.current=()=>void write('save',true)
   const timer=setTimeout(()=>unsaved.current?.(),900)
   return ()=>clearTimeout(timer)
 },[session,snapshot,ready])
 const warning=status.startsWith('Private draft')||status==='Saving privately…'?'':status
 return {ready,active,busy,status,warning,failure,write,
  flush:()=>unsaved.current?.(),retry:()=>setReload(n=>n+1),reopen:()=>session?.writer.reopen()}
}
