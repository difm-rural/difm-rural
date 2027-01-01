import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {localDate} from '../src/lib/quickPickDates.js'
import * as offers from '../shared/offers.ts'
import * as bookingCompletion from '../shared/bookingCompletion.ts'
import * as sharedFormatting from '../shared/formatting.js'
import * as sharedDates from '../shared/dates.ts'
import * as selectColumns from '../shared/selectColumns.ts'
import * as providerQuestions from '../shared/providerQuestions.ts'
import * as jobQuestions from '../shared/jobQuestions.ts'
import * as notSelected from '../shared/notSelected.ts'
import * as notInterested from '../shared/notInterested.ts'
import * as formatting from '../shared/formatting.js'
import * as dates from '../shared/dates.ts'
import * as requested from '../shared/requestedDate.ts'
import * as postingDates from '../shared/postingDates.ts'
import * as mapTarget from '../shared/jobMapTarget.ts'
import * as displayLocation from '../shared/displayLocation.ts'
import * as tokens from '../src/theme/tokens.js'
import {jobNextMove} from '../shared/nextMove.ts'
const require=createRequire(import.meta.url)
const source=readFileSync(new URL('../src/screens/JobDetailScreen.js',import.meta.url),'utf8')
const code=require('@babel/core').transformSync(source,{configFile:false,babelrc:false,plugins:['@babel/plugin-transform-react-jsx','@babel/plugin-transform-modules-commonjs']}).code
const nodes=value=>!value||typeof value!=='object'?[]:Array.isArray(value)?value.flatMap(nodes):[value,...nodes(value.props?.children)]
const text=node=>typeof node==='string'||typeof node==='number'?String(node):!node?'':Array.isArray(node)?node.map(text).join(''):text(node.props?.children)
// The location now shows in the LocationMap caption (or its fallback when no map can be drawn).
const shown=app=>app.text()+' '+app.all().filter(n=>n.type==='LocationMap').map(n=>(n.props.location?.label??'')+' '+text(n.props.fallback)).join(' ')
const baseJob={id:'job',requester_id:'owner',status:'open',title:'Repair the fence',description:'Repair the boundary fence.',category:'Fencing',price_type:'fixed',price:250,location_name:'10 Farm Road, Waitoki',location_area:'Waitoki',latitude:-36.5,longitude:174.5,hide_exact_location:true,materials_type:'provider',access_conditions:['dogs_on_property'],location_note:'Use the second gate',schedule_type:'flexible'}
const question=(id,answer=null)=>({id,asker_id:'p',question:'Question '+id,answer,created_at:'2026-11-22T01:00:00Z'})
const bid=id=>({id,provider_id:id,amount:200,status:'pending',pricing_type:'fixed'})
async function openScreen({saveDraft=async()=>'draft-send-id',receipt=null,review=null,schedule=null,stats={},providerName=null,job={},questions=[question('answered','Yes'),question('first'),question('second')],bids=[bid('p'),bid('q')],userId='owner',params={fromManage:true}}={}) {
 const db={job:{...baseJob,...job},questions:structuredClone(questions),bids:structuredClone(bids)}
 const log={scroll:[],updates:[],accept:[],alerts:[],navigate:[],replace:[],reads:[],timers:[],calendar:[],late:[],arrival:[],completed:[]}
 let focused=true,dirty=false,tree,slots=[],at=0,effects=[]
 const react={createElement:(type,props,...children)=>{if(type==='ScrollView'&&props?.ref)props.ref.current={scrollTo:value=>log.scroll.push(value)};return {type,props:{...props,children}}},
  useState:init=>{const i=at++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return [slots[i],next=>{const value=typeof next==='function'?next(slots[i]):next;if(!Object.is(value,slots[i])){slots[i]=value;dirty=true}}]},
  useRef:init=>{const i=at++;return slots[i]??=( {current:init})},
  useEffect:(fn,deps)=>{const i=at++,old=slots[i];if(!old||!deps||deps.some((v,n)=>!Object.is(v,old[n]))){slots[i]=deps??[];effects.push(fn)}}}
 const profiles=[...new Set(['owner','p','q',...bids.map(b=>b.provider_id)])].map(id=>({id,full_name:id==='owner'?'Requester':providerName || `Provider ${id}`}))
 const supabase={auth:{getUser:async()=>({data:{user:{id:userId}}})},from(table){
  let single=false,write=null,filters=[];log.reads.push(table)
  const result=()=>{
   if(write){log.updates.push({table,write,filters});if(table==='job_questions')db.questions=db.questions.map(q=>q.id===filters.find(([key])=>key==='id')?.[1]?{...q,...write}:q);return {data:table==='bids'&&single?{id:filters.find(([key])=>key==='id')?.[1]}:null,error:null}}
   const data=table==='job_withdrawals'?receipt:table==='jobs_public'?db.job:table==='profiles'?{id:userId,primary_role:'provider'}:table==='bids'?(receipt&&single?db.bids.find(b=>b.provider_id===userId):db.bids):table==='profiles_public'?(single?profiles[0]:profiles):(table==='job_questions'||table==='job_questions_public')?db.questions:single?null:[]
   return {data,error:null}
  }
  const query=new Proxy({},{get:(_,key)=>key==='then'?(resolve,reject)=>Promise.resolve(result()).then(resolve,reject):(...args)=>{if(key==='upsert')log.updates.push({table,upsert:args});if(key==='delete')log.updates.push({table,delete:true,filters});if(key==='insert')log.updates.push({table,insert:args[0]});if(key==='single'||key==='maybeSingle')single=true;if(key==='update')write=args[0];if(key==='eq')filters.push(args);return query}})
  return query
 }}
 const component=name=>({__esModule:true,default:name})
 const mocks={'../../shared/useOfferDraft':{useOfferDraft:()=>({ready:true,write:saveDraft,reopen(){}})},'../lib/draftId':{newJobId:()=>''},'../components/NativeDateTimePicker':{__esModule:true,default:'NativeDateTimePicker',openDateTimePicker:opts=>opts.onShow()},'../components/UnreadMessages':{useUnreadThreads:()=>null,UnreadMessages:'UnreadMessages'},'../components/JobCompletion':{useJobCompletion:job=>job.status==='completed'?{}:null,JobCompletion:'JobCompletion'},'../../shared/selectColumns':selectColumns,'../../shared/providerQuestions':providerQuestions,'../../shared/jobQuestions':jobQuestions,'../../shared/notSelected':notSelected,'../../shared/notInterested':notInterested,'../lib/badgeEvents':{requestBadgeRefresh(){}},'../lib/contactWarning':{confirmContactDetails:async()=>true},react,'react-native':{StyleSheet:{create:v=>v},Platform:{OS:'android'},Alert:{alert:(...v)=>log.alerts.push(v)},...Object.fromEntries(['View','Text','TextInput','TouchableOpacity','ScrollView','Image','KeyboardAvoidingView'].map(v=>[v,v]))},'@react-navigation/native':{useIsFocused:()=>focused},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'../context/UserContext':{useUser:()=>({refreshProfile(){}})},'../theme/tokens':tokens,'../lib/supabase':{supabase},'../lib/ownProfile':{loadOwnProfile:async()=>({data:{id:userId,primary_role:'provider'},error:null})},'../lib/roles':{canProvide:()=>true},'../lib/offers':offers,'../../shared/offers':offers,'../../shared/formatting.js':formatting,'../../shared/dates':dates,'../../shared/postingDates':postingDates,'../../shared/requestedDate':requested,'../../shared/jobMapTarget':mapTarget,'../../shared/displayLocation':displayLocation,'../lib/quickPickDates':{localDate},'../lib/analytics':{trackEvent(){}},'../lib/listingPerformance':{recordJobProviderView(){}},'../lib/providerStats':{fetchProviderStats:async()=>stats},'../lib/workSchedule':{fetchWorkSchedule:async()=>schedule,saveArrivalWindow:async args=>{log.arrival.push(args);schedule={arrival_start_at:args.start,arrival_end_at:args.end};return {data:schedule,error:null}},sendRunningLate:async args=>{log.late.push(args);return {error:null}},addWorkToPhoneCalendar:async args=>{log.calendar.push(args)},formatArrivalWindow:schedule=>schedule.arrival_start_at},'../lib/location':{stripPlusCode:v=>v,coarseSuburb:v=>v},'../lib/maps':{staticMapUrl:()=>'/map.png',staticMapPolygonUrl:()=>'/polygon.png'},'../lib/jobActions':{markJobComplete:async id=>{log.completed.push(id);db.job={...db.job,status:'completed'};return {error:null}},acceptBid:async(job,offer)=>{log.accept.push({job,offer});db.job={...db.job,status:'accepted'};db.bids=db.bids.map(b=>({...b,status:b.id===offer.id?'accepted':'rejected'}));return {error:null}}},'../lib/watchlist':{},'../lib/reviews':{loadReview:async()=>review},'../../shared/jobReviewStatus':{jobReviewStatus:()=>[]},'../../shared/paymentAcknowledgement':{paymentAcknowledgementAvailable:()=>true},'../lib/lifecycle':{jobStatusLabel:status=>status},'../lib/nextMove':{jobNextMove},'../../shared/jobInvitations':{ACTIVE_JOB_INVITATIONS:[]},'../lib/invites':{respondToJobInvitation:async()=>({})},'../lib/referrals':{fetchMyReferral:async()=>null,updateReferralStatus:async()=>({})},'../../shared/referrals':{firstName:(name,fallback='Someone')=>String(name??'').trim().split(/\s+/)[0]||fallback},'../components/JobPrimaryImage':{JobPrivateGallery:'JobPrivateGallery'},'../components/JobArrangementSummary':{JobArrangementSummary:'JobArrangementSummary',JobStatusNotice:'JobStatusNotice'}}
 const module={exports:{}}
 new Function('setInterval','setTimeout','clearTimeout','require','module','exports',code)((fn,ms)=>{log.poll={fn,ms}},(fn,ms)=>{const timer={fn,ms};log.timers.push(timer);return timer},()=>{},name=>{if(name in mocks)return mocks[name];if(name.includes('/components/'))return component(name.split('/').at(-1));throw new Error('Unexpected import '+name)},module,module.exports)
 const render=()=>{at=0;dirty=false;tree=module.exports.default({route:{params:{job:db.job,...params}},navigation:{getState:()=>({routeNames:['JobsBoard','JobDetail']}),popTo:name=>log.navigate.push([name]),navigate:(...args)=>log.navigate.push(args),replace:(...args)=>log.replace.push(args),goBack(){}}});const queue=effects;effects=[];queue.forEach(fn=>fn());return nodes(tree)}
 const settle=async()=>{for(let i=0;i<25;i++){if(dirty||!tree)render();await new Promise(resolve=>setImmediate(resolve))}return nodes(tree)}
 const app={db,log,render,settle,all:()=>nodes(tree),text:()=>text(tree),press:async label=>{const n=nodes(tree).find(n=>n.props?.accessibilityLabel===label||n.props?.title===label);assert.ok(n,label);await n.props.onPress();return settle()},type:async value=>{nodes(tree).find(n=>n.props?.accessibilityLabel==='Answer').props.onChangeText(value);return settle()},focus:async value=>{focused=value;dirty=true;return settle()}}
 await settle();return app
}
test('a previous provider sees the availability request without an open offer form',async()=>{
 const app=await openScreen({userId:'q',job:{status:'paused'},bids:[{...bid('q'),status:'rejected'}]})
 assert.ok(app.all().some(n=>n.type==='PausedJob'))
 assert.doesNotMatch(app.text(),/Not selected|Make an offer|Send offer/)
})

