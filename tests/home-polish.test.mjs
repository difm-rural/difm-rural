import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {homeAttentionSummary} from '../shared/homeSummary.ts'
import {HOME_MODES} from '../shared/homeMode.ts'

const home=readFileSync(new URL('../src/screens/tabs/HomeTabScreen.js',import.meta.url),'utf8')
const card=readFileSync(new URL('../src/components/SeasonalReminderCard.js',import.meta.url),'utf8')

test('Home keeps My Property / My Work and its destinations; intro is one short line',()=>{
 assert.deepEqual(HOME_MODES.map(mode=>mode.label),['My Property','My Work'])
 // Each tab leads with the task, not a tagline.
 assert.deepEqual(HOME_MODES.map(mode=>mode.heading),['What needs doing?','Find work or offer something locally'])
 assert.ok(HOME_MODES.every(mode=>!('subtitle' in mode)))
 // My People is reached from My Network now, not a separate Home link.
 assert.ok(!home.includes(">My People<"));assert.ok(!home.includes("All notifications"))
 for(const route of ["navigate('MyProperty')","navigate('Jobs',{screen:'PostJob'","navigate('Browse',{screen:'BrowseMain'})",
  "navigate('Jobs',{screen:'JobsBoard'})","navigate('MyServices'","navigate('MyBusiness')"])
  assert.ok(home.includes(route),route)
 // The empty work line no longer repeats the two buttons right under it.
 assert.equal(homeAttentionSummary([]).text,"No jobs or bookings need a reply.")
 // Never "all caught up" beside an unread bell.
 assert.equal(homeAttentionSummary([],0,35).text,'No jobs or bookings need a reply. 35 unread updates in Notifications.')
 assert.equal(homeAttentionSummary([],0,1).text,'No jobs or bookings need a reply. 1 unread update in Notifications.')
})

