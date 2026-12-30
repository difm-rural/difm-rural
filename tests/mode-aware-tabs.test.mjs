import * as activityPages from '../shared/activityPages.ts'
import * as workHistory from '../shared/workHistory.ts'
// Mode-aware tabs: what Jobs, Listings and Activity show in My Property vs
// My Work (the approved mode table), the mode-aware tab dots, and the mode
// switch + "Switched to …" banner when a notification opens the other side.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import * as homeMode from '../shared/homeMode.ts'
import * as homeCompact from '../shared/homeCompact.ts'
import * as summary from '../shared/homeSummary.ts'
import * as help from '../shared/findLocalHelp.ts'
import * as availabilityDiscovery from '../shared/availabilityDiscovery.ts'
import * as formatting from '../shared/formatting.js'
import * as lifecycle from '../src/lib/lifecycle.js'
import * as estimate from '../shared/listingEstimate.ts'
import * as location from '../shared/bookingLocation.ts'
import * as lifecycleUx from '../shared/bookingLifecycleUx.ts'
import * as bookingDuration from '../shared/bookingDuration.ts'
import * as bookingPayment from '../shared/bookingPayment.ts'
import * as profileName from '../shared/profileName.ts'
import {bookingNextMove,jobNextMove} from '../shared/nextMove.ts'
import {rankOnTheGo} from '../shared/onTheGo.ts'
import * as modeSwitch from '../src/lib/modeSwitch.js'

const require=createRequire(import.meta.url)
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const jsx=(type,props)=>({type,props})
const KIDS=['children','ListHeaderComponent','ListEmptyComponent']
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...KIDS.flatMap(k=>nodes(n.props?.[k]))]
const texts=all=>all.filter(n=>n.type==='Text').map(n=>[].concat(n.props.children).filter(v=>typeof v==='string'||typeof v==='number').join(''))

