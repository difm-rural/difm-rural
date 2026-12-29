'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireProvider } from '@/lib/auth'
import { loadActivityWork } from '@/lib/activity-data'
import { workActions, workRole, type WorkAction } from '@/lib/activity-policy'
import type { ActionState } from '@/components/action-form'

const value=(data:FormData,key:string)=>String(data.get(key) || '').trim()
// Save latency (fence test, Dec 2026: 3–7 s per save). With LOG_TIMINGS=1 in
// the server's environment each step logs "[timing] <label> <ms>ms" (Vercel →
// Logs). Inline, not a shared module, so the tests' strict import maps hold.
async function timed<T>(label:string,work:PromiseLike<T>):Promise<T>{
 const started=Date.now()
 try{return await work}finally{if(globalThis.process?.env?.LOG_TIMINGS==='1')console.info('[timing] '+label+' '+(Date.now()-started)+'ms')}
}
export async function manageArrangement(_:ActionState,data:FormData):Promise<ActionState>{
  const started=performance.now()
  const {supabase,user}=await timed('manage.requireProvider',requireProvider())
  const authenticated=performance.now()
  let checked=authenticated,written=authenticated
  const id=value(data,'id'),kind=value(data,'kind'),intent=value(data,'intent') as WorkAction
  if(!['job','booking'].includes(kind))return {error:'Please reopen this arrangement from Activity.'}
  // Completing a booking goes back to the booking page with a banner (?step=completed).
  let completedBooking=false, withdrewFromJob=false
  try {
    const work=await timed('manage.loadActivityWork',loadActivityWork(supabase,kind as 'job'|'booking',id))
    checked=written=performance.now()
    if(!work || intent==='review' || !workActions(work,user.id).includes(intent))return {error:'This arrangement has changed or this action is unavailable to you. Refresh and try again.'}
    const reason=value(data,'reason'),note=value(data,'note')
    if(['cancel','withdraw','request_cancel','withdraw_job'].includes(intent) && !reason)return {error:'Choose a reason before continuing.'}
    if(intent==='complete'){
      const total=value(data,'final_total'),agreed=!!total && data.get('agreed_total')===total
      if(total&&!/^\d{1,8}(?:\.\d{1,2})?$/.test(total))return {error:'Enter the full amount in dollars and cents.'}
      if(total&&!agreed)return {error:'Confirm the final total was agreed with the customer.'}
      const details={p_note:value(data,'completion_note'),p_total:total?Number(total):null,p_agreed:agreed}
      const day=value(data,'work_date')
      if(kind==='booking'){
        if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return {error:'Choose the day the work was done.'}
        if(total&&(Number(total)<=0||Number(total)>=1000000))return {error:'Enter a booking total between $0.01 and $999,999.99.'}
      }
      const {error}=kind==='job'
        ? await supabase.rpc('finish_job',{p_job:id,...details})
        : await supabase.rpc('finish_booking',{p_booking:id,p_day:day,...details})
      if(error)throw error
      completedBooking=kind==='booking'
    }else if(intent==='withdraw_job'){
      const {error}=await supabase.rpc('withdraw_from_accepted_job',{p_job_id:id,p_reason:note?reason+' ('+note.slice(0,300)+')':reason})
      if(error)throw error
      withdrewFromJob=true
    }else if(['close_grazing','relist_grazing'].includes(intent)){
      const {error}=await supabase.rpc('complete_grazing_arrangement',{p_booking_id:id,p_relist:intent==='relist_grazing'})
      if(error)throw error
    }else if(intent==='relist'){
      const {data:rows,error}=await supabase.from('services').update({is_active:true,closed_at:null}).eq('id',work.serviceId!).eq('provider_id',user.id).not('closed_at','is',null).select('id')
      if(error)throw error
      if(!rows?.length)return {error:'This offering has already changed. Refresh to see its current state.'}
    }else{
      const status=intent==='request_cancel'?'cancellation_requested':intent==='withdraw'?'withdrawn':'cancelled'
      const patch={status,...(['cancel','withdraw','request_cancel'].includes(intent)?{cancellation_reason:reason,cancellation_note:note || null}:{})}
      const {data:rows,error}=await timed('manage.update '+kind+' '+intent,supabase.from(kind==='job'?'jobs':'bookings').update(patch).eq('id',id).eq('status',work.status).select('id'))
      if(error)throw error
      if(!rows?.length)return {error:'The arrangement has already changed. Refresh to see its current state.'}
    }
    written=performance.now()
    revalidatePath('/');revalidatePath('/activity');revalidatePath('/listings');revalidatePath('/browse')
    revalidatePath('/activity/'+kind+'/'+id+'/manage');revalidatePath(kind==='job'?'/jobs/'+id:'/bookings/'+id)
    if(completedBooking)return {error:'',success:'Booking completed.'}
    return {error:'',success:kind==='job'&&intent==='complete'?'Job completed.':intent==='request_cancel'?'Cancellation requested. The provider needs to confirm.':intent==='relist'?'Your offering is live again.':intent==='relist_grazing'?'Grazing booking completed. The booking is complete and your grazing is available for new requests. Both parties can leave reviews.':intent==='close_grazing'?'Grazing booking completed. The booking is complete and your grazing is now closed to new requests. Both parties can leave reviews.':'Saved. The arrangement has been updated.'}
  }catch{return {error:'Could not save this change. Check your connection, refresh and try again.'}}
  finally{
    // Same shape as the review action's log: find where a slow save spends its time in Vercel logs.
    const end=performance.now()
    if(end-started>=3000)console.warn('Slow manage action',{kind,intent,authMs:Math.round(authenticated-started),
      lookupMs:Math.round(checked-authenticated),writeMs:Math.round(written-checked),remainingMs:Math.round(end-written)})
    // redirect() throws, so it runs here, after the try/catch has returned its result.
    if(withdrewFromJob)redirect('/jobs/'+encodeURIComponent(id))
    if(completedBooking)redirect('/bookings/'+encodeURIComponent(id)+'?step=completed')
  }
}

