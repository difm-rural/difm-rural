// "Create from website" (app CreateServiceScreen and provider-web listing form):
// turns the create-service-draft-from-photo function's website draft into the
// three card messages the provider picks from, and into form values.
import { CATEGORIES } from './categories.ts'
import { normalizePricingType } from './listingPricing.ts'
import { POSTING_DESCRIPTION_MAX, POSTING_TITLE_MAX } from './postingText.ts'

export type WebsiteDraft = Record<string, unknown> & {
  title?: string | null
  category?: string | null
  short_description?: string | null
  full_description?: string | null
  description?: string | null
  pricing_type?: string | null
  price_amount?: number | string | null
  unit_label?: string | null
  service_area?: string | null
  location_name?: string | null
  travel_range_km?: number | string | null
  missing_fields?: unknown
  confidence_notes?: unknown
  card_options?: unknown
  website_image_url?: string | null
  website_image_urls?: unknown
}

export type WebsiteCardOption = { label: string; headline: string; supporting_text: string; style: 'bold' | 'bottom' | 'clean' }

export const WEBSITE_DRAFT_FUNCTION = 'create-service-draft-from-photo'
export const WEBSITE_ADDRESS_ERROR = 'Enter a complete public website address, such as example.co.nz.'
export const WEBSITE_READ_ERROR = 'The website could not be read. Check the address or create the service manually.'

const text = (value: unknown) => (value == null ? '' : String(value))

export function buildWebsiteCardOptions(draft: WebsiteDraft | null | undefined): WebsiteCardOption[] {
  const supplied = Array.isArray(draft?.card_options) ? draft!.card_options as Record<string, unknown>[] : []
  const styles = ['bold', 'bottom', 'clean'] as const
  const labels = ['Bold headline', 'Practical', 'Warm & direct']
  const fallbacks = [
    { headline: text(draft?.short_description || draft?.title) || 'Local rural service', supporting_text: text(draft?.full_description) },
    { headline: text(draft?.title) || 'Ready when you need a hand', supporting_text: text(draft?.short_description || draft?.full_description) },
    { headline: `Need help with ${text(draft?.title || 'your property').toLowerCase()}?`, supporting_text: text(draft?.short_description) },
  ]
  return styles.map((style, index) => {
    const option = supplied[index] || fallbacks[index]
    return {
      label: text(option?.label) || labels[index],
      headline: text(option?.headline || fallbacks[index].headline).slice(0, 55),
      supporting_text: text(option?.supporting_text || fallbacks[index].supporting_text).slice(0, 125),
      style,
    }
  })
}

// The photos found on the website, best first: up to four from
// website_image_urls, or the single website_image_url older functions send.
export const MAX_WEBSITE_PHOTOS = 4
export function websiteDraftImages(draft: WebsiteDraft | null | undefined): string[] {
  const list = Array.isArray(draft?.website_image_urls) ? draft!.website_image_urls as unknown[] : [draft?.website_image_url]
  return [...new Set(list.filter((url): url is string => typeof url === 'string' && /^https?:\/\//i.test(url)))].slice(0, MAX_WEBSITE_PHOTOS)
}

// A category this kind of listing allows; anything else falls back to the
// catch-all (never a name no browse filter matches).
export function websiteDraftCategory(value: unknown, allowed: string[] = CATEGORIES): string {
  if (!value) return ''
  const found = allowed.find(cat => cat.toLowerCase() === String(value).toLowerCase())
  return found || (allowed.includes('General Rural Help') ? 'General Rural Help' : '')
}

export function formatMissingField(field: unknown): string | null {
  const value = text(field).replace(/_/g, ' ').trim().toLowerCase()
  if (!value) return null
  if (value.includes('service area') || value === 'location') return 'Add service area'
  if (value.includes('pricing') || value.includes('rate')) return 'Confirm pricing'
  if (value.includes('availability')) return 'Add availability'
  if (value.includes('title')) return 'Add listing title'
  if (value.includes('category')) return 'Choose category'
  return value.charAt(0).toUpperCase() + value.slice(1)
}

// Form values from a draft plus the card message the provider chose.
export function websiteDraftFields(draft: WebsiteDraft, option?: WebsiteCardOption | null, allowed: string[] = CATEGORIES) {
  const pricingType = normalizePricingType(draft.pricing_type)
  return {
    title: text(draft.title).slice(0, POSTING_TITLE_MAX),
    category: websiteDraftCategory(draft.category, allowed),
    description: text(draft.full_description || draft.description || draft.short_description).slice(0, POSTING_DESCRIPTION_MAX),
    pricingType,
    rate: pricingType === 'quote_required' || draft.price_amount == null ? '' : String(draft.price_amount),
    unitLabel: pricingType === 'per_unit' ? text(draft.unit_label) || 'job' : '',
    locationName: text(draft.service_area || draft.location_name),
    travelRange: draft.travel_range_km != null ? String(draft.travel_range_km) : '',
    cardHeadline: option?.headline || '',
    cardSupportingText: option?.supporting_text || '',
    cardStyle: option?.style || null,
    missing: Array.isArray(draft.missing_fields)
      ? (draft.missing_fields.map(formatMissingField).filter(item => item && !/equipment/i.test(item)) as string[])
      : [],
    notes: Array.isArray(draft.confidence_notes) ? draft.confidence_notes.map(text).filter(Boolean) : [],
  }
}

// The function's own message (e.g. why the website couldn't be read) when it sent one.
export async function functionErrorMessage(error: unknown, fallback: string): Promise<string> {
  const e = error as { message?: string; context?: { clone?: () => { json: () => Promise<{ error?: string }> } } } | null
  try {
    const body = await e?.context?.clone?.().json()
    return body?.error || e?.message || fallback
  } catch {
    return e?.message || fallback
  }
}
