'use server'
import {requireProvider} from '@/lib/auth'
import {validId} from '@/lib/job-input'

// Counts a signed-in member leaving for the provider's own website
// (record_service_website_click skips owners, non-live listings and listings
// without a website). Best-effort: never blocks the visit.
export async function recordWebsiteClick(serviceId:string):Promise<void>{
 if(!validId(serviceId))return
 try{const {supabase}=await requireProvider();await supabase.rpc('record_service_website_click',{p_service_id:serviceId})}catch{}
}
