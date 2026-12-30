import * as jobReviewStatus from '../shared/jobReviewStatus.ts'
import * as repeatWork from '../shared/repeatWork.ts'
import * as displayLocation from '../shared/displayLocation.ts'
import * as bookingPayment from '../shared/bookingPayment.ts'
import * as profileName from '../shared/profileName.ts'
import * as homeCompact from '../shared/homeCompact.ts'
import {questionNextMove} from '../shared/providerQuestions.ts'
import * as lifecycleUx from '../shared/bookingLifecycleUx.ts'
import * as bookingDuration from '../shared/bookingDuration.ts'
import * as bookingCompletion from '../shared/bookingCompletion.ts'
import * as agreedPrice from '../shared/agreedPrice.ts'
import * as paymentAcknowledgement from '../shared/paymentAcknowledgement.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {bookingNextMove} from '../shared/nextMove.ts'
import {homeAttentionSummary} from '../shared/homeSummary.ts'
import * as summary from '../shared/homeSummary.ts'
import * as modes from '../shared/homeMode.ts'
import {rankOnTheGo} from '../shared/onTheGo.ts'
import {bookingLocationHelp,bookingLocationPolicy,bookingPublicArea,bookingLocationFields} from '../shared/bookingLocation.ts'
import * as location from '../shared/bookingLocation.ts'
import * as lifecycle from '../src/lib/lifecycle.js'
import * as estimate from '../shared/listingEstimate.ts'
import * as pricing from '../shared/listingPricing.ts'
import * as formatting from '../shared/formatting.js'
import * as help from '../shared/findLocalHelp.ts'
import * as detail from '../provider-web/src/lib/booking-detail.ts'
const require=createRequire(import.meta.url)
const source=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)]
const texts=tree=>nodes(tree).filter(n=>n.type==='Text').flatMap(n=>[n.props.children].flat()).join(' ')
const booking=status=>({id:'request',status,provider_id:'viewer',requester_id:'customer',service:{title:'Long grazing request description that must remain fully readable on narrow screens',kind:'grazing',pricing_type:'fixed'}})
const move=(status,role='provider')=>{
 const item=booking(status),nextMove=bookingNextMove(item,role)
 return nextMove?{id:'next-booking',entityId:item.id,entityType:'booking',viewerRole:role,title:item.service.title,item,nextMove,needsAction:nextMove.needsAction}:null
}
test('attention reuses lifecycle decisions for pending, accepted and terminal bookings',()=>{
 assert.equal(homeAttentionSummary([move('pending')]).count,1)
 assert.equal(homeAttentionSummary([move('pending','requester')]).count,0)
 for(const status of ['withdrawn','cancelled','declined','completed','confirmed','in_progress']){
  const item=move(status)
  assert.equal(homeAttentionSummary(item?[item]:[]).count,0,status)
 }
 assert.equal(homeAttentionSummary([move('quote_sent','requester')]).count,1)
 assert.equal(homeAttentionSummary([move('quote_sent')]).count,0)
 assert.equal(homeAttentionSummary([move('cancellation_requested')]).count,1)
})
test('attention counts are unbounded, include invitation actions, and never claim caught up on lookup failure',()=>{
 assert.equal(homeAttentionSummary(Array.from({length:8},()=>move('pending')),2).count,10)
 assert.equal(homeAttentionSummary([]).text,"No jobs or bookings need a reply.")
 assert.equal(homeAttentionSummary([],1).text,'1 item needs your attention.')
 for(const value of [homeAttentionSummary(null),homeAttentionSummary([],null)]){
  assert.equal(value.count,null);assert.doesNotMatch(value.text,/caught up/)
 }
})
test('grazing location copy follows the viewer role; other listing policies are unchanged',()=>{
 assert.equal(bookingLocationHelp('grazing','requester'),'The provider will confirm the exact grazing location and access arrangements.')
 assert.equal(bookingLocationHelp('grazing','provider'),'Confirm the exact grazing location and access arrangements with the requester.')
 for(const kind of ['service','hire','for_sale','lease'])assert.equal(bookingLocationHelp(kind,'provider'),bookingLocationPolicy(kind).help)
 assert.equal(bookingPublicArea('123 Private Road, Cambridge 3434, New Zealand'),'Cambridge')
 assert.deepEqual(bookingLocationFields('grazing',{location:'Private',latitude:-41,longitude:174,note:'Gate code'}),{location_name:null,latitude:null,longitude:null,location_note:null})
})

