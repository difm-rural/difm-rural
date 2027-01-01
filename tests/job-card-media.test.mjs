import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
function load(path,modules,fetch){
 const js=ts.transpile(readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022})
 const exports={}
 new Function('require','exports','process','fetch',js)(name=>modules[name]||{},exports,{env:{NEXT_PUBLIC_SUPABASE_URL:'https://example.test',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'public'}},fetch)
 return exports
}
test('guest image requires an open public job and never passes through member credentials or a gallery id',async()=>{
 const id=crypto.randomUUID(),filters=[],calls=[]
 let visible=false
 const query={select(){return this},eq(k,v){filters.push([k,v]);return this},maybeSingle(){return {data:visible?{id}:null}}}
 const {GET}=load('public-web/src/app/job-media/[id]/route.ts',{
  '@/lib/public-client':{publicClient:()=>({from:table=>{assert.equal(table,'jobs_public');return query}})},
  '@/lib/marketplace':{UUID:/^[a-f0-9-]{36}$/}
 },async(url,opts)=>{calls.push({url,opts});return new Response('image',{headers:{'content-type':'image/jpeg'}})})
 const request=new Request('https://example.test/job-media/'+id+'?photo=other',{headers:{cookie:'member',authorization:'Bearer member'}})
 const run=()=>GET(request,{params:Promise.resolve({id})})
 assert.equal((await run()).status,404)
 assert.equal(calls.length,0)
 assert.deepEqual(filters,[['id',id],['visibility','public'],['status','open']])
 visible=true
 const image=await run()
 assert.equal(image.status,200)
 assert.equal(image.headers.get('cache-control'),'private, no-store')
 assert.equal(calls[0].url,'https://example.test/functions/v1/job-primary-media?job='+id)
 assert.deepEqual(calls[0].opts.headers,{apikey:'public'})
})
test('member photo lookup includes saved jobs beyond 200 and retains successful pages',async()=>{
 const {primaryPhotoJobs}=load('provider-web/src/lib/discovery-data.ts',{})
 const ids=Array.from({length:401},(_,i)=>String(i))
 const found=await primaryPhotoJobs({rpc:async(name,{p_jobs})=>{
  if(name!=='jobs_with_primary_photo'||p_jobs.length>200)throw Error()
  if(p_jobs[0]==='200')return {error:true}
  return {data:[p_jobs[0]]}
 }},ids)
 assert.deepEqual([...found],['0','400'])
})

for(const site of ['public-web','provider-web']){
 test(site+' revalidates through the authorised route and never shares a cached photo',async()=>{
  const tag='"rc-'+'c'.repeat(64)+'"',id=crypto.randomUUID()
  const query={select(){return this},eq(){return this},maybeSingle(){return {data:{id}}}}
  let visible=true
  const {GET}=load(site+'/src/app/job-media/[id]/route.ts',{
   '@/lib/public-client':{publicClient:()=>({from:()=>query})},'@/lib/marketplace':{UUID:/^[a-f0-9-]{36}$/},
   '@/lib/job-input':{validId:()=>true},'@/lib/supabase/server':{createClient:async()=>({auth:{getSession:async()=>({data:{session:{access_token:'token'}}})}})}
  },async(url,opts)=>{
   if(!visible)return new Response(null,{status:404})
   const match=opts.headers['If-None-Match']===tag
   return new Response(match?null:'photo',{status:match?304:200,headers:{ETag:tag,'content-type':'image/jpeg'}})
  })
  const run=headers=>GET(new Request('https://example.test/job-media/'+id,{headers}),{params:Promise.resolve({id})})
  const first=await run({})
  assert.equal(first.headers.get('etag'),tag)
  assert.equal(first.headers.get('cache-control'),'private, no-cache, must-revalidate')
  if(site==='provider-web')assert.equal(first.headers.get('vary'),'Cookie')
  const repeat=await run({'If-None-Match':tag})
  assert.equal(repeat.status,304)
  assert.equal(repeat.body,null)
  visible=false
  const denied=await run({'If-None-Match':tag})
  assert.equal(denied.status,404)
  assert.equal(denied.headers.get('cache-control'),'private, no-store')
 })
}
