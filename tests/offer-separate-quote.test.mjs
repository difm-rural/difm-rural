// "Quote provided separately": a fifth offer price basis for a written quote
// given outside the app. Shared helpers, website validation, every display
// surface, the MCP output, notices and the migration.
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {createRequire, stripTypeScriptTypes} from 'node:module'
import * as offers from '../shared/offers.ts'
import * as formatting from '../shared/formatting.js'
import {notificationBody} from '../shared/notificationBody.ts'
import {getJob} from '../shared/aiConnector.ts'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const require=createRequire(import.meta.url)

// ── shared/offers ──────────────────────────────────────────────────────────
test('the basis comes after Estimate, which is unchanged',()=>{
 assert.deepEqual(offers.OFFER_PRICING_TYPES.map(o=>o.id),['fixed','hourly','per_unit','quote','separate_quote'])
 assert.equal(offers.OFFER_PRICING_TYPES.find(o=>o.id==='quote').label,'Estimate')
 assert.equal(offers.OFFER_PRICING_TYPES.at(-1).label,'Quote provided separately')
 assert.deepEqual(offers.QUOTE_SENT_VIA_OPTIONS.map(o=>[o.id,o.label]),[['email','Email'],['in_person','In person'],['message','Message']])
 assert.equal(offers.SEPARATE_QUOTE_HELP,"Use this when you've given the requester a written quote or estimate outside the app. They can accept it here.")
 assert.equal(offers.SEPARATE_QUOTE_MESSAGE_PLACEHOLDER,'e.g. As discussed on site, quote emailed to you')
})
test('price shows the total if given, otherwise "See quote"; other bases are unchanged',()=>{
 assert.equal(offers.formatOfferAmount(null,'separate_quote'),'See quote')
 assert.equal(offers.formatOfferAmount(1200,'separate_quote'),'$1,200')
 assert.equal(offers.formatOfferAmount(1200,'fixed'),offers.formatOfferAmount(1200,'fixed'))
 assert.doesNotMatch(offers.formatOfferAmount(80,'hourly'),/quote/i)
 assert.equal(offers.offerQuoteLine({pricing_type:'separate_quote',quote_sent_via:'email'}),'Quote provided separately · Email')
 assert.equal(offers.offerQuoteLine({pricing_type:'separate_quote',quote_sent_via:'in_person'}),'Quote provided separately · In person')
 assert.equal(offers.offerQuoteLine({pricing_type:'fixed',quote_sent_via:null}),'')
})
test('separateQuoteInput: optional positive total; how it was sent is required',()=>{
 assert.deepEqual(offers.separateQuoteInput('','email'),{ok:true,amount:null,quote_sent_via:'email'})
 assert.deepEqual(offers.separateQuoteInput(' 1,200.50 ','message'),{ok:true,amount:1200.5,quote_sent_via:'message'})
 assert.equal(offers.separateQuoteInput('500',null).error,'Choose how the quote was sent.')
 assert.equal(offers.separateQuoteInput('500','fax').ok,false)
 for(const bad of ['0','-5','abc'])assert.equal(offers.separateQuoteInput(bad,'email').error,'Enter a quote total above $0, or leave it blank.',bad)
})