// Exercise the real native Home loading and badge callbacks, with only network,
// native UI and React hooks replaced. No notification is read or deleted.
async function home(initialMoves,{unreadCount=27,invites=[],mode='work',customers=0,property=null,campaigns=[],suggestions={owner:'viewer',property:0,business:0}}={}){
 const slots=[],effects=[],navigation=[],inboxCalls=[];let index=0,tree,currentMoves=initialMoves,badge,loadNext
 const jsx=(type,props)=>({type,props})
 const react={useState(v){const at=index++;if(!(at in slots))slots[at]=typeof v==='function'?v():v;return [slots[at],v=>{slots[at]=typeof v==='function'?v(slots[at]):v}]},useRef(v){const at=index++;slots[at]??={current:v};return slots[at]},useCallback:f=>f,useEffect(){}}
 react.default=react
 const exports={},mods={
  react:{...react,__esModule:true},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
  'react-native':{StyleSheet:{create:v=>v},...Object.fromEntries(['View','Text','TouchableOpacity','ScrollView','RefreshControl'].map(n=>[n,n]))},
  '@react-navigation/native':{useFocusEffect:f=>{if(!tree)effects.push(f)}},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},
  '@react-native-async-storage/async-storage':{__esModule:true,default:{getItem:async()=> mode,setItem:async()=>{}}},
  '../../../shared/homeMode':modes,'../../../shared/homeSummary':summary,'../../../shared/onTheGo':{rankOnTheGo},
  '../../../shared/maintenance':{homeMaintenance:async()=>property},
  '../../../shared/propertyNetwork':{loadPropertyNetwork:async()=>null,propertyNetworkHomeLines:()=>[],propertyNetworkHelpCount:()=>0,propertyNetworkPeopleCount:()=>0},'../../../shared/homeCompact':homeCompact,'../../../shared/propertyNetworkJobs':{loadPropertyJobs:async()=>null,propertyPostParams:()=>({}),propertyPostPath:()=>'/jobs/new'},
  '../../lib/supabase':{supabase:{rpc:async name=>({data:name==='assistant_activity'?suggestions:null}),auth:{getUser:async()=>({data:{user:{id:'viewer'}}})},from:()=>({select:()=>({eq:()=>({neq:async()=>({count:customers})})})})}},
  '../../lib/notifications':{fetchNotificationInbox:async options=>{inboxCalls.push(options);return {items:[],unreadCount}}},
  '../../lib/invites':{fetchInvitedJobsForProvider:async()=>invites},
  '../../lib/seasonalReminders':{fetchSeasonalReminders:async()=>campaigns,recordSeasonalEvent(){}},
  '../../../shared/reviewPrompts':{dismissReviewPrompt:async()=>{}},
  '../../lib/nextMove':{fetchActiveNextMoves:async()=>{if(loadNext){const next=loadNext;loadNext=null;return next()}return currentMoves}},
  '../../lib/restartFlag':{takeRestartingFlag:async()=>false},
  '../../lib/badgeEvents':{onBadgeRefresh:f=>{badge=f;return ()=>{}}},'../../theme/tokens':{colors:{},spacing:{sm:8,xl:20}},
  '../../context/ModeContext':{useMode:()=>({mode,setMode:value=>{mode=value}})},
  '../../theme/modeTheme':{MODE_ICONS:{property:'home',work:'build'},modeTheme:()=>({}),useModeTheme:()=>({})},
 }
 const code=require('@babel/core').transformSync(source('src/screens/tabs/HomeTabScreen.js'),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
 new Function('exports','require',code)(exports,name=>{
  if(name in mods)return mods[name]
  if(name.endsWith('/useAreaSummary'))return {__esModule:true,default:()=>({})}
  if(name.endsWith('/shared/patchSummary'))return {patchKind:()=>null,PATCH_FILTER_LABELS:{},PATCH_KINDS:[]}
  if(name.endsWith('/UnreadMessages'))return {useUnreadThreads:()=>null,UnreadMessages:'UnreadMessages'}
  if(name.endsWith('/useNearbyBrowsing'))return {__esModule:true,default:()=>({point:null,radius:null})}
  if(name.includes('/components/'))return {__esModule:true,default:name.split('/').at(-1)}
  throw Error('Missing '+name)
 })
 const nav={navigate:(...v)=>navigation.push(v),getParent:()=>({navigate:(...v)=>navigation.push(v)})}
 const render=()=>{index=0;tree=exports.default({navigation:nav});return tree}
 const settle=async()=>{for(let i=0;i<10;i++)await new Promise(r=>setImmediate(r));render()}
 render();effects.forEach(f=>f());await settle()
 return {render,settle,navigation,inboxCalls,text:()=>texts(render()),nodes:()=>nodes(render()),refresh:()=>badge(),setMoves:v=>{currentMoves=v},deferNext:fn=>{loadNext=fn}}
}
test('native Home ignores unread history after withdrawal and keeps its unread count independently',async()=>{
 const screen=await home([move('pending')])
 assert.match(screen.text(),/1 item needs your attention/)
 // Needs attention is a NavRow: the action is the subtitle (always fully visible).
 const row=screen.nodes().find(n=>n.type==='NavRow'&&n.props.title===booking('pending').service.title)
 assert.ok(row);assert.equal(row.props.subtitle,'Confirm or decline the booking');assert.equal(row.props.icon,'calendar-outline')
 assert.equal(row.props.accessibilityLabel,booking('pending').service.title+'. Confirm or decline the booking')
 row.props.onPress();assert.equal(screen.navigation.at(-1)[0],'ServiceBookingDetail')
 screen.setMoves([]);screen.refresh();await screen.settle()
 assert.match(screen.text(),/No jobs or bookings need a reply. 27 unread updates in Notifications./)
 assert.match(screen.text(),/27 unread updates in Notifications/);assert.doesNotMatch(screen.text(),/All notifications/)
 assert.ok(!screen.nodes().some(n=>n.type==='NavRow'&&n.props.title===booking('pending').service.title))
 assert.doesNotMatch(screen.text(),/Needs attention/)
 assert.ok(screen.inboxCalls.every(options=>options.limit===0))
})
test('a slower old native Home response cannot resurrect a withdrawn request',async()=>{
 const screen=await home([move('pending')]);let resolveOld
 screen.deferNext(()=>new Promise(resolve=>{resolveOld=resolve}));screen.refresh();await screen.settle()
 screen.setMoves([]);screen.refresh();await screen.settle()
 resolveOld([move('pending')]);await screen.settle()
 assert.match(screen.text(),/No jobs or bookings need a reply. 27 unread updates in Notifications./);assert.doesNotMatch(screen.text(),/Needs attention/)
 assert.ok(!screen.nodes().some(n=>n.type==='NavRow'&&n.props.title!=='Manage my business'))
})
test('native Home shows a safe summary when lifecycle retrieval fails',async()=>{
 const screen=await home(null)
 assert.doesNotMatch(screen.text(),/caught up/);assert.match(screen.text(),/summary unavailable/)
})

