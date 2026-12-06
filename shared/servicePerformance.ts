// Listing performance wording shared by the app and the website.
// Counts come from get_service_listing_performance / get_my_services_performance
// (supabase/migrations/20261129120000_service_listing_views.sql). A view is a
// signed-in member (not the owner) opening a live listing, counted once each.

export type ServicePerformance = { serviceId: string | null; views: number; viewsThisWeek: number; enquiries: number; bookings: number; websiteClicks: number }

export function normaliseServicePerformance(row: any): ServicePerformance | null {
  if (!row) return null
  return {
    serviceId: row.service_id || null,
    views: Number(row.views_total) || 0,
    viewsThisWeek: Number(row.views_7d) || 0,
    enquiries: Number(row.enquiries) || 0,
    bookings: Number(row.bookings) || 0,
    websiteClicks: Number(row.website_clicks) || 0,
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// "12 views · 3 enquiries · 1 booking · 4 this week · 2 website clicks"
// (this week and website clicks only when > 0).
export function servicePerformanceLine(p: ServicePerformance | null | undefined): string {
  if (!p) return ''
  const parts = [plural(p.views, 'view'), `${p.enquiries} ${p.enquiries === 1 ? 'enquiry' : 'enquiries'}`, plural(p.bookings, 'booking')]
  if (p.viewsThisWeek > 0) parts.push(`${p.viewsThisWeek} this week`)
  if (p.websiteClicks > 0) parts.push(plural(p.websiteClicks, 'website click'))
  return parts.join(' · ')
}

// One line for an open job that already has offers: "12 provider views · 3 offers".
export function jobPerformanceLine(p: { providerViews: number } | null | undefined, offerCount = 0): string {
  if (!p) return ''
  return `${plural(p.providerViews, 'provider view')} · ${plural(offerCount, 'offer')}`
}

export const SERVICE_VIEWS_NOTE = 'Views count signed-in members who opened this offering, once each.'