test('provider sees their withdrawal reason through reassignment, without the replacement or offer form',async()=>{
 const app=await openScreen({userId:'p',receipt:{reason:'Unavailable (tractor repair)'},bids:[bid('q')]})
 assert.match(app.text(),/You withdrew from this job/)
 assert.match(app.text(),/Unavailable \(tractor repair\)/)
 assert.match(app.text(),/reopened for offers/)
 app.db.job={...app.db.job,status:'accepted'}
 assert.equal(app.log.poll.ms,30000)
 app.log.poll.fn()
 await app.settle()
 assert.match(app.text(),/accepted another offer/)
 assert.match(app.text(),/tractor repair/)
 assert.doesNotMatch(app.text(),/reopened|Provider q|Make an offer|Farm Road/)
})
test('owner open: unanswered Q&A then offers then collapsed details, with one title and no map above actions',async()=>{
 const app=await openScreen();const all=app.all(),body=app.text()
 assert.ok(body.indexOf('Questions & Answers')<body.indexOf('Offer'))
 assert.ok(body.indexOf('Question first')<body.indexOf('2 Offers Received'))
 assert.ok(body.indexOf('Provider q')<body.indexOf('Job details'))
 assert.equal(body.split(baseJob.title).length-1,1)
 assert.ok(!body.includes('Repair the boundary fence.'));assert.ok(!body.includes('Question answered'))
 assert.equal(all.filter(n=>n.props?.accessibilityLabel?.startsWith('Accept offer from')).length,2)
 assert.equal(all.filter(n=>n.props?.accessibilityLabel==='View job location pin on map').length,0)
 assert.deepEqual(app.log.scroll,[])
 assert.ok(!app.log.reads.includes('jobs'),'location reads still use jobs_public')
})
test('Answer this question opens the existing reply input and posts to that question only',async()=>{
 const app=await openScreen();await app.press('Answer this question: Question second')
 const input=app.all().find(n=>n.props?.accessibilityLabel==='Answer');assert.equal(input.type,'TextInput');assert.equal(input.props.autoFocus,true)
 assert.equal(app.all().filter(n=>n.props?.accessibilityLabel==='Answer').length,1)
 await app.type('  Bring a post driver.  ');await app.press('Post answer')
 assert.equal(app.db.questions.find(q=>q.id==='second').answer,'Bring a post driver.')
 assert.equal(app.db.questions.find(q=>q.id==='first').answer,null)
 assert.equal(app.log.updates.length,1);assert.equal(app.log.updates[0].table,'job_questions');assert.ok(app.log.updates[0].write.answered_at)
 assert.equal(app.log.scroll.length,0,'posting does not steal scroll')
})
test('offer confirmation and acceptance work while unanswered questions remain',async()=>{
 const app=await openScreen();await app.press('Accept offer from Provider q')
 assert.equal(app.log.alerts.at(-1)[0],'Accept Offer');assert.equal(app.log.accept.length,0)
 await app.log.alerts.at(-1)[2].find(button=>button.text==='Accept').onPress();await app.settle()
 assert.equal(app.log.accept[0].offer.id,'q');assert.equal(app.db.job.status,'accepted');assert.equal(app.log.updates.length,0)
 assert.ok(app.db.questions.some(q=>!q.answer))
 assert.ok(app.all().some(n=>n.props?.accessibilityLabel==='Job details'),'accepted requester has compact details')
})
test('details expand/collapse preserves requester exact location, map, materials, timing and answered history',async()=>{
 const app=await openScreen();await app.press('Job details')
 for(const value of [baseJob.description,baseJob.location_name,'Provider to supply materials','Dogs on property','Use the second gate','Flexible','Question answered','Yes'])assert.ok(shown(app).includes(value),value)
 assert.ok(app.all().some(n=>n.props?.accessibilityLabel==='View job location pin on map'))
 await app.press('View job location pin on map');assert.equal(app.log.navigate.at(-1)[0],'JobMap');assert.equal(app.log.navigate.at(-1)[1].job.location_name,baseJob.location_name)
 await app.press('Job details');assert.ok(!app.text().includes(baseJob.description))
})
test('old question links send the owner to Manage job (Q&A view retired); ordinary entry stays',async()=>{
 const app=await openScreen({params:{fromManage:true,focusQuestions:true}})
 assert.equal(app.log.replace.length,1);assert.equal(app.log.replace[0][0],'ManageTask');assert.equal(app.log.replace[0][1].focus,'questions')
 const accepted=await openScreen({job:{status:'accepted'},params:{focusQuestions:true}});assert.equal(accepted.log.replace.length,0)
 const provider=await openScreen({userId:'p',params:{focusQuestions:true}});assert.equal(provider.log.replace.length,0)
 const normal=await openScreen({params:{}});assert.equal(normal.log.scroll.length,0);assert.equal(normal.log.replace.length,0)
 const empty=await openScreen({questions:[],bids:[]});assert.equal(empty.log.scroll.length,0);assert.ok(empty.text().includes('Job details'));assert.ok(empty.all().some(n=>n.props?.title==='No offers yet'))
 const answered=await openScreen({questions:[question('done','Yes')]});assert.ok(!answered.text().includes('Questions & Answers'));await answered.press('Job details');assert.ok(answered.text().includes('Question done'))
})
test('provider open layout, questions workflow and hidden-location rules are preserved',async()=>{
 const app=await openScreen({userId:'viewer',job:{location_name:null,latitude:-36.5,longitude:174.5,location_exact:false}})
 assert.ok(app.text().indexOf(baseJob.description)<app.text().indexOf('Questions & Answers'))
 assert.ok(app.text().includes('Question answered'));assert.ok(app.text().includes('Question first'))
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel==='Job details'))
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel?.startsWith('Answer this question')))
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel?.startsWith('Accept offer from')))
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel==='View job location pin on map'))
 assert.ok(!app.all().some(n=>n.props?.title==='Message privately'))
 assert.match(app.text(),/once invited or after posting a question or making an offer/)
 await app.press('Ask publicly');assert.ok(app.all().some(n=>n.props?.accessibilityLabel==='Your question'))
})
for(const status of ['in_progress','awaiting_completion','completed','cancelled'])test('requester '+status+' keeps the existing expanded layout',async()=>{
 const app=await openScreen({job:{status},bids:[]});assert.ok(app.text().includes(baseJob.description));assert.ok(!app.all().some(n=>n.props?.accessibilityLabel==='Job details'));assert.equal(app.log.scroll.length,0)
})
test('long mobile content keeps the same available reply and offer actions',async()=>{
 const app=await openScreen({job:{title:'Long job title '.repeat(30)},questions:[{...question('long'),question:'Long provider question '.repeat(30)}]})
 assert.equal(app.all().filter(n=>n.props?.accessibilityLabel?.startsWith('Answer this question')).length,1)
 assert.equal(app.all().filter(n=>n.props?.accessibilityLabel?.startsWith('Accept offer from')).length,2)
 const scroll=app.all().find(n=>n.type==='ScrollView'&&n.props.ref);assert.equal(scroll.props.keyboardShouldPersistTaps,'handled')
})


