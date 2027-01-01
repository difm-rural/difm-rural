import {publicClient} from '@/lib/public-client'
import {UUID} from '@/lib/marketplace'

// Public cards never forward member cookies, tokens or a caller-selected photo.
// Only the primary image of a currently open, public job is eligible.
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
 const missing=()=>new Response(null,{status:404,headers})
 if(!UUID.test(id)||process.env.NEXT_PUBLIC_JOB_PRIMARY_MEDIA==='false')return missing()
 try{
  const {data,error}=await publicClient().from('jobs_public').select('id')
   .eq('id',id).eq('visibility','public').eq('status','open').maybeSingle()
  if(error||!data)return missing()
  const image=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/job-primary-media?job='+id,{
   headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!},
   cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)
  })
  if(!image.ok||image.headers.get('content-type')?.split(';')[0]!=='image/jpeg')return missing()
  return new Response(image.body,{headers:{...headers,'Content-Type':'image/jpeg'}})
 }catch{return new Response(null,{status:503,headers})}
}
