'use client'
import {originalWork,linkedReminder,lastService} from '@shared/maintenance'
import {ConnectedEquipment} from '@/components/connected-equipment'
import {useEffect,useState,useSyncExternalStore,useRef} from 'react'
import {WorkFiles} from './work-files'
import {SetupDialog} from './setup'
import {InboxButton} from './inbox'
import {equipmentProgress,historyFilters} from '@shared/propertyWeek'
import {setupLabel} from '@shared/propertySetup'
import {PropertyDiagram} from '../property-network/property-diagram'
import {Settings,LayoutGrid,ChevronLeft,ChevronRight,Map as MapIcon,Plus,RefreshCw,UsersRound,Wrench,X} from 'lucide-react'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {propertyDiscoveryPath,propertyContactPhoneHref,propertyContactEmailHref} from '@shared/propertyNetwork'
import {moveOptions,actionDay,nextAction,diagramWork,checks,meterText,serviceReached,areaFor,basisLabels,calendarDays,displayDate,dueLabel,maintenanceModel,money,nextDate,reminderDay,reminderLabels,repeatLabels,status,statusLabels,tabs,timingLabels,titles,view,type Entry,type Model,type Draft} from '@shared/maintenance'
import {SUPPORT_AREAS} from '@shared/propertyNetwork'
import {applyTemplate,septicHint,assetKey,assetWork,equipmentExamples,taskAsset} from '@shared/maintenance'
import {PropertyAreaIcon} from '../property-network/area-icon'
import {takeSeed} from './schedule'