// Render a tab screen once with the given Home mode and useState slots.
function renderTab(file,{mode,states={},params={},profile={primary_role:'both'},db}){
 let index=0,refIndex=0;const calls=[]
 const react={useState(v){const at=index++;return [at in states?states[at]:typeof v==='function'?v():v,value=>{if(db)states[at]=value}]},useEffect(){},useCallback:f=>f,useRef:v=>db?(db.refs[refIndex++]??={current:v}):{current:v}};react.default=react
 const mods={react:{...react,__esModule:true},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
  'react-native':{Platform:{OS:'android'},StyleSheet:{create:v=>v},Alert:{alert(){}},Keyboard:{dismiss(){}},
   ...Object.fromEntries(['View','Text','TextInput','TouchableOpacity','ScrollView','FlatList','Image','RefreshControl','Modal','Switch','KeyboardAvoidingView'].map(n=>[n,n]))},
  '@react-navigation/native':{useFocusEffect(fn){if(db)db.effects.push(fn)},useScrollToTop(){}},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},
  '@react-native-async-storage/async-storage':{__esModule:true,default:{}},
 }
 const code=require('@babel/core').transformSync(read('src/screens/tabs/'+file),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
 const exports={};new Function('exports','require',code)(exports,name=>{
  if(name in mods)return mods[name]
  if(name.endsWith('.png'))return 1
  if(name.endsWith('/context/ModeContext'))return {useMode:()=>({mode,setMode(){}})}
  if(name.endsWith('/context/UserContext'))return {useUser:()=>({profile})}
  if(name.endsWith('/theme/modeTheme'))return {MODE_ICONS:{property:'home',work:'build'},modeTheme:()=>({}),useModeTheme:()=>({})}
  if(name.endsWith('/tokens'))return {colors:{},spacing:{sm:8,xl:20}}
  if(name.endsWith('/shared/activityPages'))return activityPages
  if(name.endsWith('/supabase'))return {supabase:db}
  if(name.endsWith('/shared/workHistory'))return workHistory
  if(name.endsWith('/shared/homeMode'))return homeMode
  if(name.endsWith('/shared/homeCompact'))return homeCompact
  if(name.endsWith('/shared/homeSummary'))return summary
  if(name.endsWith('/shared/onTheGo'))return {rankOnTheGo}
  if(name.endsWith('/shared/findLocalHelp'))return help
  if(name.endsWith('/shared/availabilityDiscovery'))return availabilityDiscovery
  if(name.endsWith('/shared/formatting.js')||name.endsWith('/shared/formatting'))return formatting
  if(name.endsWith('/shared/bookingLocation'))return location
  if(name.endsWith('/shared/bookingLifecycleUx'))return lifecycleUx
  if(name.endsWith('/shared/bookingDuration'))return bookingDuration
  if(name.endsWith('/shared/bookingPayment'))return bookingPayment
  if(name.endsWith('/shared/profileName'))return profileName
  if(name.endsWith('/shared/selectColumns'))return {}
  if(name.endsWith('/lifecycle'))return lifecycle
  if(name.endsWith('/listingEstimate'))return estimate
  if(name.endsWith('/nextMove'))return {bookingNextMove,jobNextMove,fetchActiveNextMoves:async()=>[]}
  if(name.endsWith('/roles'))return {canProvide:()=>true}
  if(name.endsWith('/nearbyBrowsing'))return {filterNearby:items=>({items,unlocated:0,active:false})}
  if(name.endsWith('/savedInterests'))return {SAVED_INTEREST_FREQUENCIES:[]}
  if(name.endsWith('/providerAvailability'))return {availabilityDisplay:()=>({tone:'unknown'})}
  if(name.endsWith('/useAreaSummary'))return {__esModule:true,default:()=>({})}
  if(name.endsWith('/shared/patchSummary'))return {patchKind:()=>null,PATCH_FILTER_LABELS:{},PATCH_KINDS:[]}
  if(name.endsWith('/UnreadMessages'))return {useUnreadThreads:()=>null,UnreadMessages:'UnreadMessages'}
  if(name.endsWith('/useNearbyBrowsing'))return {__esModule:true,default:()=>({point:null,radius:null})}
  if(name.includes('/components/'))return {__esModule:true,default:name.split('/').at(-1)}
  if(name.includes('/lib/')||name.includes('/shared/'))return {}
  throw Error('Missing '+name)
 })
 const navigation={navigate:(...v)=>calls.push(v),getParent:()=>({navigate:(...v)=>calls.push(v)}),setParams(){}}
 const tree=exports.default({navigation,route:{params}})
 const all=nodes(tree)
 return {all,calls,text:texts(all),find:pred=>all.find(n=>pred(n.props||{},n))?.props}
}

const move=(viewerRole,title)=>({id:title,entityType:'job',viewerRole,title,item:{status:'accepted'},review:false,
 nextMove:{needsAction:false,label:'Job confirmed',badge:'Waiting on Pat to complete',tone:'waiting'}})
// JobsTabScreen useState slots: 1 board, 2 my open jobs, 3 my offers, 4 in flight, 7 loading.
const jobsStates=({open=[],offers=[],inFlight=[]}={})=>({1:[{id:'board1',title:'Board job',status:'open'}],2:open,3:offers,4:inFlight,7:false})
const openJob={id:'o1',title:'Paint fence',status:'open',bidCount:0}
const offer={id:'b1',job_id:'j2',amount:50,jobs:{id:'j2',title:'Fix gate',status:'open'},ownerName:'Sam'}

test('Jobs, Property: posted jobs and your own On the go; no board, search or offers',()=>{
 const s=renderTab('JobsTabScreen.js',{mode:'property',states:jobsStates({open:[openJob],offers:[offer],inFlight:[move('requester','Mine done for me'),move('provider','Work I do')]})})
 assert.ok(s.text.includes('Your open jobs'))
 assert.ok(s.find(p=>p.title==='Post a job'))
 assert.ok(!s.text.includes('Your offers'))
 assert.ok(!s.find(p=>p.accessibilityLabel==='Search jobs'),'search hidden')
 assert.ok(!s.text.some(t=>t==='Open jobs'||t==='What others need'),'board heading hidden')
 assert.equal(s.find((p,n)=>n.type==='FlatList').data.length,0,'board list empty')
 assert.ok(!s.text.includes('No offers yet'))
 const go=s.all.filter(n=>n.type==='NavRow').map(n=>n.props.title)
 assert.deepEqual(go,['Mine done for me'],'On the go: requester side only')
})

