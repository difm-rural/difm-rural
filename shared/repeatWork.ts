import {durationPolicy} from './bookingDuration'
import {reviewBookingQuantity,type EstimateListing,type EstimateOption} from './listingEstimate'
import {STANDARD_RATE_LABEL} from './listingPricing'
import {listingBookingsPaused,type ListingAvailability} from './listingAvailability'

type Listing = EstimateListing & ListingAvailability & {
 id:string;provider_id:string;is_active:boolean;closed_at?:string|null;website_url?:string|null
 pricing_variants?:(EstimateOption & {label?:string|null})[]|null
}
type Previous = {
 status:string;requester_id:string;provider_id:string;service_id:string;quantity:number|string
 option_label?:string|null;expected_duration?:number|null;expected_duration_unit?:string|null
 pricing_snapshot?:{kind?:string|null;pricing_type?:string;rate?:number|null;unit_label?:string|null;option_label?:string|null}|null
}

// Only non-sensitive choices can become defaults. Never copy the old price,
// acceptance, schedule, payment, messages or access instructions.
export function repeatBooking(previous:Previous, listing:Listing|null, viewer:string) {
 if(!viewer || previous.status!=='completed'||previous.requester_id!==viewer||
    !listing || listing.id!==previous.service_id || listing.provider_id!==previous.provider_id ||
    listing.provider_id===viewer || !listing.is_active || listing.closed_at)
  return {ok:false as const,message:'This offering is no longer available for repeat requests.'}
 if(listing.website_url||['for_sale','lease'].includes(listing.kind||'')||listingBookingsPaused(listing))
  return {ok:false as const,message:'Booking requests are unavailable. Check the offering for current options.'}
 const old=previous.pricing_snapshot
 const label=(previous.option_label || old?.option_label || '').trim()
 const options=listing.pricing_variants||[]
 const matches=options.map((v,i)=>v.label?.trim()===label?i:-1).filter(i=>i>=0)
 const standard=!label||label===STANDARD_RATE_LABEL
 const choose={ok:false as const,message:'The previous rate option has changed. Choose a current rate on the offering.'}
 if(standard ? label && matches.length : matches.length!==1)return choose
 const index=standard?null:matches[0]
 const option=index===null?null:options[index]
 const rate=option||listing
 if(old?.kind&&old.kind!==listing.kind || old?.pricing_type&&old.pricing_type!==rate.pricing_type ||
    old?.unit_label && old.unit_label!==rate.unit_label)return choose
 const review=reviewBookingQuantity(listing,option,Number(previous.quantity))
 if(!review.ok || review.quantity!==Number(previous.quantity))
  return {ok:false as const,message:'The previous quantity is unavailable. Choose a new quantity on the offering.'}
 const rules=durationPolicy({...listing,...option,pricing_type:rate.pricing_type||undefined})
 const duration=rules.enabled&&!rules.quantityIsTime&&rules.unit===previous.expected_duration_unit&&Number(previous.expected_duration)>0
   ?String(previous.expected_duration):''
 const changed=old?.rate!=null && Number(old.rate)!==Number(rate.rate)
 return {ok:true as const,index,quantity:review.quantity,duration,
   message:(changed?'The rate has changed. ':'')+'Check current pricing and availability, then choose new timing. Nothing has been sent.'}
}
