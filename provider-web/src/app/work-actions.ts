'use server'

import {bookingLocationFields} from '@shared/bookingLocation'
import {propertyJobOrigin,linkPostedPropertyJob} from '@shared/propertyNetworkJobs'
import { CATEGORIES } from '@shared/categories'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireProvider } from '@/lib/auth'
import { JOB_EDITOR_COLUMNS, jobInput, jobOwnerActions, validId, type JobSeed } from '@/lib/job-input'
import { validateFlowFeedback } from '@shared/flowFeedback'
import { removedThumbPaths } from '@shared/photos'
import { parseNzDate } from '@shared/dates'
import { bookingOptionLabel, optionPrice } from '@shared/listingPricing'
import type { ActionState } from '@/components/action-form'
import { offerInput } from '@/lib/offer-input'
import { pricingRevision, pricingSnapshot,selectedRate,durationFields,validateGrazingQuantity, bookingResponseActions } from '@/lib/booking-detail'
import { BOOKING_COLUMNS } from '@shared/selectColumns'
import { questionTextError } from '@shared/jobQuestions'
import { NOT_INTERESTED, PASSED_CHOICE, canPassOnJob } from '@shared/notInterested'

const text = (data: FormData, name: string) => String(data.get(name) || '').trim()
const failed = (): ActionState => ({ error: 'Could not save. Check your connection, refresh this page and try again.' })

async function inferJobCategory(supabase: Awaited<ReturnType<typeof requireProvider>>['supabase'], title: string, description: string): Promise<string> {
  if (/house.?sit/i.test(title)) return 'Property & House Sitting'
  if (/\btroughs?\b/i.test(title)) return 'Water & Drainage'
  try {
    const {data,error}=await supabase.functions.invoke('categorize-job',{body:{title,description},timeout:8000})
    if(!error&&CATEGORIES.includes(data?.category))return data.category
  }catch{/* Classification is optional. */}
  return 'General Rural Help'
}

