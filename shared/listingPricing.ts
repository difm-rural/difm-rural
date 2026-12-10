import {formatMoney as nzMoney} from './formatting.js'
import {websitePriceLabel} from './listingWebsite.ts'
// Web bundler mechanism: (a) LOCKED — widen turbopack.root to repo root + @shared/*
// tsconfig alias; /shared authored in .ts so types flow to both web apps
// (public-web allowJs:false satisfied, no .d.ts needed). (b) workspace package was
// tested with a real npm install and REJECTED: turbopack canonicalizes the symlink
// to /shared and requires it inside turbopack.root, so (b) also needs a widened
// root — identical repo-wide dev-watch as (a), with extra plumbing. No narrow-watch win.
//
// Shared, UI-free listing pricing/kind model — the single source of truth for
// both the React Native app and the web apps (admin-web, public-web, future
// provider web). Pure data + string/number helpers only: NO React, React
// Native, or bundler-specific imports, and no dependency on src/lib, so any
// bundler can consume it. Authored in TypeScript so every consumer gets real
// types from source (no hand-maintained .d.ts); Metro/babel-preset-expo strips
// the types for the RN app.

export type PricingTypeId = 'fixed' | 'hourly' | 'day_rate' | 'per_unit' | 'quote_required'
export type ListingKind = 'service' | 'grazing' | 'hire' | 'lease' | 'for_sale'
export type AddOnBasis = 'flat' | 'per_km' | 'per_unit'

export interface Option { id: string; label: string }

export const PRICING_TYPES: Option[] = [
  { id: 'fixed', label: 'Fixed price' },
  { id: 'hourly', label: 'Hourly rate' },
  { id: 'day_rate', label: 'Day rate' },
  { id: 'per_unit', label: 'Per load/unit' },
  { id: 'quote_required', label: 'Quote required' },
]

// Headline rate display for a single listing price. Pure counterpart of the old
// component-state formatRate in CreateServiceScreen, so web and RN share one
// rate-display rule. rate is whatever the form holds (string or number); it is
// formatted with NZ thousands separators, matching mobile and web.
export function formatRate(
  pricingType: string,
  rate: string | number | null | undefined,
  unitLabel?: string | null,
  minimumCharge?: string | number | null,
  websiteUrl?: string | null,
): string {
  if (websiteUrl) return websitePriceLabel(websiteUrl)
  if (pricingType === 'quote_required') return 'Quote required'
  if (String(rate??'').trim()!=='' && Number(rate)===0) return Number(minimumCharge)>0?`Minimum ${nzMoney(minimumCharge)}`:'Free'
  if (pricingType === 'hourly') return `${nzMoney(rate)}/hr`
  if (pricingType === 'day_rate') return `${nzMoney(rate)}/day`
  if (pricingType === 'per_unit') return `${nzMoney(rate)}/${unitLabel || 'unit'}`
  return `${nzMoney(rate)} fixed`
}

export const PAYMENT_OPTIONS: Option[] = [
  { id: 'upfront', label: 'Pay upfront' },
  { id: 'on_completion', label: 'On completion' },
]

export const MATERIALS_OPTIONS: Option[] = [
  { id: 'included', label: 'Included' },
  { id: 'estimate', label: 'Plus materials' },
  { id: 'requester_supplies', label: 'Requester supplies' },
]
export const materialsLabel = (id: string): string =>
  MATERIALS_OPTIONS.find(o => o.id === id)?.label || '—'

export const ADDON_BASES: Option[] = [
  { id: 'flat', label: 'Flat' },
  { id: 'per_km', label: 'Per km' },
  { id: 'per_unit', label: 'Per unit' },
]

// Draft shapes carry string inputs (create-screen state); numbers are tolerated too.
export interface AddOnDraft { label?: string; amount?: string | number; basis?: string; unit_label?: string }
export interface VariantDraft {
  label?: string
  pricing_type?: string
  rate?: string | number
  unit_label?: string
  min_units?: string | number
  min_charge?: string | number
}

// Display token for a display-only add-on: flat -> "+$120 float",
// per_km -> "+$3/km", per_unit -> "+$2.50/bale". Works on the create-screen
// state shape (string amount); label appended when present, unit defaults to "unit".
export function addOnDisplay(a: AddOnDraft): string {
  const amt = String(a.amount ?? '').trim()
  const label = String(a.label || '').trim()
  const price = a.basis === 'per_km'
    ? `+${nzMoney(amt)}/km`
    : a.basis === 'per_unit'
    ? `+${nzMoney(amt)}/${(a.unit_label || 'unit').trim() || 'unit'}`
    : `+${nzMoney(amt)}`
  return label ? `${price} ${label}` : price
}

