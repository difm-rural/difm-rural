import {DraftWriter,type DraftRow} from './privateJobDraft.ts'
import {readOffering,packOffering} from './offeringDraft.ts'
import type {DraftClient} from './offerDraft'
import type {availabilityDraft} from './listingAvailability'

type Pin={latitude:number;longitude:number}
type Shape={id:string;kind:string;step:number;title:string;locationName:string}
export type ListingExtras={
 otherTowns?:string
 availableFrom:string;availableUntil:string;locationPin:Pin|null
 availabilityEnabled:boolean;listingAvailabilityDraft:ReturnType<typeof availabilityDraft>
}
export type ListingSummary={id:string;title:string;kind:string;updated_at:string;revision:number;
 category?:string;area?:string;pricing?:string;rate?:string;unit?:string;minimum?:string;cover?:string;handoff?:string}
export const uploadInterrupted='Photo upload interrupted. Your offering is still a private draft. Check your connection or change the photo, then retry publishing.'
export const publicationUnknown='We could not confirm publication. Check My offerings before retrying. If it is already live, open it there.'
export const listingCheck='Check your photos, location, prices and availability before publishing.'
export const listingSaved='Saved privately · Resume in My offerings.'
export const listingConflict='This draft changed, was discarded or was published elsewhere. Reopen My offerings to check.'
export function listingError(error:unknown){
 return (error as {code?:string})?.code==='P0D01'?listingConflict:'Draft not saved. Keep the editor open, check your connection and photos, then retry.'
}

// Web combines title and description. App combines description and photos.
export function listingStep(platform:'web'|'app',step:number){
 return (platform==='web'?[0,2,3,4,5]:[-1,0,1,2,4,5])[step]
}
export function recoverListing<T extends Shape>(row:DraftRow,owner:string,shape:T,platform:'web'|'app'){
 const {body,id}=row
 const target=platform==='web'?0:1
 const fields={...body,id,step:target,chosenCategory:body.category,start:'manual'}
 const saved=readOffering(packOffering(owner,fields as unknown as Shape),owner,shape)
 const extras=body as unknown as ListingExtras
 const {locationPin:pin,listingAvailabilityDraft:availability}=extras
 if((extras.otherTowns!==undefined&&typeof extras.otherTowns!=='string')||!saved||!['service','grazing','hire','lease','for_sale'].includes(saved.kind)||
   typeof body.category!=='string'||typeof extras.availabilityEnabled!=='boolean'||
   ![extras.availableFrom,extras.availableUntil].every(v=>typeof v==='string'&&(!v||/^\d{4}-\d{2}-\d{2}$/.test(v)))||
   !availability||![availability.status,availability.type,availability.min,availability.max,availability.date,availability.message].every(v=>typeof v==='string')||
   (pin!==null&&(!pin||!Number.isFinite(pin.latitude)||!Number.isFinite(pin.longitude)))||
   !Array.isArray(row.photos)||row.photos.length>4||row.photos.some(v=>!/^https?:\/\//.test(v)&&!v.startsWith('/9j/')))
   throw Error('Invalid offering draft')
 return {saved,extras,photos:row.photos,revision:row.revision}
}

export async function listingSummaries(db:DraftClient,owner:string,compact=false):Promise<ListingSummary[]>{
 const columns='id,revision,updated_at,title:body->>title,kind:body->>kind'
 const preview=',category:body->>category,area:body->>locationName,pricing:body->>pricingType,rate:body->>rate,unit:body->>unitLabel,minimum:body->>minCharge,handoff:body->>websiteHandoff,cover:photos->>0'
 const {data,error}=await db.from('private_listing_drafts').select(compact?columns:columns+preview)
  .eq('owner_id',owner).order('updated_at',{ascending:false})
 if(error)throw error
 return data||[]
}
export async function loadListing(db:DraftClient,owner:string,id:string):Promise<DraftRow>{
 const {data,error}=await db.from('private_listing_drafts').select('id,revision,step,body,photos')
  .eq('owner_id',owner).eq('id',id).single()
 if(error||!data)throw Error('Draft unavailable')
 return data
}
export async function discardListing(db:DraftClient,owner:string,row:ListingSummary,write:string){
 const {error}=await db.rpc('write_listing_draft',{p_owner:owner,p_id:row.id,p_revision:row.revision,p_write:write,p_action:'discard'})
 if(error)throw error
}

type Hooks={
 useState:<T>(initial:T)=>[T,(next:T|((old:T)=>T))=>void]
 useRef:<T>(value:T)=>{current:T}
 useEffect:(fn:()=>void|(()=>void),deps:unknown[])=>void
}
type Session<T>={writer:DraftWriter<T>;seq:number;flush?:()=>void;locked:boolean}
export function useListingDraft<T>({useState,useRef,useEffect}:Hooks,owner:string,id:string,revision:number,
 body:object,step:number,photos:T[],client:()=>DraftClient,uuid:()=>string,encode:(photo:T)=>Promise<string>){
 const session=useRef<Session<T>|null>(null)
 const [status,setStatus]=useState('')
 const [busy,setBusy]=useState(false)
 const serialized=JSON.stringify(body)
 useEffect(()=>{
  if(!owner||!id)return
  const writer=new DraftWriter<T>(args=>client().rpc('write_listing_draft',args),owner,id,revision,uuid,encode)
  const current:Session<T>={writer,seq:0,locked:false}
  session.current=current
  if(revision)writer.restore(body,step,photos)
  return ()=>{current.flush?.();session.current=null}
 },[owner,id,revision])
 async function write(action:'save'|'post'|'discard',automatic=false){
  const current=session.current
  if(!current||current.locked)return false
  current.flush=undefined
  if(!automatic){current.locked=true;setBusy(true)}
  const seq=++current.seq
  setStatus('Saving privately…')
  try{
   await current.writer.write(action,JSON.parse(serialized),step,photos)
   if(current===session.current&&seq===current.seq)setStatus(listingSaved)
   return true
  }catch(error){
   if(current===session.current&&seq===current.seq){
    setStatus(listingError(error))
    if(listingError(error)!==listingConflict)current.flush=()=>void write('save',true)
   }
   return false
  }finally{
   if(!automatic){current.locked=false;setBusy(false)}
  }
 }
 useEffect(()=>{
   const current=session.current
   if(!current)return
   current.seq++
   current.flush=()=>void write('save',true)
   setStatus('Saving privately…')
   const timer=setTimeout(()=>current.flush?.(),900)
   return ()=>clearTimeout(timer)
 },[owner,id,revision,serialized,step,photos])
 async function release(){
   session.current?.writer.reopen()
   return write('save')
 }
 const warning=status===listingSaved||status==='Saving privately…'?'':status
 return {status,warning,busy,write,release,flush:()=>session.current?.flush?.(),reopen:()=>session.current?.writer.reopen()}
}