function Rows({model,items}:{model:Model;items:Entry[]}){
 const {today,assets}=model.snapshot()
 return items.length?<>{items.map(t=>{
  const a=areaFor(t),i=status(t,today),action=t.completed?null:nextAction(t,today)
  return <button type="button" className="mt-row" key={t.id} onClick={()=>model.show(t)}>
   <span className="mt-icon">{a?<PropertyAreaIcon area={a.id}/>:<Wrench size={20}/>}</span>
   <span className="mt-grow"><strong>{t.name}</strong><small>{[taskAsset(t,assets)||a?.label,t.who,t.hours&&(t.completed?t.hours+' h':t.hours+' / '+t.targetHours+' h')].filter(Boolean).join(' · ')}</small></span>
   <span className="mt-end">{t.completed?t.cost?money(Number(t.cost)):'Done':<b className={'mt-tone'+i}>{action?.label}</b>}
    <small>{action?.date||displayDate(t.day)}</small></span><ChevronRight size={16}/>
  </button>
 })}</>:<p className="mt-pad">Nothing here yet.</p>
}
function AssetForm({m}:{m:Model}){
 const {assetDraft:a,panel,busy}=m.snapshot()
 if(!a)return null
 if(panel==='removeAsset')return <>
  <p>Remove {a.name} from My Property?</p>
  <button onClick={()=>m.openAsset('saved:'+a.id)}>Keep asset</button>
  <button onClick={()=>m.saveAsset()}>Remove asset</button>
 </>
 return <form className="mt-stack" onSubmit={e=>{e.preventDefault();void m.saveAsset()}}>
  <label>Asset name<input required maxLength={120} placeholder="e.g. Orchard tractor" value={a.name} onChange={e=>m.patchAsset({name:e.target.value})}/></label>
  {panel==='newAsset'&&!a.name&&<div className="mt-line">{equipmentExamples.map(name=><button key={name} type="button" onClick={()=>m.patchAsset({name,area:'machinery'})}>{name}</button>)}</div>}
  <label>Property area<select value={a.area} onChange={e=>m.patchAsset({area:e.target.value})}>
   <option value="">Other</option>{SUPPORT_AREAS.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}
  </select></label>
  <label>Make and model (optional)<input maxLength={100} value={a.model} onChange={e=>m.patchAsset({model:e.target.value})}/></label>
  <label>Private notes (optional)<textarea rows={3} maxLength={1200} value={a.notes} onChange={e=>m.patchAsset({notes:e.target.value})}/></label>
  <button type="submit" className="mt-primary">{busy?'Saving…':'Save asset'}</button>
  <button type="button" onClick={()=>m.openAsset(panel==='editAsset'?'saved:'+a.id:undefined)}>Cancel</button>
 </form>
}
function Assets({m}:{m:Model}){
 const {asset,assets,rows,context}=m.snapshot()
 const [query,setQuery]=useState('')
 if(!asset)return <>
  <button className="mt-primary" onClick={()=>m.assetForm('newAsset')}><Plus size={18}/>Add asset</button>
  {context?.saved===null?<p role="alert">Saved equipment could not load. Close and refresh.</p>:<p className="mt-note">Add equipment here without a map pin. Saved map features and names from maintenance also appear here.</p>}
  <label>Find equipment or a map feature<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  {assets.filter(a=>[a.label,a.subtitle,a.saved?.model].join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(a=>{
   const {active,history}=assetWork(rows,a.key)
   return <button className="mt-row" key={a.key} onClick={()=>m.openAsset(a.key)}>
    <span className="mt-icon">{a.seed.assetId?<MapIcon size={20}/>:<Wrench size={20}/>}</span>
    <span className="mt-grow"><strong>{a.label}</strong><small>{a.subtitle}</small>
    <small>{active.length?nextAction(active[0],m.snapshot().today).detail:'No upcoming work'} · {history.length} completed</small></span><ChevronRight size={16}/>
   </button>
  })}
  <Link href="/property-network/map">Open Property Map</Link>
  <button onClick={()=>m.start()}>Add maintenance</button>
 </>
 const {active,history,total}=assetWork(rows,asset.key)
 return <>
  <button onClick={()=>m.openAsset()}><ChevronLeft size={16}/>All assets</button>
  <div><h3>{asset.label}</h3><small>{asset.subtitle}</small></div>
  {asset.saved&&<>
   <ConnectedEquipment key={asset.saved.id} owner={m.owner} asset={asset.saved.id} label="My Business equipment" reload={()=>m.load()}/>
   {asset.saved.notes&&<p className="mt-note">{asset.saved.notes}</p>}
   <div className="mt-line"><button onClick={()=>m.assetForm('editAsset')}>Edit asset</button>
    {!active.length&&!history.length&&<button onClick={()=>m.assetForm('removeAsset')}>Remove asset</button>}</div>
  </>}
  <div className="mt-note">{total?total+' NZD recorded':'No costs recorded'} · {history.length} completed</div>
  <button className="mt-primary" onClick={()=>m.start(asset.seed)}>Add maintenance</button>
  {active.filter(t=>t.checkMonths).map(t=>{
   const progress=equipmentProgress(t,history)
   return <section className="mt-stack mt-note" key={t.id}>
    <h3>{t.name}</h3><p>{meterText(t)}</p>
    {progress&&<><progress aria-label={progress.caption} max={100} value={progress.percent}/><small>{progress.percent}% · {progress.caption}</small></>}
    <strong>{nextAction(t,m.snapshot().today).detail}</strong>
    <button onClick={()=>m.show(t)}>Update hours</button>
   </section>
  })}
  {asset.saved&&<button onClick={()=>m.trackHours(asset)}>Track service hours</button>}
  <button onClick={()=>m.start(asset.seed,true)}>Log past work</button>
  <h3>Upcoming</h3><Rows model={m} items={active}/>
  <h3>Work history</h3><Rows model={m} items={history}/>
 </>
}
function Sheet({m}:{m:Model}){
 const ref=useRef<HTMLDialogElement>(null)
 const s=m.snapshot(),{panel,entry:t,draft:d,context:c}=s,{past,active,related}=view(s)
 useEffect(()=>{const el=ref.current;el?.showModal();return ()=>el?.close()},[])
 const original=originalWork(t?.source),last=lastService(t,s.rows)
 const contact=c?.contacts.find(v=>v.id===t?.contact)
 const choice=(label:string,k:keyof Draft,options:Record<string,string>)=><label>{label}
  <select value={d[k]||''} onChange={e=>m.patch({[k]:e.target.value,snooze:undefined})}>
   {Object.entries(options).map(([key,v])=><option key={key} value={key}>{v}</option>)}
  </select></label>
 const next=t&&panel==='complete'&&/^\d{4}-\d{2}-\d{2}$/.test(d.day)&&d.day<='9900-12-31'?nextDate(t,d.day):null
 const flexible=d.timing==='month'&&!past
 const field=(label:string,k:'name'|'who'|'asset'|'cost'|'hours'|'targetHours',max:number)=><label>{label}
  <input value={d[k]||''} maxLength={max} required={k==='name'} inputMode={['cost','hours','targetHours'].includes(k)?'decimal':'text'} onChange={e=>m.patch({[k]:e.target.value,...(k==='who'?{provider:undefined,contact:undefined}:{})})}/>
 </label>
 const group=panel==='areaWork'?diagramWork(c?.areas||[],active,s.assets,s.today).get(s.selected):undefined
 const dated=active.filter(a=>actionDay(a,s.today)===s.selected)
 return <dialog ref={ref} aria-label={titles[panel]} onCancel={e=>{e.preventDefault();m.close()}}>
  <div className="mt-line mt-pad"><h2>{group?group.label:panel==='day'?displayDate(s.selected):panel==='detail'&&t?.completed?'Work history':titles[panel]}</h2>
   <button aria-label="Close" disabled={s.busy} onClick={m.close}><X size={20}/></button></div>
  <fieldset disabled={s.busy} className="mt-stack mt-pad">
  {panel==='week'?<>
   <h3>{c?.title} · Next seven days</h3>
   <p>Includes overdue work and meter checks. {c?.inboxCount!=null&&c.inboxCount+' awaiting review in Property Inbox.'}</p>
   {view(s).week.length?<Rows model={m} items={view(s).week}/>:<p>No maintenance due this week.</p>}
   <h3>Recently completed</h3><Rows model={m} items={view(s).history.slice(0,3)}/>
  </>:panel==='quickDone'&&t?<>
   <h3>{t.name}</h3><p>Record as completed today · {displayDate(d.day)}</p>
   {nextDate(t,d.day)&&<p>Next due {displayDate(nextDate(t,d.day)!,t.timing==='month')}</p>}
   <button className="mt-primary" onClick={()=>m.save('complete')}>Confirm done</button>
   <button onClick={()=>m.show(t,'complete')}>Change date or add details</button>
  </>:panel==='reschedule'&&t?<>
   <h3>{t.name}</h3><p>Move from {dueLabel(t)} to a specific date</p>
   {moveOptions(s.today).map(o=><button key={o.day} onClick={()=>m.moveTo(o.day)}>{o.label} · {displayDate(o.day)}</button>)}
   <button onClick={()=>m.show(t,'edit')}>Choose another date or month</button>
  </>:group?<section className="mt-stack">
   {!!group.help.length&&<p className="mt-note">Needs help · {group.help.join(', ')}</p>}
   {group.id&&<Link href={'/property-network?area='+group.id}>Services and people <ChevronRight size={16}/></Link>}
   {group.items.map(({task,detail,urgent})=><button className="mt-row" key={task.id} onClick={()=>m.show(task)}>
    <span className="mt-grow"><strong>{task.name}</strong>
     <small>{taskAsset(task,s.assets)||areaFor(task)?.label}</small>
     <small className={urgent?'mt-due':''}>{detail}</small>
    </span><ChevronRight size={16}/>
   </button>)}
   <button className="mt-primary" onClick={()=>m.start({area:group.id})}>Add maintenance</button>
  </section>:panel==='newAsset'||panel==='editAsset'||panel==='removeAsset'?<AssetForm m={m}/>:
   panel==='assets'||panel==='asset'?<Assets m={m}/>:panel==='attention'?<Rows model={m} items={view(s).attention}/>:panel==='alerts'?<Rows model={m} items={view(s).alerts}/>:panel==='day'?<>
   <Rows model={m} items={dated}/><button className="mt-primary" onClick={()=>m.start({day:s.selected})}>Add maintenance</button>
  </>:panel==='remove'?<>
   <p>Remove {t?.name} from your calendar? Completed work stays in history.</p>
   <button className="mt-primary" onClick={()=>m.save('remove')}>Remove task</button>
  </>:panel==='detail'&&t?<>
   <h3>{t.name}</h3><p>{[areaFor(t)?.label,taskAsset(t,s.assets),t.who].filter(Boolean).join(' · ')}</p>
   {assetKey(t)&&<button onClick={()=>m.openAsset(assetKey(t))}>View asset history</button>}
   <p>{t.completed?'Completed '+displayDate(t.day)+(t.cost?' · '+money(Number(t.cost)):''):t.checkMonths?'Estimated service '+dueLabel(t):'Due '+dueLabel(t)+' · '+repeatLabels[t.repeat]}</p>
   {t.hours&&<p className="mt-note">{meterText(t)}</p>}
   {last&&<button onClick={()=>m.show(last)}>Last service · {displayDate(last.day)} {last.who&&' · '+last.who} →</button>}
   {!t.completed&&t.checkMonths&&<>
    {field('Current meter hours','hours',11)}
    <button type="button" onClick={()=>m.updateHours()}>Update hours</button>
   </>}
   {t.notes&&<p className="mt-note">{t.notes}</p>}
   {original&&<Link className="card-link" href={'/'+original.kind+'s/'+original.id}>View original {original.kind} →</Link>}
   {t.completed&&<>
    {t.description&&<p style={{whiteSpace:'pre-wrap'}}>{t.description}</p>}
    {t.warranty&&<p><strong>Warranty</strong> · {t.warranty}</p>}
    {t.followUp&&<button className="mt-primary" onClick={()=>m.followUp(t)}>
     {linkedReminder(s.rows,t)?'View follow-up':'Plan follow-up'} · {displayDate(t.followUp)}
    </button>}
    <button onClick={()=>m.show(t,'record')}>Edit work record</button>
    <WorkFiles key={t.id} owner={m.owner} id={t.id}/>
   </>}
   {t.completed?(t.followUp&&!active.some(x=>x.series_id===t.series_id)?null:<button className="mt-primary" onClick={()=>{
    const current=active.find(x=>x.series_id===t.series_id)
    if(current)m.show(current)
    else m.start({area:t.area,name:t.name,who:t.who,asset:t.asset,assetId:t.assetId,savedAssetId:t.savedAssetId,provider:t.provider,contact:t.contact})
   }}>{active.some(x=>x.series_id===t.series_id)?'View next maintenance':'Schedule again'}</button>):<>
    {reminderDay(t)&&<p className="mt-note">Reminder from {displayDate(reminderDay(t))}</p>}
    <button className="mt-primary" onClick={()=>m.show(t,'complete')}>Mark done</button>
    <button onClick={()=>m.show(t,'edit')}>Edit or reschedule</button>
    {reminderDay(t)&&reminderDay(t)<=s.today&&!serviceReached(t)&&<button onClick={()=>m.snooze()}>Snooze reminder for 7 days</button>}
    {t.provider&&<Link href={'/people/'+encodeURIComponent(t.provider)}>View provider</Link>}
    {contact?.phone&&<a href={propertyContactPhoneHref(contact.phone)}>Call {contact.name}</a>}
    {contact?.email&&<a href={propertyContactEmailHref(contact.email)}>Email {contact.name}</a>}
    <Link href={propertyDiscoveryPath(areaFor(t)?.category||'General Rural Help')}>Find local help</Link>
    {!!related.length&&<><h3>Previous work</h3><Rows model={m} items={related}/></>}
    <button onClick={()=>m.show(t,'remove')}>Remove from calendar</button>
   </>}
  </>:<form className="mt-stack" onSubmit={e=>{e.preventDefault();if(panel==='create'||panel==='edit'||panel==='log'||panel==='record'||panel==='complete')void m.save(panel)}}>
   {panel==='complete'?<h3>{t?.name}</h3>:<>
    {panel==='create'&&!d.checkMonths&&!!c?.templates.length&&<label>Suggestions from property areas<select value="" onChange={e=>{const v=c.templates[Number(e.target.value)];if(v)m.patch(applyTemplate(d,v))}}>
     <option value="" disabled>Choose a service (optional)</option>{c.templates.map((a,i)=><option key={i} value={i}>{a.name}</option>)}
    </select></label>}
    {past&&<small>Private to you. This record does not change the original job or notify a contractor.</small>}
    {field(past?'Work completed':'What needs doing?','name',100)}
    {choice('Property area','area',{'':'Other',...Object.fromEntries(SUPPORT_AREAS.map(a=>[a.id,a.label]))})}
    {s.assets.length>0&&<label>Saved asset (optional)<select value={s.assets.some(a=>a.key===assetKey(d))?assetKey(d):''} onChange={e=>m.chooseAsset(e.target.value)}>
     <option value="">None or enter a name</option>
     {s.assets.map(a=><option key={a.key} value={a.key}>{a.label} · {a.subtitle}</option>)}
    </select></label>}
    {!d.assetId&&!d.savedAssetId&&field('Asset name (optional)','asset',120)}
   </>}
   {(panel==='log'||panel==='record'&&!d.checkMonths)&&d.savedAssetId&&field('Meter hours (optional)','hours',11)}
   {panel==='complete'&&d.checkMonths&&<p>History will include the last meter reading. Update it before marking the service done if needed.</p>}
   {!past&&d.checkMonths&&<>
    <p className="mt-note">Enter the meter reading yourself. We’ll remind you in the app to check it and flag service when your reading reaches the target. The date is an estimate.</p>
    {field('Current meter hours','hours',11)}
    {field('Next service at (hours)','targetHours',11)}
    {choice('Check meter','checkMonths',checks)}
   </>}
   {!past&&choice('Timing','timing',timingLabels)}
   <label>{past?'Completed on':d.checkMonths?'Estimated service date':'Next due'}<input required type={flexible?'month':'date'} min={flexible?'1900-01':'1900-01-01'} max={past?s.today:flexible?'9900-12':'9900-12-31'} value={flexible?d.day.slice(0,7):d.day}
    onChange={e=>m.patch({day:e.target.value+(flexible&&e.target.value?'-01':''),snooze:undefined})}/></label>
   {!past&&<>
    {flexible&&<small>Due by the last day of the month.</small>}
    {!d.checkMonths&&choice('Repeat','repeat',repeatLabels)}
    {!d.checkMonths&&d.area==='septic'&&<small>{septicHint}</small>}
    {d.repeat!=='once'&&choice('Calculate next date from','basis',basisLabels)}
    {choice(d.checkMonths?'Estimated date reminder':'Reminder','reminder',reminderLabels)}
   </>}
   <label>Choose a linked contact<select value="" onChange={e=>m.patch({provider:undefined,contact:undefined,...c?.people[Number(e.target.value)]})}>
    <option value="" disabled>Choose a person</option>{c?.people.map((v,i)=><option key={i} value={i}>{v.who}</option>)}
   </select></label>
   {field(past?'Provider or contractor':'Who does it?','who',100)}
   {past&&<>
    <label>Work description (optional)<textarea rows={3} maxLength={1200} value={d.description||''} onChange={e=>m.patch({description:e.target.value})}/></label>
    {field('Agreed cost in NZD (optional)','cost',12)}
    <label>Warranty information (optional)<textarea rows={2} maxLength={600} value={d.warranty||''} onChange={e=>m.patch({warranty:e.target.value})}/></label>
    <label>Suggested follow-up (optional)<input type="date" max="9900-12-31" value={d.followUp||''} onChange={e=>m.patch({followUp:e.target.value})}/></label>
    <small>Save first, then open the record to add private photos and paperwork or plan a reminder.</small>
   </>}
   <label>{past?'Maintenance notes (optional)':'Notes (optional)'}<textarea rows={2} maxLength={1200} value={d.notes} onChange={e=>m.patch({notes:e.target.value})}/></label>
   {next&&<p className="mt-note">Next due {displayDate(next,t?.timing==='month')}</p>}
   <button type="submit" className="mt-primary">{s.busy?'Saving…':past?'Save to history':'Save maintenance'}</button>
  </form>}
  {s.error&&<p role="alert">{s.error}</p>}
  </fieldset>
 </dialog>
}

export function Maintenance({owner}:{owner:string}){
 const [menu,setMenu]=useState<'add'|'settings'|''>('')
 const [m]=useState(()=>maintenanceModel(createClient(),owner,()=>crypto.randomUUID()))
 const s=useSyncExternalStore(m.subscribe,m.snapshot,m.snapshot)
 useEffect(()=>{
  const url=new URL(window.location.href)
  const weekly=url.searchParams.get('week')==='1'
  const setup=url.searchParams.get('setup')==='1'
  const reminders=url.searchParams.get('reminders')==='1'
  void m.load(reminders?{openReminders:'notification'}:setup?{openSetup:true}:weekly?{openWeek:'weekly'}:takeSeed(owner))
  if(reminders){url.searchParams.delete('reminders');window.history.replaceState(window.history.state,'',url)}
  if(setup){url.searchParams.delete('setup');window.history.replaceState(window.history.state,'',url)}
  if(weekly){url.searchParams.delete('week');window.history.replaceState(window.history.state,'',url)}
  const timer=setInterval(m.tick,60000)
  return ()=>clearInterval(timer)
 },[m,owner])
 const {context:c,tab}=s,{active,visible,counts,total,attention,focusTask:first,overview:coming,suppliers,recent,week,idea,timeline}=view(s)
 const step=first&&nextAction(first,s.today)
 const home=tab==='Home',big=tab==='Calendar'
 if(!c||s.failed)return <section className="page mt">{s.failed?<><p role="alert">{s.error}</p><button onClick={()=>m.load()}>Refresh</button></>:'Loading My Property…'}</section>
 const work=home?diagramWork(c.areas,active,s.assets,s.today):undefined
 const other=work?.get('')
 const calendar=<section className={'mt-card mt-pad'+(big?' mt-large':'')}>
  <div className="mt-line"><h2>{displayDate(s.month,true)}</h2>
   <button aria-label="Previous month" onClick={()=>m.month(-1)}><ChevronLeft size={18}/></button>
   <button aria-label="Next month" onClick={()=>m.month(1)}><ChevronRight size={18}/></button></div>
  <div className="mt-days">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(w=><small key={w}>{w}</small>)}
  {calendarDays(s.month).map((day,i)=>{
   if(!day)return <span key={i}/>
   const rows=active.filter(t=>actionDay(t,s.today)===day)
   return <button key={day} aria-label={displayDate(day)+', '+rows.length+' due'} aria-current={day===s.today?'date':undefined} onClick={()=>m.day(day)}>
    {Number(day.slice(-2))}
    <span>{rows.slice(0,3).map(r=><i key={r.id} className={'mt-tone'+status(r,s.today)}>{big?r.name:''}</i>)}</span>
   </button>
  })}</div>
  <button className="mt-wide" onClick={()=>big?m.month(0):m.tab('Calendar')}>{big?'This month':'Open calendar'}</button>
 </section>
 const setup=setupLabel(c,s.assets)
 const tools=<nav className="mt-links" aria-label="My Property">
  <InboxButton m={m} suppliers/>
  <Link href="/connections?view=locals"><UsersRound size={17}/>My People</Link>
  <button onClick={()=>m.openAsset()}><Wrench size={17}/>Assets ({s.assets.length})</button>
  <InboxButton m={m}/>
 </nav>
 return <section className="page mt mt-stack">
  <div className={home?'mt-hero':'mt-line'}>
   <div><small>{home?'MY PROPERTY':c.title}</small><h1>{home?c.title:'Maintenance'}</h1>
   {home&&<p>{c.subtitle||'Your private property overview'}</p>}</div>
   <div className="mt-line">
    {home?<><button className="mt-primary" aria-expanded={menu==='add'} onClick={()=>setMenu(menu==='add'?'':'add')}><Plus size={18}/>Add</button>
     <button aria-expanded={menu==='settings'} onClick={()=>setMenu(menu==='settings'?'':'settings')}><Settings size={17}/>Settings</button>
     {setup!=='Recheck My Property'&&<button onClick={m.openSetup}>{setup}</button>}
    </>:<button className="mt-primary" onClick={()=>m.start(big&&!s.today.startsWith(s.month.slice(0,7))?{day:s.month}:{})}><Plus size={18}/>Add maintenance</button>}
   </div>
  </div>
  {home&&menu&&<div className="mt-line mt-card mt-menu">
   {menu==='add'?<>
    <InboxButton m={m} quick/>
    <button onClick={()=>{setMenu('');m.start()}}>Add maintenance</button>
    <button onClick={()=>{setMenu('');m.assetForm('newAsset')}}>Add asset</button>
    <button onClick={()=>{setMenu('');m.start({},true)}}>Log past work</button>
    <InboxButton m={m} suppliers addSupplier/>
   </>:<>
    <button onClick={()=>{setMenu('');m.openSetup()}}>{setup}</button>
    <button disabled={!c.preferences||s.preferenceBusy} aria-pressed={!!c.preferences?.weekly_enabled}
     onClick={()=>m.preferences({weekly_enabled:!c.preferences?.weekly_enabled})}>
     Monday summary · {c.preferences?c.preferences.weekly_enabled?'On':'Off':'Unavailable'}</button>
    <small>Notifications and registered phones only. Quiet weeks are skipped.</small>
    <Link href="/property-network"><LayoutGrid size={17}/>Property areas</Link>
    <Link href="/property-network/map"><MapIcon size={17}/>Map</Link>
    <button onClick={()=>{setMenu('');void m.load()}}><RefreshCw size={15}/>Refresh</button>
   </>}
  </div>}
  {s.preferenceError&&<p role="alert">{s.preferenceError}</p>}
  {home&&first&&<section className="mt-card mt-line mt-attention">
   <div className="mt-grow"><small>{attention.length?'Needs attention · '+attention.length:'Next maintenance'}</small>
    <h2>{first.name}</h2><p>{first.checkMonths&&!serviceReached(first)?step.label+' · '+step.date+' · '+meterText(first):step.detail}</p></div>
   {first.checkMonths&&!serviceReached(first)?
    <button className="mt-primary" onClick={()=>m.show(first)}>Update hours</button>:
    attention.length>0&&<button className="mt-primary" onClick={()=>m.show(first,'quickDone')}>Mark done</button>}
   <button onClick={()=>m.show(first,first.checkMonths?'edit':'reschedule')}>{first.checkMonths?'Edit service':'Reschedule'}</button>
   <button onClick={()=>attention.length>1?m.attention():m.show(first)}>{attention.length>1?'View all':'Details'} <ChevronRight size={16}/></button>
  </section>}
  {tools}
  <div className="mt-line mt-tabs">{(['Home',...tabs] as const).map(k=><button key={k} aria-pressed={tab===k} onClick={()=>{setMenu('');m.tab(k)}}>{k==='Home'?'Overview':k}</button>)}
   {tab==='Upcoming'&&<button className="mt-week"  onClick={m.week}>This week ({week.length})</button>}
   {!home&&<button aria-label="Refresh maintenance"  onClick={()=>m.load()}><RefreshCw size={15}/></button>}</div>
  {s.message&&<p role="status">{s.message}</p>}
  {c.partial&&<p role="alert">Some map or property area suggestions could not load. Refresh to try again.</p>}
  <div className={home?'mt-overview':'mt-grid'}>
  {home&&<section className="mt-card mt-pad mt-diagram-card">
   <div className="mt-line"><h2>Your property</h2>{!!c.areas.length&&<Link href="/property-network">Property areas <ChevronRight size={16}/></Link>}</div>
   {!c.areasAvailable?<p>Refresh to load your property diagram.</p>:c.areas.length?<><small>Choose an area for maintenance, services and people.</small>
    <PropertyDiagram active={c.areas} work={work} onWork={m.areaWork}/>
    <small>{c.networkLabel}</small></>:<>
    <p>Choose the areas you look after to build your property diagram.</p>
    <Link className="mt-primary" href="/property-network">Choose property areas</Link></>}
   {other&&<button className="mt-row" onClick={()=>m.areaWork('')}><span className="mt-grow">Other maintenance ({other.items.length})<small>{other.items[0].detail}</small></span><ChevronRight size={16}/></button>}
  </section>}
  <div className="mt-stack">
  {home?<><section className="mt-card">
    <div className="mt-line mt-pad"><h2>{attention.length>1?'More maintenance':'Coming up'}</h2><button onClick={()=>m.tab('Upcoming')}>View all <ChevronRight size={16}/></button></div>
    {coming.length?<Rows model={m} items={coming}/>:<div className="mt-pad">
     <p>{active.length?'No other maintenance scheduled.':'Start with one task you want to remember.'}</p>
     <button onClick={()=>m.start()}>Add maintenance</button></div>}
   </section>
   <section className="mt-card">
    <div className="mt-line mt-pad"><h2>Recent activity</h2><button onClick={()=>m.tab('History')}>Work history <ChevronRight size={16}/></button></div>
    {c.activities===null&&<small className="mt-pad">Only work history loaded. Refresh to retry.</small>}
    {recent.length?recent.map(item=>'completed' in item?<Rows key={item.id} model={m} items={[item]}/>:<InboxButton key={item.id} m={m} activity={item}/>):<button onClick={()=>m.start({},true)}>Log past work</button>}
   </section>
   {idea&&c.preferences&&<section className="mt-card mt-pad mt-stack">
    <small>{idea.season} suggestion</small><h2>{idea.name}</h2>
    <div className="mt-line"><button className="mt-primary" onClick={()=>m.start({area:idea.area,name:idea.name,source:idea.source})}>Plan reminder</button>
     <button disabled={s.preferenceBusy} onClick={()=>m.preferences({dismissed_season:idea.key})}>Hide this season</button></div>
   </section>}</>:big?calendar:<section className="mt-card">
   {tab==='History'?<div className="mt-pad mt-stack">
    <div className="mt-line"><h2>Property history</h2><InboxButton m={m} quick/><button onClick={()=>m.start({},true)}>Log past work</button></div>
    <label>Search work, suppliers, items or notes<input type="search" value={s.historyQuery} onChange={e=>m.search(e.target.value)}/></label>
    {suppliers.map(person=><div className="mt-line" key={person.id}><strong>{person.name}</strong>
     {person.links.map(link=><a className="card-link" href={link.href} key={link.label}>{link.label}</a>)}</div>)}
    {s.suppliers===null&&<button onClick={m.loadHistory}>Retry loading supplier contacts</button>}
    <div className="mt-line">{historyFilters.map(f=><button key={f} aria-pressed={s.historyFilter===f} onClick={()=>m.search(s.historyQuery,f)}>{f}</button>)}</div>
    {s.activities===undefined?<small>Loading activities…</small>:s.activities===null?<button onClick={m.loadHistory}>Only work loaded. Retry activities</button>:null}
   </div>:<>
    <div className="mt-line mt-pad"><h2>Upcoming</h2>{s.filter>=0&&<button onClick={()=>m.tab('Upcoming')}>Clear filter</button>}</div>
    <div className="mt-stats">{counts.map((n,i)=><button className={'mt-tone'+i} aria-pressed={s.filter===i} key={i} onClick={()=>m.filter(i)}><strong>{n}</strong>{statusLabels[i]}</button>)}</div>
   </>}
   {tab==='History'?timeline.length?timeline.map(item=>'completed' in item?<Rows key={item.id} items={[item]} model={m}/>:
    <InboxButton key={item.id} m={m} activity={{id:item.id,title:item.details.title,day:item.details.day,kind:[item.details.kind,item.details.provider,item.details.quantity].filter(Boolean).join(' · ')}}/>):
    <p className="mt-pad">{suppliers.length?'No matching work or deliveries.':'No matching records.'}</p>:<Rows items={visible} model={m}/>}
  </section>}
  </div>
  {!home&&<div className="mt-stack">
   {big?<section className="mt-card"><h2 className="mt-pad">Due this month</h2><Rows items={visible} model={m}/></section>:tab==='History'?<section className="mt-card mt-pad"><h2>{total} NZD</h2>Recorded costs across completed work</section>:calendar}
  </div>}</div>
  {s.panel&&<Sheet key={s.panel+(s.entry?.id||'')} m={m}/>}
  {s.setup&&<SetupDialog m={m} d={s.setup}/>}
 </section>
}
