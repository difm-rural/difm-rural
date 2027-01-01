import {useEffect,useMemo,useState} from 'react'
import {Alert,AppState} from 'react-native'
import {DraftWriter,draftConflict,draftError,mobileBody} from '../../shared/privateJobDraft'
import {newJobId} from './draftId'
import {supabase} from './supabase'
import {shrinkPhoto} from './shrinkPhoto'

async function encode(asset){
 if(asset.uri.startsWith('data:image/jpeg;base64,')&&asset.base64)return asset.base64
 const image=await shrinkPhoto(asset,1024,{jpeg:true})
 if(image===asset||!image.base64)throw Error('Could not prepare photo')
 return image.base64
}

export function useJobDraft(memberId,job,changed){
 const [step,setStep]=useState(0)
 const [status,setStatus]=useState('')
 const {draftJobId:id,draftRevision:revision,canPause}=job
 const session=useMemo(()=>{
  if(!memberId||!canPause)return null
  const writer=new DraftWriter(args=>supabase.rpc('write_job_draft',args),memberId,id,revision||0,newJobId,encode)
  if(revision)writer.restore(mobileBody(job),0,job.primaryPhoto?[job.primaryPhoto]:job.photos)
  return {writer,started:!!revision,sequence:0}
 // Only seed from the initial snapshot, never reset the revision on a keystroke.
 },[id,memberId,canPause,revision])
 const active=session&&(changed||session.started)
 const save=useMemo(()=>async(action='save',explicit=false,category='')=>{
   session.started=true
   const seq=++session.sequence
   try{
    setStatus('Saving privately…')
    await session.writer.write(action,mobileBody(category?{...job,category}:job),step,job.primaryPhoto?[job.primaryPhoto]:job.photos)
    if(session.sequence===seq)setStatus('Saved privately · Resume in Jobs')
    return true
   }catch(e){
    if(session.sequence===seq)setStatus(draftError(e))
    if(explicit)Alert.alert('Check your draft',draftError(e))
    return false
   }
 },[session,job,step])
 useEffect(()=>{
  if(!active){setStatus('');return}
  setStatus('Saving privately…')
  const timer=setTimeout(()=>void save(),900)
  const sub=AppState.addEventListener('change',state=>{if(state==='background'||state==='active')void save()})
  return ()=>{clearTimeout(timer);sub.remove()}
 },[active,save])
 return session?{active,status,setStep,save,conflict:status===draftConflict,reopen:()=>session.writer.reopen()}:null
}
