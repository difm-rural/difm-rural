'use client'
import {useEffect,useState,useSyncExternalStore} from 'react'
import {CalendarDays,ChevronRight,Plus,RefreshCw,UserPlus} from 'lucide-react'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {businessModel,dayLabel,fields,schedule,tabs,visitLabel,type BusinessModel,type Visit} from '@shared/business'
import {addDays} from '@shared/requestedDate'
import {formatDate} from '@shared/formatting'

function Editor({m}:{m:BusinessModel}){
 const {form:f,data,busy,confirm}=m.snapshot()
 if(!f||!data)return null
 const work=f.kind==='work',settings=f.kind==='settings'
 const title=settings?'Set up my business':(f.revision?'Edit ':'Add ')+(work?'work':'customer')
 return <form className="biz-editor card" onSubmit={event=>{event.preventDefault();void m.save()}}>
  <h2>{title}</h2>
  <p className="muted">{settings?'These details are private and won’t change your public profile.':work?'Only you can see this work. Leave the date blank to arrange it later.':'Private contact. No invitation or message will be sent.'}</p>
  <fieldset disabled={busy}>
   {fields[f.kind].map(field=>{
    const input={id:'biz-'+field.key,value:f.values[field.key],onChange:(e:{target:{value:string}})=>m.change(field.key,e.target.value)}
    return <div key={field.key}>
     <label htmlFor={input.id}>{field.label}</label>
     {field.type==='customer'?<div className="biz-line">
      <select {...input}><option value="">No customer</option>{data.customers.map(c=><option key={c.id} value={c.id}>{[c.name,c.location||c.phone].filter(Boolean).join(' · ')}</option>)}</select>
      <button type="button" onClick={()=>m.edit('customer')}>+ Add customer</button></div>
      :field.type==='notes'?<textarea {...input} rows={4} maxLength={field.size}/>
      :<input {...input} type={field.type||'text'} maxLength={field.size} required={field.label.endsWith('*')}/>}
    </div>
   })}
   <div className="biz-line">
    <button className="biz-main" type="submit">{busy?'Saving…':'Save'}</button>
    {work&&!!f.revision&&<button type="button" onClick={()=>m.save('toggle')}>{f.completed?'Reopen work':'Mark complete'}</button>}
    <button type="button" onClick={m.cancel}>Cancel</button>
    {!settings&&!!f.revision&&!confirm&&<button className="biz-danger" type="button" onClick={()=>m.save('delete')}>Delete</button>}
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
  return ()=>window.removeEventListener('focus',reload)
 },[m])
 const agenda=d&&schedule(d,s.today,tab,s.anchor)
 function rows(list:Visit[],dated=false){
  return list.map(v=>{
   const content=<><div><strong>{v.title}</strong><small>{dated&&v.day?formatDate(v.day)+' · ':''}{visitLabel(v)}</small></div><ChevronRight size={18}/></>
   return v.kind==='private'?<button className="biz-row" key={v.id} onClick={()=>m.edit('work',v.id)}>{content}</button>:
    <Link className="biz-row" key={v.kind+v.id} href={(v.kind==='job'?'/jobs/':'/bookings/')+v.id}>{content}</Link>
  })
 }
 const query=s.search.trim().toLowerCase()
 const contacts=d?.customers.filter(c=>[c.name,c.phone,c.email,c.location].join(' ').toLowerCase().includes(query))||[]
 const members=d?.connections.filter(c=>c.name.toLowerCase().includes(query))||[]
 return <section className="page biz">
  <div className="biz-line"><Link href="/" className="card-link">‹ My Work</Link>
   {!form&&<button disabled={s.busy} onClick={()=>m.load()}><RefreshCw size={15}/> Refresh</button>}</div>
  {!form&&<header className="biz-hero">
   <div><p className="eyebrow">My Business</p><h1>{d?.settings?.name||'My work schedule'}</h1>
   <p>{[d?.settings?.services,d?.settings?.area].filter(Boolean).join(' · ')||'Plan your Rural Connections and private work together.'}</p></div>
   {d&&<button onClick={()=>m.edit('settings')}>{d.settings?'Edit business':'Set up my business'}</button>}
  </header>}
  {s.error&&<p role="alert" className="home-load-error">{s.error}</p>}
  {s.notice&&<p role="status">{s.notice}</p>}
  {form?<Editor m={m}/>:!d||!agenda?(!s.error&&<p role="status">Loading schedule…</p>):<>
   <div className="biz-line">
    <button className="biz-main" onClick={()=>m.edit('work','','',tab==='Week'?s.anchor:s.today)}><Plus size={17}/> Add work</button>
    <button onClick={()=>m.edit('customer')}><UserPlus size={17}/> Add customer</button>
   </div>
   <nav className="biz-line biz-tabs" aria-label="My Business">{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>m.tab(t)}>{t}</button>)}</nav>
   {tab==='My Customers'?<>
    <input type="search" aria-label="Search customers" placeholder="Search customers" value={s.search} onChange={e=>m.search(e.target.value)}/>
    <section className="card"><h2>Private customers</h2>
     {!contacts.length&&<p>{query?'No matching customers.':'Add a customer from outside Rural Connections. They don’t need an account.'}</p>}
     {contacts.map(c=><div className="biz-line" key={c.id}><button className="biz-row" onClick={()=>m.edit('customer',c.id)}><div><strong>{c.name}</strong><small>{[c.location,c.phone,c.email].filter(Boolean).join(' · ')}</small></div><ChevronRight size={18}/></button>
      <button onClick={()=>m.edit('work','',c.id)}>+ Add work</button></div>)}
    </section>
    <section className="card"><h2>Rural Connections customers</h2>
     {members.map(c=><Link key={c.id} href={'/connections/'+c.id+'?view=customers'} className="biz-row"><strong>{c.name}</strong>Work history ›</Link>)}
     {!members.length&&<p>{query?'No matching customers.':'Customers appear here after you complete work together.'}</p>}
     <Link className="card-link" href="/connections?view=customers">View all customer connections →</Link>
    </section>
   </>:tab==='Completed'?<section className="card"><h2>Completed private work</h2>
    {rows(agenda.completed,true)}{!agenda.completed.length&&<p>No completed private work yet.</p>}
    <Link className="card-link" href="/activity?view=history&filter=completed">Rural Connections history →</Link></section>:<>
    {tab==='Week'&&<div className="biz-line"><button onClick={()=>m.tab('Week',addDays(s.anchor,-7))}>‹ Previous</button>
     <button onClick={()=>m.tab('Week')}>This week</button><button onClick={()=>m.tab('Week',addDays(s.anchor,7))}>Next ›</button></div>}
    <div className="biz-board"><div>{agenda.days.map(({day,items})=><section className={'card biz-day'+(day===s.today?' current':'')} key={day}>
     <div className="biz-line"><h2><CalendarDays size={18}/>{dayLabel(day)} {day.slice(0,4)}</h2>
     <button aria-label={'Add work for '+dayLabel(day)} onClick={()=>m.edit('work','','',day)}>+ Add</button></div>
     {rows(items)}{!items.length&&<p className="muted">Nothing scheduled</p>}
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