export const VARIANT_PRICING_TYPES: Option[] = PRICING_TYPES.filter(pt => pt.id !== 'quote_required')
// Rate token for a variant (create-screen state shape, string rate). Unit
// defaults to "unit" so per_unit never renders a dangling "/".
export function variantRateToken(v: VariantDraft): string {
  const amt = String(v.rate ?? '').trim()
  if (v.pricing_type === 'hourly')   return `${nzMoney(amt)}/hr`
  if (v.pricing_type === 'day_rate') return `${nzMoney(amt)}/day`
  if (v.pricing_type === 'per_unit') return `${nzMoney(amt)}/${(v.unit_label || 'unit').trim() || 'unit'}`
  return `${nzMoney(amt)}`
}
export function variantDisplay(v: VariantDraft): string {
  const label = String(v.label || '').trim()
  const min = String(v.min_units ?? '').trim()
  return `${label ? label + ': ' : ''}${variantRateToken(v)}${min ? ` (min ${min})` : ''}`
}
// A variant is publishable only with a label and a finite positive rate.
export function isValidVariant(v: VariantDraft): boolean {
  const r = parseFloat(String(v.rate))
  return !!String(v.label || '').trim() && Number.isFinite(r) && r > 0
}

export const LISTING_KINDS: Option[] = [
  { id: 'service',  label: 'Service' },
  { id: 'grazing',  label: 'Grazing' },
  { id: 'hire',     label: 'Hire' },
  { id: 'lease',    label: 'Lease' },
  { id: 'for_sale', label: 'For sale' },
]
export const KIND_IS_RESOURCE: Record<ListingKind, boolean> = {
  service: false, grazing: true, hire: true, lease: true, for_sale: true,
}
// Kinds managed as listings that can be closed after an arrangement or sale.
export const KIND_ENQUIRY: ListingKind[] = ['for_sale', 'grazing', 'lease']
// Grazing supports both enquiries and booking requests.
export const KIND_ENQUIRY_ONLY: ListingKind[] = ['for_sale', 'lease']

// Per-kind pricing defaults — applied to NEW listings only, still editable.
// service.pricingType '' == normalizePricingType(undefined), i.e. the canonical
// pre-L2 new-listing default (so switching to service is byte-for-byte unchanged).
// Service offerings pick a pricing unit (E2E Dec 2026). "Per metre" is stored
// as per_unit + unit_label 'metre', so bookings, estimates and the database
// need nothing new; the requester enters approximate metres. "Other unit"
// only shows for an offering that already uses another per-unit price.
export const METRE_UNIT = 'metre'
const METRE_LABELS = ['metre', 'metres', 'meter', 'meters', 'm', 'lineal metre', 'linear metre', 'lm']
export function isPerMetre(pricingType?: string | null, unitLabel?: string | null): boolean {
  return pricingType === 'per_unit' && METRE_LABELS.includes(String(unitLabel || '').trim().toLowerCase())
}
export type PricingUnitId = 'hourly' | 'per_metre' | 'day_rate' | 'fixed' | 'quote_required' | 'per_unit'
export const SERVICE_PRICING_UNITS: {id: PricingUnitId; label: string}[] = [
  {id: 'hourly', label: 'Per hour'},
  {id: 'per_metre', label: 'Per metre'},
  {id: 'day_rate', label: 'Per day'},
  {id: 'fixed', label: 'Fixed price'},
  {id: 'quote_required', label: 'Quote on request'},
]
export function pricingUnitId(pricingType?: string | null, unitLabel?: string | null): PricingUnitId | '' {
  if (isPerMetre(pricingType, unitLabel)) return 'per_metre'
  return (['hourly', 'day_rate', 'fixed', 'quote_required', 'per_unit'].includes(pricingType || '') ? pricingType : '') as PricingUnitId | ''
}
export function servicePricingUnits(current?: string | null) {
  return current === 'per_unit' ? [...SERVICE_PRICING_UNITS, {id: 'per_unit' as const, label: 'Other unit'}] : SERVICE_PRICING_UNITS
}
// The pricing_type / unit_label a choice saves as. unitLabel is kept for "Other unit".
export function applyPricingUnit(id: string, unitLabel = ''): {pricingType: string; unitLabel: string} {
  if (id === 'per_metre') return {pricingType: 'per_unit', unitLabel: METRE_UNIT}
  if (id === 'per_unit') return {pricingType: 'per_unit', unitLabel: isPerMetre('per_unit', unitLabel) ? '' : unitLabel}
  return {pricingType: id, unitLabel: ''}
}
// The booking's quantity prompt: per metre asks for approximate metres.
export function quantityPrompt(pricingType?: string | null, unitLabel?: string | null): string | null {
  return isPerMetre(pricingType, unitLabel) ? 'Approx. metres' : null
}
// "$12/metre + materials" when materials are charged on top.
export function withMaterials(price: string, materials?: string | null): string {
  return materials === 'estimate' && price && price !== '—' ? `${price} + materials` : price
}

