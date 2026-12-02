export const PUBLIC_NAME_MAX=80
export function publicNameError(value:unknown):string{
 const name=String(value??'').trim()
 if(!name)return 'Enter your public name. It cannot be only spaces.'
 return name.length>PUBLIC_NAME_MAX?'Public name must be 80 characters or fewer.':''
}

// Optional business name (profiles.business_name). Listings only: a listing
// card shows it instead of the person's name, and the listing page shows
// "Business · Person". Jobs, offers, messages and reviews keep the person.
export const BUSINESS_NAME_MAX=60
export const BUSINESS_NAME_HELP='Shown on your service listings instead of your display name.'
export function businessNameError(value:unknown):string{
 return String(value??'').trim().length>BUSINESS_NAME_MAX?`Business name must be ${BUSINESS_NAME_MAX} characters or fewer.`:''
}
// Trimmed, inner spaces collapsed; empty -> null.
export function cleanBusinessName(value:unknown):string|null{
 const name=String(value??'').replace(/\s+/g,' ').trim()
 return name?name.slice(0,BUSINESS_NAME_MAX):null
}
type NamedProfile={business_name?:string|null;full_name?:string|null;display_name?:string|null}|null|undefined
const personName=(p:NamedProfile)=>String(p?.full_name||p?.display_name||'').trim()
// Listing card: the business name, else the person's name.
export function listingCardName(profile:NamedProfile,fallback='Provider'):string{
 return cleanBusinessName(profile?.business_name)||personName(profile)||fallback
}
// Listing page: "Business · Person", or just the person when there's no business name.
export function listingDetailName(profile:NamedProfile,fallback='Provider'):string{
 const business=cleanBusinessName(profile?.business_name),person=personName(profile)
 if(business&&person&&business.toLowerCase()!==person.toLowerCase())return `${business} · ${person}`
 return business||person||fallback
}
