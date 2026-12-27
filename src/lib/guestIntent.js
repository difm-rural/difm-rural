import {listingBookingsPaused} from '../../shared/listingAvailability'

import {reviewBookingQuantity} from '../../shared/listingEstimate'

// Keep choices in this process only. Never store a service row or request fields.
let pendingChoice = null
function basis(rate) {
  return JSON.stringify([rate.pricing_type, rate.unit_label])
}
function terms(service, rate) {
  return JSON.stringify([rate.rate, rate.min_charge, rate.min_units, service.minimum_units,
    service.max_units, service.pricing_terms, service.pricing_add_ons, service.payment_timing,
    service.availability, service.availability_status, service.availability_enabled, service.availability_updated_at,
    service.lead_time_type, service.lead_time_min_days, service.lead_time_max_days, service.lead_time_date, service.availability_message, service.available_until, service.working_hours])
}

// Only public identifiers and allowlisted actions survive authentication.
export const GUEST_INTENT_KEY = 'guestActionIntent'
const actions = new Set(['post-job', 'create-listing', 'job', 'listing', 'booking'])
export function parseGuestIntent(raw, now = Date.now()) {
  try {
    const value = JSON.parse(raw)
    if (!actions.has(value?.action) || !Number.isFinite(value.savedAt)
      || now < value.savedAt || now - value.savedAt >= 60 * 60 * 1000) return null
    if (!['post-job', 'create-listing'].includes(value.action)
      && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.id || '')) return null
    return {action: value.action, id: value.id, savedAt: value.savedAt}
  } catch { return null }
}
export async function saveGuestIntent(storage, action, id, choice) {
  const value = {action, id, savedAt: Date.now()}
  if (!parseGuestIntent(JSON.stringify(value))) throw new Error('Invalid sign-in destination')
  await storage.multiRemove(['pendingJobView', 'pendingListingEnquiry'])
  await storage.setItem(GUEST_INTENT_KEY, JSON.stringify(value))
  pendingChoice = null
  if (action === 'booking' && choice?.service?.id === id) {
    const {service, quantity, option} = choice
    const rate = option || service
    pendingChoice = {id, savedAt:value.savedAt, quantity, variant:!!option, label:option?.label,
      basis:basis(rate), terms:terms(service,rate), kind:service.kind, provider:service.provider_id}
  }
}
export async function guestIntentDestination(client, intent) {
  if (intent.action === 'post-job') return ['Home', {screen: 'PostJob', params: {resumeGuestDraft: true}}]
  if (intent.action === 'create-listing') return ['Browse', {screen: 'CreateService'}]
  const isJob = intent.action === 'job'
  const {data, error} = await client.from(isJob ? 'jobs_public' : 'services_public').select('*').eq('id', intent.id).maybeSingle()
  if (error) throw error
  if (!data) return null
  if (isJob) return ['Jobs', {screen: 'JobDetail', params: {job: data}}]
  const details = message => ['Browse', {screen:'ServiceDetail', params:{service:data, ...(message ? {resumeMessage:message} : {})}}]
  if (intent.action !== 'booking') return details()
  const choice = pendingChoice?.id === intent.id && pendingChoice.savedAt === intent.savedAt ? pendingChoice : null
  if (!data.is_active || data.closed_at || listingBookingsPaused(data) || data.website_url || ['lease','for_sale'].includes(data.kind)) {
    return details(choice && 'Booking options have changed. Check the current offering before continuing.')
  }
  const confirm = params => ['Browse', {screen:'BookingConfirm', params:{service:data,...params}}]
  if (!choice) return details('Please choose your rate and quantity again.')
  const options = (data.pricing_variants || []).filter(rate => rate.label === choice.label && basis(rate) === choice.basis)
  const option = choice.variant && options.length === 1 ? options[0] : null
  if (choice.kind !== data.kind || choice.provider !== data.provider_id || (choice.variant ? !option : basis(data) !== choice.basis)) {
    return details('Your previous rate option has changed. Please choose again.')
  }
  const review = reviewBookingQuantity(data, option, choice.quantity)
  if (!review.ok || review.quantity !== choice.quantity) {
    return details('That quantity is no longer available. Please check the current limits.')
  }
  const changed = terms(data, option || data) !== choice.terms
  return confirm({quantity:review.quantity, ...(option ? {selectedOption:option} : {}),
    resumeMessage:changed ? 'Pricing or availability has changed. Check the current terms below before sending.'
      : 'Your choices are restored. Review your request before sending.'})
}