export async function postJob(_: ActionState, data: FormData): Promise<ActionState & {jobId?:string}> {
  return saveJob(data,false)
}
export async function editJob(_: ActionState,data:FormData):Promise<ActionState & {jobId?:string}>{return saveJob(data,true)}
async function saveJob(data:FormData,editing:boolean):Promise<ActionState & {jobId?:string}>{
  const {supabase,user}=await requireProvider(),id=text(data,'job_id'),source=text(data,'repeated_from_job_id'),invite=text(data,'invite_provider_id')
  const revision=text(data,'relist_revision')
  if(revision&&(!validId(revision)||!source||editing||invite))return {error:'Refresh the paused job before re-listing.'}
  if(!validId(id) || (source&&!validId(source)) || (invite&&(!validId(invite)||invite===user.id||editing)))return {error:'This draft reference is invalid. Start a new job from Jobs.'}
  let propertyOrigin=null
  try{propertyOrigin=!editing?propertyJobOrigin(text(data,'property_owner')||text(data,'property_area')?{ownerId:text(data,'property_owner'),area:text(data,'property_area')}:null,user.id):null}
  catch{return {error:'Open this maintenance area from My Property before posting.'}}
  let current:(JobSeed & {area_polygon:unknown;area_hectares:number|null})|null=null
  if(editing || source){
    const {data:job,error}=await supabase.from('jobs').select(JOB_EDITOR_COLUMNS).eq('id',editing?id:source).eq('requester_id',user.id).single()
    if(error || !job)return {error:'Could not load your job. Refresh and try again.'}
    const {data:exact}=await supabase.from('job_private_locations').select('location_name,latitude,longitude,location_note,area_polygon').eq('job_id',job.id).maybeSingle()
    if(exact)Object.assign(job,exact)
    if(!editing&&(job.status==='paused')!==!!revision)return {error:'The job has changed. Refresh before re-listing.'}
    if(!jobOwnerActions(job.status,0)[editing?'edit':'repeat'])return {error:'This job has changed. Only open jobs can be edited, and closed jobs can be repeated.'}
    current=job as JobSeed & {area_polygon:unknown;area_hectares:number|null}
  }
  const input=jobInput(data,{userId:user.id,jobId:id,baseUrl:process.env.NEXT_PUBLIC_SUPABASE_URL || '',existingPhotos:current?.photos || [],existingAccess:current?.access_conditions || [],existingSchedule:editing?current:null})
  if(!input.ok)return {error:input.error}
  const job = input.value
  const category=text(data,'category')
  const primaryChecksum=text(data,'primary_photo_checksum')
  const photoRequired=data.get('primary_photo_required')==='on'
  if((photoRequired||primaryChecksum)&&(editing||source||job.photos.length||!photoRequired||!(/^[0-9a-f]{64}$/.test(primaryChecksum))))
    return {error:'Choose and upload a primary photo before posting.'}
  if(category&&!CATEGORIES.includes(category))return {error:'Choose an existing job category.'}
  async function resolveCategory() {
    if(category)return category
    if (current?.category?.trim()) return current.category
    return inferJobCategory(supabase,job.title,job.description)
  }
  const moved=!!current && (input.value.location_name!==current.location_name || input.value.latitude!==current.latitude || input.value.longitude!==current.longitude)
  const areaPatch=moved?{area_polygon:null,area_hectares:null}:{}
  if(editing){
    const details={...input.value,category:await resolveCategory()}
    const gallery=text(data,'private_gallery')
    if(gallery){
      let edit
      try{edit=JSON.parse(gallery)}catch{return {error:'Could not read your photo changes. Refresh and try again.'}}
      if(!Array.isArray(edit?.expected)||!Array.isArray(edit.photos)||edit.expected.length>6||edit.photos.length>6)
        return {error:'Choose up to six job photos.'}
      const {data:saved,error}=await supabase.rpc('save_job_with_private_photos',{p_job:id,p_details:details,p_expected:edit.expected,p_photos:edit.photos})
      if(error||saved!==id)return {error:'Could not save the job and photos. The job may have changed, or a photo may need uploading again. Your changes are kept.'}
    }else{
      const {data:rows,error}=await supabase.from('jobs').update({...details,...areaPatch}).eq('id',id).eq('requester_id',user.id).eq('status','open').select('id')
      if(error || !rows?.length)return {error:'Could not save. The job may have changed or been accepted. Your changes remain in the form; refresh its status before retrying.'}
    }
    // Tidy the card thumbnails of photos removed in this edit (missing ones are fine).
    const removed=removedThumbPaths(current?.photos,input.value.photos,'job-photos')
    if(removed.length){try{await supabase.storage.from('job-photos').remove(removed)}catch{/* ignore */}}
  }else if(photoRequired){
    let gallery:unknown=[]
    try{gallery=JSON.parse(text(data,'new_private_gallery') || '[]')}catch{return {error:'Could not read the selected photos.'}}
    if(!Array.isArray(gallery)||gallery.length>5)return {error:'Choose up to six job photos.'}
    const {data:published,error}=await supabase.functions.invoke<{id:string}>('job-primary-media?action=publish',{
      body:{draftId:id,checksum:primaryChecksum,details:{...job,category:await resolveCategory()},
        gallery,providerId:invite||null,publicListing:!invite||data.get('also_public')==='on'},
      timeout:30000,
    })
    if(error||published?.id!==id){
      const saved=await supabase.from('jobs').select('id').eq('id',id).eq('requester_id',user.id).maybeSingle()
      if(saved.error||!saved.data)return {error:'Could not confirm publication. Check Jobs before retrying from this draft.'}
    }
  }else if(invite){
    const result=await supabase.rpc('create_invited_job',{p_job_id:id,p_details:{...input.value,category:await resolveCategory(),area_polygon:!moved?current?.area_polygon || null:null,area_hectares:!moved?current?.area_hectares ?? null:null,repeated_from_job_id:source || null},p_provider_id:invite,p_public:data.get('also_public')==='on'})
    if(result.error)return {error:'Could not create the job and invitation. Your draft is kept. Check that the provider is still available and try again.'}
  }else{
    // A retry uses the same draft id, so a lost response cannot create a second job.
    const {data:existing,error:lookupError}=await supabase.from('jobs').select('id').eq('id',id).eq('requester_id',user.id).maybeSingle()
    if(lookupError)return failed()
    if(!existing){
      const {error}=await supabase.from('jobs').insert({...input.value,...(revision?{relist_after_pause:revision}:{}),category:await resolveCategory(),area_polygon:!moved?current?.area_polygon || null:null,area_hectares:!moved?current?.area_hectares ?? null:null,id,requester_id:user.id,status:'open',visibility:'public',recurrence_frequency:'one_time',repeated_from_job_id:source || null})
      if(error){
        // The insert may have committed even if the response was lost.
        const {data:created,error:retryError}=await supabase.from('jobs').select('id').eq('id',id).eq('requester_id',user.id).maybeSingle()
        if(retryError||!created)return failed()
      }
    }
  }
  let propertyLinkFailed=false
  if(!editing&&propertyOrigin){
    try{await linkPostedPropertyJob(supabase,propertyOrigin,user.id,id)}catch{propertyLinkFailed=true}
    revalidatePath('/property-network')
  }
  for(const path of ['/','/jobs','/jobs/'+id,'/activity','/activity/job/'+id+'/manage'])revalidatePath(path)
  // Navigate from the server so success cannot be lost to a client remount or
  // reload — the browser lands on the job page in the same response.
  redirect('/jobs/'+id+(editing?'?edited=1':'?posted=1')+(propertyLinkFailed?'&propertyLinkFailed=1&propertyArea='+encodeURIComponent(propertyOrigin!.area):''))
}

