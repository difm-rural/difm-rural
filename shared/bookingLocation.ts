import {localityFromAddress} from './locality'
import {AREA_RADIUS_M,type DisplayLocation} from './displayLocation'

// Listing kind determines who supplies location; it does not change lifecycle.
export function bookingLocationPolicy(kind?:string|null) {
 if(kind==='grazing')return {
  source:'provider',bookable:true,collectRequesterLocation:false,required:false,
  label:'Grazing area',inputLabel:'',
  help:'The exact grazing location and access arrangements will be confirmed with the provider.',
 }
 if(kind==='hire')return {
  source:'agreed',bookable:true,collectRequesterLocation:true,required:false,
  label:'Provider’s public area',inputLabel:'Delivery location (optional)',
  help:'Agree collection or delivery with the provider. Add your location only if requesting delivery. The exact collection location and access arrangements will be confirmed with the provider.',
 }
 if(kind==='for_sale'||kind==='lease')return {
  source:kind==='lease'?'provider':'agreed',bookable:false,collectRequesterLocation:false,required:false,
  label:kind==='lease'?'Public area':'Seller’s public area',inputLabel:'',
  help:kind==='lease'?'Use Enquire to agree the exact location, viewing and access arrangements with the provider.':'Use Enquire to agree collection or delivery with the seller. Share a delivery address only if delivery is agreed.',
 }
 return {
  source:'requester',bookable:true,collectRequesterLocation:true,required:true,
  label:'Where is the work needed?',inputLabel:'Your address or property location',
  help:'Enter where the service is needed. Add a pin or arrival directions if helpful.',
 }
}

export function bookingPublicArea(location?:string|null) {
 // Address masking removes digits, including measurements embedded in
 // addresses. Keep only the locality here. Scope belongs in the request note.
 const area=localityFromAddress(location?.replace(/\s*\([^()]*\b(?:ha|hectares?)\b[^()]*\)\s*$/i,''))
 return area&&!/\b(road|rd|street|avenue|ave|lane|ln|drive|dr|highway|hwy|address)\b/i.test(area)?area:'Area to be confirmed with the provider'
}

export function bookingLocationHelp(kind:string|null|undefined,role:'requester'|'provider',status='pending',publicLocation?:string|null,hasPrivateLocation=false) {
 if(kind==='grazing'&&status==='completed'){
  const area=bookingPublicArea(publicLocation)
  return area==='Area to be confirmed with the provider'?'Grazing arrangement completed. Public area not recorded.':`Grazing arrangement completed in ${area}.`
 }
 if(kind==='grazing'&&['confirmed','in_progress','cancellation_requested'].includes(status))return role==='provider'
  ? 'Confirm access arrangements with the requester.'
  : hasPrivateLocation?'Grazing location shared. Agree access details with the provider.':'Agree the exact grazing location and access arrangements with the provider.'
 if(kind==='grazing')return role==='provider'
  ? 'Confirm the exact grazing location and access arrangements with the requester.'
  : 'The provider will confirm the exact grazing location and access arrangements.'
 return bookingLocationPolicy(kind).help
}

type LocationInput={location?:unknown;latitude?:unknown;longitude?:unknown;note?:unknown}
// Used by mobile payload creation and the web server action. Grazing ignores
// even forged/stale requester input; the public summary is never an address.
export function bookingLocationFields(kind:string|null|undefined,input:LocationInput={}) {
 const policy=bookingLocationPolicy(kind)
 if(!policy.bookable)throw new Error('Use Enquire to agree arrangements for this offering.')
 if(!policy.collectRequesterLocation)return {location_name:null,latitude:null,longitude:null,location_note:null}
 const location=String(input.location??'').trim(),note=String(input.note??'').trim()
 if(policy.required&&!location)throw new Error('Please enter your location or property address.')
 if(location.length>300)throw new Error('Keep the location to 300 characters.')
 if(note.length>2000)throw new Error('Keep arrival directions to 2,000 characters.')
 const number=(value:unknown)=>value==null||value===''?null:Number(value)
 const latitude=number(input.latitude),longitude=number(input.longitude)
 if((latitude===null)!==(longitude===null)||
   (latitude!==null&&(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude!)>180)))
  throw new Error('Clear the invalid GPS location or choose it again.')
 if(!location&&(latitude!==null||longitude!==null))throw new Error('Add a delivery location or clear the pin.')
 return {location_name:location||null,latitude,longitude,location_note:note||null}
}

