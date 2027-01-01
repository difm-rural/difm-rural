'use client'
import {useEffect,useState} from 'react'
import {WorkDraftCard} from './work-draft-card'
import styles from './work-draft-card.module.css'
import {offerPreview} from '@shared/workDraftCard'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {offerSummaries,discardOffer,offerDraftError,type OfferSummary} from '@shared/offerDraft'

export function OfferDrafts({owner,compact=false}:{owner:string;compact?:boolean}){
 const [result,setRows]=useState<{owner:string;rows:OfferSummary[]}|null>(null)
 const rows=result?.owner===owner?result.rows:[]
 const [error,setError]=useState('')
 const [reload,setReload]=useState(0)
 useEffect(()=>{
  let active=true
  function load(){
   void offerSummaries(createClient(),owner).then(list=>{
    if(active){setRows({owner,rows:list});setError('')}
   },()=>{if(active)setError('Could not load private offer drafts.')})
  }
  load()
  window.addEventListener('focus',load)
  return ()=>{active=false;window.removeEventListener('focus',load)}
 },[owner,reload,compact])
 async function discard(row:OfferSummary){
  if(!window.confirm('Discard your private offer draft for “'+row.title+'” on all devices?'))return
  try{await discardOffer(createClient(),owner,row,crypto.randomUUID());setReload(n=>n+1)}
  catch(e){setError(offerDraftError(e))}
 }
 if(compact)return rows.length?<Link className="home-network-row" href="/jobs#offer-drafts">View {rows.length} private offer draft{rows.length===1?'':'s'} →</Link>:null
 if(!rows.length&&!error)return null
 return <section id="offer-drafts"><h2>Private offer drafts</h2>
  {error&&<p role="alert">{error} <button onClick={()=>setReload(n=>n+1)}>Refresh</button></p>}
  <div className={styles.grid}>{rows.map(row=><WorkDraftCard key={row.job_id} card={offerPreview(row)}
    href={'/jobs/'+row.job_id+'#offer'} onDiscard={()=>void discard(row)}/>)}</div>
 </section>
}