export interface KindPricingDefault { pricingType: string; unitLabel: string }
export const KIND_PRICING_DEFAULTS: Record<ListingKind, KindPricingDefault> = {
  service:  { pricingType: '',         unitLabel: '' },
  grazing:  { pricingType: 'per_unit', unitLabel: 'head/week' },
  hire:     { pricingType: 'day_rate', unitLabel: '' },
  lease:    { pricingType: 'per_unit', unitLabel: 'week' },
  for_sale: { pricingType: 'per_unit', unitLabel: 'bale' },
}

export interface KindPricingConfig {
  types: string[]
  unit?: 'free'
  unitOptions?: string[]
  unitAllowOther?: boolean
  typeLabels?: Record<string, string>
  minLabel?: string
  capacity?: boolean
  showPayment: boolean
  showMaterials: boolean
}
// Kind-aware DEFAULT pricing view. Maps to existing pricing_type values; only
// which types/unit/minimum show (and payment/materials) differ. service = today.
export const KIND_PRICING: Record<ListingKind, KindPricingConfig> = {
  service:  { types: ['fixed', 'hourly', 'day_rate', 'per_unit', 'quote_required'], unit: 'free', showPayment: true,  showMaterials: true },
  hire:     { types: ['day_rate', 'per_unit', 'quote_required'], unitOptions: ['day', 'week'], showPayment: true, showMaterials: false },
  lease:    { types: ['per_unit', 'fixed', 'quote_required'], typeLabels: { per_unit: 'Per period', fixed: 'Fixed total' }, unitOptions: ['week', 'month'], minLabel: 'Minimum term', showPayment: false, showMaterials: false },
  grazing:  { types: ['per_unit', 'quote_required'], unitOptions: ['head/week', 'head/month', 'ha'], capacity: true, showPayment: false, showMaterials: false },
  for_sale: { types: ['per_unit', 'fixed', 'quote_required'], typeLabels: { per_unit: 'Per unit', fixed: 'Fixed lot' }, unitOptions: ['each', 'bale', 'tonne', 'kg'], unitAllowOther: true, minLabel: 'Minimum quantity', showPayment: false, showMaterials: false },
}
export function pricingTypeLabel(cfg: KindPricingConfig, id: string): string {
  return (cfg.typeLabels && cfg.typeLabels[id]) || PRICING_TYPES.find(p => p.id === id)?.label || id
}

export interface KindCopy { header: string; titlePlaceholder: string; descriptionPlaceholder: string }
export const KIND_COPY: Record<ListingKind, KindCopy> = {
  service:  { header: 'Advertise a service',        titlePlaceholder: 'e.g. Tractor topping with operator',
    descriptionPlaceholder: 'What’s included, the gear you use, and the area you cover.' },
  grazing:  { header: 'Advertise grazing',          titlePlaceholder: 'e.g. 8ha winter grazing, good fences & water',
    descriptionPlaceholder: 'Area, feed, fencing, water, stock suited, and when it’s available.' },
  hire:     { header: 'Advertise gear for hire',    titlePlaceholder: 'e.g. Tandem trailer, 3.5T',
    descriptionPlaceholder: 'Make, size and condition, what’s included, and pickup or delivery.' },
  lease:    { header: 'Advertise space to lease',   titlePlaceholder: 'e.g. Dry shed, 100m², secure',
    descriptionPlaceholder: 'Size, access, power and water, what it suits, and the lease term.' },
  for_sale: { header: 'Advertise an item for sale', titlePlaceholder: 'e.g. Meadow hay, small squares',
    descriptionPlaceholder: 'Quantity, condition or quality, and pickup or delivery.' },
}
export function step1Heading(kind: string): string {
  const map: Record<string, string> = {
    service:  'What service can you offer?',
    grazing:  'What grazing do you have?',
    hire:     'What gear are you hiring out?',
    lease:    'What space are you leasing?',
    for_sale: 'What are you selling?',
  }
  return map[kind] || 'What service can you offer?'
}

// Normalise a free/legacy pricing_type string to a known id ('' when unknown).
export function normalizePricingType(value: unknown): string {
  const v = String(value || '').toLowerCase()
  if (v === 'hourly') return 'hourly'
  if (v === 'fixed') return 'fixed'
  if (v === 'quote_required' || v === 'unknown') return 'quote_required'
  if (v === 'day_rate' || v === 'per_day') return 'day_rate'
  if (v === 'per_unit' || v === 'per_load' || v === 'per_job') return 'per_unit'
  return ''
}

// The rate a booking was made on (bookings.option_label / option_price):
// the option's label, "Standard rate" for the main rate of a listing that also
// has options, or null when the listing has just the one rate.
export const STANDARD_RATE_LABEL = 'Standard rate'
export function bookingOptionLabel(service: { pricing_variants?: unknown } | null | undefined, option: { label?: string | null } | null | undefined): string | null {
  const label = String(option?.label ?? '').trim()
  if (label) return label.slice(0, 120)
  const variants = service?.pricing_variants
  return Array.isArray(variants) && variants.length ? STANDARD_RATE_LABEL : null
}
export function optionPrice(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}
