import * as drafts from '../shared/offeringDraft.ts'
import * as account from '../shared/listingDraft.ts'
import * as categorySuggestion from '../shared/categorySuggestion.ts'
import * as listingWebsite from '../shared/listingWebsite.ts'
import * as formatting from '../shared/formatting.js'
import * as postingText from '../shared/postingText.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import * as pricing from '../shared/listingPricing.ts'
import * as categories from '../shared/categories.ts'
import * as dates from '../shared/postingDates.ts'
import * as money from '../shared/postingMoney.ts'
import * as travel from '../shared/travelRange.ts'
import * as submission from '../shared/submission.ts'
import * as publicArea from '../shared/publicArea.ts'
import * as availability from '../shared/listingAvailability.ts'
import * as websiteDraft from '../shared/websiteDraft.ts'
const require=createRequire(import.meta.url),ts=require('typescript')
const source=await readFile(new URL('../provider-web/src/app/listings/listing-form.tsx',import.meta.url),'utf8')
const compiled=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
// defer: queue state updates until the next render, as React does (an updater
// runs later, not inside the event handler).
function harness(patch={},{recoveryId,accountRow={},defer=false,supabase,mode='edit',confirm=()=>true,storage=new Map(),uuid='new-listing-id'}={}){
 const state=[],refs=[],calls=[],pending=[];let index=0,refIndex=0,tree
 const react={useState(initial){const i=index++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;const apply=value=>{state[i]=typeof value==='function'?value(state[i]):value};return [state[i],value=>defer?pending.push(()=>apply(value)):apply(value)]},useRef(initial){const i=refIndex++;return refs[i]??(refs[i]={current:initial})},useEffect(fn,deps){
   if(deps?.[2]==='rc.offering.v1.test-user'&&!state.loaded){state.loaded=true;fn()}
   if(deps?.[3]==='rc.offering.v1.test-user')fn()
 },useMemo:fn=>fn(),useSyncExternalStore:(subscribe,get,server)=>server()}
 const module={exports:{}}
 const modules={'@shared/offeringDraft':drafts,'@shared/listingPricing':pricing,'@shared/categories':categories,'@shared/categorySuggestion':categorySuggestion,'@shared/listingWebsite':listingWebsite,'@shared/websiteDraft':websiteDraft,'@shared/postingDates':dates,'@shared/postingMoney':money,'@shared/travelRange':travel,'@shared/submission':submission,'@shared/publicArea':publicArea,'@shared/publicJobArea':{createPublicAreaCache:()=>async()=>null,lookupPublicArea:async()=>null},'@/lib/resize-photo':{resizePhoto:async file=>file},'@/lib/photo-thumbs':{uploadPhoto:async(_client,bucket,path,blob)=>({publicUrl:'https://store/'+bucket+'/rehosted/'+blob.from.split('/').pop()}),removeThumbnails:async(_client,_bucket,paths)=>{calls.push('remove:'+paths.join(','))}},'@shared/categoryArtwork':{categoryArtwork:()=>'/images/general.png'},'@shared/photos':{removedThumbPaths:()=>[],thumbUrl:url=>url,storagePathFromPublicUrl:url=>url.split('/store/')[1]??null}}
 vm.runInNewContext(compiled,{exports:module.exports,require(name){
 if(name==='@shared/listingDraft')return {...account,
  loadListing:async()=>accountRow,
  useListingDraft:(_,owner,id,revision,body,step)=>({busy:false,reopen(){},async release(){return true},async write(action){
   if(action==='save')Object.assign(accountRow,{id,revision:revision+1,body,step,photos:[]})
   return true
  }})}
 if(name==='@shared/postingText')return postingText
 if(name==='@shared/listingAvailability')return availability
 if(name==='./manage-availability')return {ListingAvailabilityFields:'AvailabilityFields'}
 if(name==='@shared/formatting')return formatting
 if(name==='@/components/date-input')return {DateInput:'input'}
 if(name==='react')return react;if(name==='react/jsx-runtime')return {jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props}),Fragment:'fragment'}
 if(name in modules)return modules[name]
 if(name==='next/navigation')return {useRouter:()=>({push:path=>calls.push('navigate:'+path),refresh:()=>calls.push('refresh')})}
 if(name==='@/lib/supabase/client')return {createClient:()=>supabase??({from:()=>{calls.push('database');throw Error('Unexpected database call')}})}
 if(name==='@/components/town-suggestions')return {TownSuggestions:()=>null}
 if(name==='@/components/publishing-location-warning')return {usePublishingLocationWarning:()=>({check:async()=>{calls.push('location');return true},prompt:null})}
 if(name==='@/components/field-feedback')return {FieldFeedback:()=>null,invalidField:(name,message)=>({id:name,'aria-invalid':message?true:undefined,'aria-describedby':message?name+'-error':undefined})}
 if(name==='./listing-card')return {ListingCard:()=>null,CardImage:()=>null}
 if(name==='lucide-react')return new Proxy({},{get:()=>()=>null})
 throw Error(name)
 },URL,Date,console,sessionStorage:{removeItem(){}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{confirm},fetch:async url=>({ok:true,blob:async()=>({from:url})}),crypto:{randomUUID:()=>uuid}})
 const props=mode==='new'
  ? {recoveryId,mode:'new',userId:'test-user'}
  : {mode:'edit',userId:'test-user',listing:{id:'test-listing',kind:'service',title:'Move a container',category:'Transport & Delivery',description:'Local test',location_name:'Waitoki',pricing_type:'fixed',rate:50,photos:[],pricing_add_ons:[],pricing_variants:[],...patch}}
 function render(){while(pending.length)pending.shift()();index=0;refIndex=0;tree=module.exports.ListingForm(props)}
 function nodes(node=tree){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).filter(c=>c!==undefined).flatMap(c=>nodes(c))]}
 const text=node=>typeof node==='string'?node:[node?.props?.children].flat(Infinity).filter(c=>c!==undefined).map(c=>typeof c==='object'?text(c):String(c??'')).join('')
 render()
 return {calls,nodes,render,change(id,value){nodes().find(n=>n.props?.id===id).props.onChange({target:{value}});render()},heading:()=>text(nodes().find(n=>n.type==='h2'&&n.props.tabIndex===-1)),click(label){const button=nodes().find(n=>n.type==='button'&&text(n)===label);assert.ok(button,label);button.props.onClick();render()},rate(value){nodes().find(n=>n.props?.id==='lf-rate').props.onChange({target:{value}});render()},alert:()=>text(nodes().find(n=>n.props?.role==='alert'))}
}
test('negative rate stays at Pricing with a validation message instead of advancing or fetching RSC',()=>{
 const h=harness();h.click('Next');assert.equal(h.heading(),'Pricing')
 h.rate('-5');h.click('Next');assert.equal(h.heading(),'Pricing');assert.match(h.alert(),/Rate must be/)
 assert.deepEqual(h.calls,[])
})
test('valid edit wizard Pricing to Photos to Location is entirely local',()=>{
 const h=harness();h.click('Next');h.rate('50');h.click('Next');assert.equal(h.heading(),'Photos')
 h.click('Next');assert.equal(h.heading(),'Location & availability')
 assert.deepEqual(h.calls,[])
})
test('missing listing fields are individually highlighted and linked to specific errors',()=>{
 const h=harness({title:'',category:''});h.click('Next')
 for(const id of ['lf-title']){
  const input=h.nodes().find(n=>n.props?.id===id)
  assert.equal(input.props['aria-invalid'],true)
  assert.equal(input.props['aria-describedby'],id+'-error')
 }
 assert.match(h.alert(),/Enter a title/)
 h.change('lf-title','Topping');assert.equal(h.nodes().find(n=>n.props?.id==='lf-title').props['aria-invalid'],undefined)
 h.click('Next');assert.equal(h.heading(),'Pricing')
})
test('completed listing steps can be revisited, while untouched steps remain disabled',()=>{
 const h=harness();h.click('Next');h.click('Next');assert.equal(h.heading(),'Photos')
 h.click('✓Details');assert.equal(h.heading(),'Details')
 const pricing=h.nodes().find(n=>n.type==='button'&&n.props.children?.[1]==='Pricing')
 assert.equal(pricing.props.disabled,false)
 const review=h.nodes().find(n=>n.type==='button'&&n.props.children?.[1]==='Review')
 assert.equal(review.props.disabled,true)
})

