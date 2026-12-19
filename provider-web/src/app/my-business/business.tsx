'use client'
import {useEffect,useState,useSyncExternalStore} from 'react'
import {createPortal} from 'react-dom'
import {CalendarDays,ChevronRight,Plus,RefreshCw,UserPlus} from 'lucide-react'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {panels,operationList,areaHint} from '@shared/businessOperations'
import {WorkFiles} from '../my-property/work-files'
import {saveLabel,fieldLinks,startedLabel,fieldDetails,editorTitle,equipmentWarning,businessModel,choices,dayLabel,editorFields,editorHelp,shiftMonth,schedule,mainNav,navigation,todayView,visitSummary,visitLabel,type BusinessModel,type Visit} from '@shared/business'
import {billingFields,billingFilters,billingHint,initialSection,preview,sectionFor,sections,type BillingFilter,type Section} from '@shared/businessBilling'
import type {Field} from '@shared/business'
import {addDays} from '@shared/requestedDate'
import {formatDate} from '@shared/formatting'

function Editor({m}:{m:BusinessModel}){
 const {form:f,data,confirm}=m.snapshot()
 const [uploading,setUploading]=useState(false)
 const busy=m.snapshot().busy||uploading
 const [section,choose]=useState<Section|undefined>(()=>f?.invoice?'Invoice':f&&initialSection(f.values))
 const [message,setMessage]=useState('')
 if(!f||!data)return null
 const work=f.kind==='work',settings=f.kind==='settings'
 const title=editorTitle(f)
 const warning=equipmentWarning(data,f)
 const renderField=(field:Field)=>{
    const input={id:'biz-'+field.key,value:f.values[field.key],onChange:(e:{target:{value:string}})=>m.change(field.key,e.target.value)}
    return <div key={field.key}>
     <label htmlFor={input.id}>{field.label}</label>
     {field.type==='equipment'?<>
       <select {...input}><option value="">No equipment</option>{data.equipment?.map(e=><option key={e.id} value={e.id}>{[e.name,e.reference].filter(Boolean).join(' · ')}</option>)}</select>
       {!data.equipment?.length&&<small>Add equipment under More.</small>}
       {warning&&<p role="status">{warning}</p>}
      </>:field.type==='choice'?<select {...input}>{Object.entries(choices[field.key]).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
      :field.type==='customer'?<div className="biz-line">
      <select {...input}><option value="">No customer</option>{data.customers.map(c=><option key={c.id} value={c.id}>{[c.name,c.location||c.phone].filter(Boolean).join(' · ')}</option>)}</select>
      <button type="button" onClick={()=>m.edit('customer')}>+ Add customer</button></div>
      :field.type==='notes'?<textarea {...input} rows={f.quick?2:4} maxLength={field.size}/>
      :<input {...input} type={field.type==='money'?'text':field.type||'text'} inputMode={field.type==='money'?'decimal':undefined} maxLength={field.size} required={field.label.endsWith('*')}/>}
    </div>
 }
 const doc=section?preview(data,f.values,section):null
 return <form className="biz-editor card" onSubmit={event=>{event.preventDefault();void m.save()}}>
  <h2>{title}</h2>
  <p className="muted">{editorHelp(data,f)}</p>
  <fieldset disabled={busy}>
   {editorFields(f).map(renderField)}
   {work&&!!f.revision&&!f.invoice&&f.values.entry_type==='work'&&(!f.quick||f.quick==='Finish visit'||f.quick==='Field notes')&&
    <details open={f.quick==='Field notes'}><summary>Before &amp; after photos</summary>
     <WorkFiles business owner={m.owner} id={f.id} onBusy={setUploading}/>
    </details>}
   {f.quick&&warning&&<p role="status">{warning}</p>}
   {work&&!f.quick&&!f.previous&&(f.values.entry_type==='work'||section)&&<>
    {!f.invoice&&<><h2>Work record &amp; billing</h2>
    <div className="biz-line">{sections.map(t=><button key={t} type="button" aria-pressed={t===section} onClick={()=>{choose(t===section?undefined:t);setMessage('')}}>{t}</button>)}</div></>}
    {section&&<>
     {section==='Work record'&&fieldDetails.map(renderField)}
     <p className="muted">{billingHint}</p>
     {billingFields.filter(field=>sectionFor(field.key)===section).map(renderField)}
     <div className="biz-line">
      {section==='Quote'&&f.values.quote_amount&&<button type="button" onClick={()=>m.change('agreed_amount',f.values.quote_amount)}>Use quote as agreed price</button>}
      {section==='Invoice'&&f.values.agreed_amount&&<button type="button" onClick={()=>m.change('invoice_amount',f.values.agreed_amount)}>Use agreed price</button>}
      {section==='Invoice'&&f.values.invoice_amount&&<button type="button" onClick={()=>m.change('received_amount',f.values.invoice_amount)}>Paid in full</button>}
     </div>
     {doc?.text?<div className="biz-preview">
      <strong>Customer preview</strong><pre>{doc.text}</pre>
      {createPortal(<pre className="biz-print">{doc.text}</pre>,document.body)}
      <p>Review before sharing. Save your changes separately.</p>
      <div className="biz-line">
       <button type="button" onClick={()=>window.print()}>Print / Save PDF</button>
       <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(doc.text);setMessage('Copied.')}catch{setMessage('Select the preview and copy it manually.')}}}>Copy text</button>
       <span role="status">{message}</span>
      </div></div>:<p className="muted">{doc?.error}</p>}
    </>}
   </>}
   <div className="biz-line">
    <button className="biz-main" type="submit">{busy?'Saving…':saveLabel(f)}</button>
    {f.quick==='Finish visit'&&<>
     <button type="button" onClick={()=>m.save('save','invoice')}>Prepare invoice</button>
     <button type="button" onClick={()=>m.save('save','next')}>Schedule next visit</button>
    </>}
    {!f.invoice&&!f.quick&&work&&!!f.revision&&<button type="button" onClick={()=>m.save('toggle')}>{f.completed?'Reopen work':'Mark complete'}</button>}
    <button type="button" onClick={m.cancel}>Cancel</button>
    {!f.invoice&&!f.quick&&!settings&&!!f.revision&&!confirm&&<button className="biz-danger" type="button" onClick={()=>m.save('delete')}>Delete</button>}
   </div>
   {confirm&&<div className="biz-line"><strong>Delete this record permanently?</strong>
    <button type="button" className="biz-danger" onClick={()=>m.save('delete')}>Yes, delete</button>
    <button type="button" onClick={m.keep}>Keep</button></div>}
  </fieldset>
 </form>
}

