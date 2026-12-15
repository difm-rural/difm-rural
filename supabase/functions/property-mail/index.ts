import {createClient} from 'npm:@supabase/supabase-js@2.108.2'
import {verifyMail} from '../../../shared/propertyMail.ts'

Deno.serve(async req=>{
 try{
  if(req.method!=='POST'||!req.body)return new Response(null,{status:405})
  const reader=req.body.getReader(),decoder=new TextDecoder()
  let raw='',size=0
  while(true){
   const {value,done}=await reader.read()
   if(done)break
   size+=value.length
   if(size>160000)return new Response(null,{status:413})
   raw+=decoder.decode(value,{stream:true})
  }
  const args=await verifyMail(raw+decoder.decode(),req.headers.get('x-time')||'',req.headers.get('x-signature')||'',
   Deno.env.get('PROPERTY_MAIL_SECRET')||'',Deno.env.get('PROPERTY_MAIL_DOMAIN')||'')
  const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const {error}=await client.rpc('receive_property_mail',args)
  if(error&&!['P0002','P0001'].includes(error.code))return new Response(null,{status:503})
  return new Response(null,{status:202})
 }catch{return new Response(null,{status:403})}
})
