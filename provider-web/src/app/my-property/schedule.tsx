'use client'
import {useRouter} from 'next/navigation'
import type {Destination} from '@shared/maintenance'

// Keep property details out of URLs, logs and persistent browser storage.
let pending:{owner:string;seed:Destination;expires:number}|undefined
export function takeSeed(owner:string){
 const item=pending
 pending=undefined
 return item?.owner===owner&&item.expires>Date.now()?item.seed:undefined
}
export function useOpenMaintenance(owner:string){
 const router=useRouter()
 return (seed:Destination)=>{
  pending={owner,seed,expires:Date.now()+30000}
  router.push('/my-property')
 }
}
export function Schedule({owner,seed}:{owner:string;seed:Destination}){
 const open=useOpenMaintenance(owner)
 return <button type="button" className="card-link" onClick={()=>open(seed)}>{'recordWork' in seed?'Save to work history':'openAsset' in seed?'View maintenance and history':'Set maintenance reminder'}</button>
}
