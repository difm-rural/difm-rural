import { createClient } from '@/lib/supabase/server'
import { validId } from '@/lib/job-input'

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
 const {id}=await params
 const photo=new URL(request.url).searchParams.get('photo')
 const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'}
 if(!validId(id)||(photo!==null&&!validId(photo)))return new Response(null,{status:404,headers})
 try{
  const client=await createClient()
  const {data:{session}}=await client.auth.getSession()
  const prior=request.headers.get('if-none-match')
  const validator=prior&&/^"rc-[a-f0-9]{64}"$/.test(prior)?prior:null
  const image=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/job-primary-media?job='+id+(photo?'&photo='+photo:''),{
   headers:{...(validator?{'If-None-Match':validator}:{}),apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,...(session?{Authorization:'Bearer '+session.access_token}:{})},
   cache:'no-store',signal:AbortSignal.timeout(12000),
  })
  const tag=image.headers.get('etag')
  const validated=tag&&/^"rc-[a-f0-9]{64}"$/.test(tag)
    ? {...headers,ETag:tag,'Cache-Control':'private, no-cache, must-revalidate'}:headers
  if(image.status===304&&validator&&tag===validator)return new Response(null,{status:304,headers:validated})
  if(!image.ok || image.headers.get('content-type')!=='image/jpeg')return new Response(null,{status:404,headers})
  return new Response(image.body,{headers:{...validated,'Content-Type':'image/jpeg'}})
 }catch{return new Response(null,{status:503,headers})}
}