const acceptedOffer={...bid('q'),status:'accepted',amount:375,message:'Agreed work specifics',estimated_duration:'Half a day',payment_method:'cash',payment_sorted_at:null,payment_sorted_by:null}
test('accepted requester shows only the accepted provider, correct agreed amount, reputation and primary chat before payment',async()=>{
 const app=await openScreen({job:{status:'accepted'},bids:[{...bid('p'),status:'rejected'},acceptedOffer],stats:{q:{ratingCount:12,ratingAvg:4.8,jobsDone:18}}})
 assert.ok(app.text().includes('Your provider'));assert.ok(!app.text().includes('Offer Received'));assert.ok(!app.text().includes('Provider p'))
 assert.ok(app.text().includes('Original offer: $375'));assert.ok(app.text().includes('4.8 (12)'));assert.ok(app.text().includes('18 done'))
 const all=app.all(),chat=all.find(n=>n.props?.title==='Chat with Provider'),payment=all.find(n=>n.type==='JobPaymentHandoff')
 assert.equal(chat.props.variant,'primary');assert.equal(payment,undefined)
 assert.equal(all.filter(n=>n.type==='NextMoveBanner').length,1)
 assert.ok(!app.text().includes('Status: ACCEPTED'));assert.ok(!app.text().includes(baseJob.description));assert.ok(!app.text().includes('Agreed work specifics'))
 await app.press('Chat with Provider');assert.deepEqual(app.log.navigate.at(-1),['Chat',{jobId:'job',jobTitle:baseJob.title,otherUserId:'q',otherUserName:'Provider q'}])
 await app.press('View provider profile');assert.deepEqual(app.log.navigate.at(-1),['ProviderProfile',{providerId:'q'}])
})
test('accepted details preserve exact location, mapped area and supporting fields without a second title/category',async()=>{
 const area=[{latitude:-36.5,longitude:174.5},{latitude:-36.6,longitude:174.5},{latitude:-36.5,longitude:174.6}]
 const app=await openScreen({job:{status:'accepted',area_polygon:area,area_hectares:12},bids:[acceptedOffer]})
 await app.press('Job details');assert.ok(app.text().includes('Agreed work specifics'));assert.ok(shown(app).includes(baseJob.location_name));assert.ok(app.text().includes(baseJob.description));assert.ok(app.text().includes('Provider to supply materials'));assert.ok(app.text().includes('Flexible'))
 assert.equal(app.text().split(baseJob.title).length-1,1);assert.equal(app.text().split(baseJob.category).length-1,1)
 await app.press('View job location pin on map');assert.deepEqual(app.log.navigate.at(-1)[1].job.area_polygon,area)
 await app.press('Job details');assert.ok(!shown(app).includes(baseJob.location_name))
})
test('arrival status uses existing lifecycle logic independently of payment acknowledgement',async()=>{
 for(const sorted of [null,'2026-11-23T00:00:00Z']){
  const app=await openScreen({job:{status:'accepted'},bids:[{...acceptedOffer,payment_sorted_at:sorted,payment_sorted_by:sorted?'owner':null}],schedule:{arrival_start_at:'2099-01-01T03:00:00Z'}})
  const banner=app.all().find(n=>n.type==='NextMoveBanner');assert.match(banner.props.nextMove.label,/Scheduled|Job confirmed/)
  assert.equal(app.all().find(n=>n.type==='JobPaymentHandoff'),undefined)
  const arrangement=app.all().find(n=>n.type==='JobArrangementSummary');assert.equal(arrangement.props.arrival,'2099-01-01T03:00:00Z')
 }
})
test('successful acceptance feedback expires while provider coordination remains visible',async()=>{
 const app=await openScreen();await app.press('Accept offer from Provider q');await app.log.alerts.at(-1)[2].find(b=>b.text==='Accept').onPress();await app.settle()
 assert.ok(app.all().some(n=>n.type==='JobStatusNotice'&&text(n)==='Offer accepted.'))
 assert.equal(app.log.timers.at(-1).ms,4000);app.log.timers.at(-1).fn();await app.settle()
 assert.ok(!app.all().some(n=>n.type==='JobStatusNotice'&&text(n)==='Offer accepted.'));assert.ok(app.text().includes('Your provider'))
})
test('accepted requester long names and prices can wrap vertically without a fixed line limit',async()=>{
 const app=await openScreen({job:{status:'accepted'},bids:[{...acceptedOffer,amount:1234567}],providerName:'Long provider name '.repeat(20)})
 const name=app.all().find(n=>n.type==='Text'&&text(n)==='Long provider name '.repeat(20));assert.equal(name.props.numberOfLines,undefined)
 const price=app.all().find(n=>n.type==='Text'&&text(n).startsWith('Original offer:'));assert.equal(price.props.numberOfLines,undefined)
})

