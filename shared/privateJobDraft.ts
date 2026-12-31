export type DraftRow = {id:string;revision:number;step:number;body:Record<string,unknown>;photos:string[]}
// Keep Home light. Jobs needs just the public-facing fields and first JPEG,
// never the access note, address, coordinates or the entire gallery.
export const draftColumns='id,owner_id,revision,updated_at,title:body->>title' as const
export const draftCardColumns=`${draftColumns},category:body->>category,description:body->>description,area:body->>area,price_type:body->>price_type,price:body->>price,cover:photos->>0` as const
export type DraftCardRow={id:string;owner_id:string;title:string|null;revision:number;updated_at:string;
 category?:string|null;description?:string|null;area?:string|null;price_type?:string|null;price?:string|null;cover?:string|null}
export function draftPreview(row:DraftCardRow){
 const amount=row.price?.trim()
 return {id:row.id,_type:'job',title:row.title?.trim()||'Untitled job',category:row.category?.trim()||'',
  description:row.description?.trim()||'',location_area:row.area?.trim()||'',
  price_type:row.price_type,price:amount&&Number.isFinite(Number(amount))?Number(amount):null,
  cover:row.cover?.startsWith('/9j/')?'data:image/jpeg;base64,'+row.cover:null}
}
export const draftConflict='This draft changed on another device, was discarded or was posted. Open Jobs to check the latest version.'
export function draftError(e:unknown){
 return (e as {code?:string})?.code==='P0D01'?draftConflict:'Draft not saved. Keep this screen open. Check your connection and photos, then retry.'
}

type Send=(args:Record<string,unknown>)=>PromiseLike<{error:unknown;data:unknown}>
export class DraftWriter<T> {
 private queue=Promise.resolve()
 private pending:Record<string,unknown>|null=null
 private pendingFiles:T[]=[]
 private editor:string
 private files:T[]=[]
 private saved=''
 private closed=false
 private send:Send
 private owner:string
 private id:string
 private revision:number
 private uuid:()=>string
 private encode:(asset:T)=>Promise<string>
 constructor(send:Send,owner:string,id:string,revision:number,uuid:()=>string,encode:(asset:T)=>Promise<string>){
   this.editor=uuid();this.send=send;this.owner=owner;this.id=id;this.revision=revision;this.uuid=uuid;this.encode=encode
 }
 restore(body:object,step:number,files:T[]){
   this.files=files
   this.saved=JSON.stringify([body,step])
 }
 private async flush(){
   if(!this.pending)return
   const {data,error}=await this.send(this.pending)
   if(error) {
     // A transport failure may have happened after commit. Replay its write ID.
     if((error as {code?:string}).code)this.pending=null
     throw error
   }
   this.restore(this.pending.p_body as object,Number(this.pending.p_step),this.pendingFiles)
   this.revision=Number(data)
   this.pending=null
 }
 write(action:'save'|'discard'|'post',body:object,step:number,files:T[]){
   const task=this.queue.then(async()=>{
     if(this.closed&&action==='save')return
     await this.flush()
     const key=JSON.stringify([body,step])
     const changed=this.files.length!==files.length||files.some((file,i)=>file!==this.files[i])
     if(action==='save'&&!changed&&key===this.saved)return
     const photos:string[]=[]
     if(changed&&action!=='discard')for(const photo of files)photos.push(await this.encode(photo))
     this.pendingFiles=files
     this.pending={p_editor:this.editor,p_owner:this.owner,p_id:this.id,p_revision:this.revision,p_write:this.uuid(),p_action:action,
       p_body:body,p_step:step,p_photos:changed?photos:null}
     await this.flush()
     this.closed=action!=='save'
   })
   this.queue=task.catch(()=>{})
   return task
 }
 reopen(){
   // A retryable failed publication needs a real save to release its posting
   // reservation, even when the user hasn't edited any fields.
   if(this.closed)this.saved=''
   this.closed=false
 }
}

// Allow only posting fields across devices. Never hydrate navigation flags,
// public photo URLs, invite recipients or edit/re-list IDs from JSON.
const fields={
 title:'title',category:'category',description:'description',price_type:'priceType',price:'price',
 location:'jobAddress',area:'locationArea',location_note:'locationNote',latitude:'latitude',longitude:'longitude',
 schedule_type:'scheduleType',scheduled_date:'scheduledDate',date_from:'dateFrom',date_to:'dateTo',materials_type:'materialsType',
}
export function mobileBody(job:Record<string,unknown>){
 const body:Record<string,unknown>={}
 for(const [key,name] of Object.entries(fields))body[key]=String(job[name]??'')
 return {...body,materials_type:body.materials_type||'none',hide_exact_location:job.hideExactLocation!==false,
   access_conditions:job.accessConditions||[],primary_photo_required:!!job.primaryPhotoRequired,
   open_to_recommendations:!!job.openToRecommendations,
   area_polygon:job.areaPolygon||[],area_hectares:job.areaHectares??null}
}
export function formBody(b:Record<string,unknown>){
 const body:Record<string,unknown>={}
 for(const key of Object.keys(fields)) {
   if(typeof b[key]!=='string')throw Error('Incomplete draft')
   body[key]=b[key]
 }
 if(!Array.isArray(b.access_conditions)||b.access_conditions.some(v=>typeof v!=='string'))throw Error('Invalid access conditions')
 return {...body,hide_exact_location:b.hide_exact_location!==false,access_conditions:b.access_conditions,
   primary_photo_required:b.primary_photo_required===true,photos:[],also_public:false}
}
export function mobileFields(row:DraftRow){
 const b:Record<string,unknown>=formBody(row.body)
 const result:Record<string,unknown>={}
 for(const [key,name] of Object.entries(fields))result[name]=b[key]
 const assets=row.photos.map(base64=>({base64,uri:'data:image/jpeg;base64,'+base64,mimeType:'image/jpeg'}))
 return {...result,latitude:b.latitude?Number(b.latitude):null,longitude:b.longitude?Number(b.longitude):null,
   scheduledDate:b.scheduled_date||null,dateFrom:b.date_from||null,dateTo:b.date_to||null,
   areaPolygon:Array.isArray(row.body.area_polygon)?row.body.area_polygon:[],areaHectares:row.body.area_hectares??null,
   openToRecommendations:row.body.open_to_recommendations===true,
   hideExactLocation:b.hide_exact_location,accessConditions:b.access_conditions,primaryPhotoRequired:b.primary_photo_required,
   primaryPhoto:b.primary_photo_required?assets[0]:null,photos:b.primary_photo_required?[]:assets,
   draftJobId:row.id,draftRevision:row.revision,draftStep:row.step,canPause:true}
}
