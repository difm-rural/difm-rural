'use client'
import {useEffect,useState} from 'react'
import Link from '@/components/navigation-link'
import {createClient} from '@/lib/supabase/client'
import {LISTING_KINDS} from '@shared/listingPricing'
import {listingSummaries,discardListing,listingError,type ListingSummary} from '@shared/listingDraft'

export function ListingDrafts({owner,compact=false}:{owner:string;compact?:boolean}){
 const [rows,setRows]=useState<ListingSummary[]>([])
 const [error,setError]=useState('')
 const [reload,setReload]=useState(0)
 useEffect(()=>{
  let active=true
  function load(){
   void listingSummaries(createClient(),owner).then(list=>{
    if(active){setRows(list);setError('')}
   },()=>{if(active)setError('Could not load private listing drafts.')})
  }
  load()
  window.addEventListener('focus',load)
  return ()=>{active=false;window.removeEventListener('focus',load)}
 },[owner,reload])
 async function discard(row:ListingSummary){
  if(!window.confirm('Discard your private listing draft for “'+(row.title||'Untitled offering')+'” on all devices?'))return
  try{await discardListing(createClient(),owner,row,crypto.randomUUID());setReload(n=>n+1)}
  catch(e){setError(listingError(e))}
 }
 if(compact)return rows.length?<Link className="home-network-row" href="/listings#listing-drafts">View {rows.length} private listing draft{rows.length===1?'':'s'} →</Link>:null
 if(!rows.length&&!error)return null
 return <section id="listing-drafts" className="card"><h2>Private listing drafts</h2>
  <p>Only you can see these. Nothing has been advertised.</p>
  {error&&<p role="alert">{error} <button onClick={()=>setReload(n=>n+1)}>Refresh</button></p>}
  {rows.map(row=><div key={row.id} className="lform-actions">
   <Link prefetch={false} className="card-link" href={'/listings/new?draft='+row.id}>Resume · {row.title||'Untitled offering'}</Link>
   <small>{LISTING_KINDS.find(kind=>kind.id===row.kind)?.label||'Offering'} · {new Date(row.updated_at).toLocaleString('en-NZ')}</small>
   <button type="button" className="lform-cancel" onClick={()=>discard(row)}>Discard</button>
  </div>)}
 </section>
}