test('accepted provider keeps the existing provider-specific coordination view',async()=>{
 const app=await openScreen({job:{status:'accepted'},bids:[acceptedOffer],userId:'q'})
 assert.ok(!app.text().includes('Your provider'));assert.ok(app.all().some(n=>n.props?.accessibilityLabel==='Job details'))
 assert.ok(app.all().some(n=>n.type==='ConfirmJobSheet'));assert.ok(!app.log.timers.length)
})

test('provider summary badges wrap within narrow-screen padding without truncating status',async()=>{
 const app=await openScreen({job:{status:'cancelled',category:'Animals & Farm Sitting'},bids:[acceptedOffer],userId:'q'})
 const all=app.all(),category=all.find(n=>n.type==='Text'&&text(n)==='Category: Animals & Farm Sitting')
 const header=all.find(n=>n.type==='View'&&nodes(n.props.children).includes(category)&&n.props.style?.flexWrap==='wrap')
 assert.ok(header,'provider-only badge row wraps')
 const flatten=value=>Object.assign({},...([value].flat(Infinity).filter(Boolean)))
 const badge=nodes(header).find(n=>n.type==='View'&&flatten(n.props.style).maxWidth==='100%')
 const status=nodes(badge).find(n=>n.type==='Text')
 assert.equal(text(status),'cancelled')
 assert.equal(status.props.numberOfLines,undefined);assert.equal(status.props.ellipsizeMode,undefined)
 assert.equal(header.props.style.alignItems,'flex-start')
 for(const item of [category,badge]){
  const style=flatten(item.props.style);assert.equal(style.maxWidth,'100%');assert.equal(style.minWidth,0);assert.equal(style.flexShrink,1)
 }
 const card=all.find(n=>n.type==='View'&&n.props.style?.borderWidth===1.5&&nodes(n).includes(header))
 const scroll=all.find(n=>n.type==='ScrollView'&&nodes(n).includes(card))
 assert.equal(scroll.props.style.padding,16);assert.equal(card.props.style.padding,16)

})

test('provider Release 2 unconfirmed: primary confirmation, compact summary, details and existing confirm sheet',async()=>{
 const app=await openScreen({job:{status:'accepted'},bids:[acceptedOffer],userId:'q'})
 assert.ok(app.text().includes('Confirm your arrival time'));assert.ok(!app.text().includes('Your offer was accepted'))
 assert.equal(app.text().split(baseJob.title).length-1,1);assert.ok(!app.text().includes(baseJob.description))
 const confirm=app.all().find(n=>n.props?.title==='Confirm job');assert.equal(confirm.props.variant,undefined)
 await app.press('Confirm the job');const sheet=app.all().find(n=>n.type==='ConfirmJobSheet');assert.equal(sheet.props.visible,true);assert.equal(sheet.props.bidId,'q');assert.equal(sheet.props.amount,375)
 await sheet.props.onClose();await app.settle();assert.equal(app.all().find(n=>n.type==='ConfirmJobSheet').props.visible,false)
 await app.press('Job details');assert.ok(app.text().includes(baseJob.description));assert.ok(shown(app).includes(baseJob.location_name));assert.ok(app.text().includes('Provider to supply materials'))
 await app.press('View job location pin on map');assert.equal(app.log.navigate.at(-1)[0],'JobMap');await app.press('Job details');assert.ok(!app.text().includes(baseJob.description))
})
test('provider scheduled: one arrival summary, ordered actions and scheduling controls',async()=>{
 const app=await openScreen({job:{status:'accepted'},bids:[acceptedOffer],userId:'q',schedule:{arrival_start_at:'2099-01-01T03:00:00Z',arrival_end_at:'2099-01-01T04:00:00Z'}})
 assert.ok(app.text().includes('Scheduled'));assert.equal(app.text().split('2099-01-01T03:00:00Z').length-1,1)
 const buttons=app.all().filter(n=>n.type==='Button').map(n=>n.props.title)
 // Before the arrival day: Chat is the main action, Mark as completed a full outlined
 // button, then Directions and More side by side.
 assert.deepEqual(buttons.slice(0,4),['Chat with Requester','Finished early?','Directions','More'])
 await app.press('Chat with Requester');assert.equal(app.log.navigate.at(-1)[0],'Chat')
 await app.press('Directions');assert.equal(app.log.navigate.at(-1)[0],'JobMap')
 await app.press('More actions')
 await app.press('Add to phone calendar');assert.equal(app.log.calendar.length,1)
 await app.press('Change arrival time');const sheet=app.all().find(n=>n.type==='ArrivalWindowModal');assert.equal(sheet.props.visible,true)
 await sheet.props.onSave('2099-01-02T03:00:00Z','2099-01-02T04:00:00Z');await app.settle();assert.equal(app.log.arrival[0].jobId,'job');assert.ok(app.text().includes('2099-01-02T03:00:00Z'))
 // "Running late" was removed (delays go in chat).
 assert.ok(!app.all().some(n=>n.type==='Button'&&/running late/i.test(n.props.title||'')))
})
test('completion cancellation writes nothing; completion remains available before future arrival, then prioritises review and payment',async()=>{
 const app=await openScreen({job:{status:'accepted'},bids:[acceptedOffer],userId:'q',schedule:{arrival_start_at:'2099-01-01T03:00:00Z'}})
 // Before the arrival day, Mark as completed is still available under More.
 await app.press('More actions')
 await app.press('Mark job as completed');let sheet=app.all().find(n=>n.type==='MarkCompleteSheet');assert.equal(sheet.props.visible,true)
 await sheet.props.onClose();await app.settle();assert.deepEqual(app.log.completed,[])
 await app.press('Job details');await app.press('Mark job as completed');sheet=app.all().find(n=>n.type==='MarkCompleteSheet');await sheet.props.onConfirm();await app.settle()
 assert.deepEqual(app.log.completed,['job']);assert.ok(app.text().includes('Work completed'));assert.ok(!app.text().includes('Your offer was accepted'));assert.ok(!app.text().includes(baseJob.description))
 assert.equal(app.all().find(n=>n.type==='Button').props.title,'Review requester');await app.press('Review requester');assert.equal(app.all().find(n=>n.type==='ReviewModal').props.visible,true)
 const payment=app.all().find(n=>n.type==='JobPaymentHandoff');assert.equal(payment.props.bidId,'q');assert.equal(payment.props.canUpdate,true);assert.equal(payment.props.canEditMethod,false)
})
test('completed provider preserves reviewed state, payment attribution and secondary navigation',async()=>{
 const app=await openScreen({job:{status:'completed'},bids:[{...acceptedOffer,payment_sorted_at:'2026-11-23',payment_sorted_by:'q'}],userId:'q',review:{rating:5,comment:'Great'}})
 const review=app.all().find(n=>n.props?.accessibilityLabel==='Edit requester review');assert.equal(review.props.variant,'secondary')
 const payment=app.all().find(n=>n.type==='JobPaymentHandoff');assert.equal(payment.props.sortedBy,'q');assert.equal(payment.props.sortedAt,'2026-11-23')
 // Finished work needs no directions.
 assert.equal(app.all().find(n=>n.props?.title==='Navigate to job'),undefined)
 assert.ok(app.text().includes('Work completed'))
})

