import {useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {ChevronRight,Inbox,Store,X} from 'lucide-react'
import {prepareJobPhoto,jobPhotoRequest} from '../../lib/job-primary-photo'
import {createClient} from '@/lib/supabase/client'
import {inboxModel,type Button,type InboxModel} from '@shared/propertyInbox'
import {displayDate,type ActivityPreview,type Model} from '@shared/maintenance'

function DocumentPhoto({model}:{model:InboxModel}){
 const [file,setFile]=useState<File>()
 return <>
  <label>Choose invoice or receipt photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0])}/></label>
  {file&&<button className="mt-primary" onClick={()=>model.scanPhoto(async()=>
   jobPhotoRequest<Record<string,string>>('property-document-draft',await prepareJobPhoto(file)))}>Analyse photo with OpenAI</button>}
 </>
}

export function InboxDialog({model}:{model:InboxModel}){
 const ref=useRef<HTMLDialogElement>(null)
 const state=useSyncExternalStore(model.subscribe,model.snapshot,model.snapshot)
 const {cards,nav,title,heading,count}=model.view()
 const connectionHeading=useRef<HTMLHeadingElement>(null)
 const focused=useRef(false)
 useEffect(()=>{
   if(!state.busy&&connectionHeading.current&&!focused.current){
     focused.current=true
     connectionHeading.current.focus()
   }
 },[state.busy])
 const SymbolIcon=heading==='My Suppliers'?Store:Inbox
 const [copied,setCopied]=useState('')
 useEffect(()=>{const el=ref.current;el?.showModal();void model.load();return ()=>el?.close()},[model])
 useEffect(()=>{ref.current?.scrollTo(0,0)},[state.page])
 const actions=(buttons:Button[],context?:string)=><div className="mt-line">{buttons.map((a,i)=>
  <button key={i} aria-label={context?a.label+' · '+context:undefined} aria-pressed={a.selected} className={a.primary?'mt-primary':''} onClick={a.press}>{a.selected?'✓ ':''}{a.label}</button>)}</div>
 return <dialog ref={ref} className="pi" aria-label={heading} onCancel={e=>{e.preventDefault();if(!state.busy)model.close()}}>
  <header className="mt-line mt-pad"><SymbolIcon size={26}/><div className="mt-grow"><small>{title}</small><h2>{heading}{count!=null?' ('+count+')':''}</h2></div>
   <button disabled={state.busy} aria-label="Close" onClick={model.close}><X size={18}/></button></header>
  <fieldset disabled={state.busy} className="mt-stack mt-pad">
   {!!nav.length&&actions(nav)}
   {state.busy&&<p role="status">Updating…</p>}
   {state.notice&&<p role="status">{state.notice}</p>}
   {cards.map((c,i)=>c.openSupplier?<button className="supplier-row" key={state.page+i} onClick={c.openSupplier}>
    <span className="mt-icon"><Store size={20}/></span>
    <span className="mt-grow"><strong>{c.title}</strong>{c.tag&&<small>{c.tag}</small>}{c.text&&<small>{c.text}</small>}</span>
    <ChevronRight size={18}/>
   </button>:<section className="mt-card mt-stack mt-pad" key={state.page+i}>
    {c.tag&&<small>{c.tag}</small>}
    {c.title&&<h3 tabIndex={c.focused?-1:undefined} ref={c.focused?connectionHeading:undefined}>{c.title}</h3>}
    {c.text&&<p style={{whiteSpace:'pre-line'}}>{c.text}</p>}
    {c.note&&<strong className="mt-note">{c.note}</strong>}
    {c.address&&<><code>{c.address}</code><div className="mt-line"><button onClick={()=>navigator.clipboard.writeText(c.address!).then(()=>setCopied(c.address!)).catch(()=>setCopied('failed'))}>{copied===c.address?'Copied':copied==='failed'?'Select address to copy':'Copy address'}</button>
     <a download="My Property.vcf" href={'data:text/vcard;charset=utf-8,'+encodeURIComponent('BEGIN:VCARD\r\nVERSION:3.0\r\nFN:My Property\r\nEMAIL:'+c.address+'\r\nEND:VCARD\r\n')}>Save contact</a></div></>}
    {c.photo&&<DocumentPhoto model={model}/>}
    {c.fields?.map(f=><label key={f.label}>{f.label}{f.choices?<select value={f.value} onChange={e=>f.set(e.target.value)}>{f.choices.map(v=><option value={v} key={v}>{v||'None'}</option>)}</select>:
     f.multiline?<textarea rows={7} maxLength={40000} value={f.value} onChange={e=>f.set(e.target.value)}/>:
     <input type={f.date?'date':'text'} value={f.value} onChange={e=>f.set(e.target.value)}/>}</label>)}
    {!!c.links?.length&&<div className="mt-line">{c.links.map(link=><a key={link.label} href={link.href}>{link.label}</a>)}</div>}
    {!!c.actions?.length&&actions(c.actions,c.title)}
   </section>)}
   {state.error&&<p className="mt-note" role="alert">{state.error}</p>}
  </fieldset>
 </dialog>
}
type InboxProps={m:Model;quick?:boolean;activity?:ActivityPreview;suppliers?:boolean;addSupplier?:boolean}
function OpenInbox({m,suppliers,quick,addSupplier,activity,permissions,dismiss}:InboxProps&{permissions:boolean|string;dismiss:()=>void}){
 const c=m.snapshot().context!
 const close=()=>{dismiss();void m.load()}
 const [model]=useState(()=>inboxModel(createClient(),{permissions,openSuppliers:suppliers,quick,addSupplier,activityId:activity?.id,contacts:c.contacts,assets:c.saved||[],title:c.title,owner:m.owner,history:m.snapshot().rows,domain:process.env.NEXT_PUBLIC_PROPERTY_MAIL_DOMAIN||'',newId:()=>crypto.randomUUID(),close,
  plan:async seed=>{dismiss();await m.load();m.start(seed)},
  work:async id=>{dismiss();await m.load();const entry=m.snapshot().rows.find(t=>t.id===id);if(entry)m.show(entry)}}))
 return <InboxDialog model={model}/>
}
export function InboxButton(props:InboxProps){
 const {m,activity,suppliers,addSupplier,quick}=props
 const c=m.snapshot().context!
 const [target]=useState(()=>{
  if(typeof window==='undefined')return true
  const ids=new URLSearchParams(window.location.search).getAll('connection')
  return !ids.length?true:ids.length===1&&ids[0]?ids[0]:'invalid'
 })
 const [mode,setMode]=useState(()=>{
  if(activity||suppliers||quick||typeof window==='undefined')return ''
  const query=new URLSearchParams(window.location.search)
  return query.get('permissions')==='1'?'permissions':query.get('inbox')==='1'?'inbox':''
 })
 useEffect(()=>{
  if(mode!=='permissions'&&mode!=='inbox')return
  const url=new URL(window.location.href)
  if(url.searchParams.has(mode)){url.searchParams.delete(mode);url.searchParams.delete('connection');window.history.replaceState(window.history.state,'',url)}
 },[mode])
 const open=()=>setMode('open')
 return <><button onClick={open} className={activity?'mt-row':undefined}>{quick?'Quick entry':activity?<><span className="mt-grow">{activity.title}<small>{activity.kind} · {displayDate(activity.day)}</small></span><ChevronRight size={16}/></>:suppliers?<><Store size={17}/>{addSupplier?'Add supplier':'My Suppliers'}</>:<><Inbox size={17}/>Property Inbox {c.inboxCount!=null?'('+c.inboxCount+')':''}</>}</button>
 {mode&&<OpenInbox {...props} permissions={mode==='permissions'&&target} dismiss={()=>setMode('')}/>}</>
}
