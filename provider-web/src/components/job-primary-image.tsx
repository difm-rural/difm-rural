'use client'
import {useState} from 'react'

export function JobPrimaryImage({jobId,fallback,detail}:{jobId:string;fallback?:string;detail?:boolean}){
 const [failed,setFailed]=useState(false)
 return failed
  ? fallback?<img src={fallback} alt="" loading="lazy"/>:detail?<button type="button" className="card-link" onClick={()=>setFailed(false)}>Retry job photo</button>:null
  : <img src={'/job-media/'+jobId} alt="Primary job photo" loading="lazy" onError={()=>setFailed(true)}/>
}
