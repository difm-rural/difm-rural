import {formatDateLabel} from './formatting.js'
import {listingDateError, nzCalendarDay, nzToday} from './postingDates'
import {KIND_ENQUIRY_ONLY, type ListingKind} from './listingPricing'

export const LISTING_AVAILABILITY_STATUSES = {
  accepting_bookings: 'Accepting bookings',
  limited: 'Limited availability',
  paused: 'Temporarily paused',
} as const
// Customer-facing wording for enquiry-only listings (For sale, Lease), which never
// take bookings. Settings, stored values and discovery classification are unchanged.
export const ENQUIRY_AVAILABILITY_STATUSES = {
  accepting_bookings: 'Available',
  limited: 'Limited availability',
  paused: 'Temporarily unavailable',
} as const satisfies Record<keyof typeof LISTING_AVAILABILITY_STATUSES, string>
export const LEAD_TIME_LABEL = 'Estimated lead time'
export const ENQUIRY_LEAD_TIME_LABEL = 'Estimated availability'
export const availabilityEnquiryOnly = (listing: {kind?: string | null}) => KIND_ENQUIRY_ONLY.includes(listing.kind as ListingKind)

export const LEAD_TIME_OPTIONS = {
  not_specified: 'Not specified',
  same_day: 'Same day',
  next_day: 'Next day',
  fixed_days: 'Fixed number of days',
  range_days: 'Range of days',
  earliest_date: 'Earliest available date',
  contact_provider: 'Contact provider',
} as const

export const LISTING_AVAILABILITY_COLUMNS = 'availability_enabled,availability_status,lead_time_type,lead_time_min_days,lead_time_max_days,lead_time_date,availability_message,availability_updated_at'
export const AVAILABILITY_MESSAGE_LIMIT = 250
export const PAUSED_REQUEST_MESSAGE = 'This offering is temporarily paused for new requests. You can still contact the provider.'
export const ESTIMATED_TIMING_NOTE = 'Estimated timing only. Confirm the date with the provider.'
export const AVAILABILITY_OPT_IN_HELP = 'Show customers your current availability and estimated lead time, or temporarily stop taking new bookings.'
export const DISABLE_PAUSED_AVAILABILITY_MESSAGE = 'Saving with availability management off will allow new booking and quote requests again where the offering normally accepts them. Your saved settings will be kept.'
export const isPausedRequestError = (error: {code?: string} | null) => error?.code === 'P0A01'

export type ListingAvailability = {
  availability_enabled?: boolean | null
  availability_status?: keyof typeof LISTING_AVAILABILITY_STATUSES | null
  lead_time_type?: keyof typeof LEAD_TIME_OPTIONS | null
  lead_time_min_days?: number | null
  lead_time_max_days?: number | null
  lead_time_date?: string | null
  availability_message?: string | null
  availability_updated_at?: string | null
  availability?: string[] | null
  kind?: string | null
  working_hours?: string | null
  available_until?: string | null
}

export function listingAvailabilityEnabled(listing: ListingAvailability) {
  return listing.availability_enabled ?? !!(listing.availability_updated_at ||
    (listing.availability_status && listing.availability_status !== 'accepting_bookings') ||
    (listing.lead_time_type && listing.lead_time_type !== 'not_specified') ||
    listing.availability_message?.trim())
}

export function listingBookingsPaused(listing: ListingAvailability) {
  return listingAvailabilityEnabled(listing) && listing.availability_status === 'paused'
}

export function availabilityDraft(listing: ListingAvailability) {
  const legacy = !listing.availability_updated_at && listing.lead_time_type !== 'earliest_date'
    ? nzCalendarDay(listing.availability?.[0]) : null
  const legacyDate = legacy && legacy >= nzToday() ? legacy : null
  return {
    status: listing.availability_status ?? 'accepting_bookings',
    type: listing.lead_time_type && listing.lead_time_type !== 'not_specified'
      ? listing.lead_time_type : legacyDate ? 'earliest_date' : 'not_specified',
    min: String(listing.lead_time_min_days ?? ''),
    max: String(listing.lead_time_max_days ?? ''),
    date: listing.lead_time_date ?? legacyDate ?? '',
    message: listing.availability_message ?? '',
  } as const
}

