import {savedTerms} from '@shared/bookingRecovery'
import {repeatBooking} from '@shared/repeatWork'
import {validId} from '@/lib/job-input'
import Link from '@/components/navigation-link'
import {notFound} from 'next/navigation'
import {requireProvider} from '@/lib/auth'
import {AppShell} from '@/components/app-shell'
import {RequestForm} from './request-form'
import {addOnDisplay} from '@shared/listingPricing'
import {selectedRate} from '@/lib/booking-detail'
import {listingAvailability, ESTIMATED_TIMING_NOTE, PAUSED_REQUEST_MESSAGE} from '@shared/listingAvailability'
import {bookingQuantityLimits} from '@shared/bookingQuantity'
export default async function RequestPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{quantity?:string;variant?:string;again?:string}>}){
 const {id}=await params,{quantity,variant='',again}=await searchParams
 const query=new URLSearchParams({variant});if(quantity)query.set('quantity',quantity);if(again)query.set('again',again)
 const {supabase,user,profile}=await requireProvider('/browse/'+id+'/request?'+query)
 const {data:s,error}=await supabase.from('services_public').select('*').eq('id',id).eq('is_active',true).is('closed_at',null).maybeSingle()
 if(error)throw new Error('Could not load pricing.');if(!s||s.provider_id===user.id||['for_sale','lease'].includes(s.kind)){
  if(!again)notFound()
  return <AppShell providerName={profile?.full_name||'Member'}><section className="page"><h1>Booking unavailable</h1><p>This offering is no longer taking requests.</p><Link href="/browse">Find local help</Link></section></AppShell>
 }
 const {data:active,error:activeError}=await supabase.from('bookings').select('id,status,quantity,scheduled_date,option_label').eq('service_id',id).eq('requester_id',user.id).in('status',['pending','quote_sent','confirmed','in_progress','awaiting_completion','cancellation_requested'])
 const availability=listingAvailability(s)
 let repeat:ReturnType<typeof repeatBooking>|undefined
 let previousAddress=''
 if(again){
  if(!validId(again))notFound()
  const {data:old,error:readError}=await supabase.from('bookings')
   .select('status,requester_id,provider_id,service_id,quantity,option_label,pricing_snapshot,expected_duration,expected_duration_unit,private_location:booking_private_locations(location_name)')
   .eq('id',again).eq('requester_id',user.id).eq('service_id',id).eq('status','completed').maybeSingle()
  if(readError)throw new Error('Could not check the previous booking. Please try again.')
  if(!old)notFound()
  repeat=repeatBooking(old,s,user.id)
  const exact=Array.isArray(old.private_location)?old.private_location[0]:old.private_location
  previousAddress=exact?.location_name||''
 }
 let index=repeat?.ok?String(repeat.index??''):variant,invalid=false
 try{selectedRate(s,index)}catch{index='';invalid=true}
 const requested=repeat?.ok?repeat.quantity:Number(quantity),limits=bookingQuantityLimits(selectedRate(s,index).rate),initialQuantity=Number.isFinite(requested)?requested:limits.minimum
 return <AppShell providerName={profile?.full_name || 'Member'}><section className="page work-page"><Link className="card-link" href={'/browse/'+id}>Back to offering</Link><h1>Review your request</h1><h2>{s.title}</h2>
 {again&&<Link className="card-link" href={'/bookings/'+again}>Original booking</Link>}
 {activeError?<p role="alert">Could not check your existing requests. Refresh before sending another request.</p>:active?.length?<div className="card"><h2>You already have an active request</h2>{active.map(b=><p key={b.id}>{savedTerms(b)} <Link href={'/bookings/'+b.id} className="card-link">View your request →</Link></p>)}</div>:availability.paused?<p role="status">{PAUSED_REQUEST_MESSAGE}</p>:repeat&&!repeat.ok?<div className="card"><p role="alert">{repeat.message}</p><Link href={'/browse/'+id}>Review offering</Link></div>:<>
 {repeat?.ok&&<p role="status">{repeat.message}</p>}
 {availability.lead&&<p><strong>{availability.lead}</strong>{availability.estimate&&<>. {ESTIMATED_TIMING_NOTE}</>}</p>}
 {invalid&&<p role="alert">That rate option is unavailable. Review the standard rate or choose another option below.</p>}
 {s.pricing_terms&&<section className="card"><h3>Pricing terms</h3><p className="work-description">{s.pricing_terms}</p></section>}
 {!!s.pricing_add_ons?.length&&<section className="card"><h3>Extra charges — not included in the estimate</h3>{s.pricing_add_ons.map((a:Parameters<typeof addOnDisplay>[0],i:number)=><p key={i}>{addOnDisplay(a)}</p>)}</section>}
 <RequestForm member={user.id} listing={s} requestId={crypto.randomUUID()} initialVariant={index} initialQuantity={initialQuantity} initialDuration={repeat?.ok?repeat.duration:''} previousAddress={previousAddress}/>
 </>}
 </section></AppShell>
}
