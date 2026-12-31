'use client'
import {splitJobDetails,changeJobDetails,quoteScopes,pipeValue,changePipeValue} from '@shared/pipeQuote'
import {linkPostedPropertyJob,type PropertyJobOrigin} from '@shared/propertyNetworkJobs'
import {JobPhotoDraft,type PhotoSuggestion} from '@/components/job-photo-draft'
import {JobEditPhotoImage,JobEditPhotos,type JobEditablePhoto,type JobPrivatePhoto} from '@/components/job-edit-photos'
import {JobAiChoiceCopy,JobTextDraft,revealJobAiContent} from '@/components/job-text-draft'
import {jobPhotoRequest,prepareJobPhoto} from '@/lib/job-primary-photo'
import {JobAddressInput} from '@/components/job-address-input'
import {JobLocationMap} from '@/components/job-location-map'
import {TownSuggestions} from '@/components/town-suggestions'
import {localityFromAddress} from '@shared/locality'
import {CATEGORIES} from '@shared/categories'
import {fillJobDraftFields} from '@shared/jobSuggestion'
import {DateInput} from '@/components/date-input'
import {formatMoney as nzMoney,formatWorkDate} from '@shared/formatting'
import {publicAreaError} from '@shared/publicArea'
import {POSTING_TITLE_MAX,POSTING_DESCRIPTION_MAX,postingTextError} from '@shared/postingText'
import {hasJobDraftChanges,readJobDraft} from '@shared/jobDraft'
import {DraftWriter,formBody,draftError,type DraftRow} from '@shared/privateJobDraft'
import {FieldFeedback,invalidField} from '@/components/field-feedback'
import {runSubmission} from '@shared/submission'
import {uploadPhoto} from '@/lib/photo-thumbs'
import {LoaderCircle} from 'lucide-react'
import {moneyInputError,MAX_POSTING_AMOUNT} from '@shared/postingMoney'
import {editorScheduleType,jobScheduleError,nzCalendarDay,nzToday} from '@shared/postingDates'
import {usePublishingLocationWarning} from '@/components/publishing-location-warning'
import type {FormEvent} from 'react'
import { startTransition, useState, useRef, useEffect, useActionState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from '@/components/navigation-link'
import { SCHEDULES, MATERIALS, ACCESS, type JobSeed } from '@/lib/job-input'
import { createClient } from '@/lib/supabase/client'
import { postJob, editJob } from '../../work-actions'

type Draft={primary_photo_required:boolean;also_public:boolean;category:string;title:string;description:string;price_type:string;price:string;location:string;area:string;location_note:string;hide_exact_location:boolean;latitude:string;longitude:string;schedule_type:string;scheduled_date:string;date_from:string;date_to:string;materials_type:string;access_conditions:string[];photos:string[]}
export type LastJobLocation={location_name:string;location_area:string|null;location_note:string|null;hide_exact_location:boolean|null;latitude:number|null;longitude:number|null}
async function encodePhoto(file:File){
 const blob=await prepareJobPhoto(file)
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader()
  reader.onerror=()=>reject(reader.error)
  reader.onload=()=>resolve(String(reader.result).split(',')[1])
  reader.readAsDataURL(blob)
 })
}
export function JobForm({recovery,userId,seed,mode='new',offerCount=0,inviteProvider,privatePhotos,initialCategory,initialTitle,propertyOrigin,lastLocation}:{recovery?:DraftRow;userId:string;seed?:JobSeed;mode?:'new'|'edit'|'repeat';offerCount?:number;inviteProvider?:{id:string;name:string};privatePhotos?:JobPrivatePhoto[];initialCategory?:string;initialTitle?:string;propertyOrigin?:PropertyJobOrigin|null;lastLocation?:LastJobLocation}){
 const place=seed || lastLocation
 const [primaryPhoto,setPrimaryPhoto]=useState<File|null>(null)
 const cloud=mode==='new'&&!inviteProvider&&!propertyOrigin&&!seed
 const privateGallery = !!privatePhotos || !!inviteProvider || cloud
 const [editPhotos,setEditPhotos]=useState<JobEditablePhoto[]>(privatePhotos??[])
 // The action state a submission started from. Submitting lasts until a failure
 // replaces it; a save that succeeds (same state, or a result with the job id)
 // keeps the form locked while it navigates away. Derived, not reset in an effect.
 const [submittedFrom,setSubmittedFrom]=useState<object|null>(null)
 const [attempted,setAttempted]=useState(false),[furthest,setFurthest]=useState(0)
 const initial:Draft={primary_photo_required:false,also_public:false,category:seed?.category || initialCategory || '',title:seed?.title || initialTitle || '',description:seed?.description || '',price_type:seed?.price_type || 'open',price:seed?.price==null?'':String(seed.price),location:place?.location_name || '',area:place?.location_area || '',location_note:place?.location_note || '',hide_exact_location:place?.hide_exact_location ?? true,latitude:place?.latitude==null?'':String(place.latitude),longitude:place?.longitude==null?'':String(place.longitude),schedule_type:editorScheduleType(seed||{}),scheduled_date:nzCalendarDay(seed?.scheduled_date) || '',date_from:seed?.date_from || '',date_to:seed?.date_to || '',materials_type:seed?.materials_type || 'none',access_conditions:seed?.access_conditions || [],photos:seed?.photos || []}
 const [baseline]=useState(initial)
 const [draft,setDraft]=useState(initial),[step,setStep]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false),[jobId,setJobId]=useState(mode==='edit'?seed!.id:''),[saved,setSaved]=useState<{draft:Draft;id:string;step:number}|null>(null),[ready,setReady]=useState(false),[postedDraft,setPostedDraft]=useState('')
 const [suggestion,setSuggestion]=useState<{title:string;description:string;category:string;fromDescription:boolean}|null>(null)
 const [storageFailed,setStorageFailed]=useState(false)
 const {title,description,category}=draft
 const details=splitJobDetails(description).body
 const suggestedCategory=suggestion?.title===title&&suggestion.description===description?suggestion.category:''
 const selectedCategory=category||suggestedCategory
 const detailsDone=step>2   // title and description are both in after 'Details & photos'
 useEffect(()=>{
  // Starts once the title and description are in (the Budget step), not on Review, so
  // Post job isn't left disabled while the category is chosen.
  if(!detailsDone||!title.trim()||category||suggestedCategory)return
  let active=true
  const apply=(category:string,fromDescription=false)=>{if(active)setSuggestion({title,description,category,fromDescription})}
  const controller=new AbortController()
  const fallback='General Rural Help'
  if(/house.?sit/i.test(title))apply('Property & House Sitting')
  // The classifier filed trough cleaning under General (tester feedback).
  else if(/\btroughs?\b/i.test(title))apply('Water & Drainage')
  else void createClient().functions.invoke('categorize-job',{body:{title,description},signal:controller.signal,timeout:8000})
    .then(({data,error})=>{
      if(!error&&CATEGORIES.includes(data?.category))apply(data.category,true)
      else apply(fallback)
    },()=>apply(fallback))
  return ()=>{active=false;controller.abort()}
 },[detailsDone,category,suggestedCategory,title,description])
 const [state,action,pending]=useActionState(async (previous:{error:string;jobId?:string},data:FormData)=>{
  // A successful save redirects from the server, which can resolve without a
  // result — keep the previous state so the form stays locked until it unmounts.
  try{return await (mode==='edit'?editJob:postJob)(previous,data) ?? previous}
  catch{return {error:'Could not confirm the save. Check Jobs before retrying from this draft.'}}
 },{error:''})
 const heading=useRef<HTMLHeadingElement>(null),router=useRouter(),key='rural-job:'+userId+':'+mode+':'+(seed?.id || 'new')+':'+(inviteProvider?.id || 'public')+(propertyOrigin?':property:'+propertyOrigin.ownerId+':'+propertyOrigin.area:'')
 const locationWarning=usePublishingLocationWarning(userId),submissionLock=useRef(false)
 const writer=useRef<DraftWriter<File>|null>(null)
 const submitting=submittedFrom!==null&&(submittedFrom===state||!!state.jobId)
 const steps=['The job','Location','Details & photos','Budget','Review']
 useEffect(()=>{
  let active=true
  Promise.resolve().then(()=>{
   if(!active)return
   if(recovery){
    const files=recovery.photos.map((encoded,index)=>new File([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))], 'photo-'+index+'.jpg',{type:'image/jpeg'}))
    const restored={...initial,...formBody(recovery.body)}
    setDraft(restored)
    if(restored.primary_photo_required)setPrimaryPhoto(files[0]??null)
    else setEditPhotos(files.map((file,slot)=>({id:crypto.randomUUID(),slot,file})))
    setStep(0);setFurthest(recovery.step);setJobId(recovery.id);setReady(true)
    return
   }
   setJobId(id=>id || crypto.randomUUID())
   try{
    const value=readJobDraft(sessionStorage.getItem(key),baseline)
    if(value){
     setSaved(value)
     // The draft id becomes the job id, so an existing job means this draft
     // already published (e.g. the tab reloaded mid-post) — don't offer to
     // post it again.
     if(mode!=='edit')try{
      void createClient().from('jobs').select('id').eq('id',value.id).maybeSingle().then(async ({data,error})=>{
       if(!active||error||!data)return
       if(propertyOrigin)try{await linkPostedPropertyJob(createClient(),propertyOrigin,userId,value.id)}catch{if(active)setError('Your job was already posted, but could not be linked to the maintenance area. Link it from Property areas; do not post it again.')}
       if(!active)return
       try{sessionStorage.removeItem(key)}catch{}
       setSaved(null);setPostedDraft(value.id)
      },()=>{})
     }catch{}
    }
    else sessionStorage.removeItem(key)
   }catch{} // Storage may be unavailable; the form still works.
   setReady(true)
  })
  return ()=>{active=false}
 // key already encodes userId, mode and propertyOrigin's owner and area. Listing propertyOrigin
 // itself would re-run this on every refresh (a new object each time) and re-read the draft.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,baseline])
 useEffect(()=>{
  if(cloud||!ready||saved||!jobId||state.jobId)return
  try{
   if(hasJobDraftChanges(draft,baseline))sessionStorage.setItem(key,JSON.stringify({draft,id:jobId,step}))
   else sessionStorage.removeItem(key)
  }catch{queueMicrotask(()=>setStorageFailed(true))}
 },[cloud,draft,jobId,key,ready,saved,baseline,state.jobId,step])
 useEffect(()=>{if(state.error){submissionLock.current=false;writer.current?.reopen();try{if(!cloud&&hasJobDraftChanges(draft,baseline))sessionStorage.setItem(key,JSON.stringify({draft,id:jobId,step}))}catch{}}if(state.jobId){try{sessionStorage.removeItem(key)}catch{}router.push('/jobs/'+state.jobId+(mode==='edit'?'?edited=1':'?posted=1'))}},[cloud,state,key,router,mode])  // eslint-disable-line react-hooks/exhaustive-deps -- draft/jobId are re-saved only at the moment a failure arrives
 useEffect(()=>{heading.current?.focus();heading.current?.scrollIntoView({block:'start'})},[step])
 const [suggestionFeedback,setSuggestionFeedback]=useState('')
 function applySuggestion(value:Pick<PhotoSuggestion,'title'|'description'|'category'>&{area?:string|null;stated_budget?:number|null}){
  const result=fillJobDraftFields(draft,value)
  if(!result)return false
  // The text assistant may also name a town and a budget the person stated;
  // like the other fields, they only fill fields that are still empty.
  const area=typeof value.area==='string'?value.area.trim():''
  const budget=typeof value.stated_budget==='number'&&value.stated_budget>0?String(value.stated_budget):''
  setDraft(current=>({...current,...fillJobDraftFields(current,value)?.fields,
   ...(area&&!current.area.trim()?{area}:{}),
   ...(budget&&current.price_type==='open'&&!current.price.trim()?{price_type:'fixed',price:budget}:{})}))
  setSuggestionFeedback(result.changed?'Suggestion applied. Review and edit the details as needed.':'Your existing job details were kept.')
  return true
 }
 const canUsePhoto=mode==='new'&&!editPhotos.length&&!draft.photos.length&&(draft.primary_photo_required||process.env.NEXT_PUBLIC_PHOTO_TO_JOB==='true')
 const photoEditor=(allowSuggestion:boolean)=>canUsePhoto
  ? <><JobPhotoDraft allowSuggestion={allowSuggestion} file={primaryPhoto} onFile={file=>{setPrimaryPhoto(file);setDraft(current=>({...current,primary_photo_required:true}))}} onSuggestion={applySuggestion}/>
    {draft.primary_photo_required&&<button type="button" className="lform-cancel" onClick={()=>{setPrimaryPhoto(null);setDraft(current=>({...current,primary_photo_required:false}))}}>Continue without a photo</button>}</>:null
 const set=<K extends keyof Draft>(name:K,value:Draft[K])=>setDraft(d=>({...d,[name]:value}))
 function stepIssues(index:number):Record<string,string>{
  const issues:Record<string,string>={}
  if(index===0){
   if(!draft.title.trim())issues.title='Enter a job title.'
   else if(postingTextError(draft.title,'title'))issues.title=postingTextError(draft.title,'title')
   const schedule=jobScheduleError(draft,mode==='edit'?seed:null)
   if(schedule){
    if(draft.schedule_type==='specific')issues.scheduled_date='Preferred date: '+schedule
    else if(draft.schedule_type==='range'){
     if(!draft.date_from)issues.date_from='Choose the start date.'
     if(!draft.date_to)issues.date_to='Choose the end date.'
     if(draft.date_from&&draft.date_to){issues.date_from='Date range: '+schedule;issues.date_to='Date range: '+schedule}
    }else issues.schedule_type=schedule
   }
  }
  if(index===1&&publicAreaError(draft.area,false))issues.area=publicAreaError(draft.area,false)
  if(index===2){if(!draft.description.trim())issues.description='Enter a description of the work.';else if(postingTextError(draft.description,'description'))issues.description=postingTextError(draft.description,'description')}
  if(index===3&&draft.price_type==='fixed'){const message=moneyInputError(draft.price,'Budget');if(message)issues.price=message}
  return issues
 }
 function validStep(index:number){return Object.values(stepIssues(index))[0]||''}
 const issues=attempted?stepIssues(step):{}
 const field=(name:string)=>invalidField('job-'+name,issues[name])
 const firstPhoto=mode==='new'&&!draft.primary_photo_required&&!draft.photos.length&&!editPhotos.length
 const issue=(name:string)=><FieldFeedback name={'job-'+name} message={issues[name]}/>
 useEffect(()=>{if(error)document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()},[error,step])
 function next(){setAttempted(true);const e=validStep(step);if(e){setError(e);return}setError('');setAttempted(false);setFurthest(value=>Math.max(value,step+1));setStep(s=>s+1)}
 async function upload(files:FileList|null){
  if(!files?.length)return
  const chosen=Array.from(files);if(chosen.length+draft.photos.length>6){setError('Choose up to six photos in total.');return}
  if(chosen.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>8*1024*1024)){setError('Use JPG, PNG or WebP photos smaller than 8 MB each.');return}
  setBusy(true);setError('')
  try{const client=createClient();for(const file of chosen){
   // 1600px JPEG + 400px thumbnail (shared/photos.ts), under the uploader's own
   // folder (<user id>/<job id>/) — storage only allows uploads there.
   const path=userId+'/'+jobId+'/'+crypto.randomUUID()+'.jpg',result=await uploadPhoto(client,'job-photos',path,file);if(result.error)throw result.error
   const url=result.publicUrl;setDraft(d=>({...d,photos:[...d.photos,url]}))
  }}catch{setError('Could not upload a photo. Photos already shown are kept. Check your connection and try the remaining photos again.')}finally{setBusy(false)}
 }
 function useLocation(){
  if(!navigator.geolocation){setError('Your browser does not support GPS. Enter the location manually.');return}
  setBusy(true);setError('');navigator.geolocation.getCurrentPosition(p=>{setDraft(d=>({...d,latitude:String(p.coords.latitude),longitude:String(p.coords.longitude)}));setBusy(false)},()=>{setError('Could not read your location. Allow location access or enter the address manually.');setBusy(false)},{timeout:15000,enableHighAccuracy:true})
 }
 const changeJobAddress = useCallback((location: string, latitude?: number, longitude?: number) => {
  // A picked address (it has coordinates) also fills an empty public area with
  // its town, e.g. "Waitoki" — never the street.
  setDraft(current => ({...current, location, latitude: latitude?.toString() ?? '', longitude: longitude?.toString() ?? '',
   area: current.area || (latitude!==undefined ? localityFromAddress(location) : '')}))
 }, [])
 const pickJobLocation = useCallback(({lat,lng}:{lat:number;lng:number}) => {
  setDraft(current => ({...current,latitude:String(lat),longitude:String(lng)}))
 }, [])
 const scheduleLabel=draft.schedule_type==='specific'?formatWorkDate(draft.scheduled_date):draft.schedule_type==='range'?formatWorkDate(draft.date_from)+' – '+formatWorkDate(draft.date_to):SCHEDULES[draft.schedule_type as keyof typeof SCHEDULES]

 const [status,setStatus]=useState('')
 const [retry,setRetry]=useState(0)
 const [exiting,setExiting]=useState(false)
 const activeDraft=cloud&&ready&&!saved&&!!jobId&&(!!recovery||hasJobDraftChanges(draft,baseline)||!!primaryPhoto||editPhotos.length>0||!!status)
 const revision=recovery?.revision??0
 useEffect(()=>{
  if(!cloud||!jobId)return
  writer.current=new DraftWriter<File>(args=>createClient().rpc('write_job_draft',args),userId,jobId,revision,()=>crypto.randomUUID(),encodePhoto)
 },[cloud,jobId,userId,revision])
 const persist=useCallback(async(action:'save'|'post',reviewCategory?:string)=>{
  if(!writer.current)throw Error('Draft not ready')
  const area=recovery?.body
  const keepArea=area&&draft.latitude===area.latitude&&draft.longitude===area.longitude
  const body={...draft,category:reviewCategory||draft.category,photos:[],area_polygon:keepArea?area.area_polygon:[],area_hectares:keepArea?area.area_hectares:null}
  const files=primaryPhoto?[primaryPhoto]:[...editPhotos].sort((a,b)=>a.slot-b.slot).map(photo=>photo.file!)
  await writer.current.write(action,body,step,files)
  if(!recovery)try{sessionStorage.removeItem(key)}catch{}
 },[draft,step,primaryPhoto,editPhotos,key,recovery])
 const savedLabel='Saved privately · Find this draft in Jobs on any device.'
 const started=useRef(false)
 useEffect(()=>{
  if(!activeDraft||exiting||pending||submitting||state.jobId)return
  let active=true
  if(recovery&&!started.current){
   started.current=true
   const files=primaryPhoto?[primaryPhoto]:editPhotos.map(photo=>photo.file!)
   writer.current?.restore({...draft,photos:[],area_polygon:recovery.body.area_polygon,area_hectares:recovery.body.area_hectares},step,files)
   queueMicrotask(()=>setStatus(savedLabel));return
  }
  queueMicrotask(()=>{if(active)setStatus('Saving privately…')})
  const timer=setTimeout(()=>{if(!submissionLock.current)void persist('save').then(()=>{
   if(active)setStatus(savedLabel)
  },e=>{if(active)setStatus(draftError(e))})},900)
  function retryOnline(){setRetry(n=>n+1)}
  window.addEventListener('online',retryOnline)
  return ()=>{active=false;clearTimeout(timer);window.removeEventListener('online',retryOnline)}
 },[activeDraft,exiting,pending,submitting,state.jobId,persist,retry,recovery,primaryPhoto,editPhotos,draft,step])
 useEffect(()=>{
  if(!activeDraft||exiting||pending||submitting||status===savedLabel)return
  function warn(event:BeforeUnloadEvent){event.preventDefault();event.returnValue=true}
  window.addEventListener('beforeunload',warn)
  return ()=>window.removeEventListener('beforeunload',warn)
 },[activeDraft,exiting,pending,submitting,status])
 async function saveExit(){
  if(submissionLock.current||exiting)return
  submissionLock.current=true
  setExiting(true)
  try{await persist('save',selectedCategory);router.push('/jobs')}
  catch(e){submissionLock.current=false;setStatus(draftError(e));setExiting(false)}
 }
 const [uploadProgress,setUploadProgress]=useState('')
 const postingStatus=uploadProgress||(state.jobId?'Saved. Opening your job…':mode==='edit'?'Saving changes…':'Posting job…')
 async function reviewSubmit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(step<4){next();return}
  const submitter = (e.nativeEvent as SubmitEvent).submitter
  if (submitter?.id !== 'job-review-submit') return
  if(submissionLock.current||pending||busy||submitting||exiting||!ready||saved||!selectedCategory)return
  for(let i=0;i<4;i++){const issue=validStep(i);if(issue){setAttempted(true);setError(issue);setStep(i);return}}
  if(primaryPhoto&&editPhotos.length){setError('Remove the other photos before using the AI photo as the primary image.');return}
  if(draft.primary_photo_required&&!primaryPhoto){setError('Choose a primary photo or continue without a photo.');return}
  const data=new FormData(e.currentTarget)
  await runSubmission(submissionLock,async()=>{
   if(!await locationWarning.check({latitude:draft.latitude,longitude:draft.longitude,area:draft.area,kind:'job'})){setStep(1);return false}
   if(cloud)try{await persist('post')}catch(e){setStatus(draftError(e));return false}
   // Legacy tab drafts are removed on submission.
   try{sessionStorage.removeItem(key)}catch{}
   if(primaryPhoto){
    setUploadProgress('Uploading photo 1 of 1…')
    const photo=await prepareJobPhoto(primaryPhoto)
    const {checksum}=await jobPhotoRequest<{checksum:string}>('job-primary-media',photo,jobId)
    data.set('primary_photo_checksum',checksum)
   }
   if((cloud||inviteProvider)&&!primaryPhoto&&editPhotos.length){
    const ordered=[...editPhotos].sort((a,b)=>a.slot-b.slot)
    setUploadProgress(`Uploading photo 1 of ${ordered.length}…`)
    const files=ordered.map(photo=>photo.file)
    const {checksum}=await jobPhotoRequest<{checksum:string}>('job-primary-media',await prepareJobPhoto(files[0]!),jobId)
    const gallery=[]
    for(const [index,{id,file}] of ordered.slice(1).entries()){
     setUploadProgress(`Uploading photo ${index+2} of ${ordered.length}…`)
     const photo=await jobPhotoRequest<{checksum:string}>('job-primary-media?action=stage-gallery&job='+jobId,await prepareJobPhoto(file!),id)
     gallery.push({id,slot:index+1,checksum:photo.checksum})
    }
    data.set('primary_photo_required','on')
    data.set('primary_photo_checksum',checksum)
    data.set('new_private_gallery',JSON.stringify(gallery))
   }
   if(privatePhotos){
    const gallery=[]
    for(const {id,slot,file} of editPhotos){
     const upload=file?await jobPhotoRequest<{checksum:string}>('job-primary-media?action=stage-edit&job='+jobId,await prepareJobPhoto(file),id):null
     gallery.push({id,slot,checksum:upload?.checksum})
    }
    data.set('private_gallery',JSON.stringify({expected:privatePhotos.map(photo=>photo.id).sort(),photos:gallery}))
   }
   setUploadProgress('')
   startTransition(()=>action(data))
   return true
  },()=>{setSubmittedFrom(state);setError('')},()=>{writer.current?.reopen();setSubmittedFrom(null);setUploadProgress('')},()=>setError(cloud?'Upload interrupted. Check your connection and retry from this draft.':'Could not save the job. Your changes are kept. Check your connection and try again.'))
 }
 return <form noValidate className="lform" onSubmit={reviewSubmit}>
  {locationWarning.prompt}
  {propertyOrigin&&postedDraft&&<Link href={'/property-network?area='+propertyOrigin.area}>Back to maintenance area</Link>}
  {postedDraft&&<div className="card"><h2>Draft already posted</h2><p>The draft saved in this tab was already published as a job — you don&apos;t need to post it again.</p><div className="lform-actions"><Link className="lform-save" href={'/jobs/'+postedDraft}>Open the job</Link><button type="button" className="lform-cancel" onClick={()=>setPostedDraft('')}>Start a new job</button></div></div>}
  {saved&&<div className="card"><h2>Resume your draft?</h2><p>Continue at {steps[saved.step]} in this tab. Check any photos before posting.</p><div className="lform-actions"><button type="button" className="lform-save" onClick={()=>{setDraft({...initial,...saved.draft});setStep(saved.step);setFurthest(saved.step);setJobId(mode==='edit'?seed!.id:saved.id);setSaved(null)}}>Resume draft</button><button type="button" className="lform-cancel" onClick={()=>{setSaved(null);try{sessionStorage.removeItem(key)}catch{}}}>Discard saved draft</button></div></div>}
  {inviteProvider&&<section className="card work-detail"><h2>Invite {inviteProvider.name}</h2><p>This job will be visible only to you and this provider unless you choose the public board.</p><label className="account-setting"><input type="checkbox" disabled={pending||busy||submitting} checked={draft.also_public} onChange={e=>set('also_public',e.target.checked)}/>Also put this job on the public Jobs board</label></section>}
  {seed?.relistRevision?<><input type="hidden" name="relist_revision" value={seed.relistRevision}/><p className="account-current">Posting makes this new listing public and moves the paused job to history. Check photos, location and dates.</p></>:mode==='repeat'&&<p className="account-current">This is a new copy. Choose fresh dates before posting. The original job, offers, messages and reviews stay unchanged.</p>}
  {mode==='edit'&&offerCount>0&&<p className="home-load-error">This job has {offerCount} offer{offerCount===1?'':'s'}. Changes may affect those offers; discuss material changes before accepting.</p>}
  {/* Always shown so step 1 matches the others; steps not reached yet stay disabled. */}
  {<nav className="job-steps" aria-label="Job posting steps">{steps.map((label,i)=><button type="button" key={label} aria-current={step===i?'step':undefined} disabled={pending||busy||submitting||!!saved||i>furthest} onClick={()=>{setError('');setAttempted(false);setStep(i)}}>{i+1}. {label}</button>)}</nav>}
  <div className="job-progress"><p className="eyebrow">Step {step+1} of {steps.length} · {steps[step]}</p><progress aria-label="Job posting progress" value={step+1} max={steps.length}/></div><h2 tabIndex={-1} ref={heading}>{step===0?"What do you need done?":steps[step]}</h2>
  {mode==='new'&&propertyOrigin&&<><input type="hidden" name="property_owner" value={propertyOrigin.ownerId}/><input type="hidden" name="property_area" value={propertyOrigin.area}/></>}
  <input type="hidden" name="job_id" value={jobId}/>{inviteProvider&&<input type="hidden" name="invite_provider_id" value={inviteProvider.id}/>}{mode==='repeat'&&<input type="hidden" name="repeated_from_job_id" value={seed?.id}/>}
  {Object.entries(draft).map(([name,value])=>(name==='category'||step===0&&(name==='schedule_type'||name==='title'))?null:Array.isArray(value)?value.map((v,i)=><input type="hidden" name={name} value={v} key={name+i}/>):typeof value==='boolean'?<input type="hidden" key={name} name={name} value={value?'on':'off'}/>:<input type="hidden" key={name} name={name} value={value}/>)}
  <fieldset disabled={exiting||pending||busy||submitting||!ready||!!saved} aria-busy={submitting||pending} className="work-fieldset">
  {step===0&&<div className="lform-step job-basics">
   {firstPhoto&&<details className="job-photo-start card">
    <summary style={{cursor:'pointer'}}><strong>Start with a photo</strong> (optional)</summary>
    <p className="muted">Keep addresses, codes and identifying details out of photos.</p>
    {privateGallery?<JobEditPhotos jobId={jobId} photos={editPhotos} legacyCount={0} onChange={setEditPhotos} onError={setError}/>:
     <label className="lform-field">Upload photo · Anyone with the link can open it<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{void upload(e.target.files);e.target.value=''}}/></label>}
   </details>}
   {mode==='new'&&(draft.photos.length>0||editPhotos.length>0)&&<p role="status">Photo added · Review or remove it in Details &amp; photos.</p>}
   <label className="lform-field">Job title *<small>A short sentence is enough to get started.</small><input name="title" maxLength={POSTING_TITLE_MAX} {...field('title')} value={draft.title} onChange={e=>set('title',e.target.value)} placeholder="e.g. Repair the back paddock fence"/>{issue('title')}<small className="muted">{draft.title.length} / {POSTING_TITLE_MAX} characters</small></label>
   {suggestionFeedback&&<p role="status" className="status-banner">{suggestionFeedback}</p>}
   {mode==='new'&&<details className="job-ai-helper">
    <summary><span><strong>Use AI to help create my job</strong><small>{canUsePhoto?'Use a photo, speak or describe what you need.':'Speak or describe what you need.'}</small></span></summary>
    <div className="job-ai-options">
     {canUsePhoto&&<details className="job-ai-photo" onToggle={event=>{
      if(event.currentTarget.open)revealJobAiContent(event.currentTarget.querySelector('.job-ai-panel'))
     }}>
      <summary className="job-ai-choice" aria-label={primaryPhoto?'Use a photo. Photo selected.':undefined}><JobAiChoiceCopy choice="Photo"/></summary>
      <div className="job-ai-panel">{photoEditor(true)}</div>
     </details>}
     <JobTextDraft onUse={applySuggestion}/>
    </div>
   </details>}
   <fieldset className="job-timing">
    <legend>When do you need it done?</legend>
    <small>Choose flexible if you can agree a date later.</small>
    {!Object.hasOwn(SCHEDULES,draft.schedule_type)&&draft.schedule_type&&<p className="muted">Saved timing needs review.</p>}
    {Object.entries(SCHEDULES).map(([value,label],index)=><label key={value}>
     <input {...(index===0?field('schedule_type'):{'aria-describedby':attempted&&stepIssues(0).schedule_type?'job-schedule_type-error':undefined})} type="radio" name="schedule_type" value={value}
      checked={draft.schedule_type===value} onChange={e=>set('schedule_type',e.target.value)}/>
     <span>{label}</span>
    </label>)}
    {issue('schedule_type')}
   </fieldset>
   {draft.schedule_type==='specific'&&<label className="lform-field">Preferred date *<DateInput type="date" min={mode==='edit'&&draft.scheduled_date===seed?.scheduled_date?undefined:nzToday()} {...field('scheduled_date')} value={draft.scheduled_date} onChange={e=>set('scheduled_date',e.target.value)}/>{issue('scheduled_date')}</label>}
   {draft.schedule_type==='range'&&<div className="lform-repeat-grid"><label className="lform-field">From *<DateInput type="date" min={mode==='edit'&&draft.date_from===seed?.date_from?undefined:nzToday()} {...field('date_from')} value={draft.date_from} onChange={e=>set('date_from',e.target.value)}/>{issue('date_from')}</label><label className="lform-field">To *<DateInput type="date" min={mode==='edit'&&draft.date_to===seed?.date_to?undefined:draft.date_from>nzToday()?draft.date_from:nzToday()} value={draft.date_to} {...field('date_to')} onChange={e=>set('date_to',e.target.value)}/>{issue('date_to')}</label></div>}
  </div>}
  {(step===1||step===4)&&Array.isArray(recovery?.body.area_polygon)&&recovery.body.area_polygon.length>=3&&
   <p className="muted">{draft.latitude===recovery.body.latitude&&draft.longitude===recovery.body.longitude?'Includes the work area traced in the App. Moving the pin will remove it.':'The pin has moved. The previously traced work area will be removed.'}</p>}
  {step===1&&<div className="lform-step">{lastLocation&&draft.location===lastLocation.location_name&&<p className="muted">Filled in from your last job. <button type="button" className="lform-review-edit" onClick={()=>setDraft(d=>({...d,location:'',area:'',location_note:'',latitude:'',longitude:''}))}>Clear</button></p>}<JobAddressInput value={draft.location} onChange={changeJobAddress}/><label className="lform-field">Public town or area (optional)<input {...field('area')} value={draft.area} maxLength={150} autoComplete="off" onChange={e=>set('area',e.target.value)} placeholder="e.g. Cambridge, Waikato"/><TownSuggestions query={draft.area} onPick={town=>set('area',town)}/>{issue('area')}<small className="muted">Town or area only, e.g. Waitoki or Te Kūiti.</small></label>
   <label className="account-setting"><input type="checkbox" checked={draft.hide_exact_location} onChange={e=>set('hide_exact_location',e.target.checked)}/><span><strong>Hide my approximate distance too</strong><small>{draft.hide_exact_location?'Providers see only the public area, not how far away it is.':'Providers see the public area and roughly how far away it is (to about 1 km).'} The exact location, GPS and location note go only to the provider you accept.</small></span></label>
   <JobLocationMap latitude={draft.latitude} longitude={draft.longitude} onPick={pickJobLocation}/>
   <div className="lform-actions"><button type="button" className="lform-cancel" onClick={useLocation}>Use my location</button>{draft.latitude&&<button type="button" className="lform-cancel" onClick={()=>{set('latitude','');set('longitude','')}}>Clear GPS</button>}</div><p className="muted">Use GPS only when you are at the job site. This adds coordinates without changing the address above.</p>
   {draft.latitude&&<p>GPS: {Number(draft.latitude).toFixed(5)}, {Number(draft.longitude).toFixed(5)}</p>}
   <p className="muted">You can continue without a location. Adding a town or area helps people nearby find your job.</p>
   <label className="lform-field">Location note (optional)<textarea maxLength={2000} value={draft.location_note} onChange={e=>set('location_note',e.target.value)} placeholder="Gate, entrance or arrival directions"/></label>
  </div>}
  {step===2&&<div className="lform-step">
   {!details.trim()&&title.trim().length>=8&&<button className="lform-cancel" type="button" onClick={()=>set('description',changeJobDetails(description,title.trim()))}>Use job title as description</button>}
   <label className="lform-field">Work description *<textarea rows={6} maxLength={POSTING_DESCRIPTION_MAX} {...field('description')} value={details} onChange={e=>set('description',changeJobDetails(description,e.target.value))} placeholder="Describe the work, size, access and anything people should know."/>{issue('description')}<small className="muted">{draft.description.length} / {POSTING_DESCRIPTION_MAX} characters</small></label>
   {quoteScopes(title,description,null,selectedCategory).map(scope=><fieldset className="work-fieldset" key={scope.heading}>
    <legend><strong>{scope.heading} (optional)</strong></legend>
    <p className="muted">Skip anything you’re unsure of. Answers appear in the job description. {scope.photo}</p>
    {scope.fields.map(({label,hint})=><label key={label} className="lform-field">{label}
      <input placeholder={hint} maxLength={150} value={pipeValue(description,label)} onChange={e=>set('description',changePipeValue(description,label,e.target.value))}/>
    </label>)}
   </fieldset>)}
   <h3>Photos (optional)</h3><p className="muted">Photos help providers understand the work. Who can view them depends on your job&apos;s visibility. Add up to six photos.</p>
   {(!privateGallery&&!draft.primary_photo_required||draft.photos.length>0)&&<p className="muted">Photos using older public links can be opened by anyone with the link. Leave out private details.</p>}
   {privateGallery&&!draft.primary_photo_required&&<JobEditPhotos jobId={jobId} photos={editPhotos} legacyCount={draft.photos.length} onChange={setEditPhotos} onError={setError}/>}
   <div className="lform-photos">{draft.photos.map((url,i)=><div className="lform-photo" key={url}><a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={'Job photo '+(i+1)}/></a><button type="button" className="lform-photo-remove" aria-label={'Remove photo '+(i+1)} onClick={()=>set('photos',draft.photos.filter(p=>p!==url))}>×</button></div>)}</div>
   {!privateGallery&&!draft.primary_photo_required&&draft.photos.length<6&&<label className="lform-field">Add photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>{void upload(e.target.files);e.target.value=''}}/></label>}
   <h3>Site access (optional)</h3><div className="account-checkboxes">{Object.entries({...ACCESS,...Object.fromEntries(draft.access_conditions.filter(c=>!(c in ACCESS)).map(c=>[c,c]))}).map(([value,label])=><label key={value}><input type="checkbox" checked={draft.access_conditions.includes(value)} onChange={e=>set('access_conditions',e.target.checked?[...draft.access_conditions,value]:draft.access_conditions.filter(c=>c!==value))}/>{label}</label>)}</div>
  </div>}
  {step===3&&<div className="lform-step"><p>Unsure of the cost? Leave your budget open and compare offers.</p><label className="lform-field">Budget<select value={draft.price_type} onChange={e=>set('price_type',e.target.value)}><option value="open">Open to offers</option><option value="fixed">Fixed price</option></select></label>{draft.price_type==='fixed'&&<label className="lform-field">Fixed price budget ($) *<input type="number" inputMode="decimal" min="0.01" max={MAX_POSTING_AMOUNT} step="0.01" {...field('price')} value={draft.price} onChange={e=>set('price',e.target.value)}/>{issue('price')}</label>}<label className="lform-field">Materials<select value={draft.materials_type} onChange={e=>set('materials_type',e.target.value)}>{Object.entries(MATERIALS).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><p className="muted">Agree the final scope, timing and payment directly with the provider. Rural Connections does not handle payments.</p></div>}
  <input type="hidden" name="category" value={CATEGORIES.includes(selectedCategory)?selectedCategory:''}/>
  {step===4&&<article className="card work-detail"><h3>{draft.title}</h3>
   <p><strong>{scheduleLabel} · {draft.price_type==='open'?'Open to offers':'Fixed price: '+nzMoney(draft.price)}</strong></p>{draft.primary_photo_required&&photoEditor(false)}
   {editPhotos.length>0&&<div className="lform-photos">{editPhotos.map(photo=><div className="lform-photo" key={photo.id}><JobEditPhotoImage jobId={jobId} photo={photo}/></div>)}</div>}
   <label className="lform-field">Category<select value={selectedCategory} onChange={e=>set('category',e.target.value)}>
    {!selectedCategory&&<option value="" disabled>Choosing a category…</option>}
    {selectedCategory&&!CATEGORIES.includes(selectedCategory)&&<option value={selectedCategory}>{selectedCategory}</option>}
    {CATEGORIES.map(value=><option key={value} value={value}>{value}</option>)}
   </select></label>{!category&&suggestion?.fromDescription&&suggestedCategory&&<p className="muted">Suggested from your description. Change if needed.</p>}<p><strong>Job area · {draft.area || 'No public area added'}</strong></p>
   <p className="muted">People who can view the job can see its description, access conditions and photos. Keep addresses and gate codes out of them.</p>{draft.description.trim()!==title.trim()&&<p className="work-description">{draft.description}</p>}<p>{MATERIALS[draft.materials_type as keyof typeof MATERIALS]}</p>{draft.access_conditions.length>0&&<p>Site access: {draft.access_conditions.map(a=>ACCESS[a as keyof typeof ACCESS] || a).join(', ')}</p>}<p>Exact location (shared only with the provider you accept): {draft.location || 'To be arranged'}{draft.latitude?' · GPS included':''}</p>{draft.location_note&&<p className="work-description">Private location note for the accepted provider · {draft.location_note}</p>}<div className="lform-photos">{draft.photos.map((url,i)=><div className="lform-photo" key={url}><img src={url} alt={'Job photo '+(i+1)}/></div>)}</div><p>{mode==='edit'?'Your changes update the existing job.':inviteProvider?'This invites '+inviteProvider.name+(draft.also_public?' and publishes the job on the public board.':' to a private job. Only you and this provider can view it.'):'Your job will be published to the Jobs board. Review offers before choosing who does the work.'}</p>{mode==='edit'&&<p className="muted">Existing visibility and recurrence settings are preserved. Moving the job location clears its previous mapped area.</p>}</article>}
  </fieldset>
  {(error||(!submitting&&state.error))&&<p role="alert" className="form-error">{error||state.error}</p>}{busy&&<p role="status">Working… Please wait.</p>}
  <p className="muted" role="status">{submitting||pending?postingStatus:null}</p>
  <div className="lform-actions lform-wizard-actions">
    {step>0&&<button type="button" className="lform-cancel" disabled={pending||busy||submitting||exiting||!!saved} onClick={()=>{setError('');setStep(s=>s-1)}}>Back</button>}
    {activeDraft?<button type="button" className="lform-cancel" disabled={busy||pending||submitting||exiting} onClick={saveExit}>{exiting?'Saving draft…':'Save draft'}</button>:<Link href={seed?'/jobs/'+seed.id:'/jobs'} className="lform-cancel" aria-disabled={submitting||pending} onClick={e=>{if(submitting||pending)e.preventDefault()}}>{mode==='edit'? 'Cancel editing':!storageFailed&&hasJobDraftChanges(draft,baseline)?'Save & exit':'Cancel'}</Link>}
    {step<4?<button type="button" className="lform-save" disabled={pending||busy||submitting||exiting||!ready||!!saved} key="next" onClick={next}>{step===0?'Next — Location':'Next'}</button>:<button key="review-submit" id="job-review-submit" type="submit" className="lform-save" disabled={pending||busy||submitting||exiting||!ready||!!saved||!selectedCategory}>{(pending||submitting||!selectedCategory)&&<LoaderCircle size={16} className="spin" aria-hidden="true"/>}{!selectedCategory&&!pending&&!submitting?'Choosing a category…':pending||submitting?(mode==='edit'?'Saving changes…':'Posting job…'):mode==='edit'?'Save changes':inviteProvider?'Post job & send invitation':seed?.relistRevision?'Re-list job':mode==='repeat'?'Post repeated job':'Post job'}</button>}</div>
  {cloud?(status&&status!==savedLabel&&status!=='Saving privately…'&&<p role="alert">{status} <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>):<p className="muted">{storageFailed?'Could not save your draft. Keep this tab open.':'Drafts stay in this tab only. Select local photos again after resuming.'}</p>}
 </form>
}