function loadMarkCompleteSheet(){
 const src=readFileSync(new URL('../src/components/MarkCompleteSheet.js',import.meta.url),'utf8')
 const compiled=require('@babel/core').transformSync(src,{configFile:false,babelrc:false,plugins:['@babel/plugin-transform-react-jsx','@babel/plugin-transform-modules-commonjs']}).code
 const module={exports:{}}
 const mocks={'../components/JobCompletion':{useJobCompletion:job=>job.status==='completed'?{}:null,JobCompletion:'JobCompletion'},react:{createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:v=>[v,()=>{}]},'react-native':{Modal:'Modal',View:'View',Text:'Text',TouchableOpacity:'TouchableOpacity',StyleSheet:{create:v=>v}},'./Button':{__esModule:true,default:'Button'},'./NativeDateTimePicker':{__esModule:true,default:'NativeDateTimePicker',openDateTimePicker(){}},'../theme/tokens':tokens,'../../shared/formatting.js':sharedFormatting,'../../shared/dates':sharedDates,'../../shared/bookingCompletion':bookingCompletion}
 new Function('require','module','exports',compiled)(name=>{if(!(name in mocks))throw Error('Missing '+name);return mocks[name]},module,module.exports)
 return module.exports.default
}

test('completion sheet uses the requested wording and full-width stacked buttons',()=>{
 let cancelled=0,completed=0
 const tree=loadMarkCompleteSheet()({visible:true,busy:false,onClose:()=>cancelled++,onConfirm:()=>completed++})
 assert.ok(text(tree).includes('Mark job as complete?'));assert.ok(text(tree).includes("Confirm that you've finished the work. The requester will be notified and can leave a review."))
 const buttons=nodes(tree).filter(n=>n.type==='Button');assert.deepEqual(buttons.map(n=>n.props.title),['Not yet','Complete job'])
 assert.ok(buttons.every(n=>n.props.style.alignSelf==='stretch'))
 const row=nodes(tree).find(n=>n.type==='View'&&nodes(n).includes(buttons[0])&&n.props.style?.gap===12&&n.props.style?.backgroundColor===undefined)
 assert.notEqual(row.props.style.flexDirection,'row');buttons[0].props.onPress();assert.equal(cancelled,1);assert.equal(completed,0);buttons[1].props.onPress();assert.equal(completed,1)
})

test('bookings: the sheet shows the prefilled work day, warns when it is still ahead, and needs a day',()=>{
 const Sheet=loadMarkCompleteSheet(),base={visible:true,busy:false,onClose(){},onConfirm(){},title:'Mark this booking complete?',confirmLabel:'Complete booking',onWorkDateChange(){}}
 let tree=Sheet({...base,workDate:'2026-12-10'})
 assert.ok(text(tree).includes('Work done on: '))
 assert.ok(text(tree).includes(sharedFormatting.formatWorkDate('2026-12-10')))
 assert.ok(!text(tree).includes("That day hasn't come yet"))
 assert.equal(nodes(tree).find(n=>n.type==='Button'&&n.props.title==='Complete booking').props.disabled,false)
 tree=Sheet({...base,workDate:'2099-01-02',arrivalAt:'2099-01-02T20:00:00Z'})
 assert.ok(text(tree).includes(bookingCompletion.WORK_DATE_AHEAD_TEXT))
 // One warning, not two.
 assert.ok(!text(tree).includes('This was booked for'))
 tree=Sheet({...base,workDate:null})
 assert.equal(nodes(tree).find(n=>n.type==='Button'&&n.props.title==='Complete booking').props.disabled,true)
 // Jobs (no onWorkDateChange): no date row, arrival warning as before.
 tree=Sheet({visible:true,busy:false,onClose(){},onConfirm(){},arrivalAt:'2099-01-02T20:00:00Z'})
 assert.ok(!text(tree).includes('Work done on'))
 assert.ok(text(tree).includes('This was booked for'))
})

for(const status of ['open','accepted','completed','cancelled'])test('provider '+status+' uses one full multiline job heading',async()=>{
 const title='Repair fencing along the lower paddock and stream boundary '.repeat(3)
 const app=await openScreen({job:{status,title},bids:status==='open'?[]:[acceptedOffer],userId:'q'})
 assert.equal(app.text().split(title).length-1,1)
 const heading=app.all().find(n=>n.type==='Text'&&n.props.accessibilityRole==='header');assert.equal(text(heading),title);assert.equal(heading.props.numberOfLines,undefined)
})