// Records the post-job ease rating shown on the "Job posted" screen. Feedback is
// optional and must never block the user, so this swallows every error and
// returns nothing — the client dismisses the prompt regardless.
export async function sendFlowFeedback(input:{subjectId:string;ease:number;comment:string}):Promise<void>{
 try{
  const {supabase,user}=await requireProvider()
  const check=validateFlowFeedback({ease:input.ease,comment:input.comment})
  if(!check.ok)return
  await supabase.from('flow_feedback').insert({user_id:user.id,flow:'post_job',subject_id:validId(input.subjectId)?input.subjectId:null,ease:check.value.ease,comment:check.value.comment,platform:'web',app_version:null})
 }catch{/* feedback must never block the user */}
}

export async function removeJob(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase,user}=await requireProvider(),id=text(data,'job_id')
 if(!validId(id) || data.get('confirmed')!=='on')return {error:'Confirm that you want to permanently delete this job.'}
 const {data:job,error}=await supabase.from('jobs').select('id,status').eq('id',id).eq('requester_id',user.id).single()
 const {count,error:offerError}=await supabase.from('bids').select('id',{count:'exact',head:true}).eq('job_id',id)
 if(error || offerError || !job || !jobOwnerActions(job.status,count ?? 1).delete)return {error:'This job cannot be deleted. Open jobs with offers must be cancelled first. Refresh its status.'}
 const result=await supabase.rpc('delete_managed_job',{p_job_id:id})
 if(result.error)return failed()
 revalidatePath('/');revalidatePath('/activity');revalidatePath('/jobs');redirect('/activity?view=history')
}
export async function changeOffer(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase,user}=await requireProvider(),id=text(data,'offer_id'),intent=text(data,'intent')
 const {data:offer,error}=await supabase.from('bids').select('id,job_id,status,provider_id,available_from').eq('id',id).eq('provider_id',user.id).single()
 if(error || !offer || offer.status!=='pending')return {error:'This offer has changed. Refresh before trying again.'}
 const {data:job,error:jobError}=await supabase.from('jobs_public').select('status,materials_type').eq('id',offer.job_id).single()
 if(jobError || job?.status!=='open')return {error:'This job is no longer accepting changes to offers.'}
 if(!['edit','withdraw'].includes(intent))return {error:'Choose an offer action.'}
 if(intent==='withdraw' && data.get('confirmed')!=='on')return {error:'Confirm that you want to withdraw this offer.'}
 const input=intent==='edit'?offerInput(data,job.materials_type==='provider',offer.available_from):null
 if(input&&!input.ok)return {error:input.error}
 const result=intent==='edit'&&input?.ok?await supabase.rpc('update_pending_job_offer_details',{p_offer_id:id,p_details:input.value}):await supabase.rpc('change_pending_job_offer',{p_offer_id:id,p_intent:'withdraw',p_amount:null,p_message:null})
 if(result.error)return {error:'Could not change your offer. The job may have been accepted or closed. Refresh and try again.'}
 // '/' too: a withdrawn offer leaves Home's "You offered" count.
 revalidatePath('/jobs/'+offer.job_id);revalidatePath('/activity');revalidatePath('/');return {error:'',success:intent==='withdraw'?'Offer withdrawn.':'Offer updated.'}
}

