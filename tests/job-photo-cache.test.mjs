import test from 'node:test'
import assert from 'node:assert/strict'
import {createJobPhotoCache} from '../src/lib/jobPhotoCache.js'

const tag='"rc-'+'a'.repeat(64)+'"'
const nextTag='"rc-'+'b'.repeat(64)+'"'
const jpeg=(version=tag)=>new Response(version===tag?'original':'new',{headers:{'Content-Type':'image/jpeg',ETag:version}})
const decode=blob=>blob.text()
test('concurrent cards share a download and repeat views revalidate before reusing bytes',async t=>{
 const cache=createJobPhotoCache()
 cache.setViewer('owner')
 let requests=0,downloads=0,version=tag,visible=true
 t.mock.method(globalThis,'fetch',async(_url,{headers})=>{
  requests++
  if(!visible)return new Response(null,{status:404})
  if(headers['If-None-Match']===version)return new Response(null,{status:304,headers:{ETag:version}})
  downloads++
  return jpeg(version)
 })
 const view=()=>cache.load('owner','job',{},decode)
 assert.deepEqual(await Promise.all([view(),view()]),['original','original'])
 assert.equal(requests,1)
 for(let i=0;i<16;i++)assert.equal(await view(),'original')
 assert.equal(requests,17)
 assert.equal(downloads,1)
 version=nextTag
 assert.equal(await view(),'new')
 assert.equal(downloads,2)
 visible=false
 await assert.rejects(view(),/unavailable/)
 visible=true
 await view()
 assert.equal(downloads,3)
})
test('sign-out cancels old requests, drops cached photos and rejects late responses',async t=>{
 const cache=createJobPhotoCache()
 cache.setViewer('a')
 let finish,signal
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(options.headers['If-None-Match'],undefined)
  if(url==='slow'){signal=options.signal;await new Promise(r=>{finish=r})}
  return jpeg()
 })
 await cache.load('a','job',{},decode)
 const pending=cache.load('a','slow',{},decode)
 cache.setViewer(null)
 assert.ok(signal.aborted)
 finish()
 await assert.rejects(pending,/Viewer changed/)
 await assert.rejects(cache.load('a','job',{},decode))
 cache.setViewer('b')
 await cache.load('b','job',{},decode)
})
test('device photo cache evicts old entries and never serves an offline or failed check',async t=>{
 const cache=createJobPhotoCache(10,2)
 cache.setViewer(null)
 const tags=[]
 t.mock.method(globalThis,'fetch',async(_url,{headers})=>{
  tags.push(headers['If-None-Match'])
  if(tags.length===4)throw Error('offline')
  return jpeg()
 })
 for(const url of ['a','b','a'])await cache.load(null,url,{},decode)
 await assert.rejects(cache.load(null,'a',{},decode),/offline/)
 assert.deepEqual(tags,[undefined,undefined,undefined,tag])
})
