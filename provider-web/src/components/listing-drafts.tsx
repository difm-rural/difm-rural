'use client'
import {useEffect,useState} from 'react'
import {WorkDraftCard} from './work-draft-card'
import styles from './work-draft-card.module.css'
import {listingPreview} from '@shared/workDraftCard'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {listingSummaries,discardListing,listingError,type ListingSummary} from '@shared/listingDraft'

export function ListingDrafts({owner,compact=false}:{owner:string;compact?:boolean}){
 const [result,setRows]=useState<{owner:string;rows:ListingSummary[]}|null>(null)
 const rows=result?.owner===owner?result.rows:[]
 const [error,setError]=useState('')
 const [reload,setReload]=useState(0)
 useEffect(()=>{
  let active=true
  function load(){
   void listingSummaries(createClient(),owner,compact).then(list=>{
    if(active){setRows({owner,rows:list});setError('')}
   },()=>{if(active)setError('Could not load private listing drafts.')})
  }
  load()
  window.addEventListener('focus',load)
  return ()=>{active=false;window.removeEventListener('focus',load)}
 },[owner,reload,compact])
 async function discard(row:ListingSummary){
  if(!window.confirm('Discard your private listing draft for “'+(row.title||'Untitled offering')+'” on all devices?'))return
  try{await discardListing(createClient(),owner,row,crypto.randomUUID());setReload(n=>n+1)}
  catch(e){setError(listingError(e))}
 }
 if(compact)return rows.length?<Link className="home-network-row" href="/listings#listing-drafts">View {rows.length} private listing draft{rows.length===1?'':'s'} →</Link>:null
 if(!rows.length&&!error)return null
 return <section id="listing-drafts"><h2>Private listing drafts</h2>
  {error&&<p role="alert">{error} <button onClick={()=>setReload(n=>n+1)}>Refresh</button></p>}
  <div className={styles.grid}>{rows.map(row=><WorkDraftCard key={row.id} card={listingPreview(row)}
    href={'/listings/new?draft='+row.id} onDiscard={()=>void discard(row)}/>)}</div>
 </section>
}
