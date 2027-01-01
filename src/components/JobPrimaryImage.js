import React, {useEffect,useState} from 'react'
import {Image,View,Text,Pressable} from 'react-native'
import {supabase} from '../lib/supabase'

export const showJobPrimaryMedia = process.env.EXPO_PUBLIC_JOB_PRIMARY_MEDIA !== 'false'

// Batch visible member cards to avoid downloading a missing image for every
// job. Never cache visibility across accounts or use this hint as permission.
let pending=[]
function hasPrimary(jobId){
 return new Promise(resolve=>{
  pending.push({jobId,resolve})
  if(pending.length!==1)return
  setTimeout(async()=>{
   const batch=pending
   pending=[]
   for(let i=0;i<batch.length;i+=200){
    const page=batch.slice(i,i+200)
    let found
    try{
     const {data,error}=await supabase.rpc('jobs_with_primary_photo',{p_jobs:page.map(j=>j.jobId)})
     if(!error&&Array.isArray(data))found=new Set(data)
    }catch{ /* The image endpoint still checks visibility. */ }
    for(const item of page)item.resolve(!found||found.has(item.jobId))
   }
  },20)
 })
}

export default function JobPrimaryImage({jobId,photoId,style,fallback,children}){
 const [attempt,setAttempt]=useState(0)
 const [failed,setFailed]=useState(false)
 const [uri,setUri]=useState(null)
 useEffect(()=>{
  if(!jobId||(!photoId&&!showJobPrimaryMedia))return
  let active=true
  let request
  const update=async session=>{
   request?.abort()
   request=new AbortController()
   const {signal}=request
   setUri(null)
   setFailed(false)
   if(session&&!photoId&&children&&!await hasPrimary(jobId))return
   if(signal.aborted||!active)return
   fetch(supabase.supabaseUrl+'/functions/v1/job-primary-media?job='+encodeURIComponent(jobId)+(photoId?'&photo='+encodeURIComponent(photoId):''),{
    headers:{apikey:supabase.supabaseKey,...(session?{Authorization:'Bearer '+session.access_token}:{})},signal,
   }).then(async response=>{
    if(!response.ok||response.headers.get('content-type')?.split(';')[0]!=='image/jpeg')throw Error('Photo unavailable')
    const blob=await response.blob()
    const reader=new FileReader()
    reader.onerror=()=>{if(active&&!signal.aborted)setFailed(true)}
    reader.onload=()=>{if(active&&!signal.aborted)setUri(reader.result)}
    reader.readAsDataURL(blob)
   }).catch(()=>{if(active&&!signal.aborted)setFailed(true)})
  }
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','TOKEN_REFRESHED'].includes(event))update(session)
  })
  return ()=>{active=false;request?.abort();subscription.unsubscribe()}
 },[jobId,photoId,attempt,!!children])
 if(failed&&photoId)return <Pressable accessibilityRole="button" style={{padding:14}} onPress={()=>setAttempt(n=>n+1)}><Text>Retry job photo</Text></Pressable>
 if(!uri&&children)return children
 if(!uri&&!fallback)return null
 return <Image onError={uri?()=>{setUri(null);setFailed(true)}:undefined} source={uri?{uri}:fallback} style={style} resizeMode="cover" accessibilityLabel={uri?(photoId?'Job photo':'Primary job photo'):undefined}/>
}

export function JobPrivateGallery({jobId,style,revision}){
 const [photos,setPhotos]=useState([])
 const [failed,setFailed]=useState(false)
 const [attempt,setAttempt]=useState(0)
 useEffect(()=>{
  let active=true
  setPhotos([])
  setFailed(false)
  if(process.env.EXPO_PUBLIC_JOB_PRIMARY_MEDIA!=='false'&&jobId) Promise.resolve(supabase.rpc('list_job_private_photos',{p_job:jobId})).then(({data,error})=>{
   if(error)throw error
   if(active)setPhotos(data || [])
  }).catch(()=>{if(active)setFailed(true)})
  return ()=>{active=false}
 },[jobId,revision,attempt])
 if(failed)return <Pressable accessibilityRole="button" style={{padding:14}} onPress={()=>setAttempt(n=>n+1)}><Text>Retry loading photos</Text></Pressable>
 return photos.length>0 && <View>{photos.map(photo=><JobPrimaryImage key={photo.id} jobId={jobId} photoId={photo.id} style={style}/>)}</View>
}