test('listing text controls expose limits and block an overlong prefilled title before Pricing',()=>{
 const h=harness({title:'x'.repeat(401)});h.click('Next')
 assert.equal(h.heading(),'Details');assert.match(h.alert(),/Title must be 160/)
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-title').props.maxLength,160)
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-desc').props.maxLength,2000)
})
test('overlong listing descriptions must be corrected without silently truncating them',()=>{
 const h=harness({description:'x'.repeat(3000)});h.click('Next')
 assert.match(h.alert(),/Description must be 2,000/)
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-desc').props.value.length,3000)
})

test('rate preview only renders valid prices, including the new exact limit',()=>{
 const h=harness();h.click('Next')
 const preview=()=>h.nodes().find(n=>n.props?.className==='lform-preview')
 for(const rate of ['', '999999999999', '1000000.01', '12.345', '-1']){
  h.rate(rate);assert.equal(preview(),undefined)
 }
 h.rate('1000000.00');assert.ok(preview());h.click('Next');assert.equal(h.heading(),'Photos')
})

// ---- Photos: picked files show as thumbnails ----
// The browser's FileList is live: clearing the input (value = '') right after
// onChange empties it. Reproduce that, so a deferred read would see nothing.
function pickEvent(files){
 let items=[...files]
 const list={get length(){return items.length},item:i=>items[i],[Symbol.iterator]:function*(){yield* items}}
 files.forEach((_,i)=>Object.defineProperty(list,i,{get:()=>items[i]}))
 return {target:{files:list,set value(v){if(v==='')items=[]},get value(){return items.length?'picked.jpg':''}}}
}
function photoHarness(){
 const created=[],revoked=[]
 const realCreate=URL.createObjectURL,realRevoke=URL.revokeObjectURL
 URL.createObjectURL=blob=>{const url='blob:test/'+created.length;created.push(url);return url}
 URL.revokeObjectURL=url=>{revoked.push(url)}
 const h=harness({},{defer:true})
 const input=()=>h.nodes().find(n=>n.type==='input'&&n.props?.type==='file')
 const pick=files=>{const e=pickEvent(files);input().props.onChange(e);h.render()}
 const thumbs=()=>h.nodes().filter(n=>n.type==='img'&&/^Photo \d+$/.test(String(n.props?.alt))).map(n=>n.props.src)
 const editThumbs=()=>h.nodes().filter(n=>n.props?.className==='lform-photo'&&n.props.children?.some?.(c=>c?.props?.className==='lform-photo-remove'))
 const restore=()=>{URL.createObjectURL=realCreate;URL.revokeObjectURL=realRevoke}
 return {h,pick,thumbs,editThumbs,created,revoked,restore}
}
const photo=name=>new File(['x'],name,{type:'image/jpeg'})
test('picking one photo shows its thumbnail even though the input is cleared straight away',()=>{
 const p=photoHarness()
 try{
  p.pick([photo('a.jpg')])
  assert.equal(p.editThumbs().length,1)
  assert.ok(p.thumbs().every(src=>src==='blob:test/0'))
 }finally{p.restore()}
})
test('picking three photos shows three thumbnails, each with one preview URL',()=>{
 const p=photoHarness()
 try{
  p.pick([photo('a.jpg'),photo('b.jpg'),photo('c.jpg')])
  assert.equal(p.editThumbs().length,3)
  assert.deepEqual(p.created,['blob:test/0','blob:test/1','blob:test/2'])
  p.h.render();p.h.render()
  assert.equal(p.created.length,3,'re-rendering makes no new URLs')
  assert.deepEqual(p.revoked,[],'and revokes none')
 }finally{p.restore()}
})
test('re-picking the same file adds it again, and the 4-photo cap holds',()=>{
 const p=photoHarness()
 try{
  const same=photo('same.jpg')
  p.pick([same]);p.pick([same])
  assert.equal(p.editThumbs().length,2)
  p.pick([photo('b.jpg'),photo('c.jpg'),photo('d.jpg')])
  assert.equal(p.editThumbs().length,4,'only room for two more')
  assert.equal(p.created.length,4,'no URL made for a photo that did not fit')
 }finally{p.restore()}
})
// ---- Publishing: one row per draft, and a confirmation on My listings ----
// The services row for a NEW listing carries a client-chosen id, so a retry
// after a lost insert response adopts the row it already created.
function saveStub({insertError=null,ownedRow=null}={}){
 const calls=[]
 const client={
  from(){
   const q={
    insert(payload){calls.push(['insert',payload]);return Promise.resolve({error:insertError})},
    select(){return q},eq(){return q},
    maybeSingle(){calls.push(['lookup']);return Promise.resolve({data:ownedRow,error:null})},
    update(patch){calls.push(['update',patch]);return q},
   }
   return q
  },
 }
 return {client,calls}
}
async function publishNewHireListing(stub){
 const h=harness({},{mode:'new',supabase:stub.client})
 await Promise.resolve();h.render()
 h.click('Hire')
 h.change('lf-title','Trailer hire')
 h.click('Next')
 h.rate('120')
 h.click('Next')
 h.click('Next')
 h.change('lf-location','Waitoki')
 h.click('Review')
 const publish=h.nodes().find(n=>n.type==='button'&&[n.props.children].flat(Infinity).includes('Publish'))
 assert.ok(publish,'Publish button')
 await publish.props.onClick()
 h.render()
 return h
}
test('markup in a listing area stays on Location and is not saved',async()=>{
 const stub=saveStub()
 const h=harness({},{mode:'new',supabase:stub.client})
 await Promise.resolve();h.render()
 h.click('Hire')
 h.change('lf-title','Trailer hire')
 h.click('Next')
 h.rate('120')
 h.click('Next')
 h.click('Next')
 h.change('lf-location','<b>Waitoki</b> & "quotes" 😀')
 h.click('Review')
 assert.equal(h.heading(),'Location & availability')
 assert.match(h.alert(),/town or area/)
 assert.deepEqual(stub.calls,[])
 const publish=h.nodes().find(n=>n.type==='button'&&[n.props.children].flat(Infinity).includes('Publish'))
 assert.equal(publish,undefined)
})
test('publishing a new listing creates one row and confirms on My listings',async()=>{
 const stub=saveStub()
 const h=await publishNewHireListing(stub)
 assert.deepEqual(stub.calls.map(c=>c[0]),['insert'])
 assert.equal(stub.calls[0][1].id,'new-listing-id')
 assert.equal(stub.calls[0][1].availability_enabled,undefined,'the database default keeps availability off')
 assert.ok(h.calls.includes('navigate:/listings?published=1'))
})

