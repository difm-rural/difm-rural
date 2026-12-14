'use client'
import {useRouter} from 'next/navigation'
import type {Seed} from '@shared/maintenance'

// Keep property details out of URLs, logs and persistent browser storage.
let pending:{owner:string;seed:Seed;expires:number}|undefined
export function takeSeed(owner:string){
 const item=pending
 pending=undefined
 return item?.owner===owner&&item.expires>Date.now()?item.seed:undefined
}
export function Schedule({owner,seed}:{owner:string;seed:Seed}){
 const router=useRouter()
 return <button type="button" className="card-link" onClick={()=>{
  pending={owner,seed,expires:Date.now()+30000}
  router.push('/my-property')
 }}>Set maintenance reminder</button>
}