// ── Website: offer form validation ─────────────────────────────────────────
const offerSource=(await readFile(new URL('../provider-web/src/lib/offer-input.ts',import.meta.url),'utf8')).replace("'@shared/offers'",JSON.stringify(new URL('../shared/offers.ts',import.meta.url).href))
const {offerInput}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(offerSource)).toString('base64'))
const form=values=>{const f=new FormData();for(const [k,v] of Object.entries(values))for(const value of Array.isArray(v)?v:[v])f.append(k,value);return f}
test('website: a separate quote saves with or without a total, no price lines or materials',()=>{
 const none=offerInput(form({pricing_type:'separate_quote',quote_sent_via:'email',message:'As discussed on site',materials:'included'}),true)
 assert.equal(none.ok,true)
 assert.deepEqual({amount:none.value.amount,line_items:none.value.line_items,materials:none.value.materials,quote_sent_via:none.value.quote_sent_via,pricing_type:none.value.pricing_type,message:none.value.message},
  {amount:null,line_items:[],materials:null,quote_sent_via:'email',pricing_type:'separate_quote',message:'As discussed on site'})
 const total=offerInput(form({pricing_type:'separate_quote',quote_total:'1200',quote_sent_via:'in_person'}),true)
 assert.equal(total.value.amount,1200);assert.equal(total.value.quote_sent_via,'in_person')
 // Leftover price lines from switching basis are ignored.
 assert.deepEqual(offerInput(form({pricing_type:'separate_quote',quote_sent_via:'message',item_label:['Labour'],item_amount:['50']}),false).value.line_items,[])
})
test('website: sent-via is required and a total must be positive',()=>{
 assert.deepEqual(offerInput(form({pricing_type:'separate_quote',quote_total:'1200'}),false),{ok:false,error:'Choose how the quote was sent.'})
 assert.equal(offerInput(form({pricing_type:'separate_quote',quote_total:'0',quote_sent_via:'email'}),false).ok,false)
})
test('website: other bases still need price lines and carry no sent-via',()=>{
 const r=offerInput(form({pricing_type:'quote',item_label:['Estimate'],item_amount:['300']}),false)
 assert.equal(r.ok,true);assert.equal(r.value.amount,300);assert.equal(r.value.quote_sent_via,null)
 assert.equal(offerInput(form({pricing_type:'fixed'}),false).ok,false)
})
test('website form: the basis hides price lines, total and materials and shows the quote fields',()=>{
 const src=read('provider-web/src/app/jobs/[id]/offer-form.tsx')
 assert.match(src,/name="quote_total"/);assert.match(src,/name="quote_sent_via"/)
 assert.match(src,/QUOTE_SENT_VIA_OPTIONS/);assert.match(src,/SEPARATE_QUOTE_HELP/);assert.match(src,/SEPARATE_QUOTE_MESSAGE_PLACEHOLDER/)
 assert.match(src,/Quote total \(optional\)/);assert.match(src,/How was it sent\?/)
 // The price lines, add-line, total and materials blocks only render when not separate.
 assert.match(src,/!separate/)
})

