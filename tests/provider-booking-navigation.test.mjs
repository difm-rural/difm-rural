import * as repeatWork from '../shared/repeatWork.ts'
import * as maintenance from '../shared/maintenance.ts'
import * as displayLocation from '../shared/displayLocation.ts'
import * as bookingPayment from '../shared/bookingPayment.ts'
import * as bookingCompletion from '../shared/bookingCompletion.ts'
import * as agreedPrice from '../shared/agreedPrice.ts'
import * as paymentAcknowledgement from '../shared/paymentAcknowledgement.ts'
import * as homeCompact from '../shared/homeCompact.ts'
import * as profileName from '../shared/profileName.ts'
import * as tokens from '../src/theme/tokens.js'
import * as lifecycleUx from '../shared/bookingLifecycleUx.ts'
import * as bookingDuration from '../shared/bookingDuration.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import * as summary from '../shared/homeSummary.ts'
import * as modes from '../shared/homeMode.ts'
import * as lifecycle from '../src/lib/lifecycle.js'
import * as estimate from '../shared/listingEstimate.ts'
import * as formatting from '../shared/formatting.js'
import * as location from '../shared/bookingLocation.ts'
import * as help from '../shared/findLocalHelp.ts'
import {bookingNextMove,jobNextMove} from '../shared/nextMove.ts'
import {rankOnTheGo} from '../shared/onTheGo.ts'
const require=createRequire(import.meta.url),jsx=(type,props)=>({type,props})
const source=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)]
const booking={id:'booking',provider_id:'provider',requester_id:'requester',status:'pending',service:{title:'Grazing for winter cattle',kind:'grazing',pricing_type:'fixed'}}
function screen(file,{states={},route={},record=booking,platform='android',client}={}){
 let index=0;const calls=[],writes=[],alerts=[]
 const react={useState(v){const at=index++;return [at in states?states[at]:typeof v==='function'?v():v,()=>{}]},useEffect(){},useCallback:f=>f,useRef:v=>({current:v})};react.default=react
 const mods={'../../shared/repeatWork':repeatWork,'../../shared/maintenance':maintenance,'../../shared/bookingCompletion':bookingCompletion,'../../shared/agreedPrice':agreedPrice,'../../shared/paymentAcknowledgement':paymentAcknowledgement,'../../shared/bookingLifecycleUx':lifecycleUx,'../../shared/bookingDuration':bookingDuration,react:{...react,__esModule:true},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
  'react-native':{Platform:{OS:platform},StyleSheet:{create:v=>v},Alert:{alert:(...v)=>alerts.push(v)},...Object.fromEntries(['View','Text','TextInput','TouchableOpacity','ScrollView','RefreshControl','FlatList','KeyboardAvoidingView'].map(n=>[n,n]))},
  '@react-navigation/native':{useFocusEffect(){}},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},
  '@react-native-async-storage/async-storage':{__esModule:true,default:{}},
  '../../../shared/homeSummary':summary,'../../../shared/homeMode':modes,'../../../shared/onTheGo':{rankOnTheGo},
  '../../shared/bookingPayment':bookingPayment,'../../shared/formatting.js':formatting,'../../shared/formatting':formatting,'../../shared/bookingLocation':location,'../../shared/displayLocation':displayLocation,'../../shared/findLocalHelp':help,
 }
 const code=require('@babel/core').transformSync(source('src/screens/'+file),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
 const exports={};new Function('exports','require',code+(file.includes('ActivityTab')?'\nexports.BookingWorkCard=BookingWorkCard;':''))(exports,name=>{
  if(name in mods)return mods[name]
  if(name.endsWith('/tokens'))return {colors:{},spacing:{sm:8,xl:20}}
  if(name.endsWith('/lifecycle'))return lifecycle
  if(name.endsWith('/listingEstimate'))return estimate
  if(name.endsWith('/nextMove'))return {bookingNextMove,jobNextMove}
  if(name.endsWith('/roles'))return {canProvide:()=>true}
  if(name.endsWith('/supabase'))return {supabase:client||{auth:{getUser:async()=>({data:{user:{id:'provider'}}})},rpc:async(...v)=>{writes.push(['rpc',...v]);return {error:null}}}}
  if(name.endsWith('/bookingActions'))return new Proxy({},{get:(_,action)=>async(...v)=>{writes.push([action,...v]);return action==='saveBookingReview'?{id:'saved-review',rating:5}:{error:null}}})
  if(name.endsWith('/useAreaSummary'))return {__esModule:true,default:()=>({})}
  if(name.endsWith('/shared/patchSummary'))return {patchKind:()=>null,PATCH_FILTER_LABELS:{},PATCH_KINDS:[]}
  if(name.endsWith('/UnreadMessages'))return {useUnreadThreads:()=>null,UnreadMessages:'UnreadMessages'}
  if(name.endsWith('/useNearbyBrowsing'))return {__esModule:true,default:()=>({point:null,radius:null})}
  if(name.includes('/components/'))return {__esModule:true,default:name.split('/').at(-1),CARD_GAP:12,SNAP_INTERVAL:276}
  if(name.endsWith('/shared/propertyNetwork'))return {propertyNetworkHelpCount:()=>0,propertyNetworkHomeLines:()=>[],propertyNetworkPeopleCount:()=>0}
  if(name.endsWith('/shared/homeCompact'))return homeCompact
  if(name.endsWith('/shared/profileName'))return profileName
  if(name.endsWith('/shared/propertyNetworkJobs'))return {loadPropertyJobs:async()=>null,propertyPostParams:()=>({}),propertyPostPath:()=>'/jobs/new'}
  if(name.includes('/lib/')||name.includes('/shared/'))return {}
  if(name.endsWith('/theme/modeTheme'))return {MODE_ICONS:{property:'home',work:'build'},modeTheme:()=>({}),useModeTheme:()=>({})}
  if(name.endsWith('/context/ModeContext'))return {useMode:()=>({mode:'work',setMode(){}})}
  throw Error('Missing '+name)
 })
 const navigation={push:(...v)=>calls.push(v),getState:()=>({routeNames:['ServiceDetail','BookingConfirm']}),navigate:(...v)=>calls.push(v),getParent:()=>({navigate:(...v)=>calls.push(v)}),setParams(){}}
 const tree=exports.default({route:{params:{booking:record,viewerRole:'provider',...route}},navigation})
 return {tree,all:nodes(tree),calls,writes,alerts,card:props=>exports.BookingWorkCard(props)}
}
test('Needs attention, On the go and focused Active work all lead to the same booking details without mutations',()=>{
 const nextMove=bookingNextMove(booking,'provider'),active={id:'next',entityId:booking.id,entityType:'booking',viewerRole:'provider',title:booking.service.title,item:booking,nextMove,needsAction:true}
 const home=screen('tabs/HomeTabScreen.js',{states:{3:0,4:[],8:[active],9:false}})
 const bookingLinks=home.all.filter(n=>(n.type==='TouchableOpacity'||n.type==='NavRow')&&n.props.accessibilityLabel?.startsWith(booking.service.title))
 // Work that needs you is in Needs attention only (On the go is waiting on others).
 assert.equal(bookingLinks.length,1);bookingLinks.forEach(n=>n.props.onPress())
 const expected=['ServiceBookingDetail',{booking,viewerRole:'provider'}]
 assert.deepEqual(home.calls,[expected]);assert.deepEqual(home.writes,[])
 // The work-stage count row was removed from Home; On the go lists the work.
 assert.equal(home.all.find(n=>n.props?.accessibilityLabel==='1 Active work'),undefined)
 const activity=screen('tabs/ActivityTabScreen.js',{states:{0:{role:'provider'},5:[booking],11:false},route:{homeFocus:'work'}})
 // Received bookings are a vertical stack of full-width work cards (docs/UI_PATTERNS.md), not a rail.
 assert.equal(activity.all.some(n=>n.type==='FlatList'),false)
 const card=activity.all.find(n=>typeof n.type==='function'&&n.props?.booking===booking);assert.ok(card);assert.equal(card.props.fullWidth,true);assert.equal(card.props.detailsOnly,true)
 const all=nodes(card.type(card.props)),controls=all.filter(n=>n.type==='TouchableOpacity')
 assert.deepEqual(controls.map(n=>n.props.accessibilityLabel),['View booking details'])
 controls[0].props.onPress();assert.deepEqual(activity.calls,[expected]);assert.deepEqual(activity.writes,[])
})
test('ordinary Activity Review request is navigation, with no quick acceptance API',()=>{
 const activity=screen('tabs/ActivityTabScreen.js',{states:{0:{role:'provider'},5:[booking],11:false}})
 const card=activity.all.find(n=>typeof n.type==='function'&&n.props?.booking===booking);assert.equal(card.props.fullWidth,true)
 const review=nodes(card.type(card.props)).find(n=>n.props?.accessibilityLabel==='Review request · '+booking.service.title)
 assert.ok(review);review.props.onPress();assert.equal(activity.calls.at(-1)[0],'ServiceBookingDetail');assert.deepEqual(activity.writes,[])
 assert.doesNotMatch(source('src/screens/tabs/ActivityTabScreen.js'),/apiConfirmBooking\(|Confirm booking/)
})
for(const status of ['pending','confirmed'])test(`focused ${status} grazing card exposes no mutation controls`,()=>{
 const activity=screen('tabs/ActivityTabScreen.js',{states:{11:false}})
 const writes=[],all=nodes(activity.card({booking:{...booking,status},viewerRole:'provider',detailsOnly:true,onPress(){},onDecline:()=>writes.push('decline'),onReady:()=>writes.push('complete')}))
 assert.deepEqual(all.filter(n=>n.type==='TouchableOpacity').map(n=>n.props.accessibilityLabel),['View booking details'])
 assert.deepEqual(writes,[])
})
test('acceptance requires an explicit confirmation and preserves the existing pending-state guard',async()=>{
 const detail=screen('ServiceBookingDetailScreen.js')
 const button=detail.all.find(n=>n.type==='Button'&&n.props.title==='Accept booking request')
 assert.ok(button);assert.equal(button.props.style.flexBasis,'100%')
 assert.deepEqual(detail.writes,[]);button.props.onPress();assert.deepEqual(detail.writes,[])
 const [title,message,options]=detail.alerts[0];assert.equal(title,'Accept booking request?');assert.match(message,/not confirming final payment/)
 assert.equal(options[0].style,'cancel');assert.equal(options[0].onPress,undefined)
 assert.equal(options[1].text,'Accept booking request');await options[1].onPress()
 assert.deepEqual(detail.writes,[['updateBookingStatus',booking.id,'confirmed',[lifecycle.BOOKING_STATUS.PENDING]]])
})
test('requesters, confirmed bookings and quote requests do not expose provider acceptance',()=>{
 for(const options of [{route:{viewerRole:'requester'}},{record:{...booking,status:'confirmed'}},{record:{...booking,service:{...booking.service,pricing_type:'quote_required'}}}]){
  const detail=screen('ServiceBookingDetailScreen.js',options)
  assert.ok(!detail.all.some(n=>n.type==='Button'&&n.props.title==='Accept booking request'))
  assert.deepEqual(detail.writes,[])
 }
})
test('web Activity already links to the full details route, and acceptance is explicitly labelled',()=>{
 const activity=source('provider-web/src/app/activity/page.tsx'),start=activity.indexOf('{shownBookings.length>0'),end=activity.indexOf('{shownThreads.length>0',start),bookings=activity.slice(start,end)
 assert.match(bookings,/href=\{'\/bookings\/'\+b.id\}/)
 assert.match(bookings,/View details & actions/);assert.doesNotMatch(bookings,/<ActionForm|respondBooking/)
 const detail=source('provider-web/src/app/activity/booking-details.tsx')
 assert.match(detail,/Accept booking request/);assert.match(detail,/This accepts the request and confirms the booking/)
})

test('confirmed grazing makes Chat primary and completion secondary without truncating controls',()=>{
 const detail=screen('ServiceBookingDetailScreen.js',{record:{...booking,status:'confirmed'}})
 const buttons=detail.all.filter(n=>n.type==='Button')
 const complete=buttons.find(n=>n.props.title==='Complete booking');assert.ok(complete);assert.equal(complete.props.variant,'secondary');assert.equal(complete.props.style.width,'100%')
 assert.ok(buttons.some(n=>n.props.title?.includes('Chat')))
 complete.props.onPress();const [title,message,options]=detail.alerts[0]
 assert.equal(title,'Complete grazing arrangement?');assert.match(message,/does not collect or record payment/)
 assert.deepEqual(options.map(o=>o.text),['Cancel','Complete & Relist','Complete & Close'])
 assert.equal(options[0].style,'cancel');assert.equal(options[0].onPress,undefined);assert.deepEqual(detail.writes,[])
})
for(const role of ['provider','requester'])test(`completed ${role} sees independent review or submitted state`,()=>{
 const opts={record:{...booking,status:'completed'},route:{viewerRole:role},states:{15:true}}
 const detail=screen('ServiceBookingDetailScreen.js',opts)
 assert.ok(detail.all.some(n=>n.type==='Button'&&n.props.title===(role==='provider'?'Review requester':'Leave a review')))
 const submitted=screen('ServiceBookingDetailScreen.js',{...opts,states:{15:true,12:{id:'own',rating:5,comment:'Great'}}})
 assert.ok(submitted.all.some(n=>n.type==='Button'&&n.props.title==='Edit review'))
 assert.ok(!submitted.all.some(n=>n.type==='Button'&&['Leave a review','Review requester'].includes(n.props.title)))
 const failed=screen('ServiceBookingDetailScreen.js',{...opts,states:{15:true,16:true}})
 assert.ok(failed.all.some(n=>n.type==='Button'&&n.props.title==='Retry loading review'))
 assert.ok(!failed.all.some(n=>n.type==='Button'&&['Leave a review','Review requester'].includes(n.props.title)))
})

for(const relist of [true,false])test(`completion sends only selected booking and relist=${relist}`,async()=>{
 const detail=screen('ServiceBookingDetailScreen.js',{record:{...booking,status:'confirmed'}})
 detail.all.find(n=>n.type==='Button'&&n.props.title==='Complete booking').props.onPress()
 const choice=detail.alerts[0][2].find(o=>o.text===(relist?'Complete & Relist':'Complete & Close'));await choice.onPress()
 assert.deepEqual(detail.writes,[['rpc','complete_grazing_arrangement',{p_booking_id:booking.id,p_relist:relist}]])
})

test('repeated review submissions share the existing save workflow and are guarded while in flight',async()=>{
 const detail=screen('ServiceBookingDetailScreen.js',{record:{...booking,status:'completed'},states:{15:true}})
 const modal=detail.all.find(n=>n.type==='ReviewModal');assert.ok(modal)
 await Promise.all([modal.props.onSubmit({rating:5,comment:'Great'}),modal.props.onSubmit({rating:5,comment:'Great'})])
 assert.equal(detail.writes.filter(w=>w[0]==='saveBookingReview').length,1)
 assert.ok(detail.alerts.some(a=>a[0]==='Review saved'))
})

// Expand the real shared Button so label/variant regressions cannot hide behind
// the screen harness's string component stubs.
const buttonExports={}
const buttonCode=require('@babel/core').transformSync(source('src/components/Button.js'),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
new Function('exports','require',buttonCode)(buttonExports,name=>{
 if(name==='react')return {__esModule:true,default:{}}
 if(name==='react/jsx-runtime')return {jsx,jsxs:jsx,Fragment:'Fragment'}
 if(name==='react-native')return {StyleSheet:{create:v=>v},...Object.fromEntries(['ActivityIndicator','Text','TouchableOpacity','View'].map(n=>[n,n]))}
 if(name==='../theme/tokens')return tokens
 if(name==='./Icon')return {__esModule:true,default:'Icon'}
 throw Error('Missing real Button dependency '+name)
})
const flattenStyle=value=>Object.assign({},...(Array.isArray(value)?value.flat(Infinity):[value]).filter(v=>v&&typeof v==='object'))
for(const platform of ['android','ios'])for(const status of ['confirmed','in_progress'])for(const role of ['provider','requester'])test(`${platform} ${role} ${status} grazing footer keeps real Chat label in an explicit full-width column`,()=>{
 const detail=screen('ServiceBookingDetailScreen.js',{platform,record:{...booking,status},route:{viewerRole:role}})
 const footer=detail.all.find(n=>n.type==='View'&&Array.isArray(n.props.style)&&flattenStyle(n.props.style).borderTopWidth===1&&flattenStyle(n.props.style).gap===10)
 assert.ok(footer);const layout=flattenStyle(footer.props.style)
 assert.equal(layout.flexDirection,'column');assert.equal(layout.flexWrap,'nowrap');assert.equal(layout.alignItems,'stretch');assert.equal(layout.paddingHorizontal,16)
 const actions=nodes(footer).filter(n=>n.type==='Button'),chat=actions[0]
 assert.equal(chat.props.title,'Chat');assert.equal(chat.props.variant,'primary')
 if(role==='provider'){assert.deepEqual(actions.map(n=>n.props.title),['Chat','Complete booking']);assert.equal(actions[1].props.variant,'secondary')}
 for(const action of actions){
  const button=buttonExports.default(action.props),buttonNodes=nodes(button),style=flattenStyle(button.props.style)
  assert.equal(style.width,'100%');assert.equal(style.alignSelf,'stretch');assert.equal(style.flexBasis,undefined);assert.equal(style.flex,undefined)
  assert.equal(style.flexShrink,0);assert.equal(style.minHeight,52)
  assert.ok(buttonNodes.some(n=>n.type==='Text'&&n.props.children===action.props.title))
 }
 const rendered=buttonExports.default(chat.props),label=nodes(rendered).find(n=>n.type==='Text')
 assert.equal(flattenStyle(rendered.props.style).backgroundColor,tokens.colors.primary)
 assert.equal(flattenStyle(label.props.style).color,tokens.colors.white);assert.equal(rendered.props.accessibilityLabel,'Chat')
 rendered.props.onPress();assert.equal(detail.calls[0][0],'Chat');assert.equal(detail.calls[0][1].bookingId,booking.id);assert.deepEqual(detail.writes,[])
})

test('completed customer can review a fresh booking without sending or copying private notes',async()=>{
 const current={id:'s',provider_id:'provider',is_active:true,kind:'grazing',pricing_type:'per_unit',unit_label:'head/week',rate:20}
 const record={...booking,service_id:'s',status:'completed',quantity:5,location_exact:true,location_name:'Previous farm',location_note:'Private access'}
 const run=async active=>{
  const client={from:()=>({select(){return this},eq(){return this},in(){return this},
   maybeSingle:async()=>({data:current}),limit:async()=>({data:active})})}
  const result=screen('ServiceBookingDetailScreen.js',{client,record,states:{1:'requester'}})
  const actions=result.all.find(n=>n.type==='SaveWork')
  assert.equal(actions.props.history.recordWork.source,'record:booking:booking')
  await result.all.find(n=>n.props.title==='Book again').props.onPress()
  return result
 }
 const result=await run([])
 assert.equal(result.calls[0][0],'BookingConfirm')
 const params=result.calls[0][1]
 assert.equal(params.quantity,5)
 assert.equal(params.service.rate,20)
 assert.equal(params.previousAddress,'Previous farm')
 assert.ok(!JSON.stringify(params).includes('Private access'))
 assert.deepEqual(result.writes,[])
 const duplicate=await run([{id:'active'}])
 assert.deepEqual(duplicate.calls,[])
 assert.match(duplicate.alerts[0][0],/active request/)
})

test('Save this work opens optional choices, with no writes from opening either draft',async()=>{
 const calls=[],writes=[],values=[]
 let at=0
 const react={useState(initial){const i=at++;return [values[i]??initial,value=>{values[i]=value}]}}
 const mods={'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},react,'react-native':{Text:'Text',View:'View'},
   './Button':{__esModule:true,default:'Button'},'../lib/supabase':{supabase:{}},
   '../../shared/trustedLocals':{setProviderSaved:async(_,owner,id)=>writes.push([owner,id])}}
 const code=require('@babel/core').transformSync(source('src/components/SaveWork.js'),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
 const mod={}
 new Function('exports','require',code)(mod,name=>mods[name])
 const props={owner:'owner',provider:'p',navigation:{getParent:()=>({navigate:(...args)=>calls.push(args)})},
  history:{recordWork:{name:'Firewood'}},reminder:{name:'Firewood'}}
 function buttons(){
  at=0
  return nodes(mod.default(props)).filter(node=>node.type==='Button').map(node=>node.props)
 }
 assert.deepEqual(buttons().map(b=>b.title),['Save this work'])
 buttons()[0].onPress()
 for(const title of ['Save to work history','Set maintenance reminder'])buttons().find(b=>b.title===title).onPress()
 assert.deepEqual(calls.map(c=>c[1].params.seed),[props.history,props.reminder])
 assert.deepEqual(writes,[])
 await buttons().find(b=>b.title==='Save provider to My People').onPress()
 assert.deepEqual(writes,[['owner','p']])
 assert.equal(buttons().find(b=>b.title==='Saved to My People').disabled,true)
})
