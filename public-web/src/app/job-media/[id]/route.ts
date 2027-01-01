import {publicClient} from '@/lib/public-client'
import {UUID} from '@/lib/marketplace'

// Public cards never forward member cookies, tokens or a caller-selected photo.
// Only the primary image of a currently open, public job is eligible.
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
 const missing=()=>new Response(null,{status:404,headers})
 if(!UUID.test(id)||process.env.NEXT_PUBLIC_JOB_PRIMARY_MEDIA==='false')return missing()
 try{
  const {data,error}=await publicClient().from('jobs_public').select('id')
   .eq('id',id).eq('visibility','public').eq('status','open').maybeSingle()
  if(error||!data)return missing()
  const prior=request.headers.get('if-none-match')
  const validator=prior&&/^"rc-[a-f0-9]{64}"$/.test(prior)?prior:null
  const image=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/job-primary-media?job='+id,{
   headers:{...(validator?{'If-None-Match':validator}:{}),apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!},
   cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)
  })
  const tag=image.headers.get('etag')
  const validated=tag&&/^"rc-[a-f0-9]{64}"$/.test(tag)
    ? {...headers,ETag:tag,'Cache-Control':'private, no-cache, must-revalidate'}:headers
  if(image.status===304&&validator&&tag===validator)return new Response(null,{status:304,headers:validated})
  if(!image.ok||image.headers.get('content-type')?.split(';')[0]!=='image/jpeg')return missing()
  return new Response(image.body,{headers:{...validated,'Content-Type':'image/jpeg'}})
 }catch{return new Response(null,{status:503,headers})}
}