test('seasonal cards stack full-width, keep their dismiss target and two-line body',()=>{
 // A vertical stack, not a swipe rail (docs/UI_PATTERNS.md).
 assert.match(card,/card: \{\s*alignSelf: 'stretch',/);assert.doesNotMatch(card,/width: 264/)
 assert.doesNotMatch(home,/snapToInterval=\{276\}/);assert.match(home,/seasonalList:\s*\{ gap: 12 \}/)
 assert.match(card,/visualWrap: \{ height: 84,/)
 assert.match(card,/width: 44, height: 44,/)
 assert.match(card,/numberOfLines=\{2\}>\{campaign\.body\}/)
})

test('My Property compact Home: one-line items, priority order, no empty state',async()=>{
 const c=await import('../shared/homeCompact.ts')
 // Lines
 assert.equal(c.attentionLine('Paint fence',{detail:'Review and choose from 2 offers',badge:'Waiting on you to choose'}),'2 offers on Paint fence')
 assert.equal(c.attentionLine('Paint fence',{detail:'Review and choose an offer',badge:'Waiting on you to choose'}),'1 offer on Paint fence')
 assert.equal(c.attentionLine('Gate',{detail:'Answer 3 provider questions',badge:'Waiting on you to answer'}),'3 questions on Gate')
 assert.equal(c.attentionLine('Tank',{detail:'Review and accept the quote',badge:'Waiting on you to respond'}),'Quote to review · Tank')
 assert.equal(c.attentionLine('Barn',{detail:'Leave a review for Pat',badge:'Waiting on you to review'}),'Barn · leave a review')
 assert.equal(c.goLine('Paint fence',{label:'Waiting for offers',badge:'Waiting for offers',tone:'muted'}),'Paint fence · waiting for offers')
 assert.match(c.goLine('Gate repair',{label:'Scheduled for Tuesday',badge:'Waiting on Pat to complete',tone:'scheduled'},'2026-12-03T00:00:00Z'),/^Gate repair · booked \w{3} 3 Dec/)
 assert.equal(c.goLine('Barn',{label:'Job confirmed',badge:'Waiting on Pat to complete',tone:'waiting'}),'Barn · waiting on Pat to complete')
 // Priority: waiting on you → need not posted → review; newest first within each; max 3 + more
 const ranked=c.rankAttention([
  {id:'r',group:'review',updatedAt:'2026-11-27'},{id:'n',group:'need'},
  {id:'w1',group:'waiting',updatedAt:'2026-11-01'},{id:'w2',group:'waiting',updatedAt:'2026-11-20'},
 ])
 assert.deepEqual(ranked.shown.map(i=>i.id),['w2','w1','n']);assert.equal(ranked.more,1)
 assert.equal(c.rankAttention([]).total,0)
 // Network row pluralises
 assert.equal(c.propertyNetworkRow(1),'Property areas · 1 person')
 assert.equal(c.propertyNetworkRow(0),'Property areas · 0 people')
 // The empty-state block is gone from both Home screens; subtitles too.
 for(const file of ['src/screens/tabs/HomeTabScreen.js','provider-web/src/app/page.tsx']){
  const source=readFileSync(new URL('../'+file,import.meta.url),'utf8')
  assert.doesNotMatch(source,/No jobs posted yet|No active work yet|homePropertyEmpty/)
  assert.doesNotMatch(source,/HOME_MODES[^\n]*\.subtitle/)
 }
})

test('a need is "not posted yet" until its area has an open or accepted linked job',async()=>{
 const c=await import('../shared/homeCompact.ts')
 const network={preferences:[{area:'fencing',active:true},{area:'water',active:true}],links:[],people:[],contactLinks:[],contacts:[],
  services:[{area:'fencing',service_key:'custom-1',name:'Gates',status:'needs_help'},{area:'fencing',service_key:'custom-2',name:'Boundary fence',status:'needs_help'},
   {area:'water',service_key:'custom-3',name:'Trough',status:'needs_help'},{area:'water',service_key:'custom-4',name:'Tank',status:'sorted'}]}
 const names=list=>list.map(n=>n.service.name).sort()
 assert.deepEqual(names(c.unpostedNeeds(network,[],[])),['Boundary fence','Gates','Trough'])
 assert.equal(c.unpostedNeeds(network,[],[]).find(n=>n.service.name==='Gates').text,'Gates · not posted yet')
 // An open job linked to the fencing AREA hides both fencing needs (known area-level limitation).
 const jobs=[{id:'j1',requester_id:'me',title:'Gates',status:'open',category:'Fencing & Gates',created_at:'2026-11-27'}]
 assert.deepEqual(names(c.unpostedNeeds(network,jobs,[{area:'fencing',job_id:'j1'}])),['Trough'])
 // A completed linked job doesn't count as covering the need.
 assert.deepEqual(names(c.unpostedNeeds(network,[{...jobs[0],status:'completed'}],[{area:'fencing',job_id:'j1'}])),['Boundary fence','Gates','Trough'])
 assert.deepEqual(c.unpostedNeeds(null),[])
})

test('Jobs tab On the go: agreed jobs only, waiting-on-you first, one line each',async()=>{
 const {jobsOnTheGo}=await import('../shared/homeCompact.ts')
 const move=(badge,needsAction=false,extra={})=>({label:badge,detail:'',badge,tone:'waiting',needsAction,...extra})
 const items=[
  {id:'open',entityType:'job',title:'Open job',item:{status:'open'},nextMove:move('Waiting for offers'),updatedAt:'2026-11-27'},
  {id:'b',entityType:'booking',title:'Booking',item:{status:'confirmed'},nextMove:move('Waiting on Sam to complete'),updatedAt:'2026-11-27'},
  {id:'review',entityType:'job',review:true,title:'Done job',item:{status:'completed'},nextMove:move('Waiting on you to review',true)},
  {id:'old',entityType:'job',title:'Clean barn',item:{status:'accepted'},nextMove:move('Waiting on Paul to complete'),updatedAt:'2026-11-26'},
  {id:'mine',entityType:'job',title:'Paint fence',item:{status:'accepted'},nextMove:move('Waiting on you to confirm',true),updatedAt:'2026-11-01'},
 ]
 const go=jobsOnTheGo(items)
 assert.deepEqual(go.shown.map(i=>i.id),['mine','old'])
 assert.deepEqual(go.shown.map(i=>i.line),['Paint fence · waiting on you to confirm','Clean barn · waiting on Paul to complete'])
 assert.equal(jobsOnTheGo(null).total,0)
 // Rows show the title and the status separately (NavRow subtitle).
 assert.deepEqual(go.shown.map(i=>i.status),['Waiting on you to confirm','Waiting on Paul to complete'])
})

test('Jobs tab On the go uses NavRow like Home: hammer icon, status subtitle, attention dot',()=>{
 const jobs=readFileSync(new URL('../src/screens/tabs/JobsTabScreen.js',import.meta.url),'utf8')
 assert.match(jobs,/import NavRow from '\.\.\/\.\.\/components\/NavRow'/)
 assert.match(jobs,/<NavRow key=\{item\.id\} icon="hammer-outline" title=\{item\.title\} subtitle=\{item\.status\}\s+attention=\{item\.needsAction\} accessibilityLabel=\{item\.line\} onPress=\{\(\) => openInFlight\(item\)\} \/>/)
 assert.doesNotMatch(jobs,/styles\.goRow|styles\.goCard/)
 const row=readFileSync(new URL('../src/components/NavRow.js',import.meta.url),'utf8')
 assert.match(row,/\{attention && <View style=\{styles\.dot\}/)
})