test('web creation opts in on Location and publishes the initial settings',async()=>{
 const stub=saveStub()
 const h=harness({},{mode:'new',supabase:stub.client})
 await Promise.resolve();h.render()
 h.click('Hire')
 h.change('lf-title','Trailer hire')
 h.click('Next');h.rate('120');h.click('Next');h.click('Next')
 h.change('lf-location','Waitoki')
 const toggle=()=>h.nodes().find(n=>n.props?.['aria-describedby']==='listing-availability-help')
 assert.equal(toggle().props.checked,false)
 assert.equal(h.nodes().find(n=>n.type==='AvailabilityFields'),undefined)
 toggle().props.onChange({target:{checked:true}});h.render()
 const editor=h.nodes().find(n=>n.type==='AvailabilityFields')
 editor.props.setDraft(previous=>({...previous,status:'limited',type:'next_day',message:'Call to arrange access.'}))
 h.render()
 h.click('Review')
 const publish=h.nodes().find(n=>n.type==='button'&&[n.props.children].flat(Infinity).includes('Publish'))
 await publish.props.onClick()
 assert.equal(stub.calls[0][1].availability_enabled,true)
 assert.equal(stub.calls[0][1].availability_status,'limited')
 assert.equal(stub.calls[0][1].lead_time_type,'next_day')
})

