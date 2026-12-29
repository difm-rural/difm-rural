'use client'
import {reportGroups,reportView,loadUsage,rowText,reportValue,reportFile,exportHint,type ReportName,type UsageSnapshot} from '@shared/businessReports'
import {businessInbox,inboxCards} from '@shared/businessInbox'
import {WeekBoard} from './week'
import {ConnectedEquipment} from '@/components/connected-equipment'
import {syncLabel,syncExplanation} from '@shared/businessOffline'
import {browserDiary} from '@/lib/business-storage'
import {directory,customerProfile,sitesFor,siteDetails,mapsLink} from '@shared/businessCustomers'
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {ScheduleMap,RainDelay} from './schedule'
import {JobLocationMap} from '@/components/job-location-map'
import {pin,visitTime} from '@shared/businessSchedule'
import {monday} from '@shared/business'
import {DocumentForm} from './document'
import {createPortal} from 'react-dom'
import {CalendarDays,ChevronRight,Plus,RefreshCw,UserPlus} from 'lucide-react'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {panels,operationList,areaHint} from '@shared/businessOperations'
import {WorkFiles} from '../my-property/work-files'
import {moveWarnings,saveLabel,fieldLinks,startedLabel,fieldDetails,editorTitle,equipmentWarning,businessModel,choices,dayLabel,editorHelp,shiftMonth,schedule,mainNav,navigation,todayView,visitSummary,visitLabel,type BusinessModel,type Visit} from '@shared/business'
import {billingTarget,billingFields,billingFilters,billingHint,preview,sectionFor,type BillingFilter} from '@shared/businessBilling'
import type {Field} from '@shared/business'
import {formatDate} from '@shared/formatting'