// Provider: record how they'd like to be paid and post the message into the job
// thread. The RPC enforces that only the accepted provider can call it.
export async function setJobPaymentMethod(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider()
 const bidId=text(data,'bid_id'),jobId=text(data,'job_id'),method=text(data,'method'),message=text(data,'message')
 if(!validId(bidId))return failed()
 if(!['bank_transfer','cash','invoice','agreed'].includes(method))return {error:'Choose how you would like to be paid.'}
 if(message.length>2000)return {error:'Keep the message to 2,000 characters.'}
 const {error}=await supabase.rpc('set_job_payment_method',{p_bid:bidId,p_method:method,p_message:message})
 if(error)return {error:'Could not save the payment method. Refresh and try again.'}
 if(validId(jobId))revalidatePath('/jobs/'+jobId)
 revalidatePath('/activity');revalidatePath('/')
 return {error:'',success:'Payment details sent to the requester.'}
}

// Save latency (fence test, Dec 2026: 3–7 s per save). With LOG_TIMINGS=1 in
// the server's environment each step logs "[timing] <label> <ms>ms" (Vercel →
// Logs). Inline, not a shared module, so the tests' strict import maps hold.
async function timed<T>(label:string,work:PromiseLike<T>):Promise<T>{
 const started=Date.now()
 try{return await work}finally{if(globalThis.process?.env?.LOG_TIMINGS==='1')console.info('[timing] '+label+' '+(Date.now()-started)+'ms')}
}
// Provider: confirm the job — arrival time + how to get paid, in one step.
export async function confirmJob(_:ActionState,data:FormData):Promise<ActionState & {arrivalStart?:string}>{
 const {supabase}=await timed('confirmJob.requireProvider',requireProvider())
 const bidId=text(data,'bid_id'),jobId=text(data,'job_id'),arrival=text(data,'arrival'),method=text(data,'method')||'agreed',message=text(data,'message'),note=text(data,'note')
 if(!validId(bidId))return failed()
 if(!['bank_transfer','cash','invoice','agreed'].includes(method))return {error:'Choose how you would like to be paid.'}
 if(note.length>500)return {error:'Keep the note to 500 characters.'}
 const when=new Date(arrival)
 if(Number.isNaN(when.getTime())||when.getTime()<=Date.now())return {error:'Choose an arrival time in the future.'}
 if(message.length>2000)return {error:'Keep the message to 2,000 characters.'}
 const {error}=await timed('confirmJob.rpc confirm_job',supabase.rpc('confirm_job',{p_bid:bidId,p_arrival:when.toISOString(),p_method:method,p_message:message,p_note:note||null}))
 if(error)return {error:'Could not confirm the job. Refresh and try again.'}
 if(validId(jobId))revalidatePath('/jobs/'+jobId)
 revalidatePath('/activity');revalidatePath('/')
 return {error:'',success:'Job confirmed.',arrivalStart:when.toISOString()}
}

// Provider: change just the arrival time later (reuses the arrival RPC).
export async function changeJobArrival(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider()
 const jobId=text(data,'job_id'),arrival=text(data,'arrival')
 const when=new Date(arrival)
 if(Number.isNaN(when.getTime())||when.getTime()<=Date.now())return {error:'Choose an arrival time in the future.'}
 const end=new Date(when.getTime()+30*60000)
 const {error}=await supabase.rpc('set_work_arrival_window',{p_job_id:jobId,p_booking_id:null,p_start:when.toISOString(),p_end:end.toISOString()})
 if(error)return {error:'Could not update the arrival time. Refresh and try again.'}
 if(validId(jobId))revalidatePath('/jobs/'+jobId)
 revalidatePath('/activity');revalidatePath('/')
 return {error:'',success:'Arrival time updated.'}
}