export function Business({owner}:{owner:string}){
 const [m]=useState(()=>businessModel(createClient(),owner,()=>crypto.randomUUID()))
 const s=useSyncExternalStore(m.subscribe,m.snapshot,m.snapshot)
 const {data:d,tab,form}=s
 useEffect(()=>{
  const reload=()=>{void m.load()}
  reload()
  window.addEventListener('focus',reload)
  const timer=setInterval(m.tick,60000)
  return ()=>{clearInterval(timer);window.removeEventListener('focus',reload)}
 },[m])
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
  const privateJob=v.kind==='private'
  return <article className={'card visit'+(heading?' featured':'')} key={v.kind+v.id}>
   <div className="biz-line"><strong>{v.start_time?.slice(0,5)||'Flexible'}</strong><span>{heading||home?.secondaryLabel(v)}</span></div>
   <h2>{v.title}</h2>
   {visitSummary(v)&&<p>{visitSummary(v)}</p>}
   {privateJob?<>
    {v.started_at&&<strong className="biz-started">Work in progress · {startedLabel(v.started_at)}</strong>}
    {!!links.length&&<div className="biz-line">{links.map(link=><a className="biz-contact" key={link.label} href={link.url} target={link.label==='Directions'?'_blank':undefined} rel="noreferrer">{link.label}</a>)}</div>}
    {v.notes&&<details><summary>Private notes</summary><p>{v.notes}</p></details>}
    <div className="biz-line">
     {!v.started_at&&<button disabled={s.busy} className="biz-main" onClick={()=>m.start(v.id)}>Start work</button>}
     <button className={v.started_at?'biz-main':''} onClick={()=>m.quick(v.id,'Finish visit')}>Finish work</button>
     <button onClick={()=>m.quick(v.id,'Field notes')}>Photos, notes &amp; hours</button>
     {!v.started_at&&<><button onClick={()=>m.quick(v.id,'Reschedule')}>Reschedule</button>
     <button onClick={()=>m.quick(v.id,'Rain delay')}>Rain delay</button></>}
     <button onClick={()=>m.edit('work',v.id)}>Edit</button>
    </div>
   </>:<Link className="card-link" href={(v.kind==='job'?'/jobs/':'/bookings/')+v.id}>Open {v.kind} →</Link>}
  </article>
 }
 const register=operationList(agenda?.dueItems||[],s.panel)
 const report=agenda?.report,plan=agenda?.plan
 function checks(items:ReturnType<typeof operationList>['list']){
  return items.map(e=><button key={e.kind+e.id} className="biz-row" onClick={()=>m.edit(e.kind,e.id)}>
   <div><strong>{e.name}</strong><small className={e.soon?'biz-late':''}>{e.detail}</small></div><ChevronRight size={18}/>
  </button>)
 }
 const query=s.search.trim().toLowerCase()
 const contacts=d?.customers.filter(c=>[c.name,c.phone,c.email,c.location].join(' ').toLowerCase().includes(query))||[]
 const members=d?.connections.filter(c=>c.name.toLowerCase().includes(query))||[]
 return <section className="page biz">
  <header className="biz-bar">
   <Link href="/">‹ My Work</Link>
   <strong>My Business</strong>
   {!form&&<><span>{d?.settings?.name}</span>
    <button disabled={s.busy} aria-label="Refresh diary" onClick={()=>m.load()}><RefreshCw size={16}/></button></>}
  </header>
  {s.error&&<p role="alert" className="home-load-error">{s.error}</p>}
  {s.notice&&<p role="status">{s.notice}</p>}
  {form?<Editor key={form.id+(form.invoice?'invoice':'')} m={m}/>:!d||!agenda?(!s.error&&<p role="status">Loading schedule…</p>):<>
   <nav className="biz-line biz-tabs" aria-label="My Business">{mainNav.map(t=><button key={t.target} aria-pressed={active===t.target} onClick={()=>{if(t.target==='Billing'){setFilter('All')}m.tab(t.target)}}>{t.label}</button>)}</nav>
   {!!secondary.length&&<div className="biz-line">{secondary.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>m.tab(t)}>{t}{t==='Follow-ups'&&agenda.due?' ('+agenda.due+')':''}</button>)}</div>}
   {home?<div className="biz-line biz-day-head"><div><h1>Today</h1><p className="muted">{dayLabel(s.today)} · {home.count}</p></div>
    <button className="biz-main" onClick={()=>m.edit('work')}><Plus size={17}/> Add work</button></div>:
    tab==='Operations'?<div className="biz-line"><h1>More</h1><button onClick={()=>m.edit('settings')}>{d.settings?'Edit business':'Set up my business'}</button></div>:
    <div className="biz-line">
     <button className="biz-main" onClick={()=>m.edit('work','','',tab==='Week'||tab==='Month'?s.anchor:s.today)}><Plus size={17}/> Add work</button>
     <button onClick={()=>m.edit('customer')}><UserPlus size={17}/> Add customer</button>
     <button onClick={()=>m.followUp()}>+ Follow-up</button>
    </div>}
   {home?<div className="biz-board">
    <div>
     {home.lead?visit(home.lead,home.label):<section className="card"><h2>No visits scheduled today</h2>
      {home.next?<><p>Coming up</p>{rows([home.next],true)}</>:<p>Use Add work to plan a visit.</p>}</section>}
     {home.rest.map(v=>visit(v,''))}
     {!!agenda.unscheduled.length&&<details className="card"><summary>To arrange · {agenda.unscheduled.length}</summary>{rows(agenda.unscheduled)}</details>}
    </div>
    <aside>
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
    {s.panel==='Reports'||s.panel==='By area'?<>
     <div className="biz-line"><button onClick={()=>m.period(-1)}>‹ Previous</button>
      <strong>{s.panel==='Reports'?report?.label:plan?.label}</strong><button onClick={()=>m.period(1)}>Next ›</button>
      <button onClick={()=>m.operations(s.panel)}>{s.panel==='Reports'?'This month':'This week'}</button>
     </div>
     {s.panel==='Reports'&&report?<section className="card">
      <h2>Monthly report</h2><p>{report.note}</p>
      <div className="biz-totals">{report.totals.map(t=><div key={t.label}>{t.label}<strong>{t.value}</strong></div>)}</div>
      {report.warning&&<p>Excluded across your diary · {report.warning}</p>}
      {report.completed.length>0&&<><h2>Completed work</h2>{rows(report.completed,true)}</>}
      {report.invoices.length>0&&<><h2>Invoices</h2>{rows(report.invoices)}</>}
     </section>:<>
      <p>{areaHint}</p>
      {!plan?.groups.length&&<p>No visits or work to arrange.</p>}
      {plan?.groups.map(g=><section key={g.name} className="card"><h2>{g.name} · {g.items.length}</h2>
       {g.items.map(v=><div key={v.kind+v.id} className="biz-line">{rows([v],true)}
        {!v.day&&v.kind==='private'&&g.suggested&&<button onClick={()=>m.proposeDay(v.id,g.suggested!)}>Plan for {dayLabel(g.suggested)}</button>}
       </div>)}</section>)}
     </>}
    </>:<section className="card">
     <div className="biz-line"><button className="biz-main" onClick={()=>m.edit(register.form)}>{register.label}</button>
      <button onClick={()=>m.edit('settings')}>Renewal reminders · {d.settings?.renewal_enabled?'On':'Off'}</button></div>
     <p>{register.hint}</p>
     {register.list.map(e=><div className="biz-line" key={e.id}>
      {checks([e])}
      {e.kind==='equipment'&&<>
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
    <h2>Private billing</h2><p className="muted">All private work · NZD. Outstanding includes overdue invoices.</p>
    <div className="biz-totals">{agenda.billing.totals.map(t=><div key={t.label}>{t.label}<strong>{t.value}</strong></div>)}</div>
    <input type="search" placeholder="Search work, customer or invoice" aria-label="Search billing" value={s.search} onChange={e=>m.search(e.target.value)}/>
    <div className="biz-line">{billingFilters.map(t=><button key={t} aria-pressed={filter===t} onClick={()=>setFilter(t)}>{t}</button>)}</div>
    {agenda.billing.filter(filter,s.search).map(({visit,detail,overdue})=>
     <button className="biz-row" key={visit.id} onClick={()=>m.edit('work',visit.id)}>
      <div><strong>{[visit.title,visit.customer].filter(Boolean).join(' · ')}</strong>
       <small className={overdue?'biz-late':''}>{detail}</small></div><ChevronRight size={18}/>
     </button>)}
    {!agenda.billing.filter(filter,s.search).length&&<p>{agenda.billing.records.length?'No matching records.':'Add work or open a job in your private diary to record a quote, agreed price or invoice.'}</p>}
   </section>:tab==='Follow-ups'?<section className="card"><h2>Open follow-ups</h2>
    <p className="muted">These reminders are private. Open one to reschedule it or mark it complete.</p>
    {rows(agenda.callbacks,true)}{!agenda.callbacks.length&&<p>No follow-ups planned.</p>}
   </section>:tab==='My Customers'?<>
    <input type="search" aria-label="Search customers" placeholder="Search customers" value={s.search} onChange={e=>m.search(e.target.value)}/>
    <section className="card"><h2>Private customers</h2>
     {!contacts.length&&<p>{query?'No matching customers.':'Add a customer from outside Rural Connections. They don’t need an account.'}</p>}
     {contacts.map(c=><div className="biz-line" key={c.id}><button className="biz-row" onClick={()=>m.edit('customer',c.id)}><div><strong>{c.name}</strong><small>{[c.location,c.phone,c.email].filter(Boolean).join(' · ')}</small></div><ChevronRight size={18}/></button>
      <button onClick={()=>m.edit('work','',c.id)}>+ Add work</button>
      <button onClick={()=>m.followUp(c.id)}>+ Follow-up</button>
      {agenda.history.has(c.id)&&<button aria-expanded={expanded===c.id} onClick={()=>expand(expanded===c.id?'':c.id)}>{expanded===c.id?'Hide':'View'} diary ({agenda.history.get(c.id)?.length})</button>}
      {expanded===c.id&&<div className="biz-history">{rows(agenda.history.get(c.id)||[],true)}</div>}</div>)}
    </section>
    <section className="card"><h2>Rural Connections customers</h2>
     {members.map(c=><div key={c.id} className="biz-line"><Link href={'/connections/'+c.id+'?view=customers'} className="biz-row"><strong>{c.name}</strong>Work history ›</Link>
      <button onClick={()=>m.edit('work','','',s.today,c.id)}>+ Add work</button>
      <button onClick={()=>m.followUp('',c.id)}>+ Follow-up</button>
      {agenda.history.has('member-'+c.id)&&<button aria-expanded={expanded==='member-'+c.id} onClick={()=>expand(expanded==='member-'+c.id?'':'member-'+c.id)}>{expanded==='member-'+c.id?'Hide':'View'} diary</button>}
      {expanded==='member-'+c.id&&<div className="biz-history">{rows(agenda.history.get('member-'+c.id)||[],true)}</div>}</div>)}
     {!members.length&&<p>{query?'No matching customers.':'Customers appear here after you complete work together.'}</p>}
     <Link className="card-link" href="/connections?view=customers">View all customer connections →</Link>
    </section>
   </>:tab==='Completed'?<section className="card"><h2>Completed private work</h2>
    {agenda.completed.map(v=>v.kind==='private'&&<div key={v.id} className="biz-line">{rows([v],true)}
     <button onClick={()=>m.followUp(v.customer_id||'',v.connection_id||'','Follow up · '+v.title)}>+ Follow-up</button></div>)}{!agenda.completed.length&&<p>No completed private work yet.</p>}
    <Link className="card-link" href="/activity?view=history&filter=completed">Rural Connections history →</Link></section>:<>
    {tab==='Week'&&<div className="biz-line"><button onClick={()=>m.tab('Week',addDays(s.anchor,-7))}>‹ Previous</button>
     <button onClick={()=>m.tab('Week')}>This week</button><button onClick={()=>m.tab('Week',addDays(s.anchor,7))}>Next ›</button></div>}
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
