import assert from 'node:assert/strict'
import test from 'node:test'
import {existsSync,readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import {HOME_MODES} from '../shared/homeMode.ts'

// Per-mode sections on the web console (PR B): server pages read the mode
// cookie (viewerMode) and query/render only that mode's sections; detail pages
// put the console in the mode that fits the member's role (EnsureMode + toast).
const require=createRequire(import.meta.url)
const ts=require('typescript')
const root=new URL('../',import.meta.url)
const read=path=>readFileSync(new URL(path,root),'utf8')
const jsx=(type,props)=>({type,props})
const component=new Proxy({},{get:(_,name)=>name==='__esModule'?false:name})

// Real modules for shared code and dependency-free libs; anything else must be mocked.
async function realModule(name){
 const base=name.startsWith('@shared/')?'shared/'+name.slice(8):name.startsWith('@/lib/')?'provider-web/src/lib/'+name.slice(6):null
 if(!base)return null
 for(const ext of ['.ts','.js'])if(existsSync(new URL(base+ext,root)))return import(new URL(base+ext,root).href)
 return null
}

// A Supabase fake: every query records [table, method, args] and resolves to the table's rows.
function fakeSupabase(tables={},counts={}){
 const calls=[]
 return {calls,from(table){
  const record=[table]
  calls.push(record)
  const query=new Proxy({},{get(_,method){
   if(method==='then')return (resolve)=>{
    let rows=tables[table]??[]
    if(table==='bookings')for(const [op,key,values] of record.slice(1))if(op==='in'&&key==='status')rows=rows.filter(row=>values.includes(row.status))
    const count=counts[table]??rows.length
    const range=record.findLast(r=>r[0]==='range')
    if(range)rows=rows.slice(range[1],range[2]+1)
    resolve({data:rows,error:null,count})
   }
   return (...args)=>{record.push([method,...args]);return query}
  }})
  return query
 },rpc:async()=>({data:[],error:null})}
}

async function loadPage(path,overrides){
 const names=[...read(path).matchAll(/from ['"]([^'"]+)['"]/g)].map(match=>match[1])
 const modules={'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'lucide-react':component,...overrides}
 for(const name of names)if(!(name in modules)){
  const real=await realModule(name)
  modules[name]=real ?? (name.startsWith('@/components/')?component:undefined)
 }
 const exports={}
 const code=ts.transpileModule(read(path),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 runInNewContext(code,{exports,require:name=>{
  if(modules[name]===undefined)throw new Error('unmocked '+name)
  // Components from unmocked component modules render as their export name.
  return modules[name]
 }})
 return exports
}

// Server components are async functions: resolve the tree so nested ones render too.
async function resolve(node){
 if(Array.isArray(node))return Promise.all(node.map(resolve))
 if(!node||typeof node!=='object')return node
 if(typeof node.type==='function')return resolve(await node.type(node.props))
 const children=await resolve(node.props?.children)
 return {...node,props:{...node.props,children}}
}
const flat=node=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(flat):[node,...flat(node.props?.children)]
const text=node=>typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):''
const headings=all=>all.filter(n=>n.type==='h2').map(text)
const hrefs=all=>all.filter(n=>n.type==='Link').map(n=>n.props.href)

function baseMocks(mode,supabase,extra={}){
 return {
  '@/lib/auth':{requireProvider:async()=>({supabase,user:{id:'me'},profile:{full_name:'Me'}})},
  '@/lib/mode':{viewerMode:async()=>({owner:'me',mode})},
  '@/components/navigation-link':{default:'Link'},
  '@/components/app-shell':{AppShell:'AppShell'},
  './activity-mode':component,
  ...extra,
 }
}

const boardMocks=calls=>({
 'next/navigation':{redirect:()=>{throw new Error('redirect')}},
 '@/lib/discovery':{discoveryFilters:()=>({page:1}),discover:()=>({rows:[],count:0,pages:1,page:1}),discoveryHref:()=>'/jobs',coordinates:()=>null},
 '@/lib/discovery-data':{
  loadDiscoveryJobs:async()=>{calls.push('board');return []},watchedJobs:async()=>[],ownedInterest:async()=>null,primaryPhotoJobs:async()=>new Set(),
  loadDiscoveryListings:async()=>{calls.push('directory');return []},
 },
 '@/lib/browsing-origin':{browsingOrigin:async()=>({point:null,label:'Town'})},
 '../listings/listing-card':{ListingCard:'ListingCard'},
})

async function renderPage(path,mode,{tables={},counts={},params={}}={}){
 const supabase=fakeSupabase(tables,counts),loads=[]
 const page=await loadPage(path,{...baseMocks(mode,supabase),...boardMocks(loads),
  '@/lib/messaging-data':{loadInbox:async()=>tables.__threads ?? [],unreadNotices:async()=>[]},
 })
 const all=flat(await resolve(await page.default({searchParams:Promise.resolve(params)})))
 return {all,loads,tables:supabase.calls.map(call=>call[0]),calls:supabase.calls}
}

test('Jobs in My Work is the board as before, without reading your own jobs',async()=>{
 const view=await renderPage('provider-web/src/app/jobs/page.tsx','work')
 assert.deepEqual(view.loads,['board'])
 assert.ok(!view.tables.includes('jobs'))
 assert.ok(view.all.some(n=>n.type==='DiscoverySearch'))
 assert.equal(text(view.all.find(n=>n.type==='h1')),'Find local work')
})

test('Jobs in My Property shows Post a job and your jobs, never the board',async()=>{
 const jobs=[{id:'j1',title:'Fix fence',status:'open'},{id:'j3',title:'Paint gates',status:'paused'},{id:'j2',title:'Old job',status:'completed'}]
 const view=await renderPage('provider-web/src/app/jobs/page.tsx','property',{tables:{jobs}})
 assert.deepEqual(view.loads,[])
 assert.deepEqual(view.calls.find(call=>call[0]==='jobs').slice(1,3),[['select','id,title,category,photos,status,pause_acknowledged,created_at,scheduled_date,date_from'],['eq','requester_id','me']])
 assert.ok(!view.all.some(n=>n.type==='DiscoverySearch'))
 assert.equal(text(view.all.find(n=>n.type==='h1')),'Your jobs')
 assert.ok(view.all.some(n=>n.type==='Link'&&n.props.href==='/jobs/new'&&n.props.className==='card post-job-card'))
 assert.deepEqual(hrefs(view.all).filter(href=>href.startsWith('/jobs/j')),['/jobs/j1#manage','/jobs/j3#manage'])
 assert.ok(hrefs(view.all).includes('/activity?view=history'))

 const empty=await renderPage('provider-web/src/app/jobs/page.tsx','property')
 assert.deepEqual(headings(empty.all),['No jobs posted'])
 assert.ok(empty.all.some(n=>n.type==='Link'&&n.props.href==='/jobs/new'&&text(n)==='Post a job'))
})

test('Listings in My Property browses as before',async()=>{
 const view=await renderPage('provider-web/src/app/browse/page.tsx','property')
 assert.deepEqual(view.loads,['directory'])
 assert.ok(view.all.some(n=>n.type==='DiscoverySearch'))
 assert.ok(!hrefs(view.all).includes('/activity?focus=requests'))
 // Manage my listings is My Work only (My listings stays in the nav).
 assert.ok(!hrefs(view.all).includes('/listings'))
})

test('Listings in My Work: Manage my listings, then Booking requests (pending only), and no directory',async()=>{
 const view=await renderPage('provider-web/src/app/browse/page.tsx','work',{counts:{services:2,bookings:3}})
 assert.deepEqual(view.loads,[])
 assert.ok(!view.all.some(n=>n.type==='DiscoverySearch'))
 const rows=view.all.filter(n=>n.type==='Link'&&n.props.className==='listing-management-link')
 assert.deepEqual(rows.map(n=>n.props.href),['/listings','/activity?focus=requests'])
 assert.equal(text(rows[1]),'Booking requests (3)')
 assert.deepEqual(flat(rows[0]).map(n=>n.type).filter(type=>/^[A-Z]/.test(type)&&type!=='Link'),['ListChecks','ChevronRight'])
 assert.equal(rows[1].props['aria-label'],'Booking requests, 3 need your response')
 const requests=view.calls.find(call=>call[0]==='bookings')
 assert.deepEqual(requests.slice(2),[['eq','provider_id','me'],['eq','status','pending']])
 assert.ok(!headings(view.all).includes("You haven't added any offerings yet"))

 const none=await renderPage('provider-web/src/app/browse/page.tsx','work',{counts:{services:0,bookings:0}})
 const row=none.all.filter(n=>n.type==='Link'&&n.props.className==='listing-management-link')[1]
 assert.equal(text(row),'Booking requests')
 assert.deepEqual(headings(none.all),["You haven't added any offerings yet"])
 assert.ok(none.all.some(n=>n.type==='Link'&&n.props.href==='/listings/new'&&text(n)==='Add an offering'))
})

const activityTables={
 jobs:[{id:'j1',title:'My fence',status:'open'}],
 job_questions:[{id:'q1',job_id:'j1',asker_id:'p1',question:'Where?',answer:null}],
 bids:[{id:'b1',job_id:'other-job',amount:50,status:'pending',pricing_type:'fixed'}],
 jobs_public:[{id:'other-job',title:'Their shed',status:'open',requester_id:'r1'}],
 bookings:[{id:'k1',status:'pending',provider_id:'me',requester_id:'r2',service:{title:'Mowing'}}],
 services:[{id:'s-own'}],
 profiles_public:[],
 __threads:[
  {kind:'listing',id:'s-own',key:'a',name:'Asker',title:'My listing',updatedAt:'2026-12-01T00:00:00Z',preview:'Hi',unread:0,person:'x'},
  {kind:'listing',id:'s-other',key:'b',name:'Seller',title:'Their listing',updatedAt:'2026-12-01T00:00:00Z',preview:'Hello',unread:0,person:'y'},
 ],
}

test('Activity in My Property: questions, your jobs, bookings you made, your enquiries',async()=>{
 const view=await renderPage('provider-web/src/app/activity/page.tsx','property',{tables:activityTables})
 assert.deepEqual(headings(view.all),['Questions from providers','Your jobs','Your bookings','Your enquiries'])
 assert.ok(!view.tables.includes('bids')||view.calls.filter(call=>call[0]==='bids').every(call=>call.some(step=>step[0]==='in'&&step[1]==='job_id')),'no offers read')
 const bookings=view.calls.find(call=>call[0]==='bookings')
 assert.ok(bookings.some(step=>step[0]==='eq'&&step[1]==='requester_id'&&step[2]==='me'))
 assert.ok(!bookings.some(step=>step[0]==='or'))
 assert.match(text(view.all.find(n=>n.type==='p'&&n.props.className==='muted')),/jobs you posted/)
 // A focus link from My Work is ignored in My Property.
 const focused=await renderPage('provider-web/src/app/activity/page.tsx','property',{tables:activityTables,params:{focus:'requests'}})
 assert.ok(!headings(focused.all).includes('Booking requests'))
})

test('Activity in My Work: your offers, bookings on your listings, enquiries on your listings',async()=>{
 const view=await renderPage('provider-web/src/app/activity/page.tsx','work',{tables:activityTables})
 assert.deepEqual(headings(view.all),['Your offers','Booking requests & bookings','Enquiries on your offerings'])
 assert.ok(!view.tables.includes('jobs'),'own jobs not read')
 assert.ok(!view.tables.includes('job_questions'))
 const bookings=view.calls.find(call=>call[0]==='bookings')
 assert.ok(bookings.some(step=>step[0]==='eq'&&step[1]==='provider_id'&&step[2]==='me'))
})

test('Activity counts, focused views and empty states follow the mode',async()=>{
 const work=await renderPage('provider-web/src/app/activity/page.tsx','work',{tables:activityTables})
 const [active]=work.all.filter(n=>n.type==='Link'&&n.props.href==='/activity')
 // 1 offer + 1 booking + 1 enquiry on your listing.
 assert.equal(text(active),'Active 3')
 const property=await renderPage('provider-web/src/app/activity/page.tsx','property',{tables:activityTables})
 // 1 job + 1 booking + 1 enquiry you made.
 assert.equal(text(property.all.find(n=>n.type==='Link'&&n.props.href==='/activity')),'Active 3')

 const requests=await renderPage('provider-web/src/app/activity/page.tsx','work',{tables:activityTables,params:{focus:'requests'}})
 assert.deepEqual(headings(requests.all),['Booking requests','Booking requests & bookings'])

 const emptyWork=await renderPage('provider-web/src/app/activity/page.tsx','work',{tables:{}})
 assert.ok(hrefs(emptyWork.all).includes('/listings/new'))
 assert.ok(!hrefs(emptyWork.all).includes('/jobs/new'))
 assert.match(text(emptyWork.all.find(n=>n.type==='div'&&n.props.className==='home-empty')),/Your offers, jobs you’re doing and booking requests/)
 const emptyProperty=await renderPage('provider-web/src/app/activity/page.tsx','property',{tables:{}})
 assert.ok(hrefs(emptyProperty.all).includes('/jobs/new'))
 assert.ok(!hrefs(emptyProperty.all).includes('/listings/new'))
 const history=await renderPage('provider-web/src/app/activity/page.tsx','property',{tables:{},params:{view:'history'}})
 assert.match(text(history.all.find(n=>n.type==='div'&&n.props.className==='home-empty')),/you got help with/)
})

test('detail pages put the console in the mode for the member’s role',()=>{
 const job=read('provider-web/src/app/jobs/[id]/page.tsx')
 assert.match(job,/<EnsureMode mode=\{own\?'property':'work'\}\/>/)
 const booking=read('provider-web/src/app/bookings/[id]/page.tsx')
 assert.match(booking,/<EnsureMode mode=\{role==='provider'\?'work':'property'\}\/>/)
 const listing=read('provider-web/src/app/browse/[id]/page.tsx')
 assert.match(listing,/const entryMode=own\?'work':enquiry\?\.messages\.length\?'property':null/)
 assert.match(listing,/\{entryMode&&<EnsureMode mode=\{entryMode\}\/>\}/)
 assert.match(read('provider-web/src/app/listings/[id]/page.tsx'),/export \{default\} from '\.\.\/\.\.\/browse\/\[id\]\/page'/)
 // Availability is unchanged.
 assert.doesNotMatch(read('provider-web/src/app/account/availability/page.tsx'),/EnsureMode/)
})

function hooks(){
 const effects=[]
 return {effects,react:{useEffect:effect=>{effects.push(effect)}}}
}

test('EnsureMode switches only when the mode differs, as an entry switch',()=>{
 const run=(current,target)=>{
  const h=hooks(),switched=[]
  const mod={}
  const code=ts.transpileModule(read('provider-web/src/components/ensure-mode.tsx'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  runInNewContext(code,{exports:mod,require:name=>({react:h.react,'./mode-provider':{useMode:()=>({mode:current,setMode:(...args)=>{switched.push(args);return true}})}})[name]})
  assert.equal(mod.EnsureMode({mode:target}),null)
  h.effects.forEach(effect=>effect())
  return switched
 }
 assert.deepEqual(run('property','work'),[['work','entry']])
 assert.deepEqual(run('work','property'),[['property','entry']])
 assert.deepEqual(run('work','work'),[])
})

test('ModeSwitchToast announces the switch politely for about 2 seconds',()=>{
 const render=notice=>{
  const h=hooks(),timers=[],cleared=[]
  let clears=0
  const mod={}
  const code=ts.transpileModule(read('provider-web/src/components/mode-switch-toast.tsx'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  runInNewContext(code,{exports:mod,setTimeout:(fn,ms)=>{timers.push([fn,ms]);return timers.length},clearTimeout:id=>cleared.push(id),require:name=>({
   react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'@shared/homeMode':{HOME_MODES},
   './mode-provider':{useMode:()=>({notice,clearNotice:()=>{clears++}})},
  })[name]})
  const view=mod.ModeSwitchToast()
  const cleanups=h.effects.map(effect=>effect())
  return {view,timers,cleared,cleanups,clears:()=>clears,ms:mod.MODE_TOAST_MS}
 }
 const quiet=render(null)
 assert.equal(quiet.view.props.role,'status')
 assert.equal(quiet.view.props['aria-live'],'polite')
 assert.ok(!quiet.view.props.children)
 assert.equal(quiet.timers.length,0)

 const shown=render({mode:'work',at:1})
 assert.equal(text(shown.view),'Switched to My Work')
 assert.equal(shown.ms,2000)
 assert.equal(shown.timers[0][1],2000)
 shown.timers[0][0]()
 assert.equal(shown.clears(),1)
 shown.cleanups[0]()
 assert.deepEqual(shown.cleared,[1])
 assert.equal(text(render({mode:'property',at:2}).view),'Switched to My Property')
})

test('the toast lives in AppShell; every switch refreshes the router cache',()=>{
 const shell=read('provider-web/src/components/app-shell.tsx')
 assert.match(shell,/<ModeSwitchToast\/><\/main>/)
 const provider=read('provider-web/src/components/mode-provider.tsx')
 assert.match(provider,/if \(via === 'entry'\) setNotice\(\{ mode: next, at: Date\.now\(\) \}\)\s*router\.refresh\(\)/)
 assert.match(read('provider-web/src/components/home-modes.tsx'),/setMode\(item\.id\)/)
 assert.match(read('provider-web/src/app/globals.css'),/\.mode-toast \{[^}]*background: var\(--mode-dark, var\(--forest-deep\)\); color: var\(--mode-on-primary, white\)/)
})

test('Notifications are unchanged; /listings is reached from Listings (Work) and Home, not the nav',()=>{
 assert.doesNotMatch(read('provider-web/src/app/notifications/page.tsx'),/viewerMode|EnsureMode/)
 assert.doesNotMatch(read('provider-web/src/components/app-shell.tsx'),/href: ?'\/listings'/)
 assert.match(read('provider-web/src/app/browse/page.tsx'),/<Link href="\/listings" className="listing-management-link">/)
 assert.match(read('provider-web/src/app/page.tsx'),/title:firstListing\?'Add an offering':'Manage my offerings'[^}]*href:firstListing\?'\/listings\/new':'\/listings'/)
})

test('work history counts withdrawals once, links to the job and filters both offers and bookings',async()=>{
 const tables={
  job_withdrawals:[{job_id:'fence',reason:'Tractor repair',withdrawn_at:'2026-12-16T20:00:00Z'}],
  bids:[{id:'b',job_id:'shed',status:'rejected',amount:20},{id:'a',job_id:'hay',status:'accepted',amount:30}],
  jobs_public:[{id:'fence',title:'Hill fence',status:'accepted'},{id:'shed',title:'Old shed',status:'completed'},{id:'hay',title:'Hay',status:'completed'}],
  bookings:[{id:'booking',provider_id:'me',status:'cancelled',service:{title:'Delivery'}}],
 }
 const render=(filter,mode='work',view='history')=>renderPage('provider-web/src/app/activity/page.tsx',mode,{tables,params:{view,filter}})
 const all=await render('all')
 assert.equal(text(all.all.find(n=>n.type==='Link'&&n.props.href==='/activity?view=history')),'History 4')
 const withdrawn=await render('withdrawn')
 assert.ok(withdrawn.calls.find(c=>c[0]==='job_withdrawals').some(q=>q[0]==='eq'&&q[1]==='provider_id'&&q[2]==='me'))
 const card=withdrawn.all.find(n=>n.props.href==='/jobs/fence')
 assert.match(text(card),/Hill fenceWithdrawn · 17 Dec 2026Your reason · Tractor repairThe requester accepted another offer/)
 for(const [filter,href] of [['withdrawn','/jobs/fence'],['not-selected','/jobs/shed'],['completed','/jobs/hay'],['cancelled','/bookings/booking']]){
  const list=hrefs((await render(filter)).all).filter(h=>/^\/(jobs|bookings)\//.test(h)&&!h.includes('#'))
  assert.deepEqual(list,[href])
 }
 assert.ok(!(await render('all','property')).tables.includes('job_withdrawals'))
 assert.ok(!hrefs((await render('withdrawn','work','active')).all).includes('/jobs/fence'))
})

test('Activity role switch keeps History or Active and clears previous role filters',async()=>{
 for (const history of [true,false]) {
  const switches=[],urls=[]
  const {ActivityMode}=await loadPage('provider-web/src/app/activity/activity-mode.tsx',{
   '@/components/mode-provider':{useMode:()=>({mode:'property',setMode:(...args)=>{switches.push(args);return true}})},
   'next/navigation':{useRouter:()=>({replace:url=>urls.push(url)})}
  })
  const buttons=flat(ActivityMode({history})).filter(node=>node.type==='button')
  assert.deepEqual(buttons.map(text),['My Property','My Work'])
  assert.equal(buttons[0].props['aria-pressed'],true)
  buttons[1].props.onClick()
  assert.deepEqual(switches,[['work','entry']])
  assert.deepEqual(urls,[history?'/activity?view=history':'/activity'])
 }
})

test('active work filters use confirmed arrival rather than payment details',async()=>{
 const tables={...activityTables,jobs_public:[
  {id:'a',title:'Repair fence',status:'accepted',requester_id:'owner'},
  {id:'b',title:'Cut hay',status:'accepted',requester_id:'owner'}],
  bids:[{id:'a1',job_id:'a',status:'accepted',payment_method:'cash'},{id:'b1',job_id:'b',status:'accepted'}],
  work_schedules:[{job_id:'b',arrival_start_at:'2099-01-12T10:00:00Z'}],bookings:[]}
 const render=async filter=>(await renderPage('provider-web/src/app/activity/page.tsx','work',{tables,params:{filter}})).all
 const action=await render('action')
 assert.ok(action.some(n=>n.props?.href==='/jobs/a#manage'))
 assert.ok(!action.some(n=>n.props?.href==='/jobs/b#manage'))
 const scheduled=await render('scheduled')
 assert.ok(!scheduled.some(n=>n.props?.href==='/jobs/a#manage'))
 assert.ok(scheduled.some(n=>n.props?.href==='/jobs/b#manage'))
})
test('resolved and removed questions no longer prompt another reply in Activity',async()=>{
 const question=activityTables.job_questions[0]
 const tables={...activityTables,job_questions:[{...question,answer:'Done'},{...question,removed_at:'2026-12-01'}]}
 const view=await renderPage('provider-web/src/app/activity/page.tsx','property',{tables})
 assert.ok(!headings(view.all).includes('Questions from providers'))
})
test('unread messages use the correct thread and skip fetching active work',async()=>{
 const tables={__threads:[...activityTables.__threads,{kind:'job',id:'gate',key:'j',person:'pat',title:'Gate repair',name:'Pat',unread:2,updatedAt:'2026-12-01T00:00:00Z'}]}
 const view=await renderPage('provider-web/src/app/activity/page.tsx','property',{tables,params:{view:'messages',filter:'unread'}})
 assert.ok(view.all.some(n=>n.props?.href==='/jobs/gate?thread=pat#conversation'))
 assert.ok(!view.all.some(n=>n.props?.href?.includes('/listings/')))
 assert.ok(!view.tables.includes('jobs'))
})

test('Activity filters active bookings before paging and reveals older filtered history once',async()=>{
 const bookings=Array.from({length:201},(_,i)=>({id:'b'+i,provider_id:'me',status:i===200?'confirmed':'completed',service:{title:'Water '+i}}))
 const page=params=>renderPage('provider-web/src/app/activity/page.tsx','work',{tables:{bookings},params})
 const active=await page({})
 assert.ok(hrefs(active.all).includes('/bookings/b200'))
 const first=await page({view:'history',filter:'completed'})
 assert.ok(hrefs(first.all).includes('/activity?view=history&filter=completed&more=2'))
 assert.ok(!hrefs(first.all).includes('/bookings/b199'))
 const last=await page({view:'history',filter:'completed',more:'4'})
 const links=hrefs(last.all).filter(h=>/^\/bookings\/b\d+$/.test(h))
 assert.equal(links.length,200)
 assert.equal(new Set(links).size,200)
 assert.ok(links.includes('/bookings/b199'))
})
