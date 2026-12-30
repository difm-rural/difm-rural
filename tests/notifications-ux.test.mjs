import {arrangementTime} from '../shared/notificationArrangement.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import * as groups from '../shared/notificationGroups.ts'
import {notificationHint} from '../shared/notificationHints.ts'
import {notificationBody} from '../shared/notificationBody.ts'
import {notificationHref} from '../provider-web/src/lib/work.ts'
import {sideTag,notificationSide} from '../shared/marketSide.ts'
const require=createRequire(import.meta.url)
const code=require('@babel/core').transformSync(readFileSync(new URL('../src/screens/NotificationsScreen.js',import.meta.url),'utf8'),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
function screen({events=[],count=events.filter(n=>!n.read).length,failMark=false,failLoad=false}={}){
 const state=[],calls=[],effects=[];let index=0,lastFilter,tree
 const jsx=(type,props)=>({type,props})
 const react={useState(init){const at=index++;if(!(at in state))state[at]=typeof init==='function'?init():init;return [state[at],v=>state[at]=typeof v==='function'?v(state[at]):v]},useRef(init){const at=index++;state[at]??={current:init};return state[at]},useCallback:fn=>fn}
 const modules={react:{...react,default:react,__esModule:true},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'../../shared/notificationArrangement':{arrangementTime},'../../shared/notificationGroups':groups,'../../shared/notificationHints':{notificationHint},'../../shared/chatWindow':{closedChatKinds:async()=>()=>null},'../../shared/notificationBody':{notificationBody},'../../shared/marketSide':{notificationSide,sideTag},'../../shared/stackNavigation':{stackRootAction:()=>null},'../lib/supabase':{supabase:{auth:{getUser:async()=>({data:{user:{id:'viewer'}}})}}},'../theme/tokens':{colors:{}},'@react-navigation/native':{useFocusEffect(fn){const filter=state[0];if(lastFilter!==filter){lastFilter=filter;effects.push(fn)}}},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'react-native':{...Object.fromEntries(['SectionList','RefreshControl','Text','TouchableOpacity','View'].map(x=>[x,x])),StyleSheet:{create:x=>x},AppState:{addEventListener:()=>({remove(){}})}},'../lib/badgeEvents':{onBadgeRefresh:()=>()=>{},requestBadgeRefresh(){}},'../lib/notifications':{NOTIFICATION_ICONS:{},async fetchNotificationInbox(options){calls.push(options);if(failLoad)throw Error('offline');return {items:events.filter(n=>!options.unreadOnly||!n.read),unreadCount:count}},async markAllNotificationsRead(){if(failMark)throw Error('offline');events=events.map(n=>({...n,read:true}));count=0;return true},openNotificationTarget:async()=>true},...Object.fromEntries(['Icon','EmptyState','Loading'].map(x=>['../components/'+x,{__esModule:true,default:x}]))}
 const exp={};new Function('exports','require','setInterval','clearInterval',code)(exp,name=>{if(!(name in modules))throw Error(name);return modules[name]},()=>1,()=>{})
 const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)]
 const render=()=>{index=0;tree=exp.default({navigation:{},route:{}});return tree}
 const all=()=>nodes(render())
 async function settle(){render();while(effects.length)effects.shift()();await new Promise(setImmediate);render()}
 render()
 return {calls,settle,all,find:(type,p=()=>true)=>all().find(n=>n.type===type&&p(n.props)),text:()=>all().filter(n=>n.type==='Text').flatMap(n=>[n.props.children].flat()).join(' ')}
}
const events=[{id:'one',type:'new_question',body:'A long question',read:false,created_at:new Date().toISOString()},{id:'two',read:true,body:'Old',created_at:'2020-01-01T00:00:00Z'}]
test('mobile filters before display, shows full unread count and refreshes the selected filter',async()=>{
 const s=screen({events,count:123});await s.settle();assert.match(s.text(),/Unread \(123\)/)
 let list=s.find('SectionList');assert.equal(list.props.sections.flatMap(g=>g.data).length,2)
 s.find('TouchableOpacity',p=>p.accessibilityRole==='tab'&&!p.accessibilityState.selected).props.onPress();await s.settle()
 list=s.find('SectionList');assert.equal(list.props.sections.flatMap(g=>g.data).length,1)
 list.props.refreshControl.props.onRefresh();await s.settle();assert.equal(s.calls.at(-1).unreadOnly,true)
})
test('mobile mark all acknowledges on success and retains unread state on failure',async()=>{
 for(const failMark of [false,true]){const s=screen({events,failMark});await s.settle();await s.find('TouchableOpacity',p=>p.accessibilityLabel==='Mark notifications read, excluding messages').props.onPress();await s.settle();assert.match(s.text(),failMark?/Could not mark/:/Unread \(0\)/)}
})
test('mobile load failure shows retry feedback and retains pull-to-refresh',async()=>{
 const s=screen({failLoad:true});await s.settle();assert.match(s.text(),/Could not load/);assert.ok(s.find('SectionList').props.refreshControl)
})
test('device-local grouping handles NZ midnight and DST without changing newest-first order',()=>{
 const now=new Date('2026-11-23T11:10:00Z'),then='2026-11-23T10:50:00Z'
 assert.equal(groups.dayGroupLabel(then,now,'Pacific/Auckland'),'Yesterday');assert.equal(groups.dayGroupLabel(then,now,'America/Los_Angeles'),'Today')
 assert.equal(groups.dayGroupLabel('2026-09-26T11:30:00Z',new Date('2026-09-27T10:30:00Z'),'Pacific/Auckland'),'Yesterday')
 assert.deepEqual(groups.groupByDay(events).flatMap(g=>g.items).map(n=>n.id),['one','two'])
})
test('known body templates are concise, NZD-formatted and preserve arbitrary details',()=>{
 assert.match(notificationBody({type:'review_received',body:'Peter left you a review for "Fix trough". It will appear once you\'ve posted yours.'}),/both people submit or 14 days after completion/)
 assert.equal(notificationBody({type:'review_received',body:'Peter left you a 5★ review for "Fix trough".'}),"Peter gave you 5 stars for 'Fix trough'.")
 assert.equal(notificationBody({type:'job_completed',body:'Peter marked "Fix trough" complete. Leave a review of your experience.'}),"Peter completed 'Fix trough'. Leave a review.")
 assert.equal(notificationBody({type:'new_bid',body:'New offer of $3500.00 NZD on "Clean barn"'}),"New $3,500 offer for 'Clean barn'.")
 assert.equal(notificationBody({type:'new_message',body:'New message from Peter about "Fix trough"'}),"New message from Peter about 'Fix trough'.")
 const body='Peter confirmed "Fix trough": around 10am, bank transfer. Bring a ladder.';assert.equal(notificationBody({type:'job_confirmed',body}),"Peter confirmed arrangements for 'Fix trough'.")
})
test('event routes and hints distinguish response opportunities from information',()=>{
 for(const type of ['new_question','question_answered'])assert.equal(notificationHref({type,metadata:{job_id:'j'}}),'/jobs/j#questions')
 assert.equal(notificationHref({type:'new_bid',metadata:{job_id:'j'}}),'/jobs/j#offer')
 assert.equal(notificationHref({type:'job_completed',metadata:{job_id:'j'}}),'/jobs/j#reviews')
 assert.equal(notificationHref({type:'review_received',metadata:{booking_id:'b'}}),'/bookings/b#reviews')
 assert.equal(notificationHint('new_message'),'Reply in chat');assert.equal(notificationHint('review_received'),null)
 for(const type of ['job_completed','booking_completed'])assert.equal(sideTag(type==='job_completed'?'job':'listing',{type}),'COMPLETED')
})