test('accepted, not yet confirmed: Confirm is the only main action; no completion or payment buttons yet',async()=>{
 const app=await openScreen({job:{status:'accepted'},bids:[acceptedOffer],userId:'q'})
 const titles=app.all().filter(n=>n.type==='Button').map(n=>n.props.title)
 assert.ok(titles.includes('Confirm job'));assert.ok(titles.includes('Chat'));assert.ok(titles.includes('Directions'))
 for(const gone of ['Mark as completed','View requester profile','Navigate to job'])assert.ok(!titles.includes(gone),gone)
 assert.equal(app.all().find(n=>n.type==='JobPaymentHandoff'),undefined)
 assert.ok(!app.text().includes('when you confirm the job'))
})

test('on the arrival day, Mark as completed becomes the main action',async()=>{
 const app=await openScreen({job:{status:'accepted'},bids:[acceptedOffer],userId:'q',schedule:{arrival_start_at:'2020-01-01T03:00:00Z'}})
 const buttons=app.all().filter(n=>n.type==='Button')
 assert.equal(buttons[0].props.title,'Mark as completed');assert.notEqual(buttons[0].props.variant,'secondary')
 assert.deepEqual(buttons.slice(1,4).map(b=>b.props.title),['Chat','Directions','More'])
})

// Provider side: their own question answered after their offer.
const mine=(id,answer=null,answeredAt=null)=>({id,job_id:'job',asker_id:'p',question:'Question '+id,answer,answered_at:answeredAt,created_at:'2026-11-22T01:00:00Z'})
test('provider: an answer after your offer shows "No change needed" next to Edit offer; tapping it saves and clears',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[{...bid('p'),created_at:'2026-11-22T00:00:00Z'}],questions:[mine('mq','Yes, gate is open','2026-11-23T00:00:00Z')]})
 assert.ok(app.all().some(n=>n.props?.accessibilityLabel==='Edit your offer'))
 assert.match(app.text(),/Your question was answered/)
 await app.press('No change needed to your offer')
 assert.deepEqual(app.log.updates.filter(u=>u.upsert).map(u=>[u.table,u.upsert[0],u.upsert[1]]),[['job_answer_checks',{provider_id:'p',job_id:'job',choice:'no_change'},{onConflict:'provider_id,job_id'}]])
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel==='No change needed to your offer'))
})
test('provider: an offer edited after the answer needs no check',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[{...bid('p'),created_at:'2026-11-22T00:00:00Z',edited_at:'2026-11-24T00:00:00Z'}],questions:[mine('mq','Yes','2026-11-23T00:00:00Z')]})
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel==='No change needed to your offer'))
})
test('provider: focus=answer scrolls to your answered question and highlights it',async()=>{
 const app=await openScreen({userId:'p',params:{focus:'answer',questionId:'mq'},bids:[],questions:[mine('other'),mine('mq','Yes','2026-11-23T00:00:00Z')]})
 const section=app.all().find(n=>n.type==='View'&&n.props?.onLayout&&text(n).startsWith('Questions & Answers'))
 section.props.onLayout({nativeEvent:{layout:{y:400}}})
 const cards=app.all().filter(n=>n.type==='View'&&n.props?.onLayout&&n!==section&&/Question (other|mq)/.test(text(n)))
 cards.forEach((card,i)=>card.props.onLayout({nativeEvent:{layout:{y:100*(i+1)}}}))
 app.log.timers.filter(t=>t.ms===50).forEach(t=>t.fn())
 assert.deepEqual(app.log.scroll,[{y:400+200-12,animated:true}])
})

test('provider, no offer: "Not interested" under the answer asks first, saves not_offering privately, and Undo brings the offer form back',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[],questions:[mine('mq','Yes','2026-11-23T00:00:00Z')]})
 assert.ok(app.all().some(n=>n.props?.accessibilityLabel==='Make an offer'))
 await app.all().find(n=>n.props?.accessibilityLabel==='Not interested').props.onPress()
 const [title,body,buttons]=app.log.alerts.at(-1)
 assert.equal(title,'Not interested in this job?');assert.match(body,/isn't told/)
 assert.equal(app.log.updates.filter(u=>u.upsert).length,0,'nothing saved before confirming')
 await buttons.find(b=>b.text==='Yes, not interested').onPress();await app.settle()
 assert.deepEqual(app.log.updates.filter(u=>u.upsert).map(u=>u.upsert[0]),[{provider_id:'p',job_id:'job',choice:'not_offering'}])
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel==='Not interested'))
 assert.match(app.text(),/You passed on this job/)
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel==='Submit offer'),'the offer form is hidden')
 // Nothing public: the only write is your own job_answer_checks row.
 assert.deepEqual([...new Set(app.log.updates.map(u=>u.table))],['job_answer_checks'])
 await app.press('Undo: You passed on this job')
 const del=app.log.updates.find(u=>u.delete)
 assert.equal(del.table,'job_answer_checks');assert.deepEqual(del.filters,[['provider_id','p'],['job_id','job'],['choice','not_offering']])
 // The offer form is back and submits as usual.
 app.all().find(n=>n.props?.accessibilityLabel==='Line item 1 amount').props.onChangeText('180');await app.settle()
 await app.press('Submit offer')
 const insert=app.log.updates.find(u=>u.insert)
 assert.equal(insert.table,'bids');assert.equal(insert.insert.amount,180);assert.equal(insert.insert.provider_id,'p')
 assert.deepEqual(app.log.alerts.map(a=>a[0]),['Not interested in this job?'],'only the confirm, no errors')
})
test('provider: "No change needed" saves choice no_change',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[{...bid('p'),created_at:'2026-11-22T00:00:00Z'}],questions:[mine('mq','Yes','2026-11-23T00:00:00Z')]})
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel==='Not interested'),'only without an offer')
 await app.press('No change needed to your offer')
 assert.equal(app.log.updates.find(u=>u.upsert).upsert[0].choice,'no_change')
})
test('provider: a closed job shows no answer prompt',async()=>{
 for(const status of ['accepted','cancelled','completed']){
  const app=await openScreen({userId:'p',params:{},job:{status},bids:[],questions:[mine('mq','Yes','2026-11-23T00:00:00Z')]})
  assert.ok(!app.all().some(n=>['Not interested','No change needed to your offer'].includes(n.props?.accessibilityLabel)),status)
 }
})

