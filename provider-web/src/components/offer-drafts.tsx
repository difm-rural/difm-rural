'use client'
import {useEffect,useState} from 'react'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {offerSummaries,discardOffer,offerDraftError,type OfferSummary} from '@shared/offerDraft'

export function OfferDrafts({owner,compact=false}:{owner:string;compact?:boolean}){
 const [rows,setRows]=useState<OfferSummary[]>([])
 const [error,setError]=useState('')
 const [reload,setReload]=useState(0)
 useEffect(()=>{
  let active=true
  function load(){
   void offerSummaries(createClient(),owner).then(list=>{
    if(active){setRows(list);setError('')}
   },()=>{if(active)setError('Could not load private offer drafts.')})
  }
  load()
  window.addEventListener('focus',load)
  return ()=>{active=false;window.removeEventListener('focus',load)}
 },[owner,reload])
 async function discard(row:OfferSummary){
  if(!window.confirm('Discard your private offer draft for “'+row.title+'” on all devices?'))return
  try{await discardOffer(createClient(),owner,row,crypto.randomUUID());setReload(n=>n+1)}
  catch(e){setError(offerDraftError(e))}
 }
 if(compact)return rows.length?<Link className="home-network-row" href="/jobs#offer-drafts">View {rows.length} private offer draft{rows.length===1?'':'s'} →</Link>:null
 if(!rows.length&&!error)return null
 return <section id="offer-drafts" className="card"><h2>Private offer drafts</h2>
  <p>Only you can see these. Nothing has been sent.</p>
  {error&&<p role="alert">{error} <button onClick={()=>setReload(n=>n+1)}>Refresh</button></p>}
  {rows.map(row=><div key={row.job_id} className="lform-actions">
   {row.open?<Link prefetch={false} className="card-link" href={'/jobs/'+row.job_id+'#offer'}>Resume · {row.title}</Link>:<span>{row.title} · No longer accepting offers</span>}
   <small>{new Date(row.updated_at).toLocaleString('en-NZ')}</small>
   <button type="button" className="lform-cancel" onClick={()=>discard(row)}>Discard</button>
  </div>)}
 </section>
}
