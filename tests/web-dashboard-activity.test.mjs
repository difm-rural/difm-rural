import * as homeCompact from '../shared/homeCompact.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import {rankOnTheGo} from '../shared/onTheGo.ts'
import {jobNextMove,bookingNextMove} from '../shared/nextMove.ts'
import {assistantPending,businessHome,homeUpcoming,homeWorkSummary,homeAttentionSummary} from '../shared/homeSummary.ts'
import * as homeModes from '../shared/homeMode.ts'

const require=createRequire(import.meta.url),ts=require('typescript')
const webRequire=createRequire(new URL('../provider-web/package.json',import.meta.url))
const jsx=webRequire('react/jsx-runtime'),{renderToStaticMarkup}=webRequire('react-dom/server')
const source=await readFile(new URL('../provider-web/src/app/page.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText

async function dashboard({mode='work',suggestions={owner:'viewer',property:0,business:0},business=null,tile=null,viewError=false,awardError=false,awardHidden=false,onlyPending=false,bookingRows=[],notificationEvents=[]}={}){
 const calls=[]
 const jobs=[
  {id:'awarded',title:'Awarded fence',status:'accepted',requester_id:'owner',created_at:'2026-11-01'},
  {id:'pending',title:'Pending fence',status:'open',requester_id:'owner',created_at:'2026-11-11'},
 ].slice(onlyPending?1:0)
 const offers=[
  {id:'winning',job_id:'awarded',status:'accepted',created_at:'2026-11-02',payment_method:'agreed'},
  {id:'waiting',job_id:'pending',status:'pending',created_at:'2026-11-12'},
 ].slice(onlyPending?1:0)
 const client={rpc:async name=>({data:name==='business_home'?business:name==='assistant_activity'?suggestions:null}),from(table){
  const call={table,filters:[]};calls.push(call)
  const query={
   select(cols,options){call.cols=cols;call.options=options;return query},
   eq(key,value){call.filters.push(['eq',key,value]);return query},
   in(key,value){call.filters.push(['in',key,Array.from(value)]);return query},
   or(){return query}, order(){return query}, limit(){return query}, is(){return query},
   then(resolve){
    let data=[],error=null
    if(table==='jobs_public'){
     if(viewError||call.cols.includes('accepted_at'))error={code:'42703'}
     else data=jobs
    }
    if(table==='bids'&&call.cols.startsWith('id,job_id'))data=offers
    if(table==='bids'&&call.cols.includes('job:jobs')){
     if(awardError)error={code:'fixture'}
     else data=[{job_id:'awarded',job:awardHidden?null:{accepted_at:'2026-11-16'}}]
    }
    if(table==='work_schedules')data=[{job_id:'awarded',arrival_start_at:'2099-11-30T21:00:00Z'}]
    if(table==='bookings')data=bookingRows
    return Promise.resolve({data,error,count:table==='notifications'?notificationEvents.filter(n=>!n.read&&call.filters.every(([op,key,value])=>op!=='eq'||key!=='type'||n.type===value)).length:0}).then(resolve)
   },
  }
  return query
 }}
 const exports={}
 const imports={
  'react/jsx-runtime':jsx,
  '@shared/formatting':{formatDate:()=>''},
  '@shared/notificationBody':{},'@shared/marketSide':{},
  '@shared/nextMove':{jobNextMove,bookingNextMove},'@shared/onTheGo':{rankOnTheGo},
  '@shared/maintenance':{homeMaintenance:async()=>tile},
  '@shared/propertyNetwork':{loadPropertyNetwork:async()=>null,propertyNetworkHomeLines:()=>[],propertyNetworkHelpCount:()=>0,propertyNetworkPeopleCount:()=>0},'@shared/homeCompact':homeCompact,'@shared/propertyNetworkJobs':{loadPropertyJobs:async()=>null,propertyPostParams:()=>({}),propertyPostPath:()=>'/jobs/new'},
  './property-network/area-icon':{PropertyAreaIcon:()=>null},
  '@shared/homeSummary':{assistantPending,businessHome,homeUpcoming,homeWorkSummary,homeAttentionSummary},'@shared/recommendationCounts':{uninvitedRecommendationCounts:async()=>new Map()},'@shared/homeMode':homeModes,
  '@/components/home-modes':{HomeModes:panels=>panels[mode]},
  // Your patch this week: streamed in a Suspense boundary; stubbed (it reads its own RPC).
  'react':{Suspense:'Suspense'},'@/components/patch-summary':{PatchSummary:'PatchSummary',PatchSummarySkeleton:'PatchSummarySkeleton'},
  '@/components/filled-nearby':{FilledNearby:'FilledNearby'},
  '@/components/seasonal-reminders':{SeasonalReminders:()=>null},
  '@/lib/seasonal-reminders':{loadSeasonalReminders:()=>[]},
  '@/components/navigation-link':{default:'a'},
  'lucide-react':new Proxy({}, {get:()=>()=>null}),
  '@/lib/auth':{requireProvider:async()=>({supabase:client,user:{id:'viewer'},profile:{full_name:'Fixture',region:'Test'}})},
  '@/components/unread-messages':{UnreadMessages:({fallback})=>fallback,UnreadBadge:()=>null},
  '@/components/app-shell':{AppShell:({children})=>children},
  '@/components/job-drafts':{JobDrafts:()=>null},
  '@/components/offer-drafts':{OfferDrafts:()=>null},
  '@/components/listing-drafts':{ListingDrafts:()=>null},
  '@/components/live-refresh':{LiveRefresh:()=>null},
  '@/components/dismiss-review':{DismissReview:()=>null},
  '@/lib/work':{ACTIVE_JOBS:['open','accepted'],ACTIVE_BOOKINGS:['pending']},
  '@shared/reviewPrompts':{loadReviewPrompts:async()=>[]},
 }
 vm.runInNewContext(code,{exports,require(name){assert.ok(name in imports,name);return imports[name]}})
 return {html:renderToStaticMarkup(await exports.default()),calls}
}

test('dashboard ranks awards using a participant-filtered timestamp and keeps job details on the public view',async()=>{
 const {html,calls}=await dashboard()
 assert.doesNotMatch(html,/Some activity could not be loaded/)
 assert.match(html,/Awarded fence.*Pending fence/)
 const view=calls.find(call=>call.table==='jobs_public')
 assert.equal(view.cols,'id,title,status,requester_id,created_at,scheduled_date,date_from')
 // The work-stage count row was removed; On the go lists the work instead.
 assert.doesNotMatch(html,/Upcoming confirmed|Active work/)
 const award=calls.find(call=>call.table==='bids'&&call.cols.includes('job:jobs'))
 assert.equal(award.cols,'job_id,job:jobs(accepted_at)')
 assert.deepEqual(award.filters,[['eq','provider_id','viewer'],['eq','status','accepted'],['in','job_id',['awarded']]])
})

test('pending offers never read the base job timestamp',async()=>{
 const {html,calls}=await dashboard({onlyPending:true})
 assert.match(html,/Pending fence/)
 assert.doesNotMatch(html,/Some activity could not be loaded/)
 assert.ok(!calls.some(call=>call.table==='bids'&&call.cols.includes('job:jobs')))
 assert.ok(!calls.some(call=>call.table==='work_schedules'))
})

test('dashboard keeps available activity and signals an actual lookup error',async()=>{
 const award=await dashboard({awardError:true})
 assert.match(award.html,/Some activity could not be loaded/)
 assert.match(award.html,/Pending fence.*Awarded fence/)
 const view=await dashboard({viewError:true})
 assert.match(view.html,/Some activity could not be loaded/)
 assert.ok(!view.calls.some(call=>call.table==='bids'&&call.cols.includes('job:jobs')))
 const hidden=await dashboard({awardHidden:true})
 assert.doesNotMatch(hidden.html,/Some activity could not be loaded/)
 assert.match(hidden.html,/Pending fence.*Awarded fence/)
})

test('Work Home keeps two action cards and opens listing management rather than creation',async()=>{
 const {html}=await dashboard();const actions=html.match(/<div class="home-actions">([\s\S]*?)<\/div>/)?.[1]
 assert.match(html,/href="\/my-business"[\s\S]*Manage my business/)
 assert.ok(actions);assert.equal((actions.match(/<a /g)||[]).length,2)
 assert.match(actions,/href="\/jobs"[^>]*>[\s\S]*Find local jobs/)
 assert.match(actions,/href="\/listings"[^>]*>[\s\S]*Manage my offerings[\s\S]*Advertise grazing, services and more/)
 assert.doesNotMatch(actions,/\/listings\/new/)
})

test('Work Home distinguishes first listings, paused offerings and configured businesses',async()=>{
 const casual=await dashboard({business:{listings:0,live:0}})
 assert.match(casual.html,/href="\/listings\/new"[^>]*>[\s\S]*Add an offering/)
 assert.match(casual.html,/Advertise grazing, house sitting/)
 assert.match(casual.html,/Optional tools for regular providers/)
 const regular=await dashboard({business:{name:'Farm Care',listings:1,live:0,today:2,due:1,outstanding:2,invoice_amount:250.55}})
 assert.match(regular.html,/Manage my offerings[\s\S]*0 live/)
 assert.match(regular.html,/Farm Care[\s\S]*2 jobs today · 1 follow-up due · 2 invoices outstanding/)
 assert.doesNotMatch(regular.html,/250.55|Optional tools|caught up|No jobs or bookings need a reply/)
 const property=await dashboard({mode:'property',business:{listings:1,live:1,name:'Farm Care'}})
 assert.doesNotMatch(property.html,/Farm Care|Manage my business/)
})

const grazingBooking=status=>({id:'grazing-request',status,provider_id:'viewer',requester_id:'customer',created_at:'2026-11-01',
 service:{title:'Winter grazing for a small herd with flexible dates and access requirements',kind:'grazing',pricing_type:'fixed'}})
const historicalNotice={id:'old-request',type:'new_booking',read:false,body:'Confirm the withdrawn grazing request',metadata:{booking_id:'grazing-request'}}
test('pending grazing request shows the current response action, full title and accurate attention count',async()=>{
 const {html}=await dashboard({bookingRows:[grazingBooking('pending')],notificationEvents:[historicalNotice]})
 assert.match(html,/1 item needs your attention/)
 assert.match(html,/Needs attention \(1\)/)
 assert.match(html,/Confirm or decline the booking/)
 assert.match(html,/href="\/bookings\/grazing-request"/)
 assert.match(html,/Winter grazing for a small herd with flexible dates and access requirements/)
 assert.doesNotMatch(html,/Confirm the withdrawn grazing request/)
 assert.doesNotMatch(html,/All notifications/)
 assert.doesNotMatch(html,/caught up/)
})
for(const status of ['withdrawn','cancelled','declined','completed','confirmed'])test(`${status} grazing booking never revives an unread acceptance event`,async()=>{
 const events=Array.from({length:27},(_,id)=>({...historicalNotice,id}))
 const {html,calls}=await dashboard({bookingRows:[grazingBooking(status)],notificationEvents:events})
 assert.doesNotMatch(html,/Needs attention|Confirm or decline the booking|Confirm the withdrawn grazing request/)
 // Nothing to act on, but the 27 unread updates are named rather than called "caught up".
 assert.match(html,/No jobs or bookings need a reply\. 27 unread updates in Notifications\./)
 assert.doesNotMatch(html,/caught up/)
 assert.match(html,/27 unread updates in Notifications/);assert.doesNotMatch(html,/All notifications/)
 const query=calls.find(call=>call.table==='notifications')
 assert.equal(query.cols,'id');assert.equal(query.options.count,'exact');assert.equal(query.options.head,true)
 assert.ok(query.filters.some(([op,key,value])=>op==='eq'&&key==='user_id'&&value==='viewer'))
})

test('property Home links setup directly and keeps the named property summary on the regular action',async()=>{
 const setup=await dashboard({mode:'property',tile:{title:'Set up my property',text:'Get started',setup:true}})
 assert.ok(setup.html.includes('/my-property?setup=1'))
 const home=await dashboard({mode:'property',tile:{title:'Manage my property',text:'Camden · 1 suggestion to review',setup:false}})
 assert.ok(home.html.includes('href="/my-property"'))
 assert.match(home.html,/Manage my property[\s\S]*Camden · 1 suggestion to review/)
})

test('Home routes pending AI work to the matching inbox for the current role and account',async()=>{
 const suggestions={owner:'viewer',property:1,business:3}
 const {html}=await dashboard({suggestions})
 assert.match(html,/my-business\?inbox=1.*3 AI suggestions to review/)
 assert.doesNotMatch(html,/Property Inbox/)
 const property=await dashboard({suggestions,mode:'property'})
 assert.match(property.html,/my-property\?inbox=1.*1 AI suggestion to review/)
 assert.doesNotMatch(property.html,/Business Inbox/)
 assert.doesNotMatch((await dashboard({suggestions:{...suggestions,owner:'other'}})).html,/AI suggestions/)
})

test('web home keeps failed suggestion checks distinct from an empty inbox',async()=>{
 const {html}=await dashboard({suggestions:null})
 assert.match(html,/Some activity could not be loaded/)
 assert.doesNotMatch(html,/caught up|AI suggestion|No jobs or bookings need a reply/)
})