function Editor({m}:{m:BusinessModel}){
 const {form:f,data,confirm}=m.snapshot()
 const pickPin=useCallback((p:{lat:number;lng:number})=>m.change('map_pin',p.lat.toFixed(6)+', '+p.lng.toFixed(6)),[m])
 const [showPin,setShowPin]=useState(false)
 const [uploading,setUploading]=useState(false)
 const busy=m.snapshot().busy||uploading
 const [showRecord,choose]=useState(!!f?.values.work_done)
 const [message,setMessage]=useState('')
 if(!f||!data)return null
 const work=f.kind==='work',settings=f.kind==='settings'
 const title=editorTitle(f)
 const warning=f.quick==='Reschedule'||f.quick==='Rain delay'?moveWarnings(data,f).join(' · '):equipmentWarning(data,f)
 const sites=sitesFor(data,f.values.customer_id,f.values.connection_id)
 const renderField=(field:Field)=>{
    if(field.type==='site'&&!sites.length)return null
    const input={id:'biz-'+field.key,value:f.values[field.key],onChange:(e:{target:{value:string}})=>m.change(field.key,e.target.value)}
    if(field.key==='map_pin'){
     const point=pin(input.value)
     return <div key={field.key}>
      <button type="button" onClick={()=>setShowPin(!showPin)}>{showPin?'Hide map':point?'Edit private map pin':'+ Add private map pin'}</button>
      {showPin&&<><label htmlFor={input.id}>{field.label}</label><input {...input} maxLength={48}/>
       <JobLocationMap latitude={String(point?.latitude??'')} longitude={String(point?.longitude??'')} onPick={pickPin}/>
       <button type="button" onClick={()=>m.change(field.key,'')}>Clear pin</button></>}
     </div>
    }
    return <div key={field.key}>
     <label htmlFor={input.id}>{field.label}</label>
     {field.type==='site'?<select {...input}><option value="">No property selected</option>
      {sites.map(site=><option key={site.id} value={site.id}>{site.name} · {site.location}</option>)}</select>:
      field.type==='equipment'?<>
       <select {...input}><option value="">No equipment</option>{data.equipment?.map(e=><option key={e.id} value={e.id}>{[e.name,e.reference].filter(Boolean).join(' · ')}</option>)}</select>
       {!data.equipment?.length&&<small>Add equipment under More.</small>}
       {warning&&<p role="status">{warning}</p>}
      </>:field.type==='choice'?<select {...input}>{Object.entries(choices[field.key]).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
      :field.type==='customer'?<div className="biz-line">
      <select {...input} value={f.values.connection_id?'member-'+f.values.connection_id:input.value}><option value="">No customer</option>
       {directory(data).map(c=><option key={c.key} value={c.key}>{c.name} · {c.detail}</option>)}</select>
      {!f.values.connection_id&&!f.values.customer_id&&<button type="button" onClick={()=>m.edit('customer')}>+ Add customer</button>}</div>
      :field.type==='notes'?<textarea {...input} rows={f.quick?2:4} maxLength={field.size}/>
      :<input {...input} type={field.type==='money'?'text':field.type||'text'} inputMode={field.type==='money'?'decimal':undefined} maxLength={field.size} required={field.label.endsWith('*')}/>}
    </div>
 }
 const charge=m.jobCharge()
 if(f.doc)return <DocumentForm key={f.revision} m={m} renderField={renderField}/>
 const doc=showRecord?preview(data,f.values,'Work record'):null
 return <form className="biz-editor card" onSubmit={event=>{event.preventDefault();void m.save()}}>
  <h2 tabIndex={-1} ref={node=>{if(node&&f.quick==='Reschedule'&&!node.parentElement?.contains(document.activeElement))node.focus()}}>{title}</h2>
  <p className="muted">{editorHelp(data,f)}</p>
  {charge&&<div className="biz-preview">
   <p style={{whiteSpace:'pre-line'}}>{charge.text}</p>
   {charge.action&&<button type="button" disabled={busy} onClick={m.applyJobCharge}>{charge.action}</button>}
  </div>}
  {f.source&&<Link className="card-link" href={'/jobs/'+f.source}>Original job →</Link>}
  <fieldset disabled={busy}>
   {m.documentFields(f).map(renderField)}
   {work&&!!f.revision&&!f.invoice&&f.values.entry_type==='work'&&(!f.quick||f.quick==='Finish visit'||f.quick==='Field notes')&&
    <details open={f.photos||f.quick==='Field notes'}><summary>Before &amp; after photos</summary>
     <WorkFiles business owner={m.owner} id={f.id} onBusy={setUploading} queue={m.uploads} pending={m.snapshot().sync?.pending}/>
    </details>}
   {f.quick&&warning&&<p role="status" className="week-warning">{warning}</p>}
   {work&&!f.quick&&!f.previous&&f.values.entry_type==='work'&&<>
    <h2>Work record &amp; billing</h2>
    <div className="biz-line">
     <button type="button" aria-pressed={showRecord} onClick={()=>choose(!showRecord)}>Work record</button>
     <button type="button" onClick={()=>m.openDocument('quote')}>Quote</button>
     <button type="button" onClick={()=>m.openDocument('invoice')}>Invoice</button>
    </div>
    {showRecord&&<>
     {fieldDetails.map(renderField)}
     <p className="muted">{billingHint}</p>
     {billingFields.filter(field=>sectionFor(field.key)==='Work record'||field.key==='agreed_amount').map(renderField)}
     {doc?.text&&!m.snapshot().dirty&&!!f.revision?<div className="biz-preview">
      <strong>Saved work record</strong><pre>{doc.text}</pre>
      {createPortal(<pre className="biz-print">{doc.text}</pre>,document.body)}
      <div className="biz-line">
       <button type="button" onClick={()=>window.print()}>Print / Save PDF</button>
       <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(doc.text);setMessage('Copied.')}catch{setMessage('Select the preview and copy it manually.')}}}>Copy text</button>
       <span role="status">{message}</span>
      </div></div>:<p className="muted">{doc?.error||'Save your work record before sharing.'}</p>}
    </>}
   </>}
   <div className="biz-line">
    <button className="biz-main" type="submit">{busy?'Saving…':saveLabel(f)}</button>
    {f.quick==='Finish visit'&&<>
     <button type="button" onClick={()=>m.save('save','invoice')}>Prepare invoice</button>
     <button type="button" onClick={()=>m.save('save','next')}>Schedule next visit</button>
    </>}
    {!f.invoice&&!f.quick&&work&&!!f.revision&&<button type="button" onClick={()=>m.save('toggle')}>{f.completed?'Reopen work':'Mark complete'}</button>}
    <button type="button" onClick={()=>{if(!m.snapshot().dirty||window.confirm('Discard unsaved changes? Saved photos stay with this visit.'))m.cancel()}}>Cancel</button>
    {!f.invoice&&!f.quick&&!settings&&!!f.revision&&!confirm&&<button className="biz-danger" type="button" onClick={()=>m.save('delete')}>Delete</button>}
   </div>
   {confirm&&<div className="biz-line"><strong>Delete this record permanently?</strong>
    <button type="button" className="biz-danger" onClick={()=>m.save('delete')}>Yes, delete</button>
    <button type="button" onClick={m.keep}>Keep</button></div>}
  </fieldset>
 </form>
}

