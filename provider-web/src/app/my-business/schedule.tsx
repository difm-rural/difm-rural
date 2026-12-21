import Script from 'next/script'
import Link from 'next/link'
import {useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {dayLabel,visitLabel,type BusinessModel,type Visit} from '@shared/business'
import {mapPlanner,rainPlanner,visitTime,type MapRow} from '@shared/businessSchedule'
import {createPublicAreaCache,lookupPublicArea} from '@shared/publicJobArea'
import {mapsLink} from '@shared/businessCustomers'
import {addDays} from '@shared/requestedDate'

type Props={m:BusinessModel;all:Visit[];first:string}
function url(v:Visit){
 return v.kind==='booking'?'/bookings/'+v.id:'/jobs/'+(v.kind==='private'?v.source_job_id:v.id)
}
export function RainDelay({m,all,first}:Props){
 const [p]=useState(()=>rainPlanner(m,first))
 useSyncExternalStore(p.subscribe,p.snapshot,p.snapshot)
 const {plan,options,other,result,review,done,changed,preview,confirm,back,messages,write}=p.display(all)
 const [notice,say]=useState('')
 return <section className="card biz-editor">
  <h2>{done?'Visits moved':review?'Review rain delay':'Rain delay'}</h2>
  {!review?<fieldset disabled={m.snapshot().busy}>
   <label>Affected day<input type="date" value={plan.from} onChange={e=>p.date('from',e.target.value)}/></label>
   {options.map(v=><label className="biz-line" key={v.id}><input style={{width:20}} type="checkbox" checked={plan.selected.some(x=>x.id===v.id)} onChange={()=>p.choose(v)}/>
    {v.title} · {v.customer} · {visitTime(v)}</label>)}
   {!options.length&&<p>No unstarted private visits to move on this date.</p>}
   {other.length>0&&<><p>Agree changes to Rural Connections work directly with the customer.</p>
    {other.map(v=><Link className="card-link" key={v.kind+v.id} href={url(v)}>{v.title} →</Link>)}</>}
   {!!options.length&&<><label>Replacement day<input type="date" value={plan.to} min={addDays(plan.from,1)} onChange={e=>p.date('to',e.target.value)}/></label>
    {plan.selected.length>0&&result.error&&<p>{result.error}</p>}
    <button className="biz-main" disabled={!!result.error} onClick={preview}>Review changes ({plan.selected.length})</button></>}
  </fieldset>:<>
   <strong>{review.moving.length} {review.moving.length===1?'visit':'visits'} · {dayLabel(plan.from)} → {dayLabel(plan.to)}</strong>
   {!done&&<>
    <p>Already on {dayLabel(plan.to)} · {review.existing.map(v=>v.title+' ('+visitTime(v)+')').join(', ')||'No other visits'}</p>
    {review.conflicts.map((c,i)=><strong className="biz-late" key={i}>{c}</strong>)}
    <p>Check travel time and job duration. Exact start times stay the same.</p>
   </>}
   <h2>Customer drafts</h2><p>Nothing is sent automatically. Edit and copy each message before leaving this screen.</p>
   {messages.map((msg,i)=><div className="biz-preview" key={msg.id}><strong>{review.moving[i].title} · {msg.customer}</strong>
    <textarea aria-label={'Message for '+msg.customer} rows={4} value={msg.text} onChange={e=>write(msg.id,e.target.value)}/>
    <button disabled={!msg.text.trim()} onClick={async()=>{try{await navigator.clipboard.writeText(msg.text);say('Copied for '+msg.customer)}catch{say('Select the text to copy it.')}}}>Copy message</button></div>)}
   <p role="status">{notice}</p>
   {changed&&<p role="alert">The schedule changed. Review the dates again.</p>}
   {!done&&<button className="biz-main" disabled={!!changed||m.snapshot().busy} onClick={confirm}>Confirm move ({plan.selected.length})</button>}
   <button disabled={m.snapshot().busy} onClick={back}>{done?'Plan another delay':'Back to selection'}</button>
  </>}
 </section>
}

type Maps={
 Map:new(el:HTMLElement,options:object)=>{fitBounds:(bounds:object,padding:number)=>void}
 Marker:new(options:object)=>{addListener:(name:string,handler:()=>void)=>void;setMap:(map:null)=>void}
 SymbolPath:{CIRCLE:number}
}
function Plot({groups,pick}:{groups:MapRow[][];pick:(id:string)=>void}){
 const el=useRef<HTMLDivElement>(null)
 const [maps,ready]=useState<Maps>()
 const [failed,fail]=useState(false)
 const key=process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
 const handler=useRef(pick)
 useEffect(()=>{handler.current=pick},[pick])
 const locations=JSON.stringify(groups.map(g=>({key:g[0].key,point:g[0].point!,colour:g[0].colour,label:String(g[0].number)+(g.length>1?'+':'')})))
 useEffect(()=>{
  if(!el.current||!maps)return
  const pins=JSON.parse(locations) as {key:string;point:{latitude:number;longitude:number};colour:string;label:string}[]
  const map=new maps.Map(el.current,{mapTypeControl:false,streetViewControl:false})
  const lat=pins.map(p=>p.point.latitude),lng=pins.map(p=>p.point.longitude)
  map.fitBounds({north:Math.max(...lat)+.004,south:Math.min(...lat)-.004,east:Math.max(...lng)+.004,west:Math.min(...lng)-.004},32)
  const markers=pins.map(p=>{
   const marker=new maps.Marker({map,position:{lat:p.point.latitude,lng:p.point.longitude},
    icon:{path:maps.SymbolPath.CIRCLE,fillColor:p.colour,fillOpacity:1,strokeWeight:2,strokeColor:'#fff',scale:16},
    label:{text:p.label,color:'#fff',fontWeight:'700'}})
   marker.addListener('click',()=>handler.current(p.key))
   return marker
  })
  return ()=>markers.forEach(marker=>marker.setMap(null))
 },[maps,locations])
 if(!key||failed)return <p>Map unavailable. Use the visit list below.</p>
 return <><Script id="job-google-maps" src={'https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(key)}
  onReady={()=>ready((window as Window & {google?:{maps:Maps}}).google?.maps)} onError={()=>fail(true)}/>
  <div ref={el} aria-label="Visits this week" style={{height:360,borderRadius:12,overflow:'hidden'}}/></>
}
const lookup=createPublicAreaCache(name=>lookupPublicArea(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/maps-proxy',name))
export function ScheduleMap({m,first,all}:Props){
 const [p]=useState(()=>mapPlanner(m,first,lookup))
 useSyncExternalStore(p.subscribe,p.snapshot,p.snapshot)
 const data=m.snapshot().data
 useEffect(()=>{void p.refresh()},[p,data])
 const a=p.display(all)
 return <section className="card">
  <div className="biz-line"><button onClick={()=>m.tab('Map',addDays(first,-7))}>‹ Previous</button><h2>{dayLabel(first)} – {dayLabel(addDays(first,6))}</h2>
   <button onClick={()=>m.tab('Map',addDays(first,7))}>Next ›</button><button onClick={()=>m.tab('Map')}>This week</button></div>
  <div className="biz-line"><button aria-pressed={a.filter===undefined} onClick={()=>a.choose()}>All</button>
   {a.days.map(d=><button key={d.day} style={{borderBottom:'4px solid '+d.colour}} aria-pressed={a.filter===d.day} onClick={()=>a.choose(d.day)}>{d.day?dayLabel(d.day):'To arrange'}</button>)}</div>
  {a.groups.length?<Plot groups={a.groups} pick={a.pick}/>:<p>No mapped visits. Add a private map pin or town to a visit.</p>}
  {a.warning&&<p>{a.warning}</p>}
  {!!a.towns.length&&<div className="biz-line"><button disabled={a.loading} onClick={a.locate}>{a.loading?'Locating…':'Locate town centres'}</button>
   <small>Approximate town lookup · {a.towns.join(', ')}</small></div>}
  {!!a.nearby.length&&<><h2>Combine trips</h2>{a.nearby.map(({match,waiting,reason})=><div className="biz-line" key={waiting.key}>
   <span>{match.v.title} · {dayLabel(match.day)} · {reason}</span>
   <button onClick={()=>m.proposeDay(waiting.v.id,match.day)}>Review {waiting.v.title}</button></div>)}</>}
  <div className="biz-line"><h2>Visits · {a.shown.length}</h2>{a.selected&&<button onClick={()=>a.pick()}>Show all pins</button>}</div>
  {a.shown.map(r=><div key={r.key} className="biz-line"><strong style={{color:r.colour}}>#{r.number} · {r.day?dayLabel(r.day):'To arrange'}</strong>
   {r.approx?'Town centre':!r.point?'No pin':''}
   {r.v.kind==='private'?<button onClick={()=>m.edit('work',r.v.id)}>{r.v.title}</button>:<Link href={url(r.v)}>{r.v.title}</Link>}
   <small>{visitLabel(r.v)}</small>
   {r.destination&&<a href={mapsLink(r.destination)} target="_blank" rel="noreferrer">Directions ↗</a>}</div>)}
 </section>
}
