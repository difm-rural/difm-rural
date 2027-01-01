// What a detail screen may draw on its location preview map.
//
// The visibility rule is NOT decided here. It is enforced by the database and
// this helper only reads its result:
//   * jobs: jobs_public.location_exact (public.can_see_job_location: the
//     owner, the awarded provider or an admin). Everyone else receives the
//     public area, ~1 km rounded coordinates, or none when the requester hid
//     the location, and never the address, note or area polygon.
//   * listings: a row in service_private_locations, which RLS returns only to
//     the owner, an admin or a requester with a confirmed (or later) booking.
//     services_public carries the locality and a point rounded to ~11 km.
// So an 'area' result never contains a precise point to begin with: the client
// cannot leak what the server never sent.
import {jobMapTarget} from './jobMapTarget'
import {localityFromAddress} from './locality'

export type MapPoint={latitude:number;longitude:number}
export type ExactLocation={mode:'exact';lat:number;lng:number;label:string;polygon:MapPoint[]|null}
// lat/lng are a fallback centre. Clients should centre on areaQuery's locality
// centroid when they can resolve it (see resolveAreaCentre).
// caption: replaces the default "Approximate area: …" line under the map.
export type AreaLocation={mode:'area';lat:number|null;lng:number|null;radiusM:number;label:string;polygon:MapPoint[]|null;areaQuery:string|null;caption?:string}
export type DisplayLocation=ExactLocation|AreaLocation

export const AREA_RADIUS_M=4000
const PLUS_CODE=/\b[A-Z0-9]{4,8}\+[A-Z0-9]{2,3}\b\s*,?\s*/gi

function point(latitude:unknown,longitude:unknown):MapPoint|null{
 if(![latitude,longitude].every(v=>(typeof v==='number'||typeof v==='string')&&String(v).trim()!==''))return null
 const lat=Number(latitude),lng=Number(longitude)
 // 0,0 is never a real NZ place: it is a failed geocode or an empty default.
 if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180||(lat===0&&lng===0))return null
 return {latitude:lat,longitude:lng}
}
function polygon(value:unknown):MapPoint[]|null{
 if(!Array.isArray(value)||value.length<3)return null
 const points=value.map(p=>point(p?.latitude,p?.longitude))
 return points.every(Boolean)?points as MapPoint[]:null
}
const text=(value:unknown)=>typeof value==='string'?value.replace(PLUS_CODE,'').trim():''
// A place name that is safe to show and to geocode: never a street address.
function placeName(...candidates:unknown[]){
 for(const candidate of candidates){
  const value=text(candidate)
  if(!value)continue
  const locality=value.includes(',')?localityFromAddress(value):value
  if(locality&&!/^\d/.test(locality))return locality.replace(/^(near|around)\s+/i,'')
 }
 return ''
}

type JobInput={location_exact?:boolean|null;latitude?:unknown;longitude?:unknown;location_name?:string|null;location_area?:string|null;area_polygon?:unknown;hide_exact_location?:boolean|null}

export function jobDisplayLocation(job:JobInput|null|undefined):DisplayLocation|null{
 if(!job)return null
 // Like jobMapTarget, only an explicit false (jobs_public masking) rules out a
 // pin. Rows without the flag come from base jobs, read only by the owner.
 const shape=polygon(job.area_polygon)
 const at=point(job.latitude,job.longitude)
 if(job.location_exact!==false&&at&&jobMapTarget(job)){
  return {mode:'exact',lat:at.latitude,lng:at.longitude,label:text(job.location_name)||placeName(job.location_area)||'Job location',polygon:shape}
 }
 // Non-exact viewers get location_name = public area already; the owner of a
 // job whose pin is only a town centre also lands here, labelled by area.
 const name=placeName(job.location_area,job.location_name)
 if(!name&&!at&&!shape)return null
 return {mode:'area',lat:at?.latitude??null,lng:at?.longitude??null,radiusM:AREA_RADIUS_M,label:name,polygon:shape,areaQuery:name||null}
}