export async function reviewArrangement(_:ActionState,data:FormData):Promise<ActionState>{
  const started=performance.now()
  const {supabase,user}=await requireProvider()
  const authenticated=performance.now()
  const kind=value(data,'kind'),id=value(data,'id'),rating=Number(value(data,'rating')),comment=value(data,'comment')
  if(!['job','booking'].includes(kind) || !Number.isInteger(rating) || rating<1 || rating>5)return {error:'Choose a rating from 1 to 5.'}
  let checked=authenticated
  let written=authenticated
  try{
    const column=kind==='job'?'job_id':'booking_id'
    const [work,{data:reviews,error:loadError}]=await Promise.all([
      loadActivityWork(supabase,kind as 'job'|'booking',id),
      supabase.from('reviews').select('id,reviewer_role').eq(column,id).eq('reviewer_id',user.id),
    ])
    checked=written=performance.now()
    if(!work || !workActions(work,user.id).includes('review'))return {error:'Reviews are available to the participants after the arrangement is completed.'}
    const role=workRole(work,user.id)!,other=role==='provider'?work.requesterId:work.providerId
    if(loadError)throw loadError
    const matching=reviews?.filter(review=>review.reviewer_role===role) || []
    if(matching.length>1)throw new Error('Multiple reviews for participant role')
    const existing=matching[0]
    const payload={job_id:kind==='job'?id:null,booking_id:kind==='booking'?id:null,reviewer_id:user.id,reviewee_id:other,reviewer_role:role,reviewee_role:role==='provider'?'requester':'provider',rating,comment:comment || null,updated_at:new Date().toISOString()}
    const result=existing?await supabase.from('reviews').update(payload).eq('id',existing.id).eq('reviewer_id',user.id).select('id'):await supabase.from('reviews').insert(payload).select('id')
    written=performance.now()
    if(result.error)throw result.error
    if(!result.data?.length)return {error:'Your review could not be saved. Refresh and try again.'}
    revalidatePath('/activity');revalidatePath('/activity/'+kind+'/'+id+'/manage');revalidatePath((kind==='job'?'/jobs/':'/bookings/')+id)
    if(other)revalidatePath('/people/'+other+'/reviews')
  }catch{return {error:'Could not confirm that your review was saved. Refresh to check before trying again.'}}
  finally{
    const end=performance.now()
    if(end-started>=5000)console.warn('Slow review action', {
      kind, authMs:Math.round(authenticated-started), lookupMs:Math.round(checked-authenticated),
      writeMs:Math.round(written-checked), remainingMs:Math.round(end-written),
    })
  }
  // redirect() throws, so it must sit outside the try/catch.
  redirect((kind==='job'?'/jobs/':'/bookings/')+encodeURIComponent(id)+'?reviewed=1#reviews')
}
