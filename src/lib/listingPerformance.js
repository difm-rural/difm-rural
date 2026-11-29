import { supabase } from './supabase'
import { normaliseServicePerformance } from '../../shared/servicePerformance'

// Wording lives in shared/ so the website says the same.
export { normaliseServicePerformance, servicePerformanceLine, jobPerformanceLine, SERVICE_VIEWS_NOTE } from '../../shared/servicePerformance'

export async function recordJobProviderView(jobId) {
  if (!jobId) return false
  try {
    const { data, error } = await supabase.rpc('record_job_provider_view', {
      p_job_id: jobId,
    })
    return !error && data === true
  } catch {
    return false
  }
}

export async function fetchJobListingPerformance(jobId) {
  if (!jobId) return null
  const { data, error } = await supabase.rpc('get_job_listing_performance', {
    p_job_id: jobId,
  })
  if (error) {
    console.log('Could not load listing performance:', error)
    return null
  }
  const row = Array.isArray(data) ? data[0] : data
  if (!row) return null
  return {
    providerViews: Number(row.provider_views) || 0,
    matchingProviders: Number(row.matching_providers) || 0,
    previousProviders: Number(row.previous_providers) || 0,
  }
}

export function listingFeedback(job, performance) {
  if (!job || !performance) return []

  const photos = Array.isArray(job.photos) ? job.photos.filter(Boolean) : []
  const words = String(job.description || '').trim().split(/\s+/).filter(Boolean).length
  const items = []

  if (photos.length === 0) {
    items.push({
      key: 'photo',
      icon: 'image-outline',
      title: 'Add a photo',
      detail: 'This listing has no photos. Show the work area or the result you need.',
      action: 'edit',
    })
  }

  if (job.price_type === 'open') {
    items.push({
      key: 'budget',
      icon: 'cash-outline',
      title: 'Add an indicative budget',
      detail: 'The budget is currently open to offers. A guide can help providers assess the job.',
      action: 'edit',
    })
  }

  if (words < 25) {
    items.push({
      key: 'description',
      icon: 'document-text-outline',
      title: 'Add more job detail',
      detail: `The description is ${words} word${words === 1 ? '' : 's'} long. Include size, access and the result you need.`,
      action: 'edit',
    })
  }

  if (performance.previousProviders > 0) {
    items.push({
      key: 'connections',
      icon: 'people-outline',
      title: 'Invite a previous provider',
      detail: `You have ${performance.previousProviders} provider${performance.previousProviders === 1 ? '' : 's'} you have worked with before.`,
      action: 'connections',
    })
  }

  return items
}

// ─── Service listings ─────────────────────────────────────────────────────────
// A view = a signed-in member (not the owner) opened a live listing, counted
// once per member (supabase/migrations/20261129120000_service_listing_views.sql).
// All three swallow errors: counts are a nice-to-have and must never break a
// screen (e.g. before the migration is applied).

export async function recordServiceView(serviceId) {
  if (!serviceId) return false
  try {
    const { data, error } = await supabase.rpc('record_service_view', { p_service_id: serviceId })
    return !error && data === true
  } catch {
    return false
  }
}

export async function fetchServiceListingPerformance(serviceId) {
  if (!serviceId) return null
  try {
    const { data, error } = await supabase.rpc('get_service_listing_performance', { p_service_id: serviceId })
    if (error) return null
    return normaliseServicePerformance(Array.isArray(data) ? data[0] : data)
  } catch {
    return null
  }
}

// { [serviceId]: performance } for every listing you own, or null on failure.
export async function fetchMyServicesPerformance() {
  try {
    const { data, error } = await supabase.rpc('get_my_services_performance')
    if (error || !Array.isArray(data)) return null
    return Object.fromEntries(data.map(row => [row.service_id, normaliseServicePerformance(row)]))
  } catch {
    return null
  }
}