// Either party of the accepted offer: mark payment as all taken care of (or
// undo it). The RPC enforces who can call it and tells the other person.
export async function markJobPaymentSorted(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await timed('payment.requireProvider',requireProvider())
 const bidId=text(data,'bid_id'),jobId=text(data,'job_id'),bookingId=text(data,'booking_id'),undo=data.get('undo')==='true'
 if(!validId(bookingId)&&!validId(bidId))return failed()
 const {error}=await supabase.rpc('work_price_action',{
  p_booking:bookingId||null,p_bid:bidId||null,p_action:undo?'undo':'receive',
  p_amount:undo?null:text(data,'amount'),p_day:undo?null:text(data,'day')})
 if(error)return {error:'Check the amount and payment date, then refresh to see if the price changed.'}
 if(validId(bookingId))revalidatePath('/bookings/'+bookingId)
 if(validId(jobId))revalidatePath('/jobs/'+jobId)
 revalidatePath('/activity');revalidatePath('/')
 // Must match paymentAcknowledgement.sorted / .removed (the card compares them).
 return {error:'',success:undo?'Payment received removed.':'Payment received ✓'}
}
export async function jobQuestion(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase,user}=await requireProvider(),id=text(data,'job_id'),questionId=text(data,'question_id'),parentId=text(data,'parent_id'),content=text(data,questionId?'answer':'question')
 if(!validId(id)||!content||content.length>2000)return {error:'Write a question or answer of up to 2,000 characters.'}
 const {data:job,error}=await supabase.from('jobs_public').select('id,status,requester_id').eq('id',id).single()
 if(error || !job || job.status!=='open')return {error:'This job is no longer open for questions. Refresh its status.'}
 if(questionId){
   if(!validId(questionId)||job.requester_id!==user.id)return {error:'Only the job owner can answer this question.'}
   const result=await supabase.from('job_questions').update({answer:content,answered_by:user.id,answered_at:new Date().toISOString()}).eq('id',questionId).eq('job_id',id).select('id')
   if(result.error || !result.data?.length)return failed()
 }else{
   if(job.requester_id===user.id)return {error:'Use the answer form to reply to a question on your job.'}
   // A follow-up goes under your own question; the database checks it is yours (20261216090000).
   if(parentId&&!validId(parentId))return failed()
   const result=await supabase.from('job_questions').insert({job_id:id,asker_id:user.id,question:content,...(parentId?{parent_id:parentId}:{})})
   if(result.error)return result.error.code==='42501'||result.error.code==='22023'?{error:result.error.message||'Could not save.'}:failed()
 }
 revalidatePath('/jobs/'+id);return {error:'',success:questionId?'Answer saved.':parentId?'Follow-up posted.':'Question posted.'}
}
// Your own question: edit it while it has no answer, or remove it. The
// database (edit_job_question / remove_job_question) checks you asked it and
// that an edited question is still unanswered; neither sends a notification.
const questionRpcError=(error:{code?:string;message?:string}|null)=>error?.code==='42501'||error?.code==='22023'?{error:error.message||'Could not save.'}:failed()
export async function editJobQuestion(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider(),id=text(data,'job_id'),questionId=text(data,'question_id'),content=text(data,'question')
 if(!validId(id)||!validId(questionId))return failed()
 const invalid=questionTextError(content)
 if(invalid)return {error:invalid}
 const {error}=await supabase.rpc('edit_job_question',{p_question_id:questionId,p_question:content})
 if(error){revalidatePath('/jobs/'+id);return questionRpcError(error)}
 revalidatePath('/jobs/'+id);return {error:'',success:'Question saved.'}
}
export async function removeJobQuestion(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider(),id=text(data,'job_id'),questionId=text(data,'question_id')
 if(!validId(id)||!validId(questionId))return failed()
 const {error}=await supabase.rpc('remove_job_question',{p_question_id:questionId})
 if(error)return questionRpcError(error)
 revalidatePath('/jobs/'+id);return {error:'',success:'Question removed.'}
}
// "Not interested" (shared/notInterested): private to you; the requester isn't told.
// RLS (20261215090000) lets you pass on any job that isn't yours; Undo deletes your row.
export async function passOnJob(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase,user}=await requireProvider(),id=text(data,'job_id')
 if(!validId(id))return failed()
 const [{data:job,error},{data:offer}]=await Promise.all([supabase.from('jobs_public').select('id,status,requester_id').eq('id',id).maybeSingle(),
  supabase.from('bids').select('id').eq('job_id',id).eq('provider_id',user.id).maybeSingle()])
 if(error||!job||!canPassOnJob({own:job.requester_id===user.id,hasOffer:!!offer,status:job.status}))return {error:'This job is no longer open. Refresh its status.'}
 const result=await supabase.from('job_answer_checks').upsert({provider_id:user.id,job_id:id,choice:PASSED_CHOICE},{onConflict:'provider_id,job_id'})
 if(result.error)return failed()
 revalidatePath('/jobs/'+id);revalidatePath('/');return {error:'',success:NOT_INTERESTED.passed+'.'}
}
export async function undoPassOnJob(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase,user}=await requireProvider(),id=text(data,'job_id')
 if(!validId(id))return failed()
 const result=await supabase.from('job_answer_checks').delete().eq('provider_id',user.id).eq('job_id',id).eq('choice',PASSED_CHOICE)
 if(result.error)return failed()
 revalidatePath('/jobs/'+id);revalidatePath('/');return {error:'',success:''}
}

