import {offerPreview} from '../shared/workDraftCard.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {offerFields,offerWriter,offerSummaries,offerDraftError} from '../shared/offerDraft.ts'
import {useOfferDraft} from '../shared/useOfferDraft.ts'

const initial={items:[{label:'Labour',amount:'100',automaticAmount:true}],pricing:'fixed',materials:'included',
 message:'',quoteTotal:'',quoteVia:'',available:'',period:'',duration:''}
const next=()=>new Promise(resolve=>setImmediate(resolve))

function editor(client){
 const slots=[],effects=[]
 let i=0,value=initial
 const hooks={
  useRef(current){return slots[i++]??=( {current} )},
  useState(start){
   const index=i++
   if(!(index in slots))slots[index]=start
   return [slots[index],n=>slots[index]=typeof n==='function'?n(slots[index]):n]
  },
  useEffect(fn,deps){
   const index=i++,old=slots[index]
   if(old&&deps.every((v,k)=>v===old.deps[k]))return
   effects.push(()=>{old?.cleanup?.();slots[index]={deps,cleanup:fn()}})
  }
 }
 return {
  render(patch){
   i=0
   if(patch)value={...value,...patch}
   const result=useOfferDraft(hooks,'provider','job',()=>client,()=>crypto.randomUUID(),value,v=>value=v)
   effects.splice(0).forEach(fn=>fn())
   return result
  },
  value:()=>value,
  close(){slots.forEach(s=>s?.cleanup?.())}
 }
}
test('fixed defaults stay untouched, autosave resumes on another device, stale edits cannot send',async()=>{
 let row=null
 const calls=[]
 const db={
  from(table){assert.equal(table,'private_offer_drafts');return this},
  select(){return this},eq(){return this},async maybeSingle(){return {data:row}},
  async rpc(name,args){
   assert.equal(name,'write_offer_draft')
   assert.equal(args.p_owner,'provider')
   assert.equal(args.p_job,'job')
   if(args.p_revision!==(row?.revision??0))return {error:{code:'P0D01'}}
   calls.push(args)
   row={body:args.p_body,revision:args.p_revision+1}
   return {data:row.revision}
  }
 }
 const web=editor(db)
 web.render();await next()
 assert.equal(web.render().active,false)
 assert.equal(calls.length,0)
 const partial={items:[{label:'Travel',amount:'40'},{label:'Labour',amount:''}],message:'Gate access?',
  available:'2030-01-02',period:'Morning',duration:'Half day'}
 web.render(partial)
 await new Promise(resolve=>setTimeout(resolve,980))
 assert.deepEqual(calls.map(c=>c.p_action),['save'])
 const app=editor(db)
 app.render();await next()
 assert.equal(app.render().active,true)
 assert.equal(app.render().warning,'')
 assert.deepEqual(app.value(),offerFields({...initial,...partial}))
 assert.equal(calls.length,1)
 await app.render({quoteTotal:'315',quoteVia:'email',pricing:'separate_quote'}).write('save')
 assert.equal(await web.render().write('post'),false)
 assert.match(web.render().warning,/another device/)
 const id=await app.render().write('post')
 assert.equal(id,calls.at(-1).p_write)
 assert.equal(calls.at(-1).p_action,'post')
 assert.equal(calls.at(-1).p_body.quoteTotal,'315')
 app.close();web.close()
})
test('quick exit flushes pending changes and a failed read never enables sending',async()=>{
 const calls=[]
 const db={from(){return this},select(){return this},eq(){return this},async maybeSingle(){return {}},
  async rpc(_,args){calls.push(args);return {data:1}}}
 const app=editor(db)
 app.render();await next();app.render({message:'Private'});app.close();await next()
 assert.equal(calls[0].p_body.message,'Private')
 db.maybeSingle=async()=>({error:Error('offline')})
 const offline=editor(db)
 offline.render();await next()
 assert.equal(offline.render().ready,false)
 assert.equal(await offline.render().write('post'),false)
 assert.equal(calls.length,1)
 offline.close()
})
test('closed and inaccessible jobs cannot be resumed and the list never requests draft contents',async()=>{
 const db={from(t){this.table=t;return this},select(fields){assert.doesNotMatch(fields,/body/);return this},
  eq(){return this},not(){return this},order(){return {data:[{job_id:'j'},{job_id:'k'}]}},
  in(){return {data:[{id:'j',title:'Gate',status:'paused'}]}}}
 const rows=await offerSummaries(db,'provider')
 assert.deepEqual(rows.map(row=>row.open),[false,false])
 assert.equal(offerPreview(rows[0]).closed,true)
 assert.equal(offerPreview(rows[1]).priceLabel,'No longer accepting offers')
 const card=offerPreview({title:'Repair gate',open:true,updated_at:'2026-12-01',category:'Fencing',location_area:'Waitoki'})
 assert.equal(card.closed,false)
 assert.equal(card.location_area,'Waitoki')
 assert.match(card.priceLabel,/Saved/)
 assert.match(offerDraftError({code:'P0D02'}),/closed/)
})
test('in-flight save is acknowledged before sending and automatic saves stop after send',async()=>{
 const writes=[]
 const writer=offerWriter({rpc:async(_,args)=>{writes.push(args);return {data:args.p_revision+1}}},'provider','job',4,()=>crypto.randomUUID())
 await Promise.all([writer.write('save',initial),writer.write('post',initial),writer.write('save',initial)])
 assert.deepEqual(writes.map(w=>w.p_action),['save','post'])
 assert.equal(writes[0].p_revision,4)
 assert.equal(writes[1].p_revision,5)
})
