import React, {useEffect,useState} from 'react'
import {Image,View,Text,Pressable} from 'react-native'
import {supabase} from '../lib/supabase'

export const showJobPrimaryMedia = process.env.EXPO_PUBLIC_JOB_PRIMARY_MEDIA === 'true'

export default function JobPrimaryImage({jobId,photoId,style,fallback}){
 const [attempt,setAttempt]=useState(0)
 const [failed,setFailed]=useState(false)
 const [uri,setUri]=useState(null)
 useEffect(()=>{
  if(!jobId||(!photoId&&!showJobPrimaryMedia))return
  let active=true
  let request
  const update=session=>{
   request?.abort()
   request=new AbortController()
   const {signal}=request
   setUri(null)
   setFailed(false)
   fetch(supabase.supabaseUrl+'/functions/v1/job-primary-media?job='+encodeURIComponent(jobId)+(photoId?'&photo='+encodeURIComponent(photoId):''),{
    headers:{apikey:supabase.supabaseKey,...(session?{Authorization:'Bearer '+session.access_token}:{})},signal,
   }).then(async response=>{
    if(!response.ok||response.headers.get('content-type')!=='image/jpeg')throw Error('Photo unavailable')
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
 },[jobId,photoId,attempt])
 if(failed&&photoId)return <Pressable accessibilityRole="button" style={{padding:14}} onPress={()=>setAttempt(n=>n+1)}><Text>Retry job photo</Text></Pressable>
 if(!uri&&!fallback)return null
 return <Image source={uri?{uri}:fallback} style={style} resizeMode="cover" accessibilityLabel={uri?(photoId?'Job photo':'Primary job photo'):undefined}/>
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