test('web editing asks before disabling a paused listing and keeps its draft on re-enable',()=>{
 let approved=false
 const notices=[]
 const h=harness({availability_enabled:true,availability_status:'paused',lead_time_type:'next_day',
  availability_updated_at:'2026-11-26T00:00:00Z'},{confirm:message=>{notices.push(message);return approved}})
 h.click('Next');h.click('Next');h.click('Next')
 const toggle=()=>h.nodes().find(n=>n.props?.['aria-describedby']==='listing-availability-help')
 const change=checked=>{toggle().props.onChange({target:{checked}});h.render()}
 change(false)
 assert.equal(toggle().props.checked,true)
 assert.match(notices[0],/allow new booking and quote requests/)
 approved=true
 change(false)
 assert.equal(toggle().props.checked,false)
 assert.equal(h.nodes().find(n=>n.type==='AvailabilityFields'),undefined)
 change(true)
 assert.equal(h.nodes().find(n=>n.type==='AvailabilityFields').props.draft.type,'next_day')
 assert.equal(h.nodes().find(n=>n.type==='AvailabilityFields').props.draft.status,'paused')
})
test('a lost create response adopts the owned row instead of publishing a duplicate',async()=>{
 const stub=saveStub({insertError:{code:'23505'},ownedRow:{id:'new-listing-id'}})
 const h=await publishNewHireListing(stub)
 // One insert attempt, then an ownership check — never a second insert.
 assert.deepEqual(stub.calls.map(c=>c[0]),['insert','lookup'])
 assert.ok(h.calls.includes('navigate:/listings?published=1'))
 assert.equal(h.alert(),'')
})
test('a create that fails for another reason keeps the provider on the form',async()=>{
 const stub=saveStub({insertError:{code:'08006'}})
 const h=await publishNewHireListing(stub)
 assert.deepEqual(stub.calls.map(c=>c[0]),['insert','lookup'])
 assert.ok(!h.calls.some(call=>call.startsWith('navigate:/listings?')))
 assert.match(h.alert(),/Check My offerings/)
})
test('My listings announces a publish and an edit separately',async()=>{
 const page=await readFile(new URL('../provider-web/src/app/listings/page.tsx',import.meta.url),'utf8')
 assert.match(page,/published === '1'[\s\S]{0,120}Your offering is now live\./)
 assert.match(page,/saved === '1'[\s\S]{0,120}Your changes are saved\./)
})