export function availabilityPatch(draft: ReturnType<typeof availabilityDraft>, listing: ListingAvailability) {
  const {status, type, min, max, date, message} = draft
  const wholeDays = (value: string) => /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 2147483647
  if ((type === 'fixed_days' || type === 'range_days') && !wholeDays(min)) throw new Error('Enter a positive whole number of days.')
  if (type === 'range_days' && (!wholeDays(max) || Number(max) <= Number(min))) {
    throw new Error('Enter a maximum greater than the minimum.')
  }
  if (type === 'earliest_date') {
    const problem = listingDateError(date, listing.lead_time_date)
    if (!date || problem) throw new Error(problem || 'Choose an earliest available date.')
  }
  if (Array.from(message).length > AVAILABILITY_MESSAGE_LIMIT) throw new Error('Keep the public message to 250 characters.')
  return {
    availability_status: status,
    lead_time_type: type,
    lead_time_min_days: type === 'fixed_days' || type === 'range_days' ? Number(min) : null,
    lead_time_max_days: type === 'range_days' ? Number(max) : null,
    lead_time_date: type === 'earliest_date' ? date : null,
    availability_message: message.trim() || null,
  }
}

export function listingAvailabilityEditPatch(enabled: boolean, draft: ReturnType<typeof availabilityDraft>, listing?: ListingAvailability | null) {
  const previouslyEnabled = !!listing && listingAvailabilityEnabled(listing)
  if (!enabled) return previouslyEnabled ? {availability_enabled: false} : {}
  const fields = availabilityPatch(draft, listing ?? {})
  if (!previouslyEnabled) return {...fields, availability_enabled: true}
  const initial = availabilityDraft(listing!)
  return (Object.keys(initial) as (keyof typeof initial)[]).some(key => draft[key] !== initial[key]) ? fields : {}
}

export function listingAvailability(listing: ListingAvailability) {
  const enabled = listingAvailabilityEnabled(listing)
  const paused = listingBookingsPaused(listing)
  const enquiry = availabilityEnquiryOnly(listing)
  const status = (enquiry ? ENQUIRY_AVAILABILITY_STATUSES : LISTING_AVAILABILITY_STATUSES)[listing.availability_status ?? 'accepting_bookings']
  const leadLabel = enquiry ? ENQUIRY_LEAD_TIME_LABEL : LEAD_TIME_LABEL
  const legacy = !enabled && listing.availability?.length
    ? listing.availability.map(formatDateLabel).join(', ') : ''
  let estimate = ''
  switch (enabled ? listing.lead_time_type : null) {
    case 'same_day': estimate = 'Same day'; break
    case 'next_day': estimate = 'Next day'; break
    case 'fixed_days': estimate = listing.lead_time_min_days === 1 ? '1 day' : `${listing.lead_time_min_days} days`; break
    case 'range_days': estimate = `${listing.lead_time_min_days} to ${listing.lead_time_max_days} days`; break
    case 'earliest_date': if (listing.lead_time_date) estimate = `From ${formatDateLabel(listing.lead_time_date)}`; break
    case 'contact_provider': estimate = 'Contact provider'; break
  }
  const lead = estimate ? `${leadLabel}: ${estimate}` : legacy ? `Available from ${legacy}` : ''
  const visibleStatus = enabled ? status : ''
  const updated = enabled && listing.availability_updated_at
    ? `Updated ${formatDateLabel(nzCalendarDay(listing.availability_updated_at) ?? '')}` : ''
  const season = listingSeason(listing)
  const hours = listing.working_hours?.trim() ? `Usual hours: ${listing.working_hours.trim()}` : ''
  return {
    enabled, paused, status, visibleStatus, lead, leadLabel, estimate, updated, legacy, hours, season: season.label, seasonEnded: season.ended,
    card: [visibleStatus, lead].filter(Boolean),
    message: enabled && (!hours || listing.availability_message?.trim().toLowerCase()!==listing.working_hours?.trim().toLowerCase()) ? listing.availability_message : null,
  }
}

