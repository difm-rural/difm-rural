// A listing can send customers to the provider's own website to book and pay
// (services.website_url, supabase/migrations/20261201090000_listing_website_handoff.sql).
// Rural Connections never handles that payment, and messaging stays available.
// Shared by the app, both websites and the AI connector.
//
// Plain string parsing on purpose: React Native's URL polyfill doesn't
// implement hostname/searchParams.

export const WEBSITE_ERROR = 'Enter your website address, such as smithwater.co.nz.'
export const WEBSITE_STILL_MESSAGE = 'Customers can still message you on Rural Connections.'
export const WEBSITE_PAYMENT_NOTE = "You'll book and pay on the provider's own website. Rural Connections isn't part of that payment."

const MAX_LENGTH = 300
const PARTS = /^https:\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/

type Parts = { host: string; port: string; path: string; query: string; hash: string }

function split(url: string): Parts | null {
  const m = PARTS.exec(url)
  if (!m) return null
  const authority = m[1]
  if (authority.includes('@')) return null
  const port = /:(\d{1,5})$/.exec(authority)?.[0] || ''
  const host = authority.slice(0, authority.length - port.length).toLowerCase()
  return { host, port, path: m[2] || '', query: m[3] || '', hash: m[4] || '' }
}

function validHost(host: string): boolean {
  if (!host || !host.includes('.') || host.length > 253) return false
  if (host === 'localhost' || host.endsWith('.localhost')) return false
  const labels = host.split('.')
  if (labels.some(l => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return false
  // The last label must be a real top-level domain (letters, or punycode);
  // this also rules out IPv4 addresses such as 192.168.1.1.
  return /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(labels[labels.length - 1])
}

// "smithwater.co.nz" -> { url: 'https://smithwater.co.nz', error: '' }.
// Empty input -> { url: null, error: '' } (the caller decides if it's needed).
export function normaliseListingWebsite(input: unknown): { url: string | null; error: string } {
  let value = String(input ?? '').trim()
  if (!value) return { url: null, error: '' }
  const fail = { url: null, error: WEBSITE_ERROR }
  if (/\s/.test(value)) return fail
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(value)?.[1]
  if (scheme) {
    if (scheme.toLowerCase() !== 'https') return fail // http://, ftp:// …
    value = 'https://' + value.slice(scheme.length + 3)
  } else {
    if (/^(?:javascript|data|vbscript|file|mailto|tel|about|blob):/i.test(value)) return fail
    value = 'https://' + value.replace(/^\/+/, '')
  }
  const parts = split(value)
  if (!parts || !validHost(parts.host)) return fail
  const url = `https://${parts.host}${parts.port}${parts.path}${parts.query}${parts.hash}`
  if (url.length > MAX_LENGTH) return fail
  return { url, error: '' }
}

// "https://www.smithwater.co.nz/book" -> "smithwater.co.nz"
export function websiteDomain(url: unknown): string {
  const parts = split(String(url ?? '').trim())
  return parts ? parts.host.replace(/^www\./, '') : ''
}

// A listing that sends customers to the provider's website has no price on
// Rural Connections (the form hides pricing), so every price line shows this.
export function websitePriceLabel(url: unknown): string {
  const domain = websiteDomain(url)
  return domain ? `Prices on ${domain}` : 'Prices on website'
}

// What a website listing stores in place of pricing (no rate, nothing extra).
export const WEBSITE_LISTING_PRICING = {
  pricing_type: 'quote_required', rate: 0, unit_label: null, minimum_units: 1, max_units: null,
  min_charge: null, pricing_add_ons: [], pricing_variants: [], pricing_terms: null, payment_timing: 'on_completion',
} as const

export type WebsiteMedium = 'app' | 'web' | 'assistant'

// Adds utm_source / utm_medium / utm_campaign so the provider can see Rural
// Connections visits in their own analytics. Keeps the existing query string
// and never overwrites UTM values the provider already set.
export function websiteLinkWithUtm(url: unknown, listingId: unknown, medium: WebsiteMedium): string {
  const raw = String(url ?? '').trim()
  const parts = split(raw)
  if (!parts) return raw
  const query = parts.query.replace(/^\?/, '')
  const pairs = query ? query.split('&').filter(Boolean) : []
  const keys = new Set(pairs.map(p => {
    try { return decodeURIComponent(p.split('=')[0].replace(/\+/g, ' ')) } catch { return p.split('=')[0] }
  }))
  const add: [string, string][] = [
    ['utm_source', 'ruralconnections'],
    ['utm_medium', medium],
    ['utm_campaign', `listing_${String(listingId ?? '')}`],
  ]
  for (const [k, v] of add) if (!keys.has(k)) pairs.push(`${k}=${encodeURIComponent(v)}`)
  return `https://${parts.host}${parts.port}${parts.path || '/'}?${pairs.join('&')}${parts.hash}`
}

export const PAYMENT_METHOD_OPTIONS = [
  { id: 'cash', label: 'Cash' },
  { id: 'bank_transfer', label: 'Bank transfer' },
  { id: 'card', label: 'Card' },
  { id: 'invoice', label: 'Invoice / account' },
] as const
export type ListingPaymentMethod = typeof PAYMENT_METHOD_OPTIONS[number]['id']

// Known ids only, in the standard order.
export function cleanPaymentMethods(ids: unknown): ListingPaymentMethod[] {
  const list = Array.isArray(ids) ? ids.map(String) : []
  return PAYMENT_METHOD_OPTIONS.filter(o => list.includes(o.id)).map(o => o.id)
}

// ['bank_transfer','cash'] -> "Cash · Bank transfer"
export function paymentMethodsLabel(ids: unknown): string {
  const chosen = cleanPaymentMethods(ids)
  return PAYMENT_METHOD_OPTIONS.filter(o => chosen.includes(o.id)).map(o => o.label).join(' · ')
}
