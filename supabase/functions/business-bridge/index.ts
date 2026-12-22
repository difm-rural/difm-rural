import {createClient} from 'npm:@supabase/supabase-js@2.108.2'
import {redactPrivate,runGatedTool,ToolInputError} from '../../../shared/aiConnector.ts'

Deno.serve(async req=>{
 const deny=()=>new Response(null,{status:403})
 try{
  const authorization=req.headers.get('authorization')
  if(req.method!=='POST'||!authorization?.startsWith('Bearer '))return deny()
  const url=Deno.env.get('SUPABASE_URL')!
  const db=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}}})
  const {data,error}=await db.auth.getClaims(authorization.slice(7))
  const claims=data?.claims
  if(error||!claims?.client_id||!claims.session_id||!claims.sub||claims.role!=='authenticated')return deny()
  const body=await req.text()
  if(body.length>10000)return deny()
  const {op,args}=JSON.parse(body)
  if(!['customers','visits','equipment','suggest'].includes(op)||!args||typeof args!=='object'||Array.isArray(args))return deny()
  const outcome=await runGatedTool(db,op==='suggest'?'propose_business_updates':'read_my_business',async()=>{
   const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
   const {data,error}=await service.rpc('business_bridge',{member:claims.sub,client:claims.client_id,session_key:claims.session_id,op,args})
   if(error){
    if(error.code==='42501')throw new ToolInputError('Check this assistant’s permissions in My Business → Business Inbox. Existing record IDs require read access.')
    if(error.code==='23505')throw new ToolInputError('Key already used. Check Business Inbox before proposing another change.')
    if(['P0002','22023','22P02','22007','22008'].includes(error.code))throw new ToolInputError('Check record IDs, dates, amount and allowed fields. Use a completed private visit without an invoice for an invoice draft.')
    throw error
   }
   if(op==='suggest')return {id:data.id,submitted:true,guidance:'Submitted for review only. Check Business Inbox for current status.'}
   for(const row of data.items)for(const key of ['name','title','area','customer'])if(row[key])row[key]=redactPrivate(row[key])
   return {...data,morePossible:data.items.length===25}
  })
  return Response.json(outcome)
 }catch{return deny()}
})
