'use client'
import {useEffect,useState} from 'react'
import {createClient} from '@/lib/supabase/client'
import {Business} from '../business'
import '../business.css'

// Only the anonymous shell is precached. The signed-in account is resolved
// on this device, never embedded in the cached response.
export default function OfflineBusiness(){
 const [owner,setOwner]=useState<string|null>(null)
 useEffect(()=>{
  const {data}=createClient().auth.onAuthStateChange((_,session)=>setOwner(session?.user.id||''))
  return ()=>data.subscription.unsubscribe()
 },[])
 return <main data-business-shell="anonymous">
  {owner?<Business key={owner} owner={owner}/>:<p className="page">{owner===null?'Opening your diary…':'Connect and sign in to open your private diary.'}</p>}
 </main>
}
