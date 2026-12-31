'use client'
import {bookingCost,GRAZING_WEEKS,durationPolicy,durationEstimate,durationLabel,DURATION_AGREEMENT} from '@shared/bookingDuration'
import {ARRIVAL_DIRECTIONS_HINT,BOOKING_LOCATION_PRIVACY,BOOKING_NOTES_HINT,BOOKING_NOTES_PRIVACY,bookingLocationPolicy,bookingPublicArea} from '@shared/bookingLocation'
import {readableRate} from '@shared/findLocalHelp'
import {DateInput} from '@/components/date-input'
import {nzToday} from '@shared/postingDates'
import {addDays} from '@shared/requestedDate'
import {formatMoney as nzMoney} from '@shared/formatting'
import {useEffect,useState} from 'react'
import {ActionForm} from '@/components/action-form'
import {bookingEstimate} from '@/lib/booking-estimate'
import {bookingRequestKey,savedTerms,type SavedRequest} from '@shared/bookingRecovery'
import {requestBooking,checkBookingRequest} from '../../../work-actions'
import {variantDisplay,isValidVariant} from '@shared/listingPricing'
import {reviewBookingQuantity} from '@shared/listingEstimate'
import {bookingQuantityLimits} from '@shared/bookingQuantity'
import {selectedRate,pricingRevision,unitName,paymentCopy,type PricingListing} from '@/lib/booking-detail'
export function RequestForm({member,listing,requestId,initialVariant='',initialQuantity=1,initialDuration='',previousAddress=''}:{member:string;listing:PricingListing & {id:string;location_name?:string|null;latitude?:number|null;longitude?:number|null};requestId:string;initialVariant?:string;initialQuantity?:number;initialDuration?:string;previousAddress?:string}){
 const [id]=useState(requestId)
 const locationPolicy=bookingLocationPolicy(listing.kind)
 const [index,setIndex]=useState(initialVariant),[quantity,setQuantity]=useState(String(initialQuantity)),[schedule,setSchedule]=useState('flexible'),[date,setDate]=useState(''),[notes,setNotes]=useState(''),[duration,setDuration]=useState(()=>{const rate=selectedRate(listing,initialVariant).rate;return durationPolicy(rate).quantityIsTime?String(bookingEstimate(rate,initialQuantity).quantity):initialDuration}),[location,setLocation]=useState(''),[locationNote,setLocationNote]=useState('')
 const [coords,setCoords]=useState<{latitude:number;longitude:number}|null>(null),[locating,setLocating]=useState(false),[error,setError]=useState('')
 const choice=selectedRate(listing,index),rate=choice.rate,rules=durationPolicy(rate),requestedQuantity=rules.quantityIsTime&&duration?Number(duration):quantity,perQuantity=['hourly','day_rate','per_unit'].includes(rate.pricing_type),wholeHead=bookingQuantityLimits(rate).wholeHead,review=reviewBookingQuantity(rate,null,perQuantity?requestedQuantity:1),estimate=bookingEstimate(rate,review.ok?review.quantity:bookingQuantityLimits(rate).minimum),durationCost=durationEstimate(rate,estimate.quantity,duration,rules.unit),quote=rate.pricing_type==='quote_required',unit=unitName(rate)
 const cost=bookingCost(rate,estimate.quantity,duration,rules.unit,estimate.amount)
 function gps(){if(!navigator.geolocation){setError('GPS is unavailable in this browser. Enter the address manually.');return}setLocating(true);setError('');navigator.geolocation.getCurrentPosition(p=>{setCoords({latitude:p.coords.latitude,longitude:p.coords.longitude});setLocating(false)},()=>{setLocating(false);setError('Could not read your location. Allow location access or continue with the address.')},{timeout:15000,enableHighAccuracy:true})}
 const [saved,setSaved]=useState<SavedRequest|null>(null)
 const [checking,setChecking]=useState(false)
 const [retry,setRetry]=useState('')
 const [attempt,setAttempt]=useState<number>()
 const key=bookingRequestKey(member,listing.id)
 useEffect(()=>{
   let current=true
   let request:string|null
   try{request=localStorage.getItem(key)}catch{return}
   if(!request)return
   const pending=request
   void Promise.resolve().then(()=>{
     if(current)setChecking(true)
     return checkBookingRequest(listing.id,pending,member)
   }).then(result=>{
     if(!current)return
     if(result.saved)setSaved(result.saved)
     else if(result.error)setRetry(pending)
   },()=>{if(current)setRetry(pending)}).finally(()=>{if(current)setChecking(false)})
   return ()=>{current=false}
 },[key,listing.id,member])
 async function check(request:string){
   setChecking(true)
   try{
     const result=await checkBookingRequest(listing.id,request,member)
     if(result.error)throw new Error()
     setRetry('')
     if(result.saved)setSaved(result.saved)
     return {error:result.saved?'':'No saved request found. Review your details before sending again.'}
   }catch{
     setRetry(request)
     return {error:'Could not check your request. Retry when connected.'}
   }finally{setChecking(false)}
 }
 async function submit(state:{error:string},data:FormData){
   let request:string
   try{
     request=localStorage.getItem(key)||id
     localStorage.setItem(key,request)
   }catch{return {error:'Allow browser storage to protect your request against duplicate submissions.'}}
   setAttempt(estimate.quantity)
   data.set('request_id',request)
   data.set('member_id',member)
   try{
     const result=await requestBooking(state,data)
     if(result.uncertain)return check(request)
     if(result.saved)setSaved(result.saved)
     if(result.sent){
       if(localStorage.getItem(key)===request)localStorage.removeItem(key)
       window.location.assign('/bookings/'+result.sent+'?sent=1')
     }
     return result
   }catch{return check(request)}
 }
 if(checking&&retry)return <p role="status">Checking whether your request was sent…</p>
 if(retry)return <section className="card">
   <p role="status">Could not check your request. Retry when connected.</p>
   <button type="button" className="lform-save" disabled={checking} onClick={()=>check(retry)}>Retry check</button>
 </section>
 if(saved)return <section className="card" role="status"><h2>We found your saved request</h2>
   <p>{savedTerms(saved,attempt)}</p>
   <a className="card-link" href={'/bookings/'+saved.id} onClick={()=>{
     if(localStorage.getItem(key)===saved.id)localStorage.removeItem(key)
   }}>View saved request</a>
 </section>
 return <ActionForm action={submit} pendingLabel={checking?'Checking whether your request was sent…':'Sending…'} label={checking?'Checking whether your request was sent…':quote?'Request a quote':'Send booking request'} disabled={locating||checking} submitDisabled={perQuantity&&!review.ok}>
 <input type="hidden" name="service_id" value={listing.id}/><input type="hidden" name="request_id" value={id}/><input type="hidden" name="pricing_revision" value={pricingRevision(listing)}/><input type="hidden" name="variant_index" value={index}/>{locationPolicy.collectRequesterLocation&&<><input type="hidden" name="latitude" value={coords?.latitude ?? ''}/><input type="hidden" name="longitude" value={coords?.longitude ?? ''}/></>}
 {!!listing.pricing_variants?.length&&<label className="lform-field">Rate option<select value={index} onChange={e=>{const next=e.target.value;setIndex(next);setQuantity(String(bookingQuantityLimits(selectedRate(listing,next).rate).minimum));setDuration('')}}><option value="">Standard rate - {readableRate(listing.pricing_type,listing.rate,listing.unit_label,listing.min_charge)}</option>{listing.pricing_variants.map((v,i)=><option key={i} value={i} disabled={!isValidVariant(v)}>{variantDisplay(v)}</option>)}</select></label>}
 {perQuantity&&!rules.quantityIsTime?<label className="lform-field">Quantity ({unit})<input name="quantity" type="number" inputMode={wholeHead?'numeric':'decimal'} min={review.minimum} max={review.maximum ?? undefined} step={wholeHead?1:'any'} required value={quantity} aria-invalid={!review.ok} aria-describedby={!review.ok?'quantity-error':undefined} onChange={e=>setQuantity(e.target.value)}/></label>:<input type="hidden" name="quantity" value={rules.quantityIsTime?estimate.quantity:1}/>}
 {perQuantity&&!review.ok&&<p id="quantity-error" role="alert">{review.message}</p>}
 <div className="card"><h3>{quote?'Price to be quoted':!review.ok?'Enter a valid quantity to see the estimate':durationCost.period?`Estimated ${durationCost.period==='week'?'weekly':durationCost.period==='month'?'monthly':durationCost.period==='day'?'daily':'hourly'} cost: ${nzMoney(durationCost.periodAmount)}`:`Base estimate: ${nzMoney(estimate.amount)}`}</h3><p>{choice.label || 'Standard rate'} · {readableRate(rate.pricing_type,rate.rate,rate.unit_label,rate.min_charge)}</p>{rate.min_charge?<p>Minimum charge: {nzMoney(rate.min_charge)}</p>:null}
 {review.ok&&!quote&&rules.enabled&&cost.charges.length>0&&cost.subtotal!=null&&<p>Work before extras: {nzMoney(cost.subtotal)}</p>}
 {review.ok&&!quote&&cost.charges.map((charge,i)=><p key={i}>{charge.label} · {charge.detail}</p>)}
 {!rules.enabled&&review.ok&&!quote&&cost.charges.length>0&&<strong>Estimated total: {nzMoney(cost.total)}</strong>}
 {rules.enabled&&<><p>Expected duration: {durationLabel(duration,rules.unit)}</p><p><strong>Estimated total: {!review.ok?'Unavailable until the quantity is valid':cost.total===null?'To be agreed':nzMoney(cost.total)}</strong></p><p>{DURATION_AGREEMENT}</p></>}<p>Extra charges may apply — agree the final price with the provider.</p></div>
 {locationPolicy.source!=='requester'&&<section className="card" aria-label={locationPolicy.label}><h3>{locationPolicy.label}</h3><p>{bookingPublicArea(listing.location_name)}</p><p>{locationPolicy.help}</p></section>}
 {locationPolicy.collectRequesterLocation&&<>
 {previousAddress&&<button type="button" className="lform-cancel" onClick={()=>{setLocation(previousAddress);setCoords(null)}}>Use previous booking address</button>}
 <label className="lform-field">{locationPolicy.required?'Where is the work needed?':locationPolicy.inputLabel}{locationPolicy.required?' *':''}<input name="location" required={locationPolicy.required} maxLength={300} value={location} onChange={e=>{setLocation(e.target.value);setCoords(null)}}/></label>
 <div className="lform-actions"><button type="button" className="lform-cancel" disabled={!locationPolicy.required&&!location.trim()} onClick={gps}>Use current GPS location</button>{coords&&<button type="button" className="lform-cancel" onClick={()=>setCoords(null)}>Clear GPS</button>}</div>{coords&&<p className="muted">GPS: {coords.latitude.toFixed(5)}, {coords.longitude.toFixed(5)}</p>}<p className="muted">Use current GPS only if you are at the booking location. This does not change the address above.</p>{locating&&<p role="status">Finding location…</p>}{error&&<p role="alert">{error}</p>}
 <label className="lform-field">{listing.kind==='hire'?'Delivery/access details (optional)':'Arrival directions (optional)'}<small className="muted">{ARRIVAL_DIRECTIONS_HINT}</small><textarea name="location_note" rows={2} maxLength={2000} value={locationNote} onChange={e=>setLocationNote(e.target.value)}/></label>
 </>}
 <label className="lform-field">Preferred timing<select name="schedule_type" value={schedule} onChange={e=>{setSchedule(e.target.value);if(e.target.value==='specific'&&!date)setDate(addDays(nzToday(),1))}}><option value="asap">As soon as possible</option><option value="flexible">Flexible</option><option value="specific">On a specific date</option></select></label>{schedule==='specific'&&<label className="lform-field">Preferred date *<DateInput name="date" type="date" required min={nzToday()} value={date} onChange={e=>setDate(e.target.value)}/></label>}
 {rules.enabled&&<label className="lform-field">Expected duration{listing.kind==='grazing'?'':` (${rules.unit}s, optional)`}
 {listing.kind==='grazing'?<select name="expected_duration" value={duration} onChange={e=>setDuration(e.target.value)}><option value="">Not sure yet</option>{GRAZING_WEEKS.map(v=><option key={v} value={v}>{durationLabel(v,'week')}</option>)}</select>:<input name="expected_duration" type="number" min={0.01} max={10000} step="0.01" value={duration} onChange={e=>setDuration(e.target.value)} placeholder="Not sure yet"/>}
 <input type="hidden" name="expected_duration_unit" value={duration?rules.unit||'':''}/><small>Optional request, not a binding agreement.</small></label>}
 <label className="lform-field">Notes (optional)<small className="muted">{BOOKING_NOTES_HINT}</small><textarea name="notes" rows={4} maxLength={5000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder={listing.kind==='grazing'?'Livestock type and any specific requirements':'Details for the provider'}/></label>
 <p>{quote?'The provider will send a quote for you to review.':'The provider will review your request. Your booking is confirmed when they accept.'}</p><p>{paymentCopy(listing)}</p><p className="muted">{locationPolicy.collectRequesterLocation?BOOKING_LOCATION_PRIVACY:BOOKING_NOTES_PRIVACY}</p>
 </ActionForm>
}