// ── "Quote provided separately" price basis ──────────────────────────────
const chip=(app,label)=>app.all().find(n=>n.type==='TouchableOpacity'&&text(n)===label)
const field=(app,label)=>app.all().find(n=>n.props?.accessibilityLabel===label)
const offerFormHidden=app=>({lineItems:!field(app,'Line item 1 amount'),addLine:!/\+ Add line item/.test(app.text()),materials:!/how are they priced\?/.test(app.text())})
test('offer form: "Quote provided separately" is the 5th chip after Estimate and hides price lines and materials',async()=>{
 const app=await openScreen({userId:'p',params:{},job:{materials_type:'provider'},bids:[],questions:[]})
 const labels=app.all().filter(n=>n.type==='TouchableOpacity'&&offers.OFFER_PRICING_TYPES.some(o=>o.label===text(n))).map(text)
 assert.deepEqual(labels,['Fixed price','Hourly rate','Per unit','Estimate','Quote provided separately'])
 assert.deepEqual(offerFormHidden(app),{lineItems:false,addLine:false,materials:false})
 await chip(app,'Quote provided separately').props.onPress();await app.settle()
 assert.deepEqual(offerFormHidden(app),{lineItems:true,addLine:true,materials:true})
 assert.ok(field(app,'Quote total, optional'))
 assert.match(app.text(),/How was it sent\?/)
 assert.match(app.text(),new RegExp(offers.SEPARATE_QUOTE_HELP.replace(/[.?]/g,'\\$&')))
 for(const label of ['Quote sent by email','Quote sent by in person','Quote sent by message'])assert.ok(field(app,label),label)
 assert.ok(app.all().some(n=>n.type==='TextInput'&&n.props.placeholder==='e.g. As discussed on site, quote emailed to you'))
 // Estimate is unchanged: price lines come back.
 await chip(app,'Estimate').props.onPress();await app.settle()
 assert.deepEqual(offerFormHidden(app),{lineItems:false,addLine:false,materials:false})
})
test('offer form: separate quote without a total inserts amount null, the sent-via and no price lines',async()=>{
 const app=await openScreen({userId:'p',params:{},job:{materials_type:'provider'},bids:[],questions:[]})
 await chip(app,'Quote provided separately').props.onPress();await app.settle()
 await app.press('Quote sent by email')
 await app.press('Submit offer')
 const insert=app.log.updates.find(u=>u.insert).insert
 assert.deepEqual({amount:insert.amount,pricing_type:insert.pricing_type,quote_sent_via:insert.quote_sent_via,line_items:insert.line_items,materials:insert.materials},{amount:null,pricing_type:'separate_quote',quote_sent_via:'email',line_items:null,materials:null})
 assert.deepEqual(app.log.alerts,[])
})
test('offer form: separate quote with a total inserts the total',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[],questions:[]})
 await chip(app,'Quote provided separately').props.onPress();await app.settle()
 field(app,'Quote total, optional').props.onChangeText('1200');await app.settle()
 await app.press('Quote sent by in person')
 await app.press('Submit offer')
 const insert=app.log.updates.find(u=>u.insert).insert
 assert.equal(insert.amount,1200);assert.equal(insert.quote_sent_via,'in_person')
})
test('offer form: separate quote needs "How was it sent?" and a positive total if one is given',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[],questions:[]})
 await chip(app,'Quote provided separately').props.onPress();await app.settle()
 await app.press('Submit offer')
 assert.deepEqual(app.log.alerts.at(-1),['Check your quote','Choose how the quote was sent.'])
 await app.press('Quote sent by message')
 field(app,'Quote total, optional').props.onChangeText('0');await app.settle()
 await app.press('Submit offer')
 assert.deepEqual(app.log.alerts.at(-1),['Check your quote','Enter a quote total above $0, or leave it blank.'])
 assert.ok(!app.log.updates.some(u=>u.insert),'nothing saved')
})
test('editing an offer switches to a separate quote and back',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[{...bid('p'),line_items:[{label:'Fixed price',amount:200}]}],questions:[]})
 await app.press('Edit your offer')
 await chip(app,'Quote provided separately').props.onPress();await app.settle()
 await app.press('Quote sent by email')
 await app.press('Update offer')
 const toQuote=app.log.updates.filter(u=>u.write&&u.table==='bids').at(-1).write
 assert.deepEqual({amount:toQuote.amount,pricing_type:toQuote.pricing_type,quote_sent_via:toQuote.quote_sent_via,line_items:toQuote.line_items},{amount:null,pricing_type:'separate_quote',quote_sent_via:'email',line_items:null})
 assert.deepEqual(app.log.alerts.at(-1)[0],'Offer updated')

 const back=await openScreen({userId:'p',params:{},bids:[{...bid('p'),amount:null,pricing_type:'separate_quote',quote_sent_via:'email',line_items:null}],questions:[]})
 await back.press('Edit your offer')
 assert.ok(field(back,'Quote sent by email').props.accessibilityState.checked,'saved sent-via is loaded')
 await chip(back,'Fixed price').props.onPress();await back.settle()
 field(back,'Line item 1 amount').props.onChangeText('300');await back.settle()
 await back.press('Update offer')
 const toFixed=back.log.updates.filter(u=>u.write&&u.table==='bids').at(-1).write
 assert.equal(toFixed.amount,300);assert.equal(toFixed.pricing_type,'fixed');assert.equal(toFixed.quote_sent_via,null);assert.equal(toFixed.line_items.length,1)
})
test('job page shows a separate quote as "See quote" or its total, plus how it was sent',async()=>{
 const mineNoTotal=await openScreen({userId:'p',params:{},bids:[{...bid('p'),amount:null,pricing_type:'separate_quote',quote_sent_via:'email'}],questions:[]})
 assert.match(mineNoTotal.text(),/See quote/);assert.match(mineNoTotal.text(),/Quote provided separately · Email/)
 const mineTotal=await openScreen({userId:'p',params:{},bids:[{...bid('p'),amount:1200,pricing_type:'separate_quote',quote_sent_via:'in_person'}],questions:[]})
 assert.match(mineTotal.text(),/\$1,200/);assert.match(mineTotal.text(),/Quote provided separately · In person/);assert.doesNotMatch(mineTotal.text(),/See quote/)
 const owner=await openScreen({questions:[],bids:[{...bid('p'),amount:null,pricing_type:'separate_quote',quote_sent_via:'message'},bid('q')]})
 assert.match(owner.text(),/See quote/);assert.match(owner.text(),/Quote provided separately · Message/)
})
test('location map replaces the Location line; the line returns only when there is no map',async()=>{
 const viewer=await openScreen({userId:'viewer',job:{location_name:'Waitoki',latitude:-36.5,longitude:174.5,location_exact:false}})
 const map=viewer.all().find(n=>n.type==='LocationMap')
 assert.equal(map.props.location.mode,'area');assert.equal(map.props.location.label,'Waitoki')
 assert.equal(map.props.note,'Exact address is shared once your offer is accepted.')
 assert.ok(!viewer.text().includes('Location: '))
 assert.ok(text(map.props.fallback).includes('Location: '))
 const none=await openScreen({userId:'viewer',job:{location_name:null,location_area:null,latitude:null,longitude:null,location_exact:false}})
 assert.equal(none.all().find(n=>n.type==='LocationMap').props.location,null)
})