test('removing a photo drops its thumbnail and revokes only its URL',()=>{
 const p=photoHarness()
 try{
  p.pick([photo('a.jpg'),photo('b.jpg'),photo('c.jpg')])
  const remove=p.h.nodes().find(n=>n.type==='button'&&n.props?.['aria-label']==='Remove photo 2')
  remove.props.onClick();p.h.render()
  assert.equal(p.editThumbs().length,2)
  assert.deepEqual(p.revoked,['blob:test/1'])
  const shown=p.editThumbs().map(t=>t.props.children.find(c=>c?.type==='img').props.src)
  assert.deepEqual(shown,['blob:test/0','blob:test/2'])
 }finally{p.restore()}
})

// "Create from website", as in the app: Service → start choice → scan → pick a card → pre-filled form.
test('a new Service can start from the provider website and publishes with the website image copied in',async()=>{
 const invokes=[],stub=saveStub()
 stub.client.functions={invoke:async(name,{body})=>{invokes.push([name,body]);return body.copy_website_image
  ?{data:{photo_url:'https://store/service-photos/new-listing-id/website.jpg'},error:null}
  :{data:{draft:{title:'Drone spraying',category:'spraying & pest control',full_description:'We spray gorse.',pricing_type:'hourly',price_amount:180,
    service_area:'Waikato',travel_range_km:60,missing_fields:['availability'],website_image_url:'https://smithspray.co.nz/hero.jpg',
    card_options:[{label:'From your site',headline:'Gorse gone, fast',supporting_text:'Drone spraying across the Waikato.'}]}},error:null}}}
 const plain=(actual,expected)=>assert.deepEqual(JSON.parse(JSON.stringify(actual)),expected)
 const h=harness({},{mode:'new',supabase:stub.client})
 await Promise.resolve();h.render()
 const label=n=>JSON.stringify(n.props?.children??'')
 const press=async text=>{const b=h.nodes().find(n=>n.type==='button'&&label(n).includes(text));assert.ok(b,text);await b.props.onClick();await new Promise(r=>setTimeout(r,0));h.render()}
 h.click('Service')
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-title'),undefined,'the start choice comes first')
 assert.equal(h.nodes().find(n=>n.type==='button'&&label(n).includes('Next')),undefined)
 await press('Create from website')
 h.change('lf-website-scan','smithspray.co.nz')
 await press('Scan website')
 plain(invokes[0],['create-service-draft-from-photo',{website_url:'smithspray.co.nz',allow_website_scan:true,current_draft:{}}])
 assert.equal(h.nodes().filter(n=>n.type==='button'&&n.props.className?.startsWith('lform-cardopt')).length,3)
 await press('Continue with draft')
 assert.equal(h.heading(),'Details')
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-title').props.value,'Drone spraying')
 assert.match(JSON.stringify(h.nodes().filter(n=>n.props?.role==='status').map(n=>n.props.children)),/Draft created from your website[\s\S]*Add availability/)
 h.click('Next')
 // Built from the website: "Send customers to your website" is on, so there's no rate to set…
 const handoff=()=>h.nodes().find(n=>n.type==='input'&&n.props.type==='checkbox'&&n.parent!==null&&JSON.stringify(n.props).includes('"checked"'))
 assert.equal(handoff().props.checked,true)
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-website').props.value,'https://smithspray.co.nz')
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-rate'),undefined)
 // …and turning it off brings back the drafted price.
 handoff().props.onChange({target:{checked:false}});h.render()
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-rate').props.value,'180')
 handoff().props.onChange({target:{checked:true}});h.render()
 h.click('Next');h.click('Next')
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-location').props.value,'Waikato')
 h.change('lf-towns','12 Main Road')
 h.click('Review')
 assert.match(h.alert(),/town names only/)
 h.change('lf-towns','Cambridge, Te Awamutu, cambridge')
 h.click('Review')
 await press('Publish')
 const insert=stub.calls.find(c=>c[0]==='insert')[1]
 assert.equal(insert.category,'Spraying & Pest Control')
 assert.equal(insert.service_towns,'Cambridge, Te Awamutu')
 assert.equal(insert.card_headline,'Gorse gone, fast');assert.equal(insert.card_style,'bold')
 assert.equal(insert.website_url,'https://smithspray.co.nz');assert.equal(insert.pricing_type,'quote_required')
 plain(invokes[1],['create-service-draft-from-photo',{copy_website_image:true,service_id:'new-listing-id',website_image_url:'https://smithspray.co.nz/hero.jpg'}])
 plain({photos:insert.photos},{photos:['https://store/service-photos/rehosted/website.jpg']})
 assert.ok(h.calls.includes('remove:service-photos/new-listing-id/website.jpg'),'the unresized copy is removed')
 assert.ok(h.calls.includes('navigate:/listings?published=1'))
})