// ── Display surfaces ───────────────────────────────────────────────────────
test('website job page and activity show "See quote"/the total plus the quote line',()=>{
 const page=read('provider-web/src/app/jobs/[id]/page.tsx'),activity=read('provider-web/src/app/activity/page.tsx')
 for(const src of [page,activity]){assert.match(src,/quote_sent_via/);assert.match(src,/offerQuoteLine\(/);assert.match(src,/formatOfferAmount\(/)}
})
function jobCardHarness(){
 const code=require('@babel/core').transformSync(read('src/components/JobCard.js'),{configFile:false,babelrc:false,plugins:['@babel/plugin-transform-react-jsx','@babel/plugin-transform-modules-commonjs']}).code
 const nodes=v=>!v||typeof v!=='object'?[]:Array.isArray(v)?v.flatMap(nodes):[v,...nodes(v.props?.children)]
 const text=n=>typeof n==='string'||typeof n==='number'?String(n):!n?'':Array.isArray(n)?n.map(text).join(''):text(n.props?.children)
 const mocks={react:{createElement:(type,props,...children)=>({type,props:{...props,children}})},'react-native':{StyleSheet:{create:v=>v},...Object.fromEntries(['Image','Text','TouchableOpacity','View'].map(v=>[v,v]))},'../../shared/formatting.js':formatting,'../theme/tokens':{cardMedia:{},colors:{},touchTarget:{}},'../lib/lifecycle':{jobBoardStatusLabel:s=>s},'../lib/location':{stripPlusCode:v=>v,coarseSuburb:v=>v},'../lib/categoryImages':{categoryImage:()=>null},'../lib/jobDiscovery':{postedAgo:()=>'today'},'./JobServiceCard':{categoryVisual:()=>({icon:'x',color:'x',bg:'x'})},'./Icon':{__esModule:true,default:'Icon'},'./JobPrimaryImage':{__esModule:true,default:'JobPrimaryImage'},'./ThumbImage':{__esModule:true,default:'ThumbImage'},'../../shared/referrals':{OPEN_TO_RECOMMENDATIONS_LABEL:'Open'},'../lib/offers':offers}
 const module={exports:{}}
 new Function('require','module','exports',code)(name=>{assert.ok(name in mocks,name);return mocks[name]},module,module.exports)
 return {nodes,text,render:module.exports.default}
}
test('private job draft uses the compact horizontal board card with its own photo and edit action',()=>{
 const {render,nodes,text}=jobCardHarness()
 const job={title:'Clean troughs',category:'Water & Drainage',location_area:'Waitoki',cover:'data:image/jpeg;base64,/9j/'}
 let opened=false
 const card=render({draft:true,job,onPress:()=>{opened=true}})
 assert.equal(card.props.style[0].flexDirection,'row')
 assert.equal(nodes(card.props.children[0]).find(n=>n.type==='Image').props.source.uri,job.cover)
 assert.match(text(card.props.children[1]),/Draft.*Clean troughs.*Waitoki.*Open to offers.*Tap to edit/)
 assert.doesNotMatch(text(card),/today|Location shared on accept/)
 card.props.onPress()
 assert.ok(opened)
})
test('board and offer draft cards check the published job cover before the legacy thumbnail',()=>{
 const {render,nodes}=jobCardHarness()
 for(const draft of [true,false]){
  const job={id:draft?'draft':'posted',jobId:'posted',title:'Driveway',photos:['legacy']}
  const image=nodes(render({draft,job})).find(n=>n.type==='JobPrimaryImage')
  assert.equal(image.props.jobId,'posted')
  assert.equal(image.props.children[0].props.uri,'legacy')
 }
 const privateJob=render({draft:true,job:{id:'draft',title:'Unpublished'}})
 assert.ok(!nodes(privateJob).some(n=>n.type==='JobPrimaryImage'))
})
test('app JobCard pill: "Offer sent · See quote" or the total',()=>{
 const {render,nodes,text}=jobCardHarness()
 const pill=props=>nodes(render({job:{id:'j',title:'Fence',status:'open',category:'Fencing',created_at:'2026-12-01T00:00:00Z'},offered:true,...props})).map(text).find(t=>t.startsWith('Offer sent'))
 assert.equal(pill({offerAmount:null,offerPricingType:'separate_quote'}),'Offer sent · See quote')
 assert.equal(pill({offerAmount:1200,offerPricingType:'separate_quote'}),'Offer sent · $1,200')
 assert.equal(pill({offerAmount:200,offerPricingType:'fixed'}),'Offer sent · '+offers.formatOfferAmount(200,'fixed'))
 assert.ok(read('src/screens/tabs/JobsTabScreen.js').includes('offerPricingType={myOfferByJobId.get(job.id)?.pricing_type ?? null}'))
})
test('app reads quote_sent_via wherever offers are loaded',()=>{
 assert.match(read('shared/selectColumns.ts'),/BID_COLUMNS[^\n]*quote_sent_via/)
 assert.match(read('src/screens/ManageTaskScreen.js'),/quote_sent_via/)
 assert.match(read('src/screens/JobDetailScreen.js'),/pricing_type, quote_sent_via, materials'\)\.single\(\)/)
})
test('notification list: new-offer notices for a separate quote read cleanly, with or without a total',()=>{
 assert.equal(notificationBody({type:'new_bid',body:'New offer on "Fix gate": quote provided separately by email.'}),"New offer for 'Fix gate' · quote provided separately by email.")
 assert.equal(notificationBody({type:'new_bid',body:'New offer on "Fix gate": $1200 NZD, quote provided separately in person.'}),`New offer for 'Fix gate' · ${formatting.formatMoney('1200')} · quote provided separately in person.`)
 assert.equal(notificationBody({type:'new_bid',body:'New offer of $200 NZD on "Fix gate"'}),`New ${formatting.formatMoney('200')} offer for 'Fix gate'.`)
})

// ── MCP get_job ────────────────────────────────────────────────────────────
const JOB='44444444-4444-4444-8444-444444444444',ME='11111111-1111-4111-8111-111111111111'
function fakeClient(rows){
 return {from(table){const ops=[];const b=new Proxy({},{get(_,prop){
  if(prop==='then'){const s=rows[table];const data=typeof s==='function'?s(ops):(s??[]);return resolve=>resolve({data,error:null})}
  if(prop==='maybeSingle')return ()=>{const s=rows[table];return Promise.resolve({data:Array.isArray(s)?s[0]??null:s??null,error:null})}
  return (...args)=>{ops.push([prop,...args]);return b}
 }});return b}}
}
test('MCP get_job: your offer shows the separate quote with and without a total',async()=>{
 const run=async bid=>(await getJob(fakeClient({
  jobs_public:[{id:JOB,requester_id:'someone',title:'Fix gate',status:'open',description:'',location_area:'Kumeū'}],
  bids:ops=>ops.some(o=>o[0]==='eq'&&o[1]==='provider_id')?[{id:'b',status:'pending',created_at:'2026-12-01T00:00:00Z',...bid}]:[],
  profiles_public:[],
 }),ME,{job_id:JOB})).job.your_offers[0]
 const none=await run({amount:null,pricing_type:'separate_quote',quote_sent_via:'email'})
 assert.deepEqual({amount_nzd:none.amount_nzd,price:none.price,quote:none.quote,price_basis:none.price_basis},{amount_nzd:null,price:'See quote',quote:'Quote provided separately · Email',price_basis:'separate_quote'})
 const total=await run({amount:1200,pricing_type:'separate_quote',quote_sent_via:'message'})
 assert.equal(total.amount_nzd,1200);assert.equal(total.price,undefined);assert.equal(total.quote,'Quote provided separately · Message')
 const fixed=await run({amount:200,pricing_type:'fixed',quote_sent_via:null})
 assert.deepEqual(fixed.amount_nzd,200);assert.equal(fixed.quote,undefined)
})
test('MCP edge function keeps explicit .ts imports only (Deno)',()=>{
 for(const [,spec] of read('shared/aiConnector.ts').matchAll(/from '([^']+)'/g))if(spec.startsWith('.'))assert.match(spec,/\.ts$/,spec)
})

// ── Migration (written, not applied) ──────────────────────────────────────
test('migration: sent-via column, nullable amount only for this basis, notices and the website edit RPC',()=>{
 const sql=read('supabase/migrations/20261211090000_offer_separate_quote.sql')
 assert.match(sql,/add column if not exists quote_sent_via text/)
 assert.match(sql,/alter column amount drop not null/)
 assert.match(sql,/then quote_sent_via in \('email', 'in_person', 'message'\) and \(amount is null or amount > 0\)\s+else amount is not null and quote_sent_via is null/)
 for(const fn of ['notify_bid_placed','notify_bid_status_change','notify_bid_edited','bid_terms_changed','update_pending_job_offer_details','offer_quote_phrase'])assert.match(sql,new RegExp(`create or replace function public\\.${fn}\\(`,'i'),fn)
 assert.match(sql,/n\.quote_sent_via is distinct from o\.quote_sent_via/)
 assert.match(sql,/'Say how the quote was sent\.'/)
 assert.match(sql,/perform public\.refuse_assistant_token\(\)/)
 assert.match(sql,/quote_sent_via=case when separate then via else null end/)
 // Notice wording parsed by notificationBody.
 assert.match(sql,/'New offer on "%s": %s\.'/)
})
