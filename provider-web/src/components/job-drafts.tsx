'use client'
import {useState,useEffect} from 'react'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {ListingCard} from '@/app/listings/listing-card'
import {formatMoney} from '@shared/formatting'
import {draftCardColumns,draftPreview,draftColumns,draftError,type DraftCardRow as Row} from '@shared/privateJobDraft'

export function JobDrafts({userId,compact=false}:{userId:string;compact?:boolean}){
 const [records,setRows]=useState<Row[]>([])
 const [error,setError]=useState('')
 const [reload,setReload]=useState(0)
 useEffect(()=>{
  let active=true
  async function load(){
   const columns=compact?draftColumns:draftCardColumns
   const {data,error}=await createClient().from('private_job_drafts').select(columns).eq('owner_id',userId).order('updated_at',{ascending:false}).overrideTypes<Row[],{merge:false}>()
   if(!active)return
   if(error){setError('Could not load private drafts.');return}
   setRows(data);setError('')
  }
  void load()
  function refresh(){void load()}
  window.addEventListener('focus',refresh)
  return ()=>{active=false;window.removeEventListener('focus',refresh)}
 },[userId,reload,compact])
 const rows=records.filter(row=>row.owner_id===userId)
 async function discard(row:Row){
  if(!window.confirm('Discard “'+(row.title||'Untitled job')+'” and its photos on all devices?'))return
  const {error}=await createClient().rpc('write_job_draft',{p_owner:userId,p_id:row.id,p_revision:row.revision,p_write:crypto.randomUUID(),p_action:'discard'})
  if(error)setError(draftError(error))
  else setReload(n=>n+1)
 }
 if(compact)return rows.length?<Link className="card card-link" href={rows.length===1?'/jobs/new?draft='+rows[0].id:'/jobs'}>{rows.length===1?'Resume private draft · '+(rows[0].title||'Untitled job'):'View '+rows.length+' private job drafts'} →</Link>:null
 if(!rows.length&&!error)return null
 return <section aria-label="Your drafts"><h2>Your drafts</h2>
 {error&&<p role="alert">{error} <button onClick={()=>setReload(n=>n+1)}>Refresh</button></p>}
 <div className="work-grid">{rows.map(row=>{
  const job=draftPreview(row)
  const priceLabel=job.price_type==='fixed'?(job.price===null?'Budget to set':formatMoney(job.price)):job.price_type==='unpaid'?'Free':'Open to offers'
  return <div className="job-card" key={row.id}>
    <ListingCard prefetch={false} href={'/jobs/new?draft='+row.id} ariaLabel={'Edit draft, '+job.title}
      data={{title:job.title,description:job.description,category:job.category,kindLabel:job.category,
        photoUrl:job.cover,priceLabel,side:'job',badge:{label:'Draft',tone:'paused'}}}
      footer={<div className="work-card-location">
        {job.location_area&&<p>{job.location_area}</p>}
        <span>Only you can see this draft.</span>
      </div>}/>
    <button className="lform-cancel" aria-label={'Discard draft '+job.title} onClick={()=>discard(row)}>Discard draft</button>
  </div>
 })}</div></section>
}
