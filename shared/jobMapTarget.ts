type JobLocation={location_exact?:boolean|null;latitude?:unknown;longitude?:unknown;location_name?:string|null;location_area?:string|null;area_polygon?:unknown}
const normalise=(value:string)=>value.toLocaleLowerCase('en-NZ').replace(/[^\p{L}\p{N}]/gu,'')
// Coordinates alone may be a geocoded town centre. Avoid presenting those as
// directions to the property. Explicit pins without an address keep a pin label.
export function jobMapTarget(job:JobLocation){
 // jobs_public rounds public coordinates to ~1 km before acceptance: never a pin.
 if(job.location_exact===false)return null
 const values=[job.latitude,job.longitude]
 if(!values.every(value=>(typeof value==='number'||typeof value==='string')&&String(value).trim()!==''))return null
 const latitude=Number(job.latitude),longitude=Number(job.longitude)
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return null
 const address=(job.location_name||'').trim(),area=(job.location_area||'').trim()
 const mappedArea=Array.isArray(job.area_polygon)&&job.area_polygon.length>=3
 const plusCode=/\b[A-Z0-9]{4,8}\+[A-Z0-9]{2,3}\b/i.test(address)
 const numberedAddress=/^(?:unit\s+)?\d+[a-z]?(?:\s*[/\-]\s*\d+[a-z]?)?\s+\p{L}/iu.test(address)
 const href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(latitude+','+longitude)
 // location_exact===true is jobs_public saying this viewer is the owner, the
 // accepted provider or an admin. Their point is the requester's saved pin, so
 // show it even when the address is only a locality: a rural pin often
 // reverse-geocodes to just "Kaukapakapa, New Zealand" (plus codes are
 // stripped), and hiding it left the accepted provider with no way to the job.
 if(job.location_exact===true){
  const kind=numberedAddress&&!mappedArea&&!plusCode?'address':'pin'
  return {kind,label:kind==='address'?'Open job location in Maps':'Open job pin in Maps',href}
 }
 if(!address&&area&&!mappedArea)return null
 if(address&&!mappedArea&&!plusCode&&(!numberedAddress||normalise(address)===normalise(area)))return null
 const kind=numberedAddress&&!mappedArea&&!plusCode?'address':'pin'
 return {kind,label:kind==='address'?'Open job location in Maps':'Open job pin in Maps',href}
}

// The line under the job's location map. Before acceptance (and for anyone who
// isn't on the job) it says who gets the exact location; for the accepted
// provider it says they have it.
export const ACCEPTED_PROVIDER_LOCATION_NOTE='Exact location – shared with you as the accepted provider.'
export const PRIVATE_LOCATION_NOTE='The exact property location, GPS and location note are shared with the accepted provider.'
// The requester's own view once a provider is accepted: say who has it now.
export const ownerSharedLocationNote=(providerFirst:string)=>providerFirst+' can now see the exact property location, GPS and location note.'
export function jobLocationNote(job:{hide_exact_location?:boolean|null;location_exact?:boolean|null},viewerIsAcceptedProvider:boolean,ownerAcceptedProviderFirst?:string|null){
 if(viewerIsAcceptedProvider&&job.location_exact!==false)return ACCEPTED_PROVIDER_LOCATION_NOTE
 if(ownerAcceptedProviderFirst)return ownerSharedLocationNote(ownerAcceptedProviderFirst)
 return job.hide_exact_location||job.location_exact===false?PRIVATE_LOCATION_NOTE:null
}
// "GPS: -36.63712, 174.53901" for viewers who may see the exact point; null otherwise.
export function jobGpsLine(job:{location_exact?:boolean|null;latitude?:unknown;longitude?:unknown}){
 if(job.location_exact!==true)return null
 const lat=Number(job.latitude),lng=Number(job.longitude)
 if(job.latitude==null||job.longitude==null||!Number.isFinite(lat)||!Number.isFinite(lng)||(lat===0&&lng===0))return null
 return 'GPS: '+lat.toFixed(5)+', '+lng.toFixed(5)
}