function nativeDetail(role,privateLocation=false,status='pending',overrides={}){
 const jsx=(type,props)=>({type,props}),exports={}
 const react={useState:v=>[typeof v==='function'?v():v,()=>{}],useEffect(){},useCallback:f=>f,useRef:v=>({current:v})};react.default=react
 const imports={'../../shared/repeatWork':repeatWork,'@react-navigation/native':{useFocusEffect(){}},'../../shared/maintenance':{workSeed:()=>({})},'../../shared/bookingLifecycleUx':lifecycleUx,'../../shared/bookingDuration':bookingDuration,'../../shared/bookingCompletion':bookingCompletion,'../../shared/agreedPrice':agreedPrice,'../../shared/paymentAcknowledgement':paymentAcknowledgement,react:{...react,__esModule:true},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
  'react-native':{Platform:{OS:'android'},StyleSheet:{create:v=>v},...Object.fromEntries(['View','Text','TouchableOpacity','ScrollView','KeyboardAvoidingView','TextInput'].map(n=>[n,n]))},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'../lib/lifecycle':lifecycle,
  '../lib/listingEstimate':estimate,'../lib/nextMove':{bookingNextMove},'../../shared/bookingLocation':location,'../../shared/displayLocation':displayLocation,'../../shared/bookingPayment':bookingPayment,'../../shared/profileName':profileName,
  '../../shared/formatting.js':formatting,'../../shared/formatting':formatting,'../../shared/findLocalHelp':help,'../theme/tokens':{colors:{}},
 }
 const code=require('@babel/core').transformSync(source('src/screens/ServiceBookingDetailScreen.js'),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
 new Function('exports','require',code)(exports,name=>{
  if(name==='../../shared/jobReviewStatus')return jobReviewStatus
  if(name in imports)return imports[name]
  if(name.endsWith('/useAreaSummary'))return {__esModule:true,default:()=>({})}
  if(name.endsWith('/shared/patchSummary'))return {patchKind:()=>null,PATCH_FILTER_LABELS:{},PATCH_KINDS:[]}
  if(name.endsWith('/UnreadMessages'))return {useUnreadThreads:()=>null,UnreadMessages:'UnreadMessages'}
  if(name.endsWith('/useNearbyBrowsing'))return {__esModule:true,default:()=>({point:null,radius:null})}
  if(name.includes('/components/'))return {__esModule:true,default:name.split('/').at(-1)}
  if(name.includes('/lib/'))return {}
  throw Error('Missing '+name)
 })
 const service={...booking('pending').service,pricing_type:'per_unit',rate:50,unit_label:'head/week',location_name:'123 Private Road, Cambridge 3434, New Zealand'}
 const record={...booking(status),quantity:2,total_amount:100,expected_duration:4,expected_duration_unit:'week',pricing_snapshot:bookingDuration.mobilePricingSnapshot(service,null,2),location_name:privateLocation?'Authorized booking address':null,service,...overrides}
 const tree=exports.default({route:{params:{booking:record,viewerRole:role}},navigation:{}})
 const expand=n=>!n||typeof n!=='object'?n:Array.isArray(n)?n.map(expand):typeof n.type==='function'&&n.type.name==='DetailRow'?expand(n.type(n.props)):{...n,props:{...n.props,children:expand(n.props?.children)}}
 return nodes(expand(tree))
}
for(const role of ['requester','provider'])test(`native grazing details show ${role} wording, public area first and only supplied private data`,()=>{
 const all=nativeDetail(role),copy=all.filter(n=>n.type==='Text').map(n=>n.props.children).flat().join(' ')
 assert.ok(copy.includes(bookingLocationHelp('grazing',role)))
 assert.match(copy,/4 weeks/);assert.match(copy,/\$400/)
 const confirmed=nativeDetail(role,false,'confirmed').filter(n=>n.type==='Text').map(n=>n.props.children).flat().join(' ');assert.match(confirmed,/4 weeks/);assert.match(confirmed,/\$400/)
 assert.match(copy,/Cambridge/);assert.doesNotMatch(copy,/123 Private Road|Authorized booking address/)
 const authorized=nativeDetail(role,true).filter(n=>n.type==='Text').map(n=>n.props.children).flat().join(' ')
 assert.ok(authorized.indexOf('Cambridge')<authorized.indexOf('Authorized booking address'))
})
for(const role of ['requester','provider'])test(`web grazing details use ${role} wording and keep authorized private data secondary`,()=>{
 const webRequire=createRequire(new URL('../provider-web/package.json',import.meta.url)),jsx=webRequire('react/jsx-runtime'),{renderToStaticMarkup}=webRequire('react-dom/server'),ts=require('typescript')
 const imports={'@shared/agreedPrice':agreedPrice,'@shared/bookingPayment':bookingPayment,'@shared/bookingLifecycleUx':lifecycleUx,'@shared/nextMove':{bookingNextMove},'@/lib/work':{statusLabel:lifecycle.bookingStatusLabel},'@shared/bookingDuration':bookingDuration,'react/jsx-runtime':jsx,'@shared/bookingLocation':location,'@shared/formatting':formatting,'@shared/listingPricing':pricing,
  '@shared/displayLocation':displayLocation,'@/lib/booking-detail':detail,'@/components/navigation-link':{default:'a'},'@/components/action-form':{ActionForm:({children})=>jsx.jsx('div',{children})},'@/components/location-map-lazy':{LocationMap:()=>null},'./quote-form':{QuoteForm:()=>null},'../work-actions':{respondBooking(){throw Error('No writes')}}}
 const code=ts.transpileModule(source('provider-web/src/app/activity/booking-details.tsx'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText,exports={}
 new Function('exports','require',code)(exports,name=>{assert.ok(name in imports,name);return imports[name]})
 const service={...booking('pending').service,pricing_type:'per_unit',rate:50,unit_label:'head/week',location_name:'123 Private Road, Cambridge 3434, New Zealand'}
 const record={...booking('confirmed'),service_id:'listing',quantity:2,total_amount:100,expected_duration:4,expected_duration_unit:'week',pricing_snapshot:bookingDuration.mobilePricingSnapshot(service,null,2),location_name:null,service}
 const render=b=>renderToStaticMarkup(jsx.jsx(exports.BookingDetails,{booking:b,userId:role==='provider'?'viewer':'customer'}))
 const html=render(record)
 assert.match(html,/Expected duration: 4 weeks/);assert.match(html,/Estimated total: \$400/)
 assert.doesNotMatch(html,/<p>Estimate: /);assert.equal((html.match(/Estimated weekly cost/g)||[]).length,1)
 assert.ok(html.includes('<p class="muted booking-pricing-explanation">'+lifecycleUx.BOOKING_PRICING_EXPLANATION+'</p>'))
 assert.match(html,/Estimated total: \$400<\/strong><\/p><p class="muted booking-pricing-explanation">/)
 for(const pricing_snapshot of [record.pricing_snapshot,null]){
  const legacy=render({...record,expected_duration:null,expected_duration_unit:null,pricing_snapshot,service:{...service,rate:999}})
  assert.match(legacy,/Estimated weekly cost: \$100/);assert.match(legacy,/Estimated total: To be agreed/)
  assert.doesNotMatch(legacy,/<p>Estimate: |Estimated weekly cost: \$1,998/)
 }
 assert.match(render({...record,service:{...service,kind:'service'}}),/<p>Estimate: \$/)

 assert.ok(html.includes(bookingLocationHelp('grazing',role,'confirmed',service.location_name,false)))
 assert.match(html,/<strong>Cambridge<\/strong>/);assert.doesNotMatch(html,/123 Private Road|Private booking location:/)
 const authorized=render({...record,location_name:'Authorized booking address'})
 assert.match(authorized,/<p class="muted">Private booking location: Authorized booking address<\/p>/)
 assert.ok(authorized.indexOf('Cambridge')<authorized.indexOf('Authorized booking address'))
})

for(const role of ['requester','provider'])for(const legacy of [false,true])test(`native ${role} grazing pricing removes duplicate base row with ${legacy?'no duration':'duration and total'}`,()=>{
 const all=nativeDetail(role,false,'confirmed',legacy?{expected_duration:null,expected_duration_unit:null}:{}),texts=all.filter(n=>n.type==='Text')
 const copy=texts.flatMap(n=>n.props.children).join(' ')
 assert.doesNotMatch(copy,/Base estimate/);assert.equal(texts.filter(n=>n.props.children==='Estimated weekly cost').length,1)
 assert.match(copy,/\$100/);assert.match(copy,legacy?/To be agreed/:/\$400/)
 const at=texts.findIndex(n=>n.props.children===lifecycleUx.BOOKING_PRICING_EXPLANATION);assert.ok(at>=0)
 assert.equal(texts[at-2].props.children,'Estimated total')
 assert.equal(texts[at].props.style.textAlign,'left');assert.equal(texts[at].props.style.fontWeight,'400');assert.equal(texts[at].props.style.fontSize,12)
})
for(const role of ['requester','provider'])test(`native legacy ${role} keeps the saved one-week amount without reconstructing a live rate`,()=>{
 const all=nativeDetail(role,false,'confirmed',{expected_duration:null,expected_duration_unit:null,pricing_snapshot:null,service:{kind:'grazing',pricing_type:'per_unit',rate:999,unit_label:'head/week'}})
 const copy=all.filter(n=>n.type==='Text').flatMap(n=>n.props.children).join(' ')
 assert.match(copy,/Estimated weekly cost/);assert.match(copy,/\$100/);assert.doesNotMatch(copy,/Base estimate|\$1,998|\$999/)
})
// Labelled "Estimate" since the agreed price (it becomes "Original estimate" once one is set).
test('non-grazing mobile booking retains its base estimate',()=>{
 const all=nativeDetail('provider',false,'confirmed',{expected_duration:null,expected_duration_unit:null,pricing_snapshot:null,service:{kind:'service',pricing_type:'fixed',rate:100}})
 assert.ok(all.some(n=>n.type==='Text'&&n.props.children==='Estimate'))
})

test('web pricing explanation uses a small normal-weight left-aligned style',()=>{
 assert.match(source('provider-web/src/app/globals.css'),/\.work-detail \.booking-pricing-explanation\s*\{[^}]*font-size: 13px;[^}]*font-weight: 400;[^}]*text-align: left;/)
})

// My Property "On the go": one NavRow per item, like the My Property row.
const goJob={id:'go-job',entityId:'j1',entityType:'job',viewerRole:'requester',title:'Fix my letter box',item:{id:'j1',status:'accepted'},
 nextMove:{label:'Job confirmed',badge:'Booked',tone:'scheduled',needsAction:false},arrivalAt:'2026-12-07T21:00:00Z',needsAction:false}
const goBooking={id:'go-booking',entityId:'b1',entityType:'booking',viewerRole:'requester',title:'Water delivery 10,000 L',item:{id:'b1',status:'confirmed',scheduled_date:'2026-12-09'},
 nextMove:{label:'Booking confirmed',badge:'Booked',tone:'scheduled',needsAction:false},needsAction:false}
const goRows=screen=>screen.nodes().filter(n=>n.type==='NavRow'&&n.props.title!=='Manage my business'&&n.props.icon!=='home-outline')
test('Property home links to the private calendar',async()=>{
 const screen=await home([],{mode:'property'})
 const row=screen.nodes().find(n=>n.type==='NavRow'&&n.props.title==='Manage my property')
 assert.equal(row.props.subtitle,'Property summary unavailable. Open My Property to check.')
 row.props.onPress();assert.equal(screen.navigation.at(-1)[0],'MyProperty')
})
test('My Property On the go: one item is a tappable NavRow with icon, title and status',async()=>{
 const screen=await home([goJob],{mode:'property'})
 const rows=goRows(screen)
 assert.equal(rows.length,1)
 assert.equal(rows[0].props.icon,'hammer-outline');assert.equal(rows[0].props.title,'Fix my letter box');assert.equal(rows[0].props.subtitle,'Booked · Tue 8 Dec')
 assert.match(screen.text(),/On the go/)
 rows[0].props.onPress();assert.equal(screen.navigation.at(-1)[0],'ManageTask')
 assert.ok(!screen.nodes().some(n=>n.type==='NavRow'&&n.props.icon==='people-outline'))
})
test('My Property On the go: two items stack as rows; bookings get the calendar icon',async()=>{
 const screen=await home([goJob,goBooking],{mode:'property'})
 const rows=goRows(screen)
 assert.equal(rows.length,2)
 const byTitle=Object.fromEntries(rows.map(r=>[r.props.title,r.props]))
 assert.equal(byTitle['Water delivery 10,000 L'].icon,'calendar-outline');assert.equal(byTitle['Water delivery 10,000 L'].subtitle,'Booked · Wed 9 Dec')
 assert.equal(byTitle['Fix my letter box'].icon,'hammer-outline')
 const list=screen.nodes().find(n=>n.type==='View'&&[n.props.children].flat(2).filter(c=>c?.type==='NavRow').length===2)
 assert.ok(list,'rows share one stacked list')
})
test('goStatus: the status without the title',()=>{
 assert.equal(homeCompact.goStatus({label:'Waiting for offers',badge:'Open'}),'Waiting for offers')
 assert.equal(homeCompact.goStatus({label:'x',badge:'Waiting on Pat'}),'Waiting on Pat')
 assert.equal(homeCompact.goStatus({label:'x',badge:'Booked',tone:'scheduled'},'2026-12-07'),'Booked · Mon 7 Dec')
})

// My Property "Needs attention": NavRows like On the go; title = job/listing,
// subtitle = the action needed, icon by type. No inline "Not reviewing".
const needJob=(id,title,detail,extra={})=>({id,entityId:id,entityType:'job',viewerRole:'requester',title,item:{id,status:'open',...extra},
 nextMove:{label:'Waiting on you',badge:'Waiting on you',detail,tone:'attention',needsAction:true,icon:'x'},updatedAt:['2026-12-01'],needsAction:true})
const qItem=needJob('q1','Replace a strainer post and some long fence wire along the boundary','Answer a provider question',{unansweredQuestionCount:1})
const offerItem=needJob('o1','Paint the shed','Review and choose from 2 offers',{bidCount:2})
const reviewItem={...needJob('r1','Clear the gutters','Leave a review for Pat'),review:true,item:{id:'r1',status:'completed'},
 nextMove:{label:'Waiting on you to review',badge:'Waiting on you to review',detail:'Leave a review for Pat',tone:'muted',needsAction:false,icon:'star-outline'}}
const attentionRows=screen=>screen.nodes().filter(n=>n.type==='NavRow'&&n.props.icon!=='home-outline'&&n.props.title!=='Manage my business'&&n.props.icon!=='hammer-outline'&&n.props.icon!=='calendar-outline')
test('My Property Needs attention: question, offer and review items are NavRows above On the go',async()=>{
 const screen=await home([qItem,offerItem,reviewItem,goJob],{mode:'property'})
 const rows=attentionRows(screen)
 const by=Object.fromEntries(rows.map(r=>[r.props.title,r.props]))
 assert.deepEqual(rows.map(r=>r.props.title).sort(),[qItem.title,offerItem.title,reviewItem.title].sort())
 assert.deepEqual([by[qItem.title].icon,by[qItem.title].subtitle],['chatbubble-ellipses-outline','1 question to answer'])
 assert.deepEqual([by[offerItem.title].icon,by[offerItem.title].subtitle],['pricetag-outline','2 offers to review'])
 assert.deepEqual([by[reviewItem.title].icon,by[reviewItem.title].subtitle],['star-outline','Leave a review for Pat'])
 const text=screen.text()
 assert.ok(text.indexOf('Needs attention')>=0&&text.indexOf('Needs attention')<text.indexOf('On the go'),'label sits above On the go')
 assert.doesNotMatch(text,/Not reviewing/)
 // Taps keep their targets: question → Manage job at the questions; offers → at the offers.
 by[qItem.title].onPress();assert.deepEqual(screen.navigation.at(-1),['ManageTask',{job:qItem.item,bidCount:0,focus:'questions'}])
 by[offerItem.title].onPress();assert.deepEqual(screen.navigation.at(-1),['ManageTask',{job:offerItem.item,bidCount:2,focus:'offers'}])
})
test('attentionRow: icon and subtitle for every requester attention type',()=>{
 const row=(detail,badge='Waiting on you',icon='calendar-outline')=>homeCompact.attentionRow({detail,badge,icon})
 assert.deepEqual(row('Answer 3 provider questions'),{icon:'chatbubble-ellipses-outline',subtitle:'3 questions to answer'})
 assert.deepEqual(row('Review and choose an offer'),{icon:'pricetag-outline',subtitle:'1 offer to review'})
 assert.deepEqual(row('Leave a review for Pat','Waiting on you to review'),{icon:'star-outline',subtitle:'Leave a review'})
 assert.deepEqual(row('Review and accept the quote'),{icon:'document-text-outline',subtitle:'Quote to review'})
 assert.deepEqual(row('Confirm or decline the booking'),{icon:'calendar-outline',subtitle:'Confirm or decline the booking'})
 assert.deepEqual(homeCompact.attentionRow({detail:'Something new',badge:'x'}),{icon:'alert-circle-outline',subtitle:'Something new'})
})
test('NavRow: title wraps, subtitle always fully visible',()=>{
 const row=source('src/components/NavRow.js')
 assert.match(row,/<Text style=\{\[styles\.title, theme && \{ color: theme\.ink \}\]\}>/)
 assert.match(row,/<Text style=\{styles\.subtitle\}>\{subtitle\}<\/Text>/)
})
test('Skip this review: dismisses the prompt and Home drops the review item on its next load',async()=>{
 // The review screen's skip uses the same dismissal Home's link used.
 const dismissals=[]
 const {dismissReviewPrompt}=await import('../shared/reviewPrompts.ts')
 const client={from:table=>({insert:async row=>{dismissals.push({table,row});return {error:null}}})}
 const screen=await home([qItem,reviewItem],{mode:'property'})
 assert.ok(attentionRows(screen).some(r=>r.props.title===reviewItem.title))
 await dismissReviewPrompt(client,{kind:'job',id:reviewItem.entityId,viewerRole:'requester'})
 assert.deepEqual(dismissals,[{table:'review_prompt_dismissals',row:{job_id:'r1',booking_id:null,reviewer_role:'requester'}}])
 // loadReviewPrompts now leaves it out (review-prompt-dismissal tests), so the next load has no review.
 screen.setMoves([qItem]);screen.refresh();await screen.settle()
 assert.deepEqual(attentionRows(screen).map(r=>r.props.title),[qItem.title])
})

test('My Work Needs attention: NavRows with the action as subtitle; a review gets the star; See all only past 5',async()=>{
 const review={id:'rev',entityId:'rev-b',entityType:'booking',viewerRole:'provider',item:booking('completed'),review:true,title:'Fence the paddock',
  nextMove:{label:'Waiting on you to review',badge:'Waiting on you to review',detail:'Leave a review for Sam',tone:'muted',needsAction:false,icon:'star-outline'},needsAction:true}
 const screen=await home([move('pending'),review])
 const rows=screen.nodes().filter(n=>n.type==='NavRow'&&n.props.title!=='Manage my business')
 assert.deepEqual(rows.map(r=>[r.props.title,r.props.icon,r.props.subtitle]),[
  [booking('pending').service.title,'calendar-outline','Confirm or decline the booking'],['Fence the paddock','star-outline','Leave a review for Sam']])
 assert.match(screen.text(),/Needs attention/);assert.doesNotMatch(screen.text(),/Not reviewing|See all/)
 const many=Array.from({length:6},(_,i)=>({...move('pending'),id:'m'+i,entityId:'b'+i}))
 const full=await home(many)
 assert.equal(full.nodes().filter(n=>n.type==='NavRow'&&n.props.title!=='Manage my business').length,5)
 assert.match(full.text(),/See all/)
})

// My Work Home mirrors My Property: My Business → Needs attention → On the go.
const openJob={id:'oj',status:'open',requester_id:'req',title:'Mend the water trough'}
const workQuestion=(state,title=openJob.title,id='oj')=>({id:'next-question-'+id,kind:'question',focus:state==='answered'?'answer':'question',questionId:'q-'+id,otherName:'Sam Brown',
 entityType:'job',entityId:id,viewerRole:'provider',title,item:{...openJob,id,title},nextMove:questionNextMove(state,'Sam Brown'),updatedAt:['2026-12-01']})
const workOffer={id:'next-offer-b1',kind:'offer',otherName:'Sam Brown',entityType:'job',entityId:'oj2',viewerRole:'provider',title:'Split firewood',item:{...openJob,id:'oj2',title:'Split firewood'},
 nextMove:{label:'Waiting on Sam',badge:'Waiting on Sam to choose',detail:'Your offer is being considered',tone:'waiting',needsAction:false,icon:'time-outline'},updatedAt:['2026-12-02']}
const workRows=screen=>screen.nodes().filter(n=>n.type==='NavRow')
test('My Work: question asked and offer sent are On the go rows; answered question is in Needs attention',async()=>{
 const screen=await home([workQuestion('asked'),workOffer,workQuestion('answered','Fix the gate','oj3')],{customers:4})
 const by=Object.fromEntries(workRows(screen).map(r=>[r.props.title,r.props]))
 assert.deepEqual([by['Mend the water trough'].icon,by['Mend the water trough'].subtitle],['chatbubble-ellipses-outline','Question asked · waiting on Sam'])
 assert.deepEqual([by['Split firewood'].icon,by['Split firewood'].subtitle],['pricetag-outline','Offer sent · waiting on Sam'])
 assert.deepEqual([by['Fix the gate'].icon,by['Fix the gate'].subtitle],['chatbubble-ellipses-outline','Question answered · make or update your offer'])
 // Order: My Business, Needs attention, On the go; no old pill or JOB label.
 const titles=workRows(screen).map(r=>r.props.title)
 assert.ok(titles.indexOf('Fix the gate')<titles.indexOf('Split firewood')&&titles.indexOf('Manage my business')===0)
 const text=screen.text()
 assert.ok(text.indexOf('Needs attention')<text.indexOf('On the go'))
 assert.doesNotMatch(text,/JOB|'s turn|previous customer/)
 // Taps: job page at your question / at the answer; customers list.
 by['Mend the water trough'].onPress();assert.deepEqual(screen.navigation.at(-1),['JobDetail',{job:workQuestion('asked').item,focus:'question',questionId:'q-oj'}])
 by['Fix the gate'].onPress();assert.deepEqual(screen.navigation.at(-1),['JobDetail',{job:workQuestion('answered','Fix the gate','oj3').item,focus:'answer',questionId:'q-oj3'}])
 by['Split firewood'].onPress();assert.deepEqual(screen.navigation.at(-1),['JobDetail',{job:workOffer.item}])
 by['Manage my business'].onPress();assert.deepEqual(screen.navigation.at(-1),['MyBusiness'])
})
test('My Work: business action, and the My Work (N) badge and summary count answered questions',async()=>{
 const screen=await home([workQuestion('answered')])
 assert.ok(workRows(screen).some(r=>r.props.title==='Manage my business'&&r.props.icon==='calendar-outline'))
 assert.match(screen.text(),/1 item needs your attention/)
 assert.match(screen.text(),/My Work\s+\(1\)/)
 const property=await home([workQuestion('answered')],{mode:'property'})
 // The summary line lives on My Work; My Property shows the My Work (N) badge.
 assert.match(property.text(),/My Work\s+\(1\)/)
 // Asked (waiting on the requester) does not count.
 const asked=await home([workQuestion('asked')])
 assert.doesNotMatch(asked.text(),/My Work\s+\(/)
})
test('workGoRow and customersRow',()=>{
 assert.deepEqual(homeCompact.workGoRow({kind:'offer',otherName:null,entityType:'job',nextMove:{}}),{icon:'pricetag-outline',subtitle:'Offer sent · waiting on the requester'})
 assert.deepEqual(homeCompact.workGoRow({entityType:'booking',item:{scheduled_date:'2026-12-09'},nextMove:{label:'x',badge:'Booked',tone:'scheduled'}}),{icon:'calendar-outline',subtitle:'Booked · Wed 9 Dec'})
 assert.deepEqual(homeCompact.workGoRow({entityType:'job',nextMove:{label:'x',badge:'Waiting on Pat',tone:'waiting'}}),{icon:'hammer-outline',subtitle:'Waiting on Pat'})
 assert.equal(homeCompact.customersRow(1),'My Customers · 1 person');assert.equal(homeCompact.customersRow(0),'My Customers');assert.equal(homeCompact.customersRow(null),'My Customers')
})

// E2E Dec 2026 (PR 5): a service booking's "Job location" is the requester's
// address; the provider sees only the area until the booking is confirmed.
// The provider's own listing location is not shown in it.
for(const [role,status,exact] of [['provider','pending',false],['provider','confirmed',true],['requester','pending',true]])test(`web service booking job location: ${role}, ${status}`,()=>{
 const webRequire=createRequire(new URL('../provider-web/package.json',import.meta.url)),jsx=webRequire('react/jsx-runtime'),{renderToStaticMarkup}=webRequire('react-dom/server'),ts=require('typescript')
 const maps=[]
 const imports={'@shared/agreedPrice':agreedPrice,'@shared/bookingPayment':bookingPayment,'@shared/bookingLifecycleUx':lifecycleUx,'@shared/nextMove':{bookingNextMove},'@/lib/work':{statusLabel:lifecycle.bookingStatusLabel},'@shared/bookingDuration':bookingDuration,'react/jsx-runtime':jsx,'@shared/bookingLocation':location,'@shared/formatting':formatting,'@shared/listingPricing':pricing,
  '@/lib/booking-detail':detail,'@/components/navigation-link':{default:'a'},'@/components/action-form':{ActionForm:({children})=>jsx.jsx('div',{children})},'@/components/location-map-lazy':{LocationMap:props=>{maps.push(props);return null}},'@shared/displayLocation':displayLocation,'./quote-form':{QuoteForm:()=>null},'../work-actions':{respondBooking(){throw Error('No writes')}}}
 const code=ts.transpileModule(source('provider-web/src/app/activity/booking-details.tsx'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText,exports={}
 new Function('exports','require',code)(exports,name=>{assert.ok(name in imports,name);return imports[name]})
 const service={...booking('pending').service,kind:'service',pricing_type:'hourly',rate:95,location_name:'Cambridge',travel_range_km:40}
 const record={...booking(status),service_id:'listing',quantity:4,total_amount:380,pricing_snapshot:null,service,
  location_name:'12 Rita Road, Waitoki 0871, New Zealand',latitude:-36.6412,longitude:174.7123,location_note:'Gate code 1234'}
 const html=renderToStaticMarkup(jsx.jsx(exports.BookingDetails,{booking:record,userId:role==='provider'?'viewer':'customer',providerFirst:'Pat',
  privateLocation:{location_name:'Pat home, 9 Provider Lane, Cambridge',latitude:-37.88,longitude:175.47}}))
 assert.match(html,/<h2>Job location<\/h2>/)
 assert.doesNotMatch(html,/Pat home|Provider Lane|View listing location/,'the provider location is not the job location')
 if(exact){
  assert.match(html,/12 Rita Road, Waitoki/);assert.match(html,/Gate code 1234/);assert.match(html,/View job location/)
  assert.equal(maps[0].location.mode,'exact')
 }else{
  assert.doesNotMatch(html,/Rita Road|Gate code|View job location|-36\.6412/)
  assert.match(html,/<strong>Near Waitoki<\/strong>/)
  assert.equal(maps[0].location.mode,'area');assert.equal(maps[0].location.lat,-36.64)
  assert.match(maps[0].note,/exact address is shared once you confirm/)
 }
 if(role==='requester')assert.match(html,/Pat covers: Cambridge \+ 40 km/)
 else assert.doesNotMatch(html,/covers:/)
})

test('Home opens the setup questionnaire and only renders seasonal cards for this workspace',async()=>{
 const campaigns=[{id:'work',primary_action:'manage_profile',audience:'provider'},{id:'property',primary_action:'post_job',audience:'requester'}]
 const screen=await home([],{mode:'property',property:{title:'Continue property setup',text:'Camden',setup:true},campaigns})
 screen.nodes().find(n=>n.type==='NavRow'&&n.props.title==='Continue property setup').props.onPress()
 assert.deepEqual(screen.navigation.at(-1),['MyProperty',{seed:{openSetup:true}}])
 const cards=s=>s.nodes().filter(n=>n.type==='SeasonalReminderCard').map(n=>n.props.campaign.id)
 assert.deepEqual(cards(screen),['property'])
 assert.deepEqual(cards(await home([],{mode:'work',campaigns})),['work'])
 assert.ok(screen.text().includes(modes.workspaceHint))
})

test('native Home goes directly to the current role’s pending AI suggestions',async()=>{
 for(const [mode,scope] of [['work','Business'],['property','Property']]){
  const screen=await home([],{mode,suggestions:{owner:'viewer',property:2,business:1}})
  const rows=screen.nodes().filter(n=>n.type==='NavRow'&&n.props.title.endsWith(' Inbox'))
  assert.equal(rows.length,1)
  assert.equal(rows[0].props.title,scope+' Inbox')
  rows[0].props.onPress()
  assert.deepEqual(screen.navigation.at(-1),['My'+scope,{openInbox:true}])
 }
})

test('pending and unavailable assistant counts never claim Home is clear',async()=>{
 for(const suggestions of [null,{owner:'viewer',property:0,business:1}]){
  const screen=await home([],{mode:'work',unreadCount:0,suggestions})
  assert.doesNotMatch(screen.text(),/caught up|nothing needs|No jobs or bookings need/i)
  if(!suggestions)assert.match(screen.text(),/could not be loaded/)
  else assert.equal(screen.nodes().filter(n=>n.props?.title==='Business Inbox').length,1)
 }
})