// Optional offering details (20261227090000). The season start is the existing
// "Available from" date or, with availability management on, its lead-time
// date; only the end is new.
export const WORKING_HOURS_MAX = 80
export const WORKING_HOURS_HELP = 'Enter your usual hours here once. Availability tells people when you can take new work.'
export function serviceTowns(input:string,base:string){
 const seen=new Set([base.split(',')[0].trim().toLowerCase()])
 const towns:string[]=[]
 for(const part of input.split(',')){
  const town=part.trim().replace(/ +/g,' ')
  if(!town||seen.has(town.toLowerCase()))continue
  if(!/^[A-Za-zĀāĒēĪīŌōŪū][A-Za-zĀāĒēĪīŌōŪū .’'-]*$/.test(town)||/\b(road|rd|street|st|avenue|ave|lane|ln|drive|dr|highway|hwy|place|pl|crescent|cres|terrace|tce|close|court|ct|parade|grove|boulevard|blvd|quay|esplanade|motorway|way|row|mews)[. ]*$/i.test(town))
    return {value:null,error:'Use town names only, separated by commas. Leave out street addresses and postcodes.'}
  seen.add(town.toLowerCase())
  towns.push(town)
 }
 const value=towns.join(', ')
 if(towns.length>10||value.length>180)return {value:null,error:'Use up to 10 other towns and 180 characters in total.'}
 return {value:value||null,error:''}
}
export function baseTownError(base:string,selected:boolean){
 if(!selected&&base.includes(',')&&!/\d|,\s*(?:new zealand|nz|aotearoa)\s*$/i.test(base))
   return 'Choose one base town. Put other towns in Other towns served.'
 return ''
}
export const AVAILABLE_UNTIL_HELP = 'Optional. The last day of your season; leave empty if you work all year.'
export function workingHoursError(value: unknown): string {
  const text = String(value ?? '').trim()
  if (!text) return ''
  if (Array.from(text).length > WORKING_HOURS_MAX) return `Usual working hours must be ${WORKING_HOURS_MAX} characters or fewer.`
  return /[<>"\u0000-\u001f]/.test(text) ? 'Leave out markup and double quotation marks.' : ''
}
// until: YYYY-MM-DD or empty. from: the season start, if any.
export function availableUntilError(until: unknown, from?: string | null, today = nzToday()): string {
  const end = String(until ?? '').trim()
  if (!end) return ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return 'Choose the last day of your season.'
  if (from && end < from) return 'The season must end on or after it starts.'
  return end < today ? 'Choose a season end that is not in the past.' : ''
}
export function listingSeason(listing: {available_until?: string | null}, today = nzToday()) {
  const end = listing.available_until || ''
  if (!end) return {label: '', ended: false}
  const ended = end < today
  return {label: `${ended ? 'Season ended' : 'Available until'} ${formatDateLabel(end)}`, ended}
}

// My offerings: a free-text service area that couldn't be put on the map (e.g.
// left over from before the town picker, 20261227090000) is flagged for the
// provider to fix by picking their town again.
export const SERVICE_AREA_FIX_TEXT = "We couldn't find your service area on the map, so nearby searches may miss this offering. Edit it and pick your town."
export function serviceAreaNeedsFix(listing: {location_name?: string | null; service_latitude?: number | string | null; latitude?: number | string | null; website_url?: string | null}): boolean {
  return !!String(listing.location_name ?? '').trim() && listing.service_latitude == null && listing.latitude == null
}
