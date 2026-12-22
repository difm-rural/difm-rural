import {useState} from 'react'
import Link from '@/components/navigation-link'
import {dayLabel,type BusinessModel,type schedule,type Visit} from '@shared/business'
import {canMove,visitTime} from '@shared/businessSchedule'
import {addDays} from '@shared/requestedDate'

type Pick={id:string;revision:number;title:string;day:string|null}
export function WeekBoard({m,agenda}:{m:BusinessModel;agenda:ReturnType<typeof schedule>}){
 const s=m.snapshot()
 const [picked,pick]=useState<Pick>()
 const [dragging,drag]=useState<Pick>()
 const [over,highlight]=useState('')
 const [list,toggle]=useState(false)
 const {days,earlier,unscheduled,next}=agenda
 const active=dragging||picked
 const blocked=s.busy||!!s.sync?.conflict
 const eligible=(day:string)=>!blocked&&day>=s.today&&day!==active?.day
 function end(){highlight('');drag(undefined)}
 function card(v:Visit){
  const key=v.kind+v.id
  const movable=canMove(v)&&!blocked
  const selected=active?.id===v.id&&v.kind==='private'
  const content=<><small>{visitTime(v)}</small><strong>{v.title}</strong>
   {v.customer&&<span>{v.customer}</span>}
   {v.work_area&&<span>{v.work_area}</span>}
   {v.kind==='private'&&v.machine&&<span>{v.machine}</span>}
   {v.kind!=='private'?<small>{v.status==='cancellation_requested'?'Cancellation requested':'Marketplace'}</small>:
    v.started_at?<small>In progress</small>:v.source_job_id?<small>Linked job</small>:v.entry_type==='followup'?<small>Follow-up</small>:null}</>
  if(v.kind!=='private')return <Link key={key} className="week-ticket market" href={(v.kind==='job'?'/jobs/':'/bookings/')+v.id}>{content}</Link>
  const choice={id:v.id,revision:v.revision,title:v.title,day:v.day}
  return <article className={'week-ticket'+(selected?' selected':'')} key={key} draggable={movable}
   onDragStart={e=>{
    if(!movable){e.preventDefault();return}
    e.dataTransfer.setData('application/x-rc-visit','move')
    e.dataTransfer.effectAllowed='move'
    pick(undefined);drag(choice)
   }} onDragEnd={end}>
   <button className="week-open" onClick={()=>m.edit('work',v.id)}>{content}</button>
   {movable&&<button className="week-move" aria-label={(selected?'Cancel move of ':'Move ')+v.title}
    aria-pressed={selected} onClick={()=>pick(selected?undefined:choice)}>{selected?'Cancel':'Move'}</button>}
  </article>
 }
 const count=days.flatMap(d=>d.items).filter(v=>v.kind!=='private'||v.entry_type!=='followup').length
 return <section className="week-plan" aria-label="Weekly planner">
  <div className="biz-line">
   <h2>{dayLabel(days[0].day)} – {dayLabel(days[6].day)} · {count} {count===1?'visit':'visits'}</h2>
   <button onClick={()=>m.tab('Week',addDays(s.anchor,-7))}>‹ Previous</button>
   <button onClick={()=>m.tab('Week')}>This week</button>
   <button onClick={()=>m.tab('Week',addDays(s.anchor,7))}>Next ›</button>
   <button onClick={()=>toggle(!list)}>{list?'Board view':'List view'}</button>
  </div>
  {picked?<div className="biz-line week-prompt" role="status"><strong>Move {picked.title}</strong>
   Choose a day to review the change. You can switch weeks.
   <button onClick={()=>pick(undefined)}>Cancel move</button></div>:
   <p className="muted">Drag private work to another day or choose Move. Review before saving. New Zealand time.</p>}
  <div className={'week-days'+(list?' list':'')}>
   {days.map(({day,items,checks})=><section key={day} aria-label={dayLabel(day)}
    className={'week-column'+(day===s.today?' today':'')+(over===day?' drop':'')}
    onDragOver={e=>{if(dragging&&eligible(day)){e.preventDefault();e.dataTransfer.dropEffect='move';highlight(day)}}}
    onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))highlight('')}}
    onDrop={e=>{e.preventDefault();if(dragging&&eligible(day))m.proposeMove(dragging.id,dragging.revision,day);end()}}>
    <strong>{dayLabel(day)}</strong>
    {picked?<button disabled={!eligible(day)} aria-label={'Move to '+dayLabel(day)} onClick={()=>m.proposeMove(picked.id,picked.revision,day)}>Move here</button>:
     <button aria-label={'Add work for '+dayLabel(day)} onClick={()=>m.edit('work','','',day)}>+ Add</button>}
    {checks.map(e=><button className="week-check" key={e.kind+e.id} onClick={()=>m.edit(e.kind,e.id)}>{e.kind==='equipment'?'Service':'Renew'} · {e.name}</button>)}
    {items.map(card)}
    {!items.length&&!checks.length&&<small>Free</small>}
   </section>)}
  </div>
  <section className="card"><h2>To arrange · {unscheduled.length}</h2>
   {unscheduled.length?<div className="week-wait">{unscheduled.map(card)}</div>:<p>No work waiting for a date.</p>}
  </section>
  {!!earlier.length&&<details className="card"><summary>Earlier work still open · {earlier.length}</summary>
   <div className="week-wait">{earlier.map(v=><div key={v.kind+v.id}>{v.day&&dayLabel(v.day)}{card(v)}</div>)}</div></details>}
  {next?.day&&<section className="card"><h2>Coming up · {dayLabel(next.day)}</h2>{card(next)}</section>}
 </section>
}