export async function sendOffer(_: ActionState, data: FormData): Promise<ActionState> {
  const { supabase, user } = await timed('sendOffer.requireProvider',requireProvider())
  const id = text(data,'job_id')
  // The job and your existing offers in one round (both only need the id).
  const [{ data: job, error: jobError }, existing] = await timed('sendOffer.checks',Promise.all([
    supabase.from('jobs_public').select('id,requester_id,status,materials_type').eq('id',id).single(),
    supabase.from('bids').select('id').eq('job_id',id).eq('provider_id',user.id).in('status',['pending','accepted']),
  ]))
  if (jobError || !job || job.status !== 'open' || job.requester_id === user.id) return {error:'This job is no longer accepting your offers. Refresh to see its current status.'}
  const input=offerInput(data,job.materials_type==='provider')
  if(!input.ok)return {error:input.error}
  if (existing.error) return failed()
  if (existing.data?.length) return {error:'You already have an offer on this job. You can track it in Activity.'}
  const sendId=text(data,'draft_send_id')
  if(sendId&&(!validId(sendId)||text(data,'draft_owner')!==user.id))return {error:'Sign in again and reopen your offer draft.'}
  const { error } = await timed('sendOffer.insert',supabase.from('bids').insert({...(sendId?{id:sendId}:{}),...input.value,job_id:id,provider_id:user.id,status:'pending'}))
  if (error) {
    if(!sendId)return {error:'Could not send your offer. Your details are kept. Please try again.'}
    const saved=await supabase.from('bids').select('id').eq('id',sendId).eq('provider_id',user.id).eq('job_id',id).maybeSingle()
    if(saved.error||!saved.data)return {error:'Could not confirm your offer. Check Activity before retrying from this draft.'}
  }
  // Home's "Your patch this week" counts your offers.
  revalidatePath('/jobs/'+id)
  revalidatePath('/activity')
  revalidatePath('/')
  redirect('/jobs/'+id+'?offered=1')
}

export async function acceptOffer(_: ActionState, data: FormData): Promise<ActionState> {
  const { supabase } = await timed('acceptOffer.requireProvider',requireProvider())
  const id=text(data,'offer_id')
  let jobId:string
  try{
    // accept_job_offer checks everything the old pre-reads did (you own the
    // job, it is still open, the offer is still pending), so it runs straight
    // away; the offer's job id (fixed once sent) is read in the same round.
    const [{data:bid,error},result]=await timed('acceptOffer.rpc accept_job_offer',Promise.all([
      supabase.from('bids').select('id,job_id').eq('id',id).maybeSingle(),
      supabase.rpc('accept_job_offer',{p_offer_id:id}),
    ]))
    if(result.error){
      const message=String(result.error.message||'')
      if(/Only the requester|no longer open|no longer pending|unavailable/.test(message))return {error:'This job is no longer accepting offers.'}
      throw result.error
    }
    if(error||!bid)throw error||new Error('offer')
    jobId=bid.job_id
  }catch{return {error:'Could not confirm that the offer was accepted. Refresh to check before trying again.'}}
  revalidatePath('/')
  revalidatePath('/jobs/'+jobId)
  redirect('/jobs/'+jobId+'?accepted=1')
}

type RequestResult = ActionState & {sent?:string; saved?:import('@shared/bookingRecovery').SavedRequest; uncertain?:boolean}

export async function checkBookingRequest(service:string, request:string, member:string):Promise<RequestResult>{
  const auth=await requireProvider()
  return lookupBookingRequest(auth,service,request,member)
}