test('Jobs, Property with nothing posted: "No jobs posted" + Post a job, no duplicate post block',()=>{
 const s=renderTab('JobsTabScreen.js',{mode:'property',states:jobsStates()})
 const empty=s.find((p,n)=>n.type==='EmptyState')
 assert.equal(empty.title,'No jobs posted');assert.equal(empty.actionLabel,'Post a job')
 empty.onAction();assert.deepEqual(s.calls.pop(),['PostJob',{origin:'Jobs'}])
 assert.ok(!s.find(p=>p.title==='Post a job'),'the post block steps aside for the empty state')
})

test('Jobs, Work: board, search and your offers; no posting; On the go is the provider side',()=>{
 const s=renderTab('JobsTabScreen.js',{mode:'work',states:jobsStates({open:[openJob],offers:[offer],inFlight:[move('requester','Mine done for me'),move('provider','Work I do')]})})
 assert.ok(s.text.includes('Your offers'))
 assert.ok(s.find(p=>p.accessibilityLabel==='Search jobs'))
 assert.ok(s.text.some(t=>t==='Open jobs'))
 assert.equal(s.find((p,n)=>n.type==='FlatList').data.length,1)
 assert.ok(!s.text.includes('Your open jobs'));assert.ok(!s.find(p=>p.title==='Post a job'))
 assert.deepEqual(s.all.filter(n=>n.type==='NavRow').map(n=>n.props.title),['Work I do'])
 assert.ok(!s.text.includes('No offers yet'))
})

test('Jobs, Work with no offers: "No offers yet" + Browse jobs near you, above the board',()=>{
 const s=renderTab('JobsTabScreen.js',{mode:'work',states:jobsStates()})
 assert.ok(s.text.includes('No offers yet'))
 assert.ok(s.find(p=>p.title==='Browse jobs near you'))
 assert.ok(s.text.some(t=>t==='Open jobs'),'board still shows')
})

// BrowseTabScreen slots: 0 user, 1 services, 2 loading, 11 my listing count, 12 request count.
const browseStates=(extra={})=>({0:'viewer',1:[],2:false,11:2,12:3,...extra})
test('Listings, Property: browse, search and filters; no manage or requests rows',()=>{
 const s=renderTab('BrowseTabScreen.js',{mode:'property',states:browseStates()})
 assert.ok(s.find(p=>p.accessibilityLabel==='Search offerings'))
 assert.ok(s.text.includes('Find local help'))
 assert.ok(!s.find(p=>p.accessibilityLabel==='Manage my offerings'))
 assert.ok(!s.find(p=>p.accessibilityLabel?.startsWith('Booking requests')))
})

test('Listings, Work: Manage my listings first, then Booking requests (n) to Activity; no browsing',()=>{
 const s=renderTab('BrowseTabScreen.js',{mode:'work',states:browseStates()})
 const manage=s.all.findIndex(n=>n.props?.accessibilityLabel==='Manage my offerings')
 const requests=s.all.findIndex(n=>n.props?.accessibilityLabel==='Booking requests, 3 need your response')
 assert.ok(manage>=0&&requests>manage,'manage, then requests')
 assert.ok(s.text.includes('Booking requests (3)'))
 s.all[requests].props.onPress()
 assert.deepEqual(s.calls.pop(),['Activity',{screen:'ActivityMain',params:{homeFocus:'requests'}}])
 assert.ok(!s.find(p=>p.accessibilityLabel==='Search offerings'));assert.ok(!s.text.includes('Find local help'))
 assert.ok(!s.find((p,n)=>n.type==='EmptyState'),'has listings: no empty state')
})

