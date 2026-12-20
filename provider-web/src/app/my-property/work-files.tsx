'use client'
import {useEffect,useState} from 'react'
import {fileKinds,fileLabels,workFiles,type WorkFileKind,type PhotoQueue} from '@shared/workFiles'
import {createClient} from '@/lib/supabase/client'

export function WorkFiles({owner,id,business=false,onBusy,queue,pending}:{pending?:number;queue?:PhotoQueue;owner:string;id:string;business?:boolean;onBusy?:(value:boolean)=>void}){
 const [files]=useState(()=>workFiles(createClient(),owner,id,()=>crypto.randomUUID(),business?'business-work':'property-work',queue))
 const [rows,setRows]=useState<{name:string;label:string}[]>([])
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 useEffect(()=>{
  let active=true
  files.list().then(data=>{if(active)setRows(data)}).catch(()=>{if(active)setError('Could not load files.')})
  return ()=>{active=false}
 },[files,pending])
 async function run(action:()=>Promise<void>){
  onBusy?.(true);setBusy(true);setError('')
  try{await action();setRows(await files.list())}
  catch(e){setError(e instanceof Error?e.message:'Could not update files.')}
  finally{onBusy?.(false);setBusy(false)}
 }
 async function upload(kind:WorkFileKind,file:File){
  if(file.size>10485760)throw Error('Choose a file up to 10 MB.')
  await files.add(kind,await file.arrayBuffer(),file.type)
 }
 return <fieldset disabled={busy} className="mt-stack">
  <legend>Private attachments</legend>
  <small>Photos up to 10 MB each. {business?'Photos save separately, even if you cancel. Pending photos upload when connected.':'Invoices and receipts can also be PDFs.'}</small>
  {rows.map(({name,label},i)=><div className="mt-line" key={name}>
   <button type="button" onClick={()=>{
    const tab=window.open('about:blank','_blank')
    if(!tab){setError('Allow pop-ups to view this attachment.');return}
    tab.opener=null
    files.open(name).then(url=>tab.location.replace(url)).catch(()=>{tab.close();setError('Could not open this file.')})
   }}>{label} · {i+1} ↗</button>
   <button type="button" aria-label={'Remove '+label+' '+(i+1)} onClick={()=>{if(window.confirm('Remove this attachment permanently?'))void run(()=>files.remove(name))}}>Remove</button>
  </div>)}
  <div className={business?"biz-photos":"mt-file-grid"}>{fileKinds.filter(kind=>!business||kind==='before'||kind==='after').map(kind=><label key={kind}>+ {fileLabels[kind]}
   <input type="file" accept={'image/jpeg,image/png,image/webp'+(['invoice','receipt'].includes(kind)?',application/pdf':'')} onChange={e=>{
    const file=e.target.files?.[0];e.target.value=''
    if(file)void run(()=>upload(kind,file))
   }}/>
  </label>)}</div>
  {busy&&<small role="status">Updating files…</small>}
  {error&&<p role="alert">{error} <button type="button" onClick={()=>run(async()=>{})}>Refresh files</button></p>}
 </fieldset>
}
