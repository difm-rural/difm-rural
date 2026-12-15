import {createClient} from 'npm:@supabase/supabase-js@2.108.2'
import {redactPrivate,runGatedTool} from '../../../shared/aiConnector.ts'
import {propertyReads} from '../../../shared/propertyKinds.ts'

Deno.serve(async req=>{
 const deny=()=>new Response(null,{status:403})
 try{
  const authorization=req.headers.get('authorization')
  if(req.method!=='POST'||!authorization?.startsWith('Bearer '))return deny()
  const url=Deno.env.get('SUPABASE_URL')!
  const db=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}}})
  const {data,error}=await db.auth.getClaims(authorization.slice(7))
  const claims=data?.claims
  if(error||!claims?.client_id||!claims.session_id||claims.role!=='authenticated')return deny()
  const body=await req.text()
  if(body.length>100000)return deny()
  const {op,args}=JSON.parse(body)
  if(op!=='submit'&&!propertyReads.includes(op))return deny()
  const outcome=await runGatedTool(db,op==='submit'?'propose_property_updates':'read_my_property',async()=>{
   const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
   const {data,error}=await service.rpc('property_bridge',{member:claims.sub,client:claims.client_id,session_key:claims.session_id,op,args})
   if(error)throw error
   const items=Array.isArray(data)?data:[data]
   for(const item of items)if(item&&typeof item==='object'){
    for(const key of ['name','title','provider','asset','preferred_for','area'])if(item[key])item[key]=redactPrivate(item[key])
   }
   return {items}
  })
  return Response.json(outcome)
 }catch{return deny()}
})