test('Booking requests counts only requests that need a response; no count at 0',()=>{
 assert.match(read('src/screens/tabs/BrowseTabScreen.js'),/from\('bookings'\)\.select\('id', \{ count: 'exact', head: true \}\)\.eq\('provider_id', uid\)\.eq\('status', 'pending'\)/)
 const s=renderTab('BrowseTabScreen.js',{mode:'work',states:browseStates({12:0})})
 const row=s.find(p=>p.accessibilityLabel==='Booking requests')
 assert.ok(row);assert.ok(s.text.includes('Booking requests'));assert.ok(!s.text.some(t=>/Booking requests \(/.test(t)))
 row.onPress();assert.deepEqual(s.calls.pop(),['Activity',{screen:'ActivityMain',params:{homeFocus:'requests'}}])
})

test('Listings, Work with no listings: "No listings yet" + Create a listing',()=>{
 const s=renderTab('BrowseTabScreen.js',{mode:'work',states:browseStates({11:0})})
 const empty=s.find((p,n)=>n.type==='EmptyState')
 assert.equal(empty.title,"You haven't added any offerings yet");assert.equal(empty.actionLabel,'Add an offering')
 empty.onAction();assert.equal(s.calls.pop()[0],'CreateService')
})

// ActivityTabScreen slots: 0 profile, 2 posted jobs, 3 my bookings, 4 provider jobs,
// 5 received bookings, 7 completed jobs, 8 completed bookings, 9 view, 11 loading.
const booking=(id,role)=>({id,status:'pending',provider_id:'p',requester_id:'r',service:{title:'Grazing '+id,kind:'service',pricing_type:'fixed'},_viewerRole:role})
const activityStates=(extra={})=>({0:{primary_role:'both'},2:[{id:'pj',title:'Posted',status:'open'}],3:[booking('mine','requester')],
 4:[{id:'dj',title:'Doing',status:'accepted',_bidStatus:'accepted'}],5:[booking('recv','provider'),booking('recv2','provider')],11:false,...extra})
const labels=['Posted jobs','Your requests and bookings','Your jobs and offers','Received requests and bookings']

test('Activity, Property: posted jobs and your bookings, counted for this mode only',()=>{
 const s=renderTab('ActivityTabScreen.js',{mode:'property',states:activityStates()})
 assert.deepEqual(labels.filter(l=>s.text.includes(l)),['Posted jobs','Your requests and bookings'])
 assert.ok(s.text.includes('2 active items'))
 // BOTH: Messages, bell and My jobs always show.
 for(const label of ['Messages: jobs, bookings and enquiries','View all my jobs'])assert.ok(s.find(p=>p.accessibilityLabel===label),label)
})

test('Activity, Work: your jobs and offers and received requests; count is 3',()=>{
 const s=renderTab('ActivityTabScreen.js',{mode:'work',states:activityStates()})
 assert.deepEqual(labels.filter(l=>s.text.includes(l)),['Your jobs and offers','Received requests and bookings'])
 assert.ok(s.text.includes('3 active items'))
})

test('Activity empty states per mode',()=>{
 const none={2:[],3:[],4:[],5:[]}
 const property=renderTab('ActivityTabScreen.js',{mode:'property',states:activityStates(none)}).find((p,n)=>n.type==='EmptyState')
 assert.equal(property.actionLabel,'Post a job')
 const work=renderTab('ActivityTabScreen.js',{mode:'work',states:activityStates({2:[{id:'x',status:'open'}],3:[],4:[],5:[]})})
 assert.equal(work.find((p,n)=>n.type==='EmptyState').actionLabel,'Browse jobs','Property items do not count in Work')
 work.find((p,n)=>n.type==='EmptyState').onAction();assert.deepEqual(work.calls.pop(),['Jobs',{screen:'JobsBoard'}])
})

test('Activity History splits by side, with per-mode empty state',()=>{
 const done={7:[{id:'c1',title:'Got done',_viewerRole:'requester'},{id:'c2',title:'I did',_viewerRole:'provider'}],8:[booking('cb','provider')],9:'history'}
 const property=renderTab('ActivityTabScreen.js',{mode:'property',states:activityStates(done)})
 const ids=s=>s.all.filter(n=>n.type==='JobServiceCard'||n.type?.name==='BookingWorkCard').map(n=>(n.props.item||n.props.booking).id)
 assert.deepEqual(ids(property),['c1']);assert.ok(property.text.includes('1 completed'))
 const work=renderTab('ActivityTabScreen.js',{mode:'work',states:activityStates(done)})
 assert.deepEqual(ids(work),['c2','cb']);assert.ok(work.text.includes('2 past items'))
 const empty=renderTab('ActivityTabScreen.js',{mode:'property',states:activityStates({...done,7:[done[7][1]]})})
 assert.equal(empty.find((p,n)=>n.type==='EmptyState').title,'No history yet')
})

test('Activity "Booking requests" focus (from Listings) shows only received requests, and only in Work',()=>{
 const s=renderTab('ActivityTabScreen.js',{mode:'work',states:activityStates(),params:{homeFocus:'requests'}})
 assert.ok(s.text.includes('Booking requests'))
 assert.deepEqual(labels.filter(l=>s.text.includes(l)),['Received requests and bookings'])
 const property=renderTab('ActivityTabScreen.js',{mode:'property',states:activityStates(),params:{homeFocus:'requests'}})
 assert.deepEqual(labels.filter(l=>property.text.includes(l)),['Posted jobs','Your requests and bookings'],'focus ignored in Property')
})

test('tab dots: Activity always; new jobs only in Work; new listings only in Property',()=>{
 const nav=read('src/navigation/AppNavigator.js')
 assert.match(nav,/route\.name === 'Activity' \? activityBadge/)
 assert.match(nav,/route\.name === 'Jobs' \? \(mode === 'work' \? jobsBadge : 0\)/)
 assert.match(nav,/route\.name === 'Browse' \? \(mode === 'property' \? servicesBadge : 0\)/)
})

test('ensureMode switches only when needed and tells listeners once',()=>{
 let mode='property';const heard=[]
 assert.equal(modeSwitch.ensureMode('work'),false,'nothing registered yet')
 const unregister=modeSwitch.registerModeController({get:()=>mode,set:v=>{mode=v}})
 const stop=modeSwitch.onModeSwitched(v=>heard.push(modeSwitch.modeSwitchMessage(v)))
 assert.equal(modeSwitch.ensureMode('property'),false)
 assert.equal(modeSwitch.ensureMode('work'),true);assert.equal(mode,'work')
 assert.equal(modeSwitch.ensureMode('work'),false)
 assert.equal(modeSwitch.ensureMode('nonsense'),false)
 assert.deepEqual(heard,['Switched to My Work'])
 assert.equal(modeSwitch.modeSwitchMessage('property'),'Switched to My Property')
 stop();unregister()
})

// openNotificationTarget, run for real against a fake database, with the real modeSwitch.
const native=read('src/lib/notifications.js')
const openSource=native.slice(native.indexOf('export async function openNotificationTarget'),native.indexOf('export function notificationTimeAgo')).replace('export async function','async function')
function opener(result){
 const query={select(){return query},eq(){return query},maybeSingle:async()=>({data:result}),update(){return query},then:fn=>Promise.resolve({}).then(fn)}
 const context={JOB_PUBLIC_COLUMNS:'*',BOOKING_COLUMNS:'*',supabase:{from:()=>query},requestBadgeRefresh(){},Alert:{alert(){}},ensureMode:modeSwitch.ensureMode,modeForRole:modeSwitch.modeForRole}
 vm.createContext(context);vm.runInContext(openSource+';this.open=openNotificationTarget',context)
 const navigations=[]
 return {open:n=>context.open({navigate:(...v)=>navigations.push(v)},'viewer',n),navigations}
}
test('a notification from the other side switches the mode before opening, with the banner; same side, no banner',async()=>{
 let mode='property';const heard=[],order=[]
 const unregister=modeSwitch.registerModeController({get:()=>mode,set:v=>{mode=v;order.push('switch')}})
 const stop=modeSwitch.onModeSwitched(v=>heard.push(modeSwitch.modeSwitchMessage(v)))
 // A booking request on your listing → Work.
 const booking=opener({id:'b',provider_id:'viewer',requester_id:'other'})
 const nav=booking.navigations;const push=nav.push.bind(nav);nav.push=(...v)=>{order.push('navigate');return push(...v)}
 assert.equal(await booking.open({id:'n1',type:'booking_request',metadata:{booking_id:'b'}}),true)
 assert.equal(mode,'work');assert.deepEqual(order,['switch','navigate'],'switch first, then open')
 assert.equal(booking.navigations[0][1].viewerRole,'provider')
 // Someone else's job (you offered on it) → already Work: no second banner.
 assert.equal(await opener({id:'j',requester_id:'other'}).open({id:'n2',type:'bid_accepted',metadata:{job_id:'j'}}),true)
 assert.deepEqual(heard,['Switched to My Work'])
 // A new offer on your own job → Property.
 const own=opener({id:'j',requester_id:'viewer'})
 await own.open({id:'n3',type:'new_bid',metadata:{job_id:'j'}})
 assert.equal(mode,'property');assert.equal(own.navigations[0][0],'ManageTask')
 // Chat about a booking you made → Property (already): nothing new.
 await opener({provider_id:'other',service:{title:'Grazing'}}).open({id:'n4',type:'new_message',metadata:{sender_id:'s',booking_id:'b'}})
 assert.deepEqual(heard,['Switched to My Work','Switched to My Property'])
 // Account-only notices don't touch the mode.
 await opener(null).open({id:'n5',type:'availability_check',metadata:{}})
 assert.equal(mode,'property')
 stop();unregister()
})

test('the banner shows the switch for two seconds; the referral link switches to Work',async()=>{
 const toast=read('src/components/ModeSwitchToast.js')
 assert.match(toast,/export const MODE_TOAST_MS = 2000/)
 assert.match(toast,/onModeSwitched\(next =>/);assert.match(toast,/pointerEvents="none"/)
 assert.match(read('src/context/ModeContext.js'),/registerModeController\(\{ get: \(\) => modeRef\.current, set: next => setMode\(next, 'entry'\) \}\)/)
 assert.match(read('src/context/ModeContext.js'),/<ModeSwitchToast \/>/)
 assert.match(read('src/navigation/AppNavigator.js'),/ensureMode\('work'\)\s*\n\s*navigationRef\.navigate\('Jobs', \{ screen: 'JobDetail'/)
})

test('My Work history filters past offers and opens withdrawal details by id',()=>{
 const rows=[{id:'j',title:'Hill fence',outcome:'withdrawn',_viewerRole:'provider',reason:'Broken tractor',withdrawnAt:'2026-12-16T20:00:00Z',message:'The requester accepted another offer.'},
  {id:'k',title:'Shed',outcome:'not-selected',_viewerRole:'provider'}]
 const states=activityStates({6:'withdrawn',7:rows,8:[{...booking('b','provider'),status:'cancelled'}],9:'history'})
 const work=renderTab('ActivityTabScreen.js',{mode:'work',states})
 for(const f of workHistory.historyOptions(true,0))assert.ok(work.text.includes(f.label))
 assert.ok(work.text.includes('Withdrawn · 17 Dec 2026'))
 assert.ok(work.text.includes('Your reason · Broken tractor'))
 assert.ok(work.text.includes(rows[0].message))
 assert.ok(!work.text.includes('Shed'))
 assert.ok(work.text.includes('1 past item'))
 work.find((p,n)=>n.type==='TouchableOpacity'&&p.children?.some?.(child=>child?.props?.children==='View details →')).onPress()
 assert.deepEqual(work.calls,[['JobDetail',{job:{id:'j',title:'Hill fence',_viewerRole:'provider'}}]])
 const cancelled=renderTab('ActivityTabScreen.js',{mode:'work',states:{...states,6:'cancelled'}})
 assert.equal(cancelled.find((p,n)=>n.type?.name==='BookingWorkCard').booking.status,'cancelled')
 assert.ok(!cancelled.text.includes('Hill fence'))
 const property=renderTab('ActivityTabScreen.js',{mode:'property',states})
 assert.ok(!property.text.includes('Withdrawn')&&!property.text.includes('Hill fence'))
})

test('mobile Activity separates upcoming confirmed work from a pending decision',()=>{
 const states=activityStates({4:[{id:'dj',status:'accepted',_bidStatus:'accepted',_arrivalAt:'2099-01-12T10:00:00Z'}],17:'scheduled'})
 const s=renderTab('ActivityTabScreen.js',{mode:'work',states})
 assert.ok(s.text.includes('Scheduled (1)'))
 assert.ok(s.text.includes('Your turn (2)'))
 assert.ok(!s.text.includes('Received requests and bookings'))
 assert.ok(s.text.includes('Your jobs and offers'))
})

test('Activity keeps bookings usable on a jobs failure, retries and ignores responses after sign-out',async()=>{
 const states={}, db=activityDB({jobs:null,bookings:[{id:'bk',status:'confirmed',provider_id:'p'}]})
 const screen=()=>renderTab('ActivityTabScreen.js',{mode:'property',states,db})
 screen()
 const blur=db.effects[0]()
 await new Promise(resolve=>setImmediate(resolve))
 const failed=screen()
 assert.match(failed.text.join(' '),/Your jobs.*Retry/)
 assert.ok(failed.text.includes('Your requests and bookings'))
 assert.ok(!failed.text.includes('No active items'))
 db.tables.jobs=[]
 const retry=failed.all.find(n=>n.type==='TouchableOpacity'&&texts(nodes(n)).includes('Retry'))
 await retry.props.onPress()
 assert.ok(!screen().text.includes('Retry'))
 let finish
 db.tables.bookings=new Promise(resolve=>{finish=resolve})
 const refreshing=retry.props.onPress()
 await new Promise(resolve=>setImmediate(resolve))
 db.signOut('SIGNED_OUT',null)
 finish([{id:'old',status:'confirmed'}])
 await refreshing
 assert.deepEqual(states[3],[])
 assert.equal(states[11],false)
 assert.equal(states[12],false)
 blur()
})

function activityDB(tables){
 const db={tables,refs:[],effects:[],auth:{
   getUser:async()=>({data:{user:{id:'owner'}}}),
   onAuthStateChange(callback){db.signOut=callback;return {data:{subscription:{unsubscribe(){}}}}},
 },from(table){
   const filters=[]
   const query=new Proxy({},{get:(_,method)=>{
     if(method==='single')return async()=>({data:{primary_role:'both'}})
     if(method==='then')return (resolve,reject)=>read().then(resolve,reject)
     if(method==='range')return read
     if(method==='in')return (key,values)=>{filters.push([key,values]);return query}
     return ()=>query
   }})
   async function read(start=0,end=999){
     const rows=await tables[table]
     if(rows===null)return {data:null,error:new Error('offline')}
     return {data:(rows||[]).filter(row=>filters.every(([k,v])=>v.includes(row[k]))).slice(start,end+1)}
   }
   return query
 }}
 return db
}

test('older accepted work survives 200 newer completed jobs, and blur invalidates the load',async()=>{
 const bids=Array.from({length:201},(_,i)=>({id:'b'+i,job_id:'j'+i,status:'accepted'}))
 const jobs_public=bids.map(({job_id},i)=>({id:job_id,status:i===200?'accepted':'completed'}))
 const db=activityDB({bids,jobs_public}),states={}
 renderTab('ActivityTabScreen.js',{mode:'work',states,db})
 const blur=db.effects[0]()
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(states[4].map(j=>j.id),['j200'])
 blur()
 db.tables.bids=[]
 const leave=db.effects[0]()
 leave()
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(states[4].map(j=>j.id),['j200'])
})

test('Reviews due shows only outstanding work for the current side',()=>{
 const states=activityStates({6:'reviews',9:'history',
  7:[{id:'one',status:'completed',_viewerRole:'provider',reviewDue:true},
     {id:'two',status:'completed',_viewerRole:'requester',reviewDue:false}],
  8:[{...booking('b','requester'),status:'completed',reviewDue:true}]})
 for(const mode of ['work','property']){
  const view=renderTab('ActivityTabScreen.js',{mode,states})
  assert.ok(view.text.includes('Reviews due (1)'))
  const cards=view.all.filter(n=>n.type==='JobServiceCard'||n.type?.name==='BookingWorkCard')
  assert.deepEqual(cards.map(n=>(n.props.item||n.props.booking).id),[mode==='work'?'one':'b'])
 }
})
