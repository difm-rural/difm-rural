import {LISTING_AVAILABILITY_COLUMNS, type ListingAvailability} from '@shared/listingAvailability'
import {resolvePublicJobLocations} from './job-discovery'
import type {SupabaseClient} from '@supabase/supabase-js'
import {coordinates,type Coordinates} from './discovery'
import {PATCH_DAYS} from '@shared/patchSummary'
export async function allRows<T>(makeQuery:()=>{range:(start:number,end:number)=>PromiseLike<{data:T[]|null;error:unknown}>}):Promise<T[]>{
 const rows:T[]=[]
 for(let start=0;;start+=500){const {data,error}=await makeQuery().range(start,start+499);if(error)throw error;rows.push(...(data || []));if(!data||data.length<500)return rows}
}
export type DiscoveryJob={photos?:string[]|null;id:string;title:string;description:string|null;category:string|null;location_name:string|null;location_area:string|null;latitude:number|null;longitude:number|null;created_at:string;price_type:string;price:number|null;status:string;requester_id:string}
export type DiscoveryListing=ListingAvailability & {id:string;title:string;description:string|null;category:string|null;kind:string|null;location_name:string|null;latitude:number|null;longitude:number|null;created_at:string;pricing_type:string;rate:number|null;unit_label:string|null;min_charge:number|null;website_url?:string|null;photos:string[]|null;card_headline:string|null;card_supporting_text:string|null;card_style:'bold'|'bottom'|'clean'|null}
export async function loadDiscoveryJobs(client:SupabaseClient){return resolvePublicJobLocations(await allRows<DiscoveryJob>(()=>client.from('jobs_public').select('id,title,description,category,location_name,location_area,latitude,longitude,created_at,price_type,price,status,requester_id,photos').eq('status','open').eq('visibility','public').order('created_at',{ascending:false}).order('id')))}
// Home's "Your patch this week" stats: the job ids come from the
// provider_area_job_ids RPC (job ids only, same radius as the card), and the
// jobs themselves from jobs_public as on the board. Any status: a job new this
// week may already be filled.
export async function loadPatchJobs(client:SupabaseClient,kind:string){
 const {data,error}=await client.rpc('provider_area_job_ids',{p_kind:kind,p_days:PATCH_DAYS})
 if(error)throw error
 const ids=(Array.isArray(data)?data:[]).map(row=>typeof row==='string'?row:(row as {provider_area_job_ids?:string})?.provider_area_job_ids).filter((id):id is string=>!!id)
 if(!ids.length)return []
 const jobs=await client.from('jobs_public').select('id,title,description,category,location_name,location_area,latitude,longitude,created_at,price_type,price,status,requester_id,photos').in('id',ids)
 if(jobs.error)throw jobs.error
 return resolvePublicJobLocations((jobs.data || []) as DiscoveryJob[])
}
export async function loadDiscoveryListings(client:SupabaseClient){return allRows<DiscoveryListing>(()=>client.from('services_public').select(`id,title,description,category,kind,location_name,service_towns,latitude,longitude,discovery_latitude,discovery_longitude,discovery_location_approximate,created_at,pricing_type,rate,unit_label,min_charge,website_url,photos,card_headline,card_supporting_text,card_style,availability,${LISTING_AVAILABILITY_COLUMNS}`).eq('is_active',true).is('closed_at',null).order('created_at',{ascending:false}).order('id'))}
// Which of these jobs have a private primary photo, so cards ask /job-media only
// for those (asking for every card meant a 404 per job without one). On any
// error, none: the card shows its category artwork.
export async function primaryPhotoJobs(client:SupabaseClient,ids:string[]):Promise<Set<string>>{
 const found=new Set<string>()
 if(process.env.NEXT_PUBLIC_JOB_PRIMARY_MEDIA==='false')return found
 const unique=[...new Set(ids)]
 for(let i=0;i<unique.length;i+=200){
  try{
   const {data,error}=await client.rpc('jobs_with_primary_photo',{p_jobs:unique.slice(i,i+200)})
   if(!error&&Array.isArray(data))for(const id of data)found.add(String(id))
  }catch{ /* Keep successful pages, fall back to legacy photos or artwork here. */ }
 }
 return found
}
export async function watchedJobs(client:SupabaseClient,userId:string){return allRows<{job_id:string}>(()=>client.from('watchlist').select('job_id').eq('user_id',userId).order('job_id'))}
export async function privateOrigin(client:SupabaseClient,userId:string):Promise<Coordinates|null>{const {data,error}=await client.from('profile_private').select('latitude,longitude').eq('id',userId).maybeSingle();if(error)throw error;return coordinates(data?.latitude,data?.longitude)}
export async function ownedInterest(client:SupabaseClient,userId:string,id:string){const {data,error}=await client.from('saved_interests').select('*').eq('id',id).eq('user_id',userId).maybeSingle();if(error)throw error;return data}