test('provider: follow-ups sit under your own question; "Add a follow-up" replaces "Ask a question"',async()=>{
 const followUp={...mine('fu','Second answer','2026-11-24T00:00:00Z'),parent_id:'mq',question:'And the gate?'}
 const app=await openScreen({userId:'p',params:{},bids:[],questions:[mine('mq','Yes','2026-11-23T00:00:00Z'),followUp]})
 assert.ok(!app.all().some(n=>n.props?.title==='Ask publicly'),'one question per requester; the rest are follow-ups')
 assert.match(app.text(),/Follow-up · You · /)
 assert.ok(app.text().indexOf('Question mq')<app.text().indexOf('And the gate?'))
 await app.press('Add a follow-up')
 app.all().find(n=>n.props?.accessibilityLabel==='Your follow-up').props.onChangeText('What about the posts?');await app.settle()
 await app.press('Post follow-up')
 const insert=app.log.updates.find(u=>u.insert)
 assert.deepEqual(insert.insert,{job_id:'job',asker_id:'p',question:'What about the posts?',parent_id:'mq'})
})
test('provider: while your follow-up waits, no new follow-up (edit it instead)',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[],questions:[mine('mq','Yes','2026-11-23T00:00:00Z'),{...mine('fu'),parent_id:'mq'}]})
 assert.ok(!app.all().some(n=>n.props?.accessibilityLabel==='Add a follow-up'))
 assert.ok(app.all().some(n=>n.props?.accessibilityLabel==='Edit your question'))
})
test('owner: an unanswered follow-up shows what it follows',async()=>{
 const app=await openScreen({questions:[{...question('answered','Yes')},{...question('fu'),parent_id:'answered',question:'And the gate?'}]})
 assert.match(app.text(),/Following up: Question answered/)
 assert.match(app.text(),/Follow-up · /)
})

test('provider not selected: a filled job says so without naming the winner, with your offer open',async()=>{
 const app=await openScreen({userId:'p',params:{},job:{status:'accepted'},bids:[{...bid('p'),status:'rejected',message:'Can start Monday'}],questions:[]})
 const body=app.text()
 assert.match(body,/Not selected/)
 assert.match(body,/This job went to another provider\./)
 assert.match(body,/Your offer wasn't selected\./)
 assert.match(body,/Your offer/);assert.match(body,/Can start Monday/)
 assert.doesNotMatch(body,/Provider q/,'the winner is not named')
 // Cancelled keeps its own view; a pending or no offer isn't "not selected".
 for(const [status,bids] of [['cancelled',[{...bid('p'),status:'rejected'}]],['accepted',[]]]){
  const other=await openScreen({userId:'p',params:{},job:{status},bids,questions:[]})
  assert.doesNotMatch(other.text(),/This job went to another provider/,status)
 }
})

test('single-line offers show the work and an engaged provider can ask privately',async()=>{
 const offer={...bid('q'),line_items:[{label:'Replace trough valve',amount:200}]}
 const owner=await openScreen({bids:[offer]})
 assert.match(owner.text(),/Replace trough valve/)
 assert.doesNotMatch(owner.text(),/Private messaging is now available/)
 const provider=await openScreen({userId:'q',bids:[offer]})
 assert.match(provider.text(),/Your offer is being considered/)
 assert.match(provider.text(),/Private messaging is now available/)
 assert.equal(provider.all().filter(n=>n.props?.title==='Message privately').length,1)
 assert.match(provider.text(),/Replace trough valve/)
 await provider.press('Message privately')
 assert.equal(provider.log.navigate.at(-1)[0],'Chat')
 assert.equal(provider.log.navigate.at(-1)[1].otherUserId,'owner')
 assert.equal(provider.log.navigate.at(-1)[1].quoteHelp,true)
})

test('quote acceptance previews estimates and availability without committing',async()=>{
 const app=await openScreen({bids:[{...bid('q'),pricing_type:'quote',estimated_duration:'2 days',available_from:'2027-04-01'}]})
 await app.press('Accept offer from Provider q')
 const [,message]=app.log.alerts.at(-1)
 assert.match(message,/Estimate.*\$200/)
 assert.match(message,/Agree the final price together/)
 assert.match(message,/Available from.*Apr 2027/)
 assert.match(message,/Estimated duration: 2 days/)
 assert.match(message,/exact job location/)
 assert.equal(app.log.accept.length,0)
})
test('invite-only questions never claim to be public',async()=>{
 const app=await openScreen({userId:'viewer',job:{visibility:'invite_only'},questions:[]})
 await app.press('Ask a question')
 assert.match(app.text(),/Anyone who can view this job/)
 assert.doesNotMatch(app.text(),/Questions and answers are public/)
})

test('new fixed-price offers match the requester, allow a different amount and never prefill an hourly rate',async()=>{
 const app=await openScreen({userId:'p',params:{},job:{price:100},bids:[],questions:[]})
 const amount=()=>field(app,'Line item 1 amount').props.value
 assert.equal(amount(),'100')
 assert.ok(app.text().includes(offers.OFFER_CHAT_HINT))
 await chip(app,'Hourly rate').props.onPress();await app.settle()
 assert.equal(amount(),'')
 await chip(app,'Fixed price').props.onPress();await app.settle()
 await app.press('Other amount')
 assert.equal(amount(),'')
 await app.press('Use $100')
 assert.equal(amount(),'100')
 assert.equal(app.log.updates.filter(u=>u.insert).length,0)
 field(app,'Line item 1 amount').props.onChangeText('125');await app.settle()
 await app.focus(false);await app.focus(true)
 assert.equal(amount(),'125')
 await app.press('Submit offer')
 assert.equal(app.log.updates.find(u=>u.insert).insert.amount,125)
})
test('app provider can suggest a time of day without setting an exact arrival',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[],questions:[]})
 const date=new Date(2099,3,5,9,15)
 app.all().find(n=>n.type==='DateChips').props.onSelect(date);await app.settle()
 for(const label of ['Morning','Midday','Afternoon'])assert.ok(chip(app,label))
 chip(app,'Morning').props.onPress();await app.settle()
 chip(app,'Afternoon').props.onPress();await app.settle()
 assert.equal(chip(app,'Morning').props.accessibilityState.selected,false)
 assert.equal(chip(app,'Afternoon').props.accessibilityState.selected,true)
 await app.press('Submit offer')
 const sent=app.log.updates.find(u=>u.insert).insert
 assert.equal(sent.available_from,'2099-04-05')
 assert.equal(sent.available_time,null)
 assert.equal(sent.available_period,'Afternoon')
 assert.equal(sent.amount,250)
})
test('editing a saved offer keeps its price and removes its proposed time when the date is cleared',async()=>{
 const app=await openScreen({userId:'p',params:{},bids:[{...bid('p'),available_from:'2099-04-05',available_time:'11:30:00'}],questions:[]})
 await app.press('Edit your offer')
 assert.equal(field(app,'Line item 1 amount').props.value,'200')
 assert.match(app.text(),/11:30 am/)
 await app.press('Clear available date')
 await app.press('Update offer')
 const updated=app.log.updates.find(u=>u.write&&u.table==='bids').write
 assert.equal(updated.available_time,null)
 assert.equal(updated.available_from,null)
})

test('provider Save draft stays on failure and exits to Jobs without submitting a bid on success',async()=>{
 const actions=[]
 const app=await openScreen({userId:'p',params:{},bids:[],questions:[],saveDraft:async action=>{actions.push(action);return actions.length===2}})
 await app.press('Save draft')
 assert.deepEqual(app.log.navigate,[])
 await app.press('Save draft')
 assert.deepEqual(actions,['save','save'])
 assert.deepEqual(app.log.navigate,[['JobsBoard']])
 assert.ok(!app.log.updates.some(u=>u.table==='bids'))
})