test('Create manually goes straight to the usual Service form',async()=>{
 const h=harness({},{mode:'new'})
 await Promise.resolve();h.render()
 h.click('Service')
 const manual=h.nodes().find(n=>n.type==='button'&&JSON.stringify(n.props.children).includes('Create manually'))
 manual.props.onClick();h.render()
 assert.ok(h.nodes().find(n=>n.props?.id==='lf-title'))
 assert.equal(h.nodes().find(n=>n.props?.id==='lf-website-scan'),undefined)
})

test('website hand-off comes first on Pricing and replaces the price, payment timing and extra options',async()=>{
 const stub=saveStub()
 const h=harness({},{mode:'new',supabase:stub.client})
 await Promise.resolve();h.render()
 h.click('Hire');h.change('lf-title','Trailer hire');h.click('Next')
 const checkbox=()=>h.nodes().find(n=>n.type==='input'&&n.props.type==='checkbox'&&'checked' in n.props&&n.props.onChange&&JSON.stringify(n.props).includes('checked'))
 const pricingStep=h.nodes().find(n=>n.props?.className==='lform-pricing')
 const order=JSON.stringify(pricingStep.props.children).search(/Send customers to your website/)
 assert.ok(order>=0&&order<JSON.stringify(pricingStep.props.children).search(/Pricing type/),'the website switch sits above Pricing type')
 checkbox().props.onChange({target:{checked:true}});h.render()
 for(const gone of ['lf-rate'])assert.equal(h.nodes().find(n=>n.props?.id===gone),undefined)
 assert.doesNotMatch(JSON.stringify(h.nodes().find(n=>n.props?.className==='lform-pricing').props.children),/Pricing type|When is payment due|More pricing options|How do you take payment/)
 h.click('Next');assert.equal(h.heading(),'Pricing','the website address is still required')
 h.change('lf-website','artesianwater.net.nz')
 assert.match(JSON.stringify(h.nodes().find(n=>n.props?.className==='lform-preview').props.children),/Prices on artesianwater\.net\.nz/)
 h.click('Next');h.click('Next');h.change('lf-location','Waitoki');h.click('Review')
 const publish=h.nodes().find(n=>n.type==='button'&&[n.props.children].flat(Infinity).includes('Publish'))
 await publish.props.onClick()
 const row=JSON.parse(JSON.stringify(stub.calls.find(c=>c[0]==='insert')[1]))
 assert.equal(row.website_url,'https://artesianwater.net.nz')
 assert.equal(row.pricing_type,'quote_required');assert.equal(row.rate,0);assert.deepEqual(row.payment_methods,[])
 assert.deepEqual(row.pricing_variants,[]);assert.deepEqual(row.pricing_add_ons,[]);assert.equal(row.min_charge,null)
})