const native=readFileSync(new URL('../src/lib/notifications.js',import.meta.url),'utf8')
function api({rows=[],count=0,error=null}={}){
 const calls=[]
 const supabase={auth:{getSession:async()=>({data:{session:{user:{id:'viewer'}}}})},from(table){const chain={};for(const method of ['select','eq','order','limit','update','lte','neq'])chain[method]=(...args)=>{calls.push([table,method,...args]);return chain};chain.then=fn=>Promise.resolve({data:rows,count,error}).then(fn);return chain}}
 const start=native.indexOf('export async function fetchNotificationInbox'),end=native.indexOf('// Navigates to',start)
 const source=native.slice(start,end).replaceAll('export async function','async function')
 const functions=new Function('supabase','requestBadgeRefresh',source+';return {fetchNotificationInbox,markAllNotificationsRead,markNotificationsReadFor}')(supabase,()=>calls.push(['badge']))
 return {...functions,calls}
}
test('inbox query scopes rows and full unread count to viewer, filters before limiting',async()=>{
 const db=api({rows:[events[0]],count:123}),result=await db.fetchNotificationInbox({unreadOnly:true,limit:1})
 assert.equal(result.unreadCount,123);assert.equal(result.items.length,1)
 assert.ok(db.calls.some(c=>c[1]==='select'&&c[3]?.head===true))
 assert.equal(db.calls.filter(c=>c[1]==='eq'&&c[2]==='user_id'&&c[3]==='viewer').length,2)
 assert.ok(db.calls.findIndex(c=>c[1]==='eq'&&c[2]==='read')<db.calls.findIndex(c=>c[1]==='limit'))
})
test('mark all read keeps ownership, unread condition and cutoff; query errors are surfaced',async()=>{
 const db=api();await db.markAllNotificationsRead('2026-11-24T00:00:00Z')
 for(const [method,key,value] of [['eq','user_id','viewer'],['eq','read',false],['neq','type','new_message'],['lte','created_at','2026-11-24T00:00:00Z']])assert.ok(db.calls.some(c=>c[1]===method&&c[2]===key&&c[3]===value))
 await assert.rejects(api({error:Error('offline')}).fetchNotificationInbox(),/offline/)
 await assert.rejects(api({error:Error('denied')}).markAllNotificationsRead(),/denied/)
})
// Mode switching (src/lib/modeSwitch.js) is covered in tests/mode-aware-tabs.test.mjs; a no-op here.
const openSource='const ensureMode=()=>false,modeForRole=role=>role;'+native.slice(native.indexOf('export async function openNotificationTarget'),native.indexOf('export function notificationTimeAgo')).replace('export async function','async function')
test('mobile event navigation uses roles, focuses questions and handles missing/transient targets',async()=>{
 for(const [type,owner,result,expected] of [['new_question',true,{id:'j',requester_id:'viewer'},'ManageTask'],['question_answered',false,{id:'j',requester_id:'other'},'JobDetail'],['bid_accepted',false,{id:'j',requester_id:'other'},'JobDetail'],['job_completed',true,{id:'j',requester_id:'viewer'},'ManageTask'],['new_bid',true,null,null]]){
  const navigations=[],alerts=[],reads=[];const query={select(){return query},eq(){return query},maybeSingle:async()=>({data:result}),update(){reads.push(true);return query},then:fn=>Promise.resolve({}).then(fn)}
  const open=new Function('JOB_PUBLIC_COLUMNS','BOOKING_COLUMNS','supabase','requestBadgeRefresh','Alert',openSource+';return openNotificationTarget')('*','*',{from:()=>query},()=>{}, {alert:(...args)=>alerts.push(args)})
  assert.equal(await open({navigate:(...args)=>navigations.push(args)},'viewer',{id:'n',type,metadata:{job_id:'j'}}),true)
  assert.equal(navigations[0]?.[0]||null,expected)
  // The owner answers inline on Manage job; the asker sees the answer on the job.
  if(type==='new_question')assert.equal(navigations[0][1].focus,'questions')
  if(type==='question_answered')assert.equal(navigations[0][1].focusQuestions,true)
  if(!result)assert.equal(alerts.length,1)
 }
 const q={select(){return q},eq(){return q},maybeSingle:async()=>({error:Error('offline')})}
 const open=new Function('JOB_PUBLIC_COLUMNS','BOOKING_COLUMNS','supabase','requestBadgeRefresh','Alert',openSource+';return openNotificationTarget')('*','*',{from:()=>q},()=>{}, {alert(){}})
 assert.equal(await open({navigate(){throw Error('Must not navigate')}},'viewer',{id:'n',type:'new_bid',metadata:{job_id:'j'}}),false)
})
test('compact mobile rows retain complete long text and accessibility scaling',async()=>{
 const text='A very long job title '.repeat(20),s=screen({events:[{...events[0],body:text}]});await s.settle()
 const row=s.find('SectionList').props.renderItem({item:{...events[0],body:text}})
 assert.equal(row.props.accessibilityLabel,text)
 const children=row.props.children[1].props.children
 const body=children.find(n=>n?.type==='Text'&&n.props.children===text)
 assert.ok(body);assert.equal(body.props.numberOfLines,undefined);assert.equal(body.props.allowFontScaling,undefined)
})