function Inbox({m,local,permissions}:{m:BusinessModel;local:boolean;permissions?:boolean|string}){
 const [box]=useState(()=>businessInbox(createClient(),m.owner,()=>m.load(),typeof permissions==='string'?permissions:undefined))
 const state=useSyncExternalStore(box.subscribe,box.snapshot,box.snapshot)
 const diary=m.snapshot().data
 const connectionHeading=useRef<HTMLHeadingElement>(null)
 const focused=useRef(false)
 useEffect(()=>{
   if(!state.busy&&connectionHeading.current&&!focused.current){
     focused.current=true
     connectionHeading.current.focus()
   }
 },[state.busy])
  useEffect(()=>{void box.load(permissions?'Permissions':'Pending')},[box,permissions])
 if(!diary)return null
 return <section className="biz-inbox">
  <div className="biz-line">
   <button disabled={state.busy} onClick={()=>box.load()}>Refresh inbox</button>
   {state.busy&&<span role="status">Checking inbox…</span>}
   {state.error&&<span role="alert">{state.error}</span>}
   {state.notice&&<span role="status">{state.notice}</span>}
  </div>
  {local&&<p>Connect and sync your diary before reviewing suggestions.</p>}
  {inboxCards(box,diary).map((c,i)=><section key={i} className="card">
   <h2 tabIndex={c.focused?-1:undefined} ref={c.focused?connectionHeading:undefined}>{c.title}</h2>
   {c.lines.map((line,j)=><p key={j}>{line}</p>)}
   {c.fields?.map(field=><label key={field.key} className="lform-field">{field.label}
    <input value={field.value} disabled={state.busy||local} onChange={e=>box.change(field.key,e.target.value)}/>
   </label>)}
   <div className="biz-line">{c.actions.map((a,j)=><button key={j} className={a.primary?'biz-main':''}
    aria-label={a.label+' · '+c.title} aria-pressed={a.selected} disabled={state.busy||m.snapshot().busy||(local&&state.tab==='Pending'&&i>0)}
    onClick={()=>a.run()}>{a.label}</button>)}</div>
  </section>)}
 </section>
}
export function Business({owner,job,permissions,openInbox}:{owner:string;job?:string;permissions?:boolean|string;openInbox?:boolean}){
 const [session]=useState(()=>({valid:true}))
 const [locked,lock]=useState(false)
 const [shellError,showShellError]=useState(false)
 const [m]=useState(()=>businessModel(createClient(),owner,()=>crypto.randomUUID(),browserDiary(owner,()=>session.valid)))
 const s=useSyncExternalStore(m.subscribe,m.snapshot,m.snapshot)
 const {data:d,tab,form}=s
 const handledPermissions=useRef(false)
 useEffect(()=>{
  if(!permissions&&!openInbox){handledPermissions.current=false;return}
  if(!d||s.busy||form||handledPermissions.current)return
  handledPermissions.current=true
  m.operations('Business Inbox',undefined,permissions||false)
  const url=new URL(window.location.href)
  url.searchParams.delete('permissions');url.searchParams.delete('connection')
  url.searchParams.delete('inbox')
  window.history.replaceState(window.history.state,'',url)
 },[permissions,openInbox,d,s.busy,form,m])
 useEffect(()=>{
  const client=createClient()
  const {data}=client.auth.onAuthStateChange((event,current)=>{
   if(event==='SIGNED_OUT'||(event==='INITIAL_SESSION'&&!current)||(current&&current.user.id!==owner)){
    session.valid=false
    lock(true)
   }
  })
  const reload=()=>{if(session.valid)void m.load()}
  const visible=()=>{
   if(document.visibilityState!=='visible'){void m.flushDraft();return}
   void client.auth.getSession().then(({data,error})=>{
    if(error)return
    if(data.session?.user.id!==owner){session.valid=false;lock(true)}
    else reload()
   })
  }
  const flush=()=>{void m.flushDraft()}
  const warn=(event:BeforeUnloadEvent)=>{
   if(m.snapshot().dirty&&!m.snapshot().draftSaved){flush();event.preventDefault();event.returnValue=true}
  }
  reload()
  if('serviceWorker' in navigator&&process.env.NODE_ENV==='production'){
   const install=async()=>{
    // A build-specific URL refreshes the anonymous shell with each release.
    const chunks=Array.from(document.scripts).map(s=>s.src).filter(src=>src.includes('/_next/static/'))
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(chunks.join(',')))
    const build=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
    const registration=await navigator.serviceWorker.register('/business-worker.js?build='+build,{scope:'/my-business'})
    const worker=registration.installing
    worker?.addEventListener('statechange',()=>{if(worker.state==='redundant')showShellError(true)})
   }
   if(navigator.onLine)void install().catch(()=>showShellError(true))
  }else if(!('serviceWorker' in navigator))queueMicrotask(()=>showShellError(true))
  document.addEventListener('visibilitychange',visible)
  window.addEventListener('focus',reload)
  window.addEventListener('online',reload)
  window.addEventListener('offline',reload)
  window.addEventListener('pagehide',flush)
  window.addEventListener('beforeunload',warn)
  const timer=setInterval(m.tick,60000)
  const retry=setInterval(()=>{
   const sync=m.snapshot().sync
   if(session.valid&&navigator.onLine&&sync&&!sync.conflict&&(sync.pending||sync.offline))void m.reconnect()
  },20000)
  return ()=>{
   data.subscription.unsubscribe()
   flush()
   clearInterval(timer);clearInterval(retry)
   document.removeEventListener('visibilitychange',visible)
   window.removeEventListener('focus',reload)
   window.removeEventListener('online',reload)
   window.removeEventListener('offline',reload)
   window.removeEventListener('pagehide',flush)
   window.removeEventListener('beforeunload',warn)
  }
 },[m,owner,session])
 const handled=useRef('')
 useEffect(()=>{
  if(!job||!d||s.busy||form||locked||handled.current===job)return
  if(m.jobRecord(job))handled.current=job
 },[m,job,d,s.busy,form,locked])
 const [filter,setFilter]=useState<BillingFilter>('All')
 const [expanded,expand]=useState('')
 const agenda=d&&schedule(d,s.today,tab,s.anchor)
 function rows(list:Visit[],dated=false){
  return list.map(v=>{
   const content=<><div><strong>{v.title}</strong><small>{dated&&v.day?formatDate(v.day)+' · ':''}{visitLabel(v,s.today)}</small></div><ChevronRight size={18}/></>
   return v.kind==='private'?<button className="biz-row" key={v.id} onClick={()=>m.edit('work',v.id)}>{content}</button>:
    <Link className="biz-row" key={v.kind+v.id} href={(v.kind==='job'?'/jobs/':'/bookings/')+v.id}>{content}</Link>
  })
 }
 const {secondary,active}=navigation(tab)
 const home=agenda&&tab==='Today'?todayView(agenda,s.today):null
 function visit(v:Visit,heading:string){
  const links=d?fieldLinks(v,d):[]
  const site=v.kind==='private'?d?.sites?.find(x=>x.id===v.site_id):undefined
  const privateJob=v.kind==='private'
  return <article className={'card visit'+(heading?' featured':'')} key={v.kind+v.id}>
   <div className="biz-line"><strong>{visitTime(v)}</strong><span>{heading||home?.secondaryLabel(v)}</span></div>
   <h2>{v.title}</h2>
   {visitSummary(v)&&<p>{visitSummary(v)}</p>}
   {privateJob?<>
    {v.started_at&&<strong className="biz-started">Work in progress · {startedLabel(v.started_at)}</strong>}
    {!!links.length&&<div className="biz-line">{links.map(link=><a className="biz-contact" key={link.label} href={link.url} target={link.label==='Directions'?'_blank':undefined} rel="noreferrer">{link.label}</a>)}</div>}
    {v.source_job_id&&<Link className="card-link" href={'/jobs/'+v.source_job_id}>Original job →</Link>}
    {site&&<><strong>{site.name}</strong>{site.hazards&&<strong className="biz-late">Hazards · {site.hazards}</strong>}
      <details><summary>Private access details</summary>{siteDetails(site).filter(([k])=>k!=='Hazards').map(([k,t])=><p key={k}>{k} · {t}</p>)}</details></>}
    {v.notes&&<details><summary>Private notes</summary><p>{v.notes}</p></details>}
    <div className="biz-line">
     {!v.started_at&&<button disabled={s.busy||!!s.sync?.conflict} className="biz-main" onClick={()=>m.start(v.id)}>Start work</button>}
     <button className={v.started_at?'biz-main':''} onClick={()=>m.quick(v.id,'Finish visit')}>Finish visit</button>
     <button onClick={()=>m.quick(v.id,'Field notes')}>Photos, notes &amp; hours</button>
     {!v.started_at&&!v.source_job_id&&<><button onClick={()=>m.quick(v.id,'Reschedule')}>Reschedule</button>
     <button onClick={()=>s.sync?.offline?m.quick(v.id,'Rain delay'):m.tab('Rain delay',s.today,v.id)}>Rain delay</button></>}
     <button onClick={()=>m.edit('work',v.id)}>Edit</button>
    </div>
   </>:<Link className="card-link" href={(v.kind==='job'?'/jobs/':'/bookings/')+v.id}>Open {v.kind} →</Link>}
  </article>
 }
 const register=operationList(agenda?.dueItems||[],s.panel)
 const plan=agenda?.plan
 const [reportName,selectReport]=useState<ReportName>('Overview')
 const [annual,setAnnual]=useState(false)
 const [snapshot,setSnapshot]=useState<UsageSnapshot>()
 const reporting=tab==='Operations'&&s.panel==='Reports'
 const local=!!(s.sync?.offline||s.sync?.pending||s.sync?.conflict||s.sync?.storageError)
 useEffect(()=>{
  if(!reporting||reportName!=='Machine use'||local||!d)return
  return loadUsage(createClient(),m.owner,d,s.anchor,annual,setSnapshot)
 },[reporting,reportName,local,m,d,s.anchor,annual])
 const report=reporting&&d&&agenda?reportView(d,agenda.all,s.today,s.anchor,annual,reportName,local,snapshot):null

 function checks(items:ReturnType<typeof operationList>['list']){
  return items.map(e=><button key={e.kind+e.id} className="biz-row" onClick={()=>m.edit(e.kind,e.id)}>
   <div><strong>{e.name}</strong><small className={e.soon?'biz-late':''}>{e.detail}</small></div><ChevronRight size={18}/>
  </button>)
 }
 const query=s.search.trim().toLowerCase()
 const contacts=d&&tab==='My Customers'?directory(d,s.person?'':query):[]
 const person=contacts.find(c=>c.key===s.person)
 const profile=d&&person&&agenda?customerProfile(d,agenda.all,person,s.today):null
 if(locked)return <p className="page">Account changed. Reopen My Business to continue.</p>
 return <section className="page biz">
  <header className="biz-bar">
   <Link href="/">‹ My Work</Link>
   <strong>My Business</strong>
   {!form&&<><span>{d?.settings?.name}</span>
    <button disabled={s.busy} aria-label="Refresh diary" onClick={()=>m.load()}><RefreshCw size={16}/></button></>}
  </header>
  {s.sync&&<div className="biz-sync">
   <div className="biz-line">
    <strong role="status" className={s.sync.offline||s.sync.pending?'biz-wait':''}>{syncLabel(s.sync,s.busy)}</strong>
    {s.dirty&&<small>{s.draftSaved?'Draft saved on this device':'Saving draft…'}</small>}
    {(s.sync.offline||s.sync.pending>0)&&<button disabled={s.busy} onClick={()=>m.load()}>Sync now</button>}
   </div>
   {syncExplanation(s.sync)&&<p>{syncExplanation(s.sync)}</p>}
   {shellError&&<small>Keep this tab open. Offline reopening is unavailable in this browser.</small>}
   {s.sync.conflict&&<div className="card">
    <h2>{s.sync.conflict.title}</h2><p style={{whiteSpace:'pre-wrap'}}>{s.sync.conflict.details}</p>
    <div className="biz-line">
     {s.sync.conflict.skipUsage&&<button disabled={s.busy} onClick={()=>m.retry('skipUsage')}>Save visit without machine reading</button>}
     {s.sync.conflict.replace&&<button disabled={s.busy} onClick={()=>m.retry(true)}>Use device changes</button>}
     <button disabled={s.busy} onClick={()=>{if(confirm('Discard local changes for this entry?'))void m.retry(false)}}>Discard local changes</button>
    </div>
   </div>}
  </div>}
  {s.error&&<p role="alert" className="home-load-error">{s.error}</p>}
  {s.notice&&<p role="status">{s.notice}</p>}
  {form?<Editor key={form.id+(form.invoice?'invoice':'')} m={m}/>:!d||!agenda?(!s.error&&<p role="status">Loading schedule…</p>):<>
   <nav className="biz-line biz-tabs" aria-label="My Business">{mainNav.map(t=><button key={t.target} aria-pressed={active===t.target} onClick={()=>{if(t.target==='Billing'){setFilter('All')}m.tab(t.target)}}>{t.label}</button>)}</nav>
   {!!secondary.length&&<div className="biz-line">{secondary.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>m.tab(t,s.anchor)}>{t}{t==='Follow-ups'&&agenda.due?' ('+agenda.due+')':''}</button>)}</div>}
   {tab==='Rain delay'||tab==='Map'?null:home?<div className="biz-line biz-day-head"><div><h1>Today</h1><p className="muted">{dayLabel(s.today)} · {home.count}</p></div>
    <button className="biz-main" onClick={()=>m.edit('work')}><Plus size={17}/> Add work</button></div>:
    tab==='My Customers'?<div className="biz-line">{person?<button onClick={()=>m.profile('')}>‹ All customers</button>:<>
     <h1>My Customers</h1><button className="biz-main" onClick={()=>m.edit('customer')}><UserPlus size={17}/> Add customer</button></>}</div>:
    tab==='Operations'?<div className="biz-line"><h1>More</h1><button onClick={()=>m.edit('settings')}>{d.settings?'Edit business':'Set up my business'}</button></div>:
    <div className="biz-line">
     <button className="biz-main" onClick={()=>m.edit('work','','',tab==='Week'||tab==='Month'?s.anchor:s.today)}><Plus size={17}/> Add work</button>
     <button onClick={()=>m.edit('customer')}><UserPlus size={17}/> Add customer</button>
     <button onClick={()=>m.followUp()}>+ Follow-up</button>
    </div>}
    {tab==='Rain delay'?<RainDelay m={m} all={agenda.all} first={s.anchor}/>:
    tab==='Map'?<ScheduleMap key={monday(s.anchor)} m={m} all={agenda.all} first={monday(s.anchor)}/>:
    home?<div className="biz-board">
    <div>
     {home.lead?visit(home.lead,home.label):<section className="card"><h2>No visits scheduled today</h2>
      {home.next?<><p>Coming up</p>{rows([home.next],true)}</>:<p>Use Add work to plan a visit.</p>}</section>}
     {home.rest.map(v=>visit(v,''))}
     {!!agenda.unscheduled.length&&<details className="card"><summary>To arrange · {agenda.unscheduled.length}</summary>{rows(agenda.unscheduled)}</details>}
    </div>
    <aside>
     <section className="card"><h2>Plan and manage</h2>
      <button className="biz-main" onClick={()=>m.tab('Week')}>Weekly planner</button>
      <div className="biz-line"><button onClick={()=>m.openDocument('quote')}>New quote</button>
       <button onClick={()=>m.openDocument('invoice')}>New invoice</button>
       <button onClick={()=>{setFilter('Outstanding');m.tab('Billing')}}>Outstanding · {agenda.billing.totals[0].value}</button>
       <button onClick={()=>m.operations('Reports')}>Reports</button>
       <button onClick={()=>m.operations('Business Inbox')}>Business Inbox</button>
       <button onClick={()=>m.operations('Equipment')}>Equipment</button>
      </div>
     </section>
     <section className="card"><h2>Needs attention</h2>
      {rows(home.due,true)}
      {home.billing.map(b=><button key={b.stage} onClick={()=>{setFilter(b.stage);m.tab('Billing')}}>{b.label} · {b.count}</button>)}
      {checks(home.urgent)}
      {!!home.earlier.length&&<details><summary>Earlier work still open · {home.earlier.length}</summary>{rows(home.earlier,true)}</details>}
      {!home.due.length&&!home.billing.length&&!home.urgent.length&&!home.earlier.length&&<p className="muted">No outstanding actions.</p>}
      <div className="biz-line"><button onClick={()=>m.tab('Follow-ups')}>All follow-ups</button><button onClick={()=>m.followUp()}>+ Follow-up</button></div>
     </section>
     {!!home.later.length&&<details className="card"><summary>Upcoming services &amp; renewals · {home.later.length}</summary>{checks(home.later)}</details>}
     {!d.settings&&<button onClick={()=>m.edit('settings')}>Set up my business</button>}
    </aside>
   </div>:tab==='Operations'?<>
    <nav className="biz-line" aria-label="Operations">{panels.map(p=><button key={p} aria-pressed={p===s.panel} onClick={()=>m.operations(p)}>{p}</button>)}</nav>
    {s.panel==='Business Inbox'?<Inbox key={String(s.permissionStart)} m={m} local={local} permissions={s.permissionStart}/>:report?<section className="card">
     {reportGroups.map(group=><div key={group.title} className="biz-line"><strong>{group.title}</strong>
      {group.options.map(n=><button key={n} aria-pressed={n===reportName} onClick={()=>{if(n!==reportName)setSnapshot(undefined);selectReport(n)}}>{n}</button>)}
     </div>)}
     {!report.live&&<div className="biz-line">
      <button aria-pressed={!annual} onClick={()=>setAnnual(false)}>Month</button>
      <button aria-pressed={annual} onClick={()=>setAnnual(true)}>Year</button>
      <button onClick={()=>m.period(annual?-12:-1)}>‹ Previous</button>
      <strong>{report.period}</strong><button onClick={()=>m.period(annual?12:1)}>Next ›</button>
      <button onClick={()=>m.operations('Reports')}>{annual?'This year':'This month'}</button>
     </div>}
     <h2>{report.name} · {report.period}</h2>
     {report.loading?<p role="status">Loading machine use…</p>:<>
      <p>{report.note}</p>
      {report.warning&&<p role="status">{report.warning}</p>}
      <div className="biz-totals">{report.totals.map(t=><div key={t.label}>{t.label}<strong>{t.value}</strong></div>)}</div>
      {report.rows.length?<><div className="biz-line">
       {(['CSV','PDF'] as const).map(format=><button key={format} onClick={()=>{
        try{
         const file=reportFile(report,format)
         const url=URL.createObjectURL(new Blob([file.content],{type:file.mime}))
         const link=document.createElement('a')
         link.href=url
         link.download=file.name
         link.click()
         setTimeout(()=>URL.revokeObjectURL(url),30000)
        }catch{window.alert('Could not export this report. Try CSV for unsupported PDF characters.')}
       }}>Download {format}</button>)}
       <small>{exportHint}</small>
      </div>
      {report.name==='Overview'&&<h3>Period comparison</h3>}
      {report.rows.every(r=>!r.visit&&!r.edit)?<div className="biz-report-table">
       <table aria-label={report.name}>
        <thead><tr>{Object.keys(report.rows[0].cells).map(k=><th scope="col" key={k}>{k}</th>)}</tr></thead>
        <tbody>{report.rows.map(({cells},i)=><tr key={i}>
         {Object.entries(cells).map(([k,v])=><td key={k}>{reportValue(k,v)}</td>)}
        </tr>)}</tbody>
       </table>
      </div>:report.rows.map(({visit:v,cells,edit,id},i)=>{
       const content=<><span>{rowText(cells)}</span><ChevronRight size={18}/></>
       if(v&&v.kind!=='private')return <Link className="biz-row" key={i} href={(v.kind==='job'?'/jobs/':'/bookings/')+v.id}>{content}</Link>
       if(v||edit)return <button className="biz-row" key={i} onClick={()=>edit?m.edit(edit,id):report.invoice?m.openDocument('invoice',v!.id):m.edit('work',v!.id)}>{content}</button>
       return <div className="biz-row" key={i}>{rowText(cells)}</div>
      })}</>:<p>No matching records.</p>}
     </>}
    </section>:s.panel==='By area'?<>
     <div className="biz-line"><button onClick={()=>m.period(-1)}>‹ Previous</button>
      <strong>{plan?.label}</strong><button onClick={()=>m.period(1)}>Next ›</button>
      <button onClick={()=>m.operations(s.panel)}>This week</button>
     </div>
      <p>{areaHint}</p>
      {!plan?.groups.length&&<p>No visits or work to arrange.</p>}
      {plan?.groups.map(g=><section key={g.name} className="card"><h2>{g.name} · {g.items.length}</h2>
       {g.items.map(v=><div key={v.kind+v.id} className="biz-line">{rows([v],true)}
        {!v.day&&v.kind==='private'&&g.suggested&&<button onClick={()=>m.proposeDay(v.id,g.suggested!)}>Plan for {dayLabel(g.suggested)}</button>}
       </div>)}</section>)}
    </>:<section className="card">
     <div className="biz-line"><button className="biz-main" onClick={()=>m.edit(register.form)}>{register.label}</button>
      <button onClick={()=>m.edit('settings')}>Renewal reminders · {d.settings?.renewal_enabled?'On':'Off'}</button></div>
     <p>{register.hint}</p>
     {s.panel==='Equipment'&&<div className="biz-line"><ConnectedEquipment label="Link My Property asset" owner={m.owner} reload={()=>m.load()} disabled={!!s.sync?.pending||!!s.sync?.conflict||s.busy}/></div>}
     {register.list.map(e=><div className="biz-line" key={e.id}>
      {checks([e])}
      {e.kind==='equipment'&&<>
       <ConnectedEquipment label={e.asset_id?'Usage & servicing':'Usage & linking'} owner={m.owner} machine={e.id} reload={()=>m.load()} disabled={!!s.sync?.pending||!!s.sync?.conflict||s.busy}/>
       <button onClick={()=>m.assign('work',e.id)}>+ Add work</button>
       <button onClick={()=>m.assign('compliance',e.id)}>+ Add renewal</button>
       <button aria-expanded={expanded===e.id} onClick={()=>expand(expanded===e.id?'':e.id)}>{expanded===e.id?'Hide diary':'View diary'}</button>
       {expanded===e.id&&<div className="biz-history">
        {!agenda.dueItems.some(c=>c.kind==='compliance'&&c.equipment_id===e.id)&&!agenda.all.some(v=>v.kind==='private'&&v.equipment_id===e.id)&&<p>No linked work or renewals yet.</p>}
        {checks(agenda.dueItems.filter(c=>c.kind==='compliance'&&c.equipment_id===e.id))}
        {rows(agenda.all.filter(v=>v.kind==='private'&&v.equipment_id===e.id),true)}
       </div>}
      </>}
     </div>)}
    </section>}
   </>:tab==='Billing'?<section className="card">
    <h2>Quotes &amp; invoices</h2>
    <div className="biz-line"><button className="biz-main" onClick={()=>m.openDocument('quote')}>New quote</button><button onClick={()=>m.openDocument('invoice')}>New invoice</button></div><p className="muted">All private work · NZD. Outstanding includes overdue invoices.</p>
    <div className="biz-totals">{agenda.billing.totals.map(t=><div key={t.label}>{t.label}<strong>{t.value}</strong></div>)}</div>
    <input type="search" placeholder="Search work, customer or invoice" aria-label="Search billing" value={s.search} onChange={e=>m.search(e.target.value)}/>
    <div className="biz-line">{billingFilters.map(t=><button key={t} aria-pressed={filter===t} onClick={()=>setFilter(t)}>{t}</button>)}</div>
    {agenda.billing.filter(filter,s.search).map(({visit,detail,overdue})=>
     <button className="biz-row" key={visit.id} onClick={()=>{const target=billingTarget(visit,filter);if(target==='work')m.edit('work',visit.id);else m.openDocument(target,visit.id)}}>
      <div><strong>{[visit.title,visit.customer].filter(Boolean).join(' · ')}</strong>
       <small className={overdue?'biz-late':''}>{detail}</small></div><ChevronRight size={18}/>
     </button>)}
    {!agenda.billing.filter(filter,s.search).length&&<p>{agenda.billing.records.length?'No matching records.':'Add work or open a job in your private diary to record a quote, agreed price or invoice.'}</p>}
   </section>:tab==='Follow-ups'?<section className="card"><h2>Open follow-ups</h2>
    <p className="muted">These reminders are private. Open one to reschedule it or mark it complete.</p>
    {rows(agenda.callbacks,true)}{!agenda.callbacks.length&&<p>No follow-ups planned.</p>}
   </section>:tab==='My Customers'?<>
    {person&&profile?<div className="biz-profile">
     <section className="card biz-person">
      <small>{person.origin} customer</small><h1>{person.name}</h1>
      {person.contact&&<p>{[person.contact.location,person.contact.phone,person.contact.email].filter(Boolean).join(' · ')}</p>}
      <div className="biz-line">
       {profile.links.map(a=><a key={a.label} className="biz-contact" href={a.url} rel="noreferrer">{a.label}</a>)}
       {profile.message&&<Link className="biz-contact" href={(profile.message.kind==='job'?'/jobs/':'/bookings/')+profile.message.id+'#conversation'}>Message</Link>}
       {profile.connection&&<Link className="card-link" href={'/connections/'+person.memberId+'?view=customers'}>Connection history →</Link>}
       {person.contact&&<button onClick={()=>m.edit('customer',person.customerId)}>Edit customer</button>}
      </div>
      <div className="biz-metrics">{[['Next visit',profile.next],['Last visit',profile.last],['Outstanding',profile.outstanding]].map(([label,value])=>
       <div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
      <div className="biz-line">
       <button className="biz-main" onClick={()=>m.customerAction(person,'work')}>+ Add work</button>
       <button onClick={()=>m.customerAction(person,'quote')}>New quote</button>
       <button onClick={()=>m.customerAction(person,'followup')}>Follow up</button>
      </div>
     </section>
     <section className="card">
      <div className="biz-line"><h2>Properties</h2><button onClick={()=>m.property(person)}>+ Add property</button></div>
      {!person.sites.length&&<p className="muted">Save private directions, access instructions and hazards for each property.</p>}
      {person.sites.map(site=><div className="biz-site" key={site.id}>
       <h2>{site.name}</h2>{site.location&&<p>{site.location}</p>}
       {siteDetails(site).map(([label,text])=><p key={label} className={label==='Hazards'?'biz-late':''}><strong>{label}</strong> · {text}</p>)}
       <div className="biz-line">
        <button onClick={()=>m.customerAction(person,'work',site)}>Add work here</button>
        {site.location&&<a className="biz-contact" href={mapsLink(site.location)} rel="noreferrer">Directions</a>}
        <button onClick={()=>m.property(person,site.id)}>Edit property</button>
       </div>
      </div>)}
      <h2>Private notes</h2>
      <p>{person.contact?.notes||(!profile.notes.length?'No notes yet.':'')}</p>
      {profile.notes.map(v=><details key={v.id}><summary>{v.title}</summary><p>{v.notes}</p></details>)}
      {!!profile.equipment.length&&<><h2>Equipment used</h2><p>{profile.equipment.join(' · ')}</p></>}
     </section>
     <section className="card"><h2>Upcoming work</h2>{rows(profile.upcoming,true)}
      {!profile.upcoming.length&&<p>No upcoming work.</p>}
      <h2>Follow-ups</h2>{rows(profile.followups,true)}{!profile.followups.length&&<p>No follow-ups.</p>}
      <h2>Quotes and invoices</h2>{rows(profile.bills.map(b=>b.visit),true)}{!profile.bills.length&&<p>No billing records.</p>}
      <h2>Completed work</h2>{rows(profile.completed,true)}{!profile.completed.length&&<p>No completed work.</p>}
      <h2>Photographs</h2>{profile.photos.map(v=><button key={v.id} onClick={()=>m.showPhotos(v.id)}>{v.title} · View photos</button>)}
      {!profile.photos.length&&<p>No uploaded photos.</p>}
     </section>
    </div>:<section className="card">
     <input type="search" aria-label="Search customers" placeholder="Search name, property, address, phone or email" value={s.search} onChange={e=>m.search(e.target.value)}/>
     {contacts.map(c=><button className="biz-row" key={c.key} onClick={()=>m.profile(c.key)}>
      <div><strong>{c.name}</strong><small>{c.detail}</small></div><ChevronRight size={18}/></button>)}
     {!contacts.length&&<p>{query?'No matching customers.':'Add a customer to get started.'}</p>}
     <Link className="card-link" href="/connections?view=customers">View all customer connections →</Link>
    </section>}
   </>:tab==='Completed'?<section className="card"><h2>Completed private work</h2>
    {agenda.completed.map(v=>v.kind==='private'&&<div key={v.id} className="biz-line">{rows([v],true)}
     {v.entry_type==='work'&&<button onClick={()=>m.nextVisit(v.id)}>{d?.work.some(w=>w.previous_id===v.id)?'View next visit':'Schedule next visit'}</button>}
     <button onClick={()=>m.followUp(v.customer_id||'',v.connection_id||'','Follow up · '+v.title)}>+ Follow-up</button></div>)}{!agenda.completed.length&&<p>No completed private work yet.</p>}
    <Link className="card-link" href="/activity?view=history&filter=completed">Rural Connections history →</Link></section>:
    tab==='Week'?<WeekBoard m={m} agenda={agenda}/>:<>
    <div className="biz-board"><div>
     {tab==='Month'&&<section className="card">
      <div className="biz-line">
       <button aria-label="Previous month" onClick={()=>m.tab('Month',shiftMonth(s.anchor,-1))}>‹</button>
       <h2>{agenda.month.label}</h2>
       <button aria-label="Next month" onClick={()=>m.tab('Month',shiftMonth(s.anchor,1))}>›</button>
       <button onClick={()=>m.tab('Month')}>Today</button>
      </div>
      <div className="biz-month">
       {['Mo','Tu','We','Th','Fr','Sa','Su'].map(x=><strong key={x}>{x}</strong>)}
       {agenda.month.cells.map(({day,number,count})=>number?<button key={day}
        aria-label={dayLabel(day)+' · '+count+' open'} aria-pressed={day===s.anchor}
        aria-current={day===s.today?'date':undefined} onClick={()=>m.tab('Month',day)}>
        {number}<small>{count||''}</small></button>:<span key={day}/>)}
      </div><p className="muted">Counts include work, follow-ups, services and renewals.</p>
     </section>}
     {agenda.days.map(({day,items,checks:due})=><section className={'card biz-day'+(day===s.today?' current':'')} key={day}>
     <div className="biz-line"><h2><CalendarDays size={18}/>{dayLabel(day)} {day.slice(0,4)}</h2>
     <button aria-label={'Add work for '+dayLabel(day)} onClick={()=>m.edit('work','','',day)}>+ Add</button></div>
     {checks(due)}{rows(items)}{!items.length&&!due.length&&<p className="muted">Nothing scheduled</p>}
    </section>)}</div>
    <aside><section className="card"><h2>To arrange</h2>{rows(agenda.unscheduled)}
     {!agenda.unscheduled.length&&<p className="muted">No work waiting for a date.</p>}</section>
     {agenda.next?.day&&<section className="card"><h2>Coming up</h2>{rows([agenda.next],true)}</section>}
     {!!agenda.earlier.length&&<section className="card"><h2>Earlier work still open</h2>{rows(agenda.earlier,true)}</section>}
    </aside></div>
    <p className="muted">New Zealand time · Requested dates stay under To arrange until confirmed.</p>
   </>}
  </>}
 </section>
}