test('website photos: up to four go into Photos, minus any the provider unticks',async()=>{
 const urls=[1,2,3,4,5].map(n=>`https://smithspray.co.nz/${n}.jpg`),invokes=[],stub=saveStub()
 stub.client.functions={invoke:async(name,{body})=>{invokes.push(body);return body.copy_website_image
  ?{data:{photo_url:'https://store/'+body.website_image_url.split('/').pop()},error:null}
  :{data:{draft:{title:'Drone spraying',category:'Spraying & Pest Control',pricing_type:'hourly',price_amount:180,service_area:'Waikato',website_image_url:urls[0],website_image_urls:urls}},error:null}}}
 const h=harness({},{mode:'new',supabase:stub.client})
 await Promise.resolve();h.render()
 const label=n=>JSON.stringify(n.props?.children??'')
 const press=async text=>{const b=h.nodes().find(n=>n.type==='button'&&label(n).includes(text));assert.ok(b,text);await b.props.onClick();await new Promise(r=>setTimeout(r,0));h.render()}
 h.click('Service');await press('Create from website');h.change('lf-website-scan','smithspray.co.nz');await press('Scan website')
 const picks=()=>h.nodes().filter(n=>n.type==='button'&&n.props.className?.includes('lform-photo-pick'))
 assert.equal(picks().length,4,'four of the five found are offered')
 assert.ok(picks().every(n=>n.props['aria-pressed']===true),'all ticked to start')
 picks()[1].props.onClick();h.render()
 assert.equal(picks()[1].props['aria-pressed'],false)
 await press('Continue with draft')
 h.click('Next');h.click('Next')
 assert.equal(h.heading(),'Photos')
 h.click('Next');h.click('Review')
 const copy=stub.client.functions.invoke
 stub.client.functions.invoke=async(name,args)=>args.body.website_image_url===urls[2]?{error:Error('offline')}:copy(name,args)
 await press('Publish')
 assert.match(h.alert(),/private draft/)
 assert.equal(stub.calls.length,0,'no live row on a partial upload')
 assert.ok(h.calls.some(c=>c.startsWith('remove:service-photos')||c.startsWith('remove:new-listing-id/publish_')))
 stub.client.functions.invoke=copy
 invokes.length=0
 await press('Retry publishing')
 assert.deepEqual(stub.calls.map(c=>c[0]),['insert'])
 assert.deepEqual(invokes.filter(b=>b.copy_website_image).map(b=>b.website_image_url),[urls[0],urls[2],urls[3]])
 assert.deepEqual(JSON.parse(JSON.stringify(stub.calls.find(c=>c[0]==='insert')[1].photos)),['https://store/service-photos/rehosted/1.jpg','https://store/service-photos/rehosted/3.jpg','https://store/service-photos/rehosted/4.jpg'])
})

