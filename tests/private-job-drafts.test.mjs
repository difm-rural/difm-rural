import test from 'node:test'
import assert from 'node:assert/strict'
import {DraftWriter,formBody,mobileBody,mobileFields,draftConflict,draftError} from '../shared/privateJobDraft.ts'

test('a partial App draft round trips through Web with private fields, photos and dates intact',()=>{
 const body=mobileBody({title:'',scheduleType:'range',dateFrom:'2027-02-12',dateTo:null,
   jobAddress:'Farm',locationNote:'Side gate',latitude:-36.82,longitude:174,locationArea:'Waitoki',
   price:'12.',priceType:'fixed',accessConditions:['dog'],hideExactLocation:true})
 const web=formBody({...body,inviteProviderId:'bad',photos:['public URL'],_editJobId:'bad'})
 assert.equal(web.location_note,'Side gate')
 assert.deepEqual(web.photos,[])
 const job=mobileFields({id:'a',revision:4,step:2,body:web,photos:['/9j/']})
 assert.equal(job.photos[0].uri,'data:image/jpeg;base64,/9j/')
 assert.equal(job.draftStep,2)
 assert.equal(job.draftRevision,4)
 assert.equal(job.inviteProviderId,undefined)
 assert.equal(job._editJobId,undefined)
 assert.deepEqual(mobileBody(job),body)
})
test('serialized edits reuse saved images, clear removed photos and stop after posting',async()=>{
 const calls=[]
 const writer=new DraftWriter(async args=>{
   assert.equal(args.p_revision,calls.length)
   calls.push(args)
   return {data:calls.length}
 },'owner','draft',0,()=>crypto.randomUUID(),async file=>file)
 await Promise.all([writer.write('save',{title:'a'},0,['image']),writer.write('save',{title:'b'},1,['image'])])
 await writer.write('post',{title:'b'},4,[])
 await writer.write('save',{title:'late'},2,[])
 assert.deepEqual(calls.map(c=>c.p_photos),[['image'],null,[]])
 assert.deepEqual(calls.map(c=>c.p_action),['save','save','post'])
})
test('reopening without editing leaves revision intact and stale saves fail visibly',async()=>{
 let calls=0
 const writer=new DraftWriter(async()=>{calls++;return {error:{code:'P0D01'}}},'owner','draft',2,()=>crypto.randomUUID(),async f=>f)
 writer.restore({title:'test'},1,[])
 await writer.write('save',{title:'test'},1,[])
 assert.equal(calls,0)
 await assert.rejects(writer.write('save',{title:'new'},1,[]),e=>draftError(e)===draftConflict)
 assert.equal(calls,1)
})
test('lost acknowledgement replays the same write before a later photo removal',async()=>{
 const calls=[]
 const writer=new DraftWriter(async args=>{
   calls.push(args)
   if(calls.length===1)throw Error('offline')
   return {data:calls.length-1}
 },'owner','draft',0,()=>crypto.randomUUID(),async file=>file)
 await assert.rejects(writer.write('save',{title:'test'},1,['photo']))
 await writer.write('save',{title:'test'},1,[])
 assert.equal(calls[0].p_write,calls[1].p_write)
 assert.equal(calls[2].p_revision,1)
 assert.deepEqual(calls[2].p_photos,[])
})