// Service bookings: the "Job location" is the requester's address. Same rule
// as jobs (#49): the requester always sees it; the provider sees only the area
// (town, ~1 km rounded point) until the booking is confirmed, then the exact
// address, pin and arrival directions.
export const BOOKING_LOCATION_SHARED_STATUSES=['confirmed','in_progress','awaiting_completion','completed','cancellation_requested']
type BookingLocationInput={status?:string|null;location_name?:string|null;latitude?:unknown;longitude?:unknown;location_note?:string|null}
function coordinate(value:unknown,limit:number){
 if(value===null||value===undefined||String(value).trim()==='')return null
 const n=Number(value)
 return Number.isFinite(n)&&Math.abs(n)<=limit&&n!==0?n:null
}
export function bookingJobLocation(b:BookingLocationInput|null|undefined,role:'requester'|'provider',providerFirst='the provider'){
 const shared=BOOKING_LOCATION_SHARED_STATUSES.includes(String(b?.status||''))
 const exact=role==='requester'||shared
 const name=String(b?.location_name||'').trim()
 const lat=coordinate(b?.latitude,90),lng=coordinate(b?.longitude,180)
 const area=bookingPublicArea(name),town=area==='Area to be confirmed with the provider'?'':area
 const caption=role==='requester'
  ?(shared?`Your address. Shared with ${providerFirst} for this booking.`:`Your address. ${providerFirst} sees only the area until the booking is confirmed.`)
  :(shared?'Exact location: shared with you for this booking.':'Approximate area. The exact address is shared once you confirm the booking.')
 let location:DisplayLocation|null=null
 if(exact&&lat!==null&&lng!==null)location={mode:'exact',lat,lng,label:name||'Job location',polygon:null}
 else if(lat!==null&&lng!==null)location={mode:'area',lat:Math.round(lat*100)/100,lng:Math.round(lng*100)/100,radiusM:AREA_RADIUS_M,label:town,polygon:null,areaQuery:town||null}
 else if(town)location={mode:'area',lat:null,lng:null,radiusM:AREA_RADIUS_M,label:town,polygon:null,areaQuery:town}
 return {
  exact,
  location,
  // Text lines: the address and directions only when exact.
  address:exact?(name||null):(town?'Near '+town:null),
  note:exact?(String(b?.location_note||'').trim()||null):null,
  gps:exact&&lat!==null&&lng!==null?{latitude:lat,longitude:lng}:null,
  caption,
 }
}

// Booking request privacy copy, shared by the app and provider-web.
// Since 20261228090000 the provider sees the requester's area only until they
// accept: the exact address, pin and arrival directions are shared once the
// booking is confirmed. General notes go with the request.
export const BOOKING_LOCATION_PRIVACY = 'The provider sees your area only until they accept. Your exact address, pin and arrival directions are shared once the booking is confirmed. Your notes go with the request.'
export const BOOKING_NOTES_PRIVACY = 'Your notes are shared with the provider to review your request.'
export const ARRIVAL_DIRECTIONS_HINT = 'Gate code, which gate, where to park. Kept private until the provider accepts.'
export const BOOKING_NOTES_HINT = 'Seen with your request. Include block size or area to cover here if relevant, e.g. 3.5 ha. Put gate codes in arrival directions.'
export const ARRIVAL_DIRECTIONS_PLACEHOLDER = 'Arrival directions, e.g. gate code (optional)'