test('account recovery starts at Details and retains Location on a second device and an older browser copy can still be discarded',async()=>{
 const storage=new Map(),uuid='11111111-1111-4111-8111-111111111111'
 const accountRow={}
 async function open(recoveryId){
  const h=harness({},{mode:'new',storage,uuid,recoveryId,accountRow})
  await new Promise(resolve=>setImmediate(resolve));h.render()
  return h
 }
 const h=await open()
 h.click('Hire')
 h.change('lf-title','Trailer hire')
 h.click('Next');h.rate('95');h.click('Next');h.click('Next')
 h.change('lf-location','Waitoki')
 h.click('Save draft')
 assert.equal(storage.size,0)
 assert.equal(accountRow.body.rate,'95')
 const recovered=await open(uuid)
 assert.equal(recovered.heading(),'Details')
 assert.equal(recovered.nodes().find(n=>n.props?.id==='lf-title').props.value,'Trailer hire')
 recovered.click('Next');recovered.click('Next');recovered.click('Next')
 assert.equal(recovered.heading(),'Location & availability')
 assert.equal(recovered.nodes().find(n=>n.props?.id==='lf-location').props.value,'Waitoki')
 const {availableFrom,availableUntil,availabilityEnabled,listingAvailabilityDraft,locationPin,...legacy}=accountRow.body
 const raw=drafts.packOffering('test-user',legacy)
 storage.set(drafts.offeringDraftKey('test-user'),raw)
 assert.equal(JSON.parse(raw).fields.rate,'95')
 assert.ok(!/photos|latitude|longitude|availableFrom|availableUntil/.test(raw))
 const resumed=await open()
 resumed.click('Resume draft')
 assert.equal(resumed.heading(),'Location & availability')
 assert.equal(resumed.nodes().find(n=>n.props?.id==='lf-location').props.value,'Waitoki')
 const discard=await open()
 discard.click('Discard draft')
 assert.equal(storage.size,0)
})

test('website photos on a new offering require the owner reservation and never store a raw original',async()=>{
 const source=await readFile(new URL('../supabase/functions/create-service-draft-from-photo/index.ts',import.meta.url),'utf8')
 const js=ts.transpile(source.slice(source.indexOf('async function copyWebsiteImageToService'),source.indexOf('Deno.serve(')),{target:ts.ScriptTarget.ES2022})
 const photo='https://example.org/fence.jpg'
 const bytes=Buffer.alloc(30001,123)
 let downloads=0
 const copy=vm.runInNewContext(js+';copyWebsiteImageToService',{
  btoa,Deno:{env:{get:()=> 'config'}},
  downloadPublicWebsiteImage:async()=>{downloads++;return {bytes,contentType:'image/jpeg'}},
  fetch:async(url,options)=>{
   assert.equal(options.method,undefined)
   if(url.includes('/services?'))return {ok:true,json:async()=>[]}
   assert.match(url,/private_listing_drafts.*posting_until=gt.now/)
   assert.equal(options.headers.Authorization,'Bearer owner')
   return {ok:true,json:async()=>[{photos:[photo]}]}
  },
 })
 const id=crypto.randomUUID(),req={headers:new Headers({authorization:'Bearer owner'})}
 await assert.rejects(copy(id,'https://example.org/other.jpg','owner',req),/own service/)
 assert.equal(downloads,0)
 assert.equal(await copy(id,photo,'owner',req),'data:image/jpeg;base64,'+bytes.toString('base64'))
})
