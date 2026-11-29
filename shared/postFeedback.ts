// Improvement tips for a posted job or service listing. Pure and email-safe
// (plain text only), shared by the app's listing performance card and the
// "morning-after" tips email (supabase/functions/process-email-outbox).
//
// Each item: key, title, detail (+ icon/action for the app card).

export type FeedbackItem = { key: string; icon: string; title: string; detail: string; action: 'edit' | 'connections' }

const words = (text: unknown) => String(text ?? '').trim().split(/\s+/).filter(Boolean).length
const hasPhotos = (photos: unknown) => Array.isArray(photos) && photos.some(Boolean)

type JobLike = { photos?: unknown; price_type?: string | null; description?: string | null }
type JobPerformance = { previousProviders?: number } | null | undefined

// Ported from src/lib/listingPerformance.js listingFeedback (same rules and wording).
export function jobFeedback(job: JobLike | null | undefined, performance: JobPerformance): FeedbackItem[] {
  if (!job || !performance) return []
  const items: FeedbackItem[] = []
  if (!hasPhotos(job.photos)) {
    items.push({ key: 'photo', icon: 'image-outline', title: 'Add a photo', detail: 'This listing has no photos. Show the work area or the result you need.', action: 'edit' })
  }
  if (job.price_type === 'open') {
    items.push({ key: 'budget', icon: 'cash-outline', title: 'Add an indicative budget', detail: 'The budget is currently open to offers. A guide can help providers assess the job.', action: 'edit' })
  }
  const count = words(job.description)
  if (count < 25) {
    items.push({ key: 'description', icon: 'document-text-outline', title: 'Add more job detail', detail: `The description is ${count} word${count === 1 ? '' : 's'} long. Include size, access and the result you need.`, action: 'edit' })
  }
  const previous = Number(performance.previousProviders) || 0
  if (previous > 0) {
    items.push({ key: 'connections', icon: 'people-outline', title: 'Invite a previous provider', detail: `You have ${previous} provider${previous === 1 ? '' : 's'} you have worked with before.`, action: 'connections' })
  }
  return items
}

type ServiceLike = {
  kind?: string | null
  photos?: unknown
  description?: string | null
  pricing_type?: string | null
  rate?: number | null
  min_charge?: number | null
  pricing_variants?: unknown
  travel_range_km?: number | null
  availability_enabled?: boolean | null
  lead_time_type?: string | null
}

// Below this a service's travel range is unlikely to reach many rural properties.
export const SMALL_TRAVEL_RANGE_KM = 10

// Kinds where the provider travels to do work and takes bookings over time.
const WORK_KINDS = ['service', 'hire']

export function serviceFeedback(service: ServiceLike | null | undefined): FeedbackItem[] {
  if (!service) return []
  const items: FeedbackItem[] = []
  const kind = service.kind || 'service'
  if (!hasPhotos(service.photos)) {
    items.push({ key: 'photo', icon: 'image-outline', title: 'Add a photo', detail: 'Listings with a photo of your work, gear or place get more interest.', action: 'edit' })
  }
  const count = words(service.description)
  if (count < 25) {
    items.push({ key: 'description', icon: 'document-text-outline', title: 'Add more detail', detail: `The description is ${count} word${count === 1 ? '' : 's'} long. Say what's included, the area you cover and what you need from the customer.`, action: 'edit' })
  }
  const variants = Array.isArray(service.pricing_variants) ? service.pricing_variants : []
  const hasGuide = Number(service.rate) > 0 || Number(service.min_charge) > 0 || variants.some((v: any) => Number(v?.rate) > 0 || Number(v?.min_charge) > 0)
  // Covers "price on request" (quote_required) with no starting rate either.
  if (!hasGuide) {
    items.push({ key: 'price', icon: 'cash-outline', title: 'Add a price guide', detail: 'Price on request with no guide can put people off. A starting rate or typical cost helps them decide to get in touch.', action: 'edit' })
  }
  if (WORK_KINDS.includes(kind)) {
    const range = Number(service.travel_range_km) || 0
    if (range < SMALL_TRAVEL_RANGE_KM) {
      items.push({ key: 'travel', icon: 'navigate-outline', title: range ? 'Check your travel range' : 'Set your travel range', detail: range ? `Your travel range is ${range} km. Rural customers are often further out; a wider range shows your listing to more people.` : "Add how far you'll travel so people nearby can find your listing.", action: 'edit' })
    }
    if (!service.availability_enabled || !service.lead_time_type || service.lead_time_type === 'not_specified') {
      items.push({ key: 'availability', icon: 'time-outline', title: 'Say when you can take work', detail: 'Add your availability or usual lead time so customers know when to expect you.', action: 'edit' })
    }
  }
  return items
}