async function lookupBookingRequest({supabase,user}:Awaited<ReturnType<typeof requireProvider>>,service:string,request:string,member:string):Promise<RequestResult>{
  if(user.id!==member||!validId(service)||!validId(request))return {error:'Check your account and reload this page.',uncertain:true}
  const {data,error}=await supabase.from('bookings').select('id,quantity,scheduled_date,option_label,status')
    .eq('id',request).eq('requester_id',user.id).eq('service_id',service).maybeSingle()
  if(error)return {error:'Could not check your request. Retry when connected.',uncertain:true}
  return data?{error:'',saved:data}:{error:''}
}

export async function requestBooking(_:ActionState,data:FormData):Promise<RequestResult>{
  const {PAUSED_REQUEST_MESSAGE, isPausedRequestError, listingBookingsPaused}=await import('@shared/listingAvailability')
  const auth=await requireProvider()
  const {supabase,user}=auth,id=text(data,'service_id'),requestId=text(data,'request_id'),location=text(data,'location'),quantity=Number(text(data,'quantity'))
  if(!validId(id)||!validId(requestId)||!Number.isFinite(quantity)||quantity<=0||quantity>10000000)return {error:'Choose a valid offering and a positive quantity.'}
  if(text(data,'member_id')!==user.id)return {error:'Your account changed. Reload before sending.'}
  const recover=()=>lookupBookingRequest(auth,id,requestId,user.id)
  const existing=await recover()
  if(existing.saved||existing.error)return existing
  const notes=text(data,'notes'),locationNote=text(data,'location_note'),schedule=text(data,'schedule_type'),date=text(data,'date'),lat=text(data,'latitude'),lng=text(data,'longitude')
  if(notes.length>5000)return {error:'Keep notes to 5,000 characters and arrival directions to 2,000.'}
  const isoDate=schedule==='specific'?parseNzDate(date):null
  if(!['asap','flexible','specific'].includes(schedule)||(schedule==='specific'&&!isoDate))return {error:'Choose a valid preferred date or flexible timing.'}
  const {data:s,error}=await supabase.from('services_public').select('*').eq('id',id).single()
  if(error)return failed()
  if(s && listingBookingsPaused(s)){
    const retry=await recover()
    if(retry.saved||retry.error)return retry
    return {error:PAUSED_REQUEST_MESSAGE}
  }
  if(!s||!s.is_active||s.closed_at||s.provider_id===user.id||['for_sale','lease'].includes(s.kind))return {error:'This offering is unavailable for booking requests. Go back to the offering to check its status.'}
  let locationFields
  try{locationFields=bookingLocationFields(s.kind,{location,latitude:lat,longitude:lng,note:locationNote})}catch(error){return {error:error instanceof Error?error.message:'Check the booking location.'}}
  if(text(data,'pricing_revision')!==pricingRevision(s))return {error:'The pricing or terms changed. Go back to the offering and review the latest details before sending your request.'}
  const active=await supabase.from('bookings').select('id').eq('service_id',id).eq('requester_id',user.id).in('status',['pending','quote_sent','confirmed','in_progress','awaiting_completion','cancellation_requested'])
  if(active.error)return failed()
  if(active.data?.length)return {error:'You already have an active request for this offering. Open Activity to view it.'}
  let snapshot
  try{
    const {bookingQuantityLimits,bookingCapacityMessage,bookingWholeHeadMessage}=await import('@shared/bookingQuantity')
    const limits=bookingQuantityLimits(selectedRate(s,text(data,'variant_index')).rate)
    if(limits.wholeHead&&!Number.isInteger(quantity))return {error:bookingWholeHeadMessage()}
    if(limits.maximum!=null&&quantity>limits.maximum)return {error:bookingCapacityMessage(limits.maximum)}
    snapshot=pricingSnapshot(s,text(data,'variant_index'),quantity)
    if(limits.wholeHead&&!Number.isInteger(snapshot.quantity))return {error:bookingWholeHeadMessage()}
    if(limits.maximum!=null&&snapshot.quantity>limits.maximum)return {error:bookingCapacityMessage(limits.maximum)}
  }catch(error){
    if(error instanceof Error&&error.message.includes('head'))return {error:error.message}
    return {error:'This rate option has changed. Go back to the offering and choose a rate again.'}
  }
  let expected
 try{const rate=selectedRate(s,text(data,'variant_index')).rate;validateGrazingQuantity(rate,quantity);expected=durationFields(rate,text(data,'expected_duration'),text(data,'expected_duration_unit'),snapshot.quantity)}catch(error){return {error:error instanceof Error?error.message:'Check expected duration.'}}
   const {bookingCost}=await import('@shared/bookingDuration')
  const cost=bookingCost(snapshot,snapshot.quantity,expected.expected_duration,expected.expected_duration_unit,snapshot.base_amount)
  const {error:saveError}=await supabase.from('bookings').insert({...expected,id:requestId,service_id:id,provider_id:s.provider_id,requester_id:user.id,status:'pending',quantity:snapshot.quantity,total_amount:cost.total ?? snapshot.base_amount ?? 0,payment_timing:s.payment_timing,pricing_snapshot:snapshot,option_label:bookingOptionLabel(s,snapshot.option_label?{label:snapshot.option_label}:null),option_price:optionPrice(snapshot.rate),...locationFields,scheduled_date:schedule==='specific'?isoDate:schedule,notes:notes||null})
  if(saveError){
    const retry=await recover()
    if(retry.saved||retry.error)return retry
    if(isPausedRequestError(saveError))return {error:PAUSED_REQUEST_MESSAGE}
    return {error:'No saved request found. Check the details and try again.'}
  }
  revalidatePath('/');revalidatePath('/activity');revalidatePath('/browse/'+id)
  return {error:'',sent:requestId}
}

