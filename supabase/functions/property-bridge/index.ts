import {propertyQuestion} from '../../../shared/propertyQuestion.ts'
import {createClient} from 'npm:@supabase/supabase-js@2.108.2'
import {redactPrivate,runGatedTool,ToolInputError} from '../../../shared/aiConnector.ts'
import {submissionError,supplierDetails} from '../../../shared/propertySubmission.ts'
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
   if(op==='submit'&&Array.isArray(args?.updates)){
    for(const update of args.updates){
     if(update?.details?.kind)update.details=supplierDetails(update.details)
    }
   }
   const route=op==='question'?propertyQuestion(args?.query):undefined
   if(op==='question'&&!route)throw new ToolInputError('Ask about work history, expenses, suppliers, assets, reminders or the Inbox. For a precise lookup use a section and a short keyword.')
   const {data,error}=await service.rpc('property_bridge',{member:claims.sub,client:claims.client_id,session_key:claims.session_id,
    op:route?.op||op,args:route?{property:args.property,query:route.query,offset:args.offset??0}:args})
   if(error&&op==='submit'){
    const guidance=submissionError(error)
    console.warn(JSON.stringify({op,code:/^[A-Z0-9]{5}$/.test(error.code)?error.code:'unknown',guidance}))
    throw new ToolInputError(guidance)
   }
   if(error)throw error
   const items=Array.isArray(data)?data:[data]
   for(const item of items)if(item&&typeof item==='object'){
    for(const key of ['name','title','provider','asset','preferred_for','area'])if(item[key])item[key]=redactPrivate(item[key])
   }
   if(route)return {items,section:route.op,morePossible:items.length===25,
    guidance:'Candidate records only. Check dates, matches and currencies against the question. Activity and reminder results are newest date first. Page through results before making claims about totals or the earliest date. Never assume a scheduled service date is a meter reading.'}
   return {items}
  })
  return Response.json(outcome)
 }catch{return deny()}
})
