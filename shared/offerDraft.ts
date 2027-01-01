import {DraftWriter} from './privateJobDraft.ts'
import type {OfferPriceLine} from './offers'
// Web and Expo install separate Supabase clients. Depend on their public methods only.
export type DraftClient={
 from(table:string):{select(columns:string):any}
 rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>
}
export type OfferFields={
 items:OfferPriceLine[];pricing:string;materials:string;message:string
 quoteTotal:string;quoteVia:string;available:string;period:string;duration:string
}
export type OfferSummary={job_id:string;revision:number;updated_at:string;title:string;open:boolean;category?:string;location_area?:string;photos?:string[]}

export function offerFields(body:OfferFields):OfferFields{
 const {items,pricing,materials,message,quoteTotal,quoteVia,available,period,duration}=body
 if(!Array.isArray(items)||!items.length||items.length>12||
   [pricing,materials,message,quoteTotal,quoteVia,available,period,duration].some(v=>typeof v!=='string')||
   (available&&!/^\d{4}-\d{2}-\d{2}$/.test(available)))throw Error('Invalid draft')
 return {items:items.map(({label,amount,automaticLabel,automaticAmount})=>{
   if(typeof label!=='string'||typeof amount!=='string')throw Error('Invalid price line')
   return {label,amount,automaticLabel:automaticLabel===true,automaticAmount:automaticAmount===true}
 }),pricing,materials,message,quoteTotal,quoteVia,available,period,duration}
}
export function offerDraftError(error:unknown){
 const code=(error as {code?:string})?.code
 if(code==='P0D01')return 'This draft changed on another device. Reopen the job to see the latest version.'
 if(code==='P0D02')return 'The job closed or you already sent an offer. Check Jobs before continuing.'
 return 'Draft not saved. Keep this screen open and retry when connected.'
}
export function offerWriter(client:DraftClient,owner:string,job:string,revision:number,uuid:()=>string){
 let sendId=''
 const writer=new DraftWriter<never>(args=>{
   if(args.p_action==='post')sendId=String(args.p_write)
   return client.rpc('write_offer_draft',{p_owner:owner,p_job:job,p_write:args.p_write,p_action:args.p_action,
    p_revision:args.p_revision,p_body:args.p_body})
 },owner,job,revision,uuid,async()=>{throw Error('No offer photos')})
 return {
   async write(action:'save'|'discard'|'post',body:OfferFields){
    await writer.write(action,body,0,[])
    return action==='post'?sendId:true
   },
   reopen:()=>writer.reopen(),
 }
}
export async function offerSummaries(client:DraftClient,owner:string):Promise<OfferSummary[]>{
 const {data,error}=await client.from('private_offer_drafts').select('job_id,revision,updated_at')
  .eq('owner_id',owner).not('body','is',null).order('updated_at',{ascending:false})
 if(error)throw error
 if(!data?.length)return []
 const rows:Omit<OfferSummary,"title"|"open">[]=data
 const jobs=await client.from('jobs_public').select('id,title,status,category,location_area,photos').in('id',rows.map(d=>d.job_id))
 if(jobs.error)throw jobs.error
 return rows.map(d=>{
  const job=jobs.data.find((j:{id:string})=>j.id===d.job_id)
  return {...d,title:job?.title||'Unavailable job',open:job?.status==='open',category:job?.category,location_area:job?.location_area,photos:job?.photos?.slice(0,1)}
 })
}
export async function discardOffer(client:DraftClient,owner:string,row:OfferSummary,write:string){
 const {error}=await client.rpc('write_offer_draft',{p_owner:owner,p_job:row.job_id,p_revision:row.revision,p_write:write,p_action:'discard'})
 if(error)throw error
}