type ListingInput={location_name?:string|null;discovery_latitude?:unknown;discovery_longitude?:unknown;service_latitude?:unknown;service_longitude?:unknown}
type PrivateListingLocation={location_name?:string|null;latitude?:unknown;longitude?:unknown;service_latitude?:unknown;service_longitude?:unknown}|null|undefined

// privateLocation: the caller's service_private_locations row, if RLS gave one.
export function listingDisplayLocation(listing:ListingInput|null|undefined,privateLocation?:PrivateListingLocation):DisplayLocation|null{
 if(!listing)return null
 const exact=privateLocation&&(point(privateLocation.latitude,privateLocation.longitude)||point(privateLocation.service_latitude,privateLocation.service_longitude))
 if(exact)return {mode:'exact',lat:exact.latitude,lng:exact.longitude,label:text(privateLocation?.location_name)||placeName(listing.location_name)||'Location',polygon:null}
 const at=point(listing.discovery_latitude,listing.discovery_longitude)||point(listing.service_latitude,listing.service_longitude)
 const name=placeName(listing.location_name)
 if(!name&&!at)return null
 return {mode:'area',lat:at?.latitude??null,lng:at?.longitude??null,radiusM:AREA_RADIUS_M,label:name,polygon:null,areaQuery:name||null}
}

// Final centre for an area circle: the locality centroid when the lookup gave a
// usable point, else the rounded point from jobs_public / services_public.
// null means there is no circle to draw (the caller renders nothing).
export function areaCentre(location:AreaLocation,centroid:unknown):MapPoint|null{
 if(location.polygon)return null
 const c=centroid&&typeof centroid==='object'?centroid as {latitude?:unknown;longitude?:unknown}:null
 return (c&&point(c.latitude,c.longitude))||point(location.lat,location.lng)
}
export function areaLabel(location:AreaLocation){
 if(location.caption)return location.caption
 return location.label?'Approximate area: '+location.label:'Approximate area'
}

// A service offering's map: the area it covers, i.e. its town's centre and a
// circle of its radius (travel_range_km; ~4 km when none is set). Only when the
// offering has a map point (E2E Dec 2026): without one there is no box at all,
// never an empty map. The caller still shows serviceCoverText as plain text.
export const SERVICE_AREA_MAX_RADIUS_M=500000
type ServiceAreaInput=ListingInput&{service_towns?:string|null;travel_range_km?:unknown}
export function serviceRadiusKm(listing:{travel_range_km?:unknown}|null|undefined):number|null{
 const km=Number(listing?.travel_range_km)
 return Number.isFinite(km)&&km>0?km:null
}
// "Pat covers: Cambridge + 40 km" (who omitted: "Covers: …"); null without a town.
export function serviceCoverText(listing:ServiceAreaInput|null|undefined,who?:string|null):string|null{
 const town=placeName(listing?.location_name)
 if(!town)return null
 const km=serviceRadiusKm(listing)
 return (who?.trim()?who.trim()+' covers: ':'Covers: ')+town+(km?' + '+km.toLocaleString('en-NZ')+' km':'')+(listing?.service_towns?' · Also serves '+listing.service_towns:'')
}
export function serviceAreaLocation(listing:ServiceAreaInput|null|undefined,who?:string|null):AreaLocation|null{
 if(!listing)return null
 const at=point(listing.discovery_latitude,listing.discovery_longitude)||point(listing.service_latitude,listing.service_longitude)
 if(!at)return null
 const town=placeName(listing.location_name)
 const km=serviceRadiusKm(listing)
 return {mode:'area',lat:at.latitude,lng:at.longitude,radiusM:km?Math.min(km*1000,SERVICE_AREA_MAX_RADIUS_M):AREA_RADIUS_M,
  label:town,polygon:null,areaQuery:town||null,caption:serviceCoverText(listing,who)||undefined}
}
