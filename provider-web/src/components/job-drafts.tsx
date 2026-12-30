'use client'
import {useState,useEffect} from 'react'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {draftColumns,draftError} from '@shared/privateJobDraft'

type Row={id:string;title:string|null;step:number;revision:number;updated_at:string}
export function JobDrafts({userId,compact=false}:{userId:string;compact?:boolean}){
 const [rows,setRows]=useState<Row[]>([])
 const [error,setError]=useState('')
 const [reload,setReload]=useState(0)
 useEffect(()=>{
  let active=true
  async function load(){
   const {data,error}=await createClient().from('private_job_drafts').select(draftColumns).eq('owner_id',userId).order('updated_at',{ascending:false})
   if(!active)return
   if(error){setError('Could not load private drafts.');return}
   setRows(data);setError('')
  }
  void load()
  function refresh(){void load()}
  window.addEventListener('focus',refresh)
  return ()=>{active=false;window.removeEventListener('focus',refresh)}
 },[userId,reload])
 async function discard(row:Row){
  if(!window.confirm('Discard “'+(row.title||'Untitled job')+'” and its photos on all devices?'))return
  const {error}=await createClient().rpc('write_job_draft',{p_owner:userId,p_id:row.id,p_revision:row.revision,p_write:crypto.randomUUID(),p_action:'discard'})
  if(error)setError(draftError(error))
  else setReload(n=>n+1)
 }
 if(compact)return rows.length?<Link className="card card-link" href={rows.length===1?'/jobs/new?draft='+rows[0].id:'/jobs'}>{rows.length===1?'Resume private draft · '+(rows[0].title||'Untitled job'):'View '+rows.length+' private job drafts'} →</Link>:null
 if(!rows.length&&!error)return null
 return <section className="card"><h2>Private drafts</h2><p>Only you can see these jobs until you post them.</p>
 {error&&<p role="alert">{error} <button onClick={()=>setReload(n=>n+1)}>Refresh</button></p>}
 {rows.map(row=><div className="lform-actions" key={row.id}>
  <Link prefetch={false} className="card-link" href={'/jobs/new?draft='+row.id}>Resume · {row.title||'Untitled job'} · Step {row.step+1} of 5 · {new Date(row.updated_at).toLocaleString('en-NZ')}</Link>
  <button className="lform-cancel" onClick={()=>discard(row)}>Discard</button>
 </div>)}</section>
}