export async function respondBooking(_:ActionState,data:FormData):Promise<ActionState>{
  const {supabase,user}=await requireProvider(),id=text(data,'booking_id'),intent=text(data,'intent')
  const {data:b,error}=await supabase.from('bookings').select(`${BOOKING_COLUMNS},service:services_public(pricing_type)` as unknown as '*,service:services_public(pricing_type)').eq('id',id).single()
  if(error||!b)return failed()
  if(!bookingResponseActions(b,user.id,b.service?.pricing_type || '').includes(intent))return {error:'This request has changed or the action is unavailable to you. Refresh to see its current state.'}
  let patch:Record<string,unknown>={}
  if(intent==='confirm')patch={status:'confirmed'}
  if(intent==='quote'){
    if(text(data,'expected_quote_sent_at')!==(b.quote_sent_at || ''))return {error:'The quote changed on another device. Refresh before updating it.'}
    const amount=Number(text(data,'amount')),notes=text(data,'notes')
    if(!Number.isFinite(amount)||amount<=0||amount>10000000||notes.length>5000)return {error:'Enter a positive quote up to $10,000,000 and notes up to 5,000 characters.'}
    patch={status:'quote_sent',quote_amount:amount,total_amount:amount,quote_notes:notes || null,quote_sent_at:new Date().toISOString()}
  }
  if(intent==='decline')patch={status:'declined'}
  if(intent==='accept'){
    if(text(data,'quote_amount')!==String(b.quote_amount)||text(data,'quote_sent_at')!==(b.quote_sent_at || ''))return {error:'The quote has changed. Refresh and review the latest amount and notes before accepting.'}
    patch={status:'confirmed',quote_accepted_at:new Date().toISOString()}
  }
  let query=supabase.from('bookings').update(patch).eq('id',id).eq('status',b.status)
  if(intent==='accept')query=query.eq('quote_amount',b.quote_amount)
  if(intent==='accept'||intent==='quote')query=b.quote_sent_at?query.eq('quote_sent_at',b.quote_sent_at):query.is('quote_sent_at',null)
  const result=await query.select('id')
  if(result.error||!result.data?.length)return {error:'Could not save. This request or quote may have changed. Refresh and try again.'}
  revalidatePath('/');revalidatePath('/activity');revalidatePath('/activity/booking/'+id+'/manage');revalidatePath('/browse/'+b.service_id)
  // Accepting removes the form, so say it on the booking page instead.
  if(intent==='confirm'){revalidatePath('/bookings/'+id);redirect('/bookings/'+id+'?accepted=1')}
  return {error:'',success:intent==='quote'?'Quote sent for the requester to review.':intent==='decline'?'Request declined.':intent==='confirm'?'Booking accepted. The requester has been notified. Use Chat to agree the remaining arrangements.':'Quote accepted. Use Chat to agree the remaining arrangements.'}
}