test('mobile segmented filter has a visible selected surface and separate arrangement time',async()=>{
 const s=screen({events:[{...events[0],type:'job_confirmed',body:'Peter Provider confirmed "Fix trough": around Tue 24 Nov 2026, 4:00 pm, already agreed.'}],count:7});await s.settle()
 const selected=s.find('TouchableOpacity',p=>p.accessibilityRole==='tab'&&p.accessibilityState.selected)
 assert.equal(selected.props.style.length,2);assert.ok(selected.props.style[1]);assert.match(s.text(),/Unread \(7\)/)
 const row=s.find('SectionList').props.renderItem({item:{...events[0],type:'job_confirmed',body:'Peter Provider confirmed "Fix trough": around Tue 24 Nov 2026, 4:00 pm, already agreed.'}})
 const children=row.props.children[1].props.children
 assert.ok(children.some(n=>n?.props?.children==="Peter confirmed arrangements for 'Fix trough'."))
 assert.ok(children.some(n=>n?.props?.children==='Tue 24 Nov 2026, 4:00 pm (NZ time)'))
 assert.ok(children.some(n=>n?.props?.children==='CONFIRMED'))
})

test('reading one private chat leaves competing providers and later arrivals unread', async()=>{
 const db=api()
 await db.markNotificationsReadFor({type:'new_message',jobId:'driveway',senderId:'pat',through:'2026-12-30T00:00:00Z'})
 for(const [method,key,value] of [['eq','user_id','viewer'],['eq','type','new_message'],['eq','metadata->>job_id','driveway'],['eq','metadata->>sender_id','pat'],['lte','created_at','2026-12-30T00:00:00Z']]){
   assert.ok(db.calls.some(c=>c[1]===method&&c[2]===key&&c[3]===value))
 }
})
