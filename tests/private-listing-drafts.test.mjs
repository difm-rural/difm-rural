import {listingPreview} from '../shared/workDraftCard.ts'
import {listingSummaries} from '../shared/listingDraft.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {listingStep,recoverListing,useListingDraft,listingConflict,listingSaved} from '../shared/listingDraft.ts'
import {availabilityDraft} from '../shared/listingAvailability.ts'
import {LISTING_KINDS} from '../shared/listingPricing.ts'

const id=crypto.randomUUID()
const fields={id,step:0,title:'',kind:'',locationName:'Waitoki',rate:'12.',category:'General Rural Help',
 paymentMethods:['cash'],pricingAddOns:[{label:'Travel',amount:'',basis:'flat',optional:true,unit_label:''}],
 pricingVariants:[{label:'Large',rate:'100',pricing_type:'fixed',unit_label:'',min_units:'',min_charge:''}]}
const extras={otherTowns:'Wainui, Te Kūiti',locationPin:{latitude:-36.62,longitude:174.55},availableFrom:'2030-05-05',availableUntil:'2030-08-01',
 availabilityEnabled:true,listingAvailabilityDraft:{...availabilityDraft({}),message:'Weekdays only'}}
const images=['/9j/','https://example.com/image.jpg']
for(const {id:kind} of LISTING_KINDS){
 test(kind+' draft preserves incomplete pricing, availability, pin and photo order across devices',()=>{
  const row={id,step:listingStep('app',3),revision:5,body:{...fields,kind,...extras},photos:images}
  const web=recoverListing(row,'owner',{...fields,start:'choose',chosenCategory:''},'web')
  assert.equal(web.saved.step,0)
  assert.equal(web.saved.start,'manual')
  assert.equal(web.saved.chosenCategory,fields.category)
  assert.deepEqual(web.saved.pricingAddOns,fields.pricingAddOns)
  assert.equal(web.extras.otherTowns,extras.otherTowns)
  assert.deepEqual(web.extras.locationPin,extras.locationPin)
  assert.deepEqual(web.photos,images)
  assert.equal(web.saved.rate,'12.')
  const app=recoverListing({...row,body:web.saved,step:listingStep('web',2)},'owner',fields,'app')
  assert.equal(app.saved.step,1)
  assert.deepEqual(app.extras.listingAvailabilityDraft,extras.listingAvailabilityDraft)
  assert.equal(app.extras.availableUntil,extras.availableUntil)
  assert.equal(app.revision,5)
  assert.equal(app.saved.kind,kind)
 })
}
test('unrecognised types or malformed photos cannot hydrate an editor',()=>{
 const row={id,step:0,body:{...fields,...extras,kind:'service'},photos:images}
 assert.throws(()=>recoverListing({...row,photos:['file:///local']},'owner',fields,'app'))
 assert.throws(()=>recoverListing({...row,body:{...row.body,kind:'unknown'}},'owner',fields,'web'))
})
function editor(db,revision=0){
 const slots=[]
 let cursor=0
 const hooks={
  useState(value){const i=cursor++;if(!(i in slots))slots[i]=value;return [slots[i],v=>slots[i]=v]},
  useRef(current){return slots[cursor++]??={current}},
  useEffect(fn,deps){
   const i=cursor++,old=slots[i]
   if(old&&deps.every((d,n)=>d===old.deps[n]))return
   old?.cleanup?.()
   slots[i]={deps,cleanup:fn()}
  },
 }
 return {
  render(body){
   cursor=0
   return useListingDraft(hooks,'owner',id,revision,body,2,images,()=>db,()=>crypto.randomUUID(),async value=>value)
  },
  close(){slots.forEach(s=>s?.cleanup?.())},
 }
}
test('autosave stores images once, ignores untouched recovery and rejects a stale publish',async()=>{
 const calls=[]
 const db={async rpc(name,args){
  assert.equal(name,'write_listing_draft')
  if(args.p_revision!==calls.length)return {error:{code:'P0D01'}}
  calls.push(args)
  return {data:calls.length}
 }}
 const first=editor(db)
 const body={...fields,...extras,kind:'hire'}
 first.render(body)
 await new Promise(resolve=>setTimeout(resolve,980))
 assert.equal(first.render(body).status,listingSaved)
 assert.deepEqual(calls[0].p_photos,images)
 const second=editor(db,1)
 await second.render(body).write('save')
 assert.equal(calls.length,1)
 await first.render({...body,rate:'110'}).write('save')
 assert.equal(calls[1].p_photos,null)
 assert.equal(await second.render(body).write('post'),false)
 assert.equal(second.render(body).status,listingConflict)
 assert.deepEqual(calls.map(c=>c.p_action),['save','save'])
 first.close();second.close()
})
test('a failed publication reservation keeps the editor open for retry',async()=>{
 let online=false
 const db={async rpc(){if(!online)throw Error('offline');return {data:1}}}
 const page=editor(db)
 const body={...fields,kind:'grazing'}
 assert.equal(await page.render(body).write('post'),false)
 assert.match(page.render(body).status,/not saved/)
 online=true
 assert.equal(await page.render(body).write('save'),true)
 page.close()
})

test('listing cards load one private cover on My offerings and keep the Home query light',async()=>{
 const selects=[]
 const db={from(){return this},select(cols){selects.push(cols);return this},eq(key,id){assert.equal(key,'owner_id');assert.equal(id,'owner');return this},order(){return {data:[]}}}
 await listingSummaries(db,'owner')
 await listingSummaries(db,'owner',true)
 assert.match(selects[0],/cover:photos->>0/)
 assert.doesNotMatch(selects[0],/locationPin|,photos,/)
 assert.doesNotMatch(selects[1],/photos/)
 const card=listingPreview({kind:'hire',title:'Trailer',rate:'95',pricing:'day_rate',area:'Waitoki',cover:'/9j/AAA'})
 assert.equal(card.priceLabel,'$95/day')
 assert.equal(card.location_area,'Waitoki')
 assert.equal(card.cover,'data:image/jpeg;base64,/9j/AAA')
 const incomplete=listingPreview({cover:'https://example.com/remote.jpg'})
 assert.equal(incomplete.priceLabel,'Price to set')
 assert.equal(incomplete.title,'Untitled offering')
 assert.equal(incomplete.cover,null)
})
test('releasing a failed photo upload clears the reservation without losing photos',async()=>{
 const writes=[]
 const db={async rpc(name,args){writes.push(args);return {data:writes.length}}}
 const page=editor(db)
 const form=page.render({...fields,kind:'hire'})
 assert.equal(await form.write('post'),true)
 assert.equal(await form.release(),true)
 assert.equal(await form.write('post'),true)
 assert.deepEqual(writes.map(w=>[w.p_action,w.p_revision,w.p_photos]),[['post',0,images],['save',1,null],['post',2,null]])
 page.close()
})
