import {formatMoney as nzMoney,formatWorkDate} from './formatting.js'
import {parseNzDate} from './dates'
// Shared vocabulary + formatting for provider offers (bids), so the offer form
// and every place that displays an offer read the same. Mirrors the service
// pricing model (see CreateServiceScreen / lib pricing).

// "Tue 1 Dec 2026", or "Tue 1 Dec 2026, 9:00 am" when the offer gives a start time ("09:00[:00]").
export function formatOfferAvailability(value: unknown, time?: unknown, period?: string|null): string {
  const day = formatWorkDate(parseNzDate(value))
  if (period) return day === '—' ? period : [day,period].join(', ')
  const m = typeof time === 'string' ? /^(\d{2}):(\d{2})/.exec(time) : null
  if (!m || day === '—') return day
  const hour = Number(m[1])
  return `${day}, ${hour % 12 || 12}:${m[2]} ${hour < 12 ? 'am' : 'pm'}`
}

// Pricing basis the provider chooses for their offer.
export const OFFER_PRICING_TYPES = [
  { id: 'fixed',    label: 'Fixed price' },
  { id: 'hourly',   label: 'Hourly rate' },
  { id: 'per_unit', label: 'Per unit' },
  { id: 'quote',    label: 'Estimate' },
  { id: 'separate_quote', label: 'Quote provided separately' },
]

// "Quote provided separately": the provider gave the requester a written quote
// or estimate outside the app (bids.pricing_type 'separate_quote'). The total
// is optional; how it was sent is required (bids.quote_sent_via).
export const SEPARATE_QUOTE = 'separate_quote'
export const isSeparateQuote = (pricingType: string | null | undefined) => pricingType === SEPARATE_QUOTE
export const QUOTE_SENT_VIA_OPTIONS = [
  { id: 'email',     label: 'Email' },
  { id: 'in_person', label: 'In person' },
  { id: 'message',   label: 'Message' },
]
export const SEPARATE_QUOTE_HELP = "Use this when you've given the requester a written quote or estimate outside the app. They can accept it here."
export const SEPARATE_QUOTE_MESSAGE_PLACEHOLDER = 'e.g. As discussed on site, quote emailed to you'

// "Quote provided separately · Email", or '' for any other basis.
export function offerQuoteLine(offer: { pricing_type?: string | null; quote_sent_via?: string | null } | null | undefined): string {
  if (!isSeparateQuote(offer?.pricing_type)) return ''
  const via = QUOTE_SENT_VIA_OPTIONS.find(option => option.id === offer?.quote_sent_via)?.label
  return via ? `Quote provided separately · ${via}` : 'Quote provided separately'
}

// Validates the separate-quote fields of the offer form (app and website):
// an optional positive total, and how it was sent.
export function separateQuoteInput(total: unknown, sentVia: unknown):
  { ok: true; amount: number | null; quote_sent_via: string } | { ok: false; error: string } {
  const text = String(total ?? '').replace(/[$,\s]/g, '')
  const amount = text ? Math.round(Number(text) * 100) / 100 : null
  if (amount !== null && (!Number.isFinite(amount) || amount <= 0 || amount > 10000000))
    return { ok: false, error: 'Enter a quote total above $0, or leave it blank.' }
  if (!QUOTE_SENT_VIA_OPTIONS.some(option => option.id === sentVia))
    return { ok: false, error: 'Choose how the quote was sent.' }
  return { ok: true, amount, quote_sent_via: String(sentVia) }
}

// Materials handling — only relevant when the job asks the provider to supply
// materials (jobs.materials_type === 'provider').
export const OFFER_MATERIALS_OPTIONS = [
  { id: 'included', label: 'Included in price' },
  { id: 'estimate', label: 'Estimated, at actuals' },
  { id: 'quote',    label: 'Quoted separately' },
]

export const OFFER_MATERIALS_LABELS = {
  included: 'Materials included in price',
  estimate: 'Materials estimated, charged at actual cost',
  quote:    'Materials quoted separately',
}

// Neutral status wording shown to the PROVIDER about their own offer — no
// marketplace/ranking signals (offers are private between provider & requester).
export function offerStatusLabel(status:string|null|undefined) {
  switch (status) {
    case 'pending':   return 'Offer sent'
    case 'accepted':  return 'Accepted'
    case 'rejected':  return 'Not selected'
    case 'withdrawn': return 'Withdrawn'
    default:          return status || ''
  }
}

// Formats an offer amount according to its pricing basis (for display). A
// separate quote shows its total if given, else "See quote".
export function formatOfferAmount(amount:number|string|null|undefined, pricingType:string|null|undefined) {
  if (isSeparateQuote(pricingType)) {
    const value = Number(amount)
    return amount !== null && amount !== undefined && amount !== '' && Number.isFinite(value) && value > 0 ? nzMoney(value) : 'See quote'
  }
  switch (pricingType) {
    case 'hourly':   return `${nzMoney(amount)}/hr`
    case 'per_unit': return `${nzMoney(amount)}/unit`
    case 'quote':    return `${nzMoney(amount)} est.`
    default:         return `${nzMoney(amount)}`
  }
}

// "Payment: $150 by bank transfer" — the line posted with a job confirmation.
// Mirrors public.job_payment_line() in the database so previews match.
const PAYMENT_METHOD_PHRASES: Record<string, string> = {
  bank_transfer: 'by bank transfer',
  cash: 'cash on the day',
  invoice: 'by invoice',
  agreed: 'as agreed',
}
export function paymentLine(amount:number|string|null|undefined, pricingType:string|null|undefined, method:string|null|undefined) {
  const value = Number(amount)
  const money = amount !== null && amount !== undefined && Number.isFinite(value) && value > 0 ? `${formatOfferAmount(value, pricingType)} ` : ''
  return `Payment: ${money}${PAYMENT_METHOD_PHRASES[method || ''] || 'as agreed'}`
}
export const HOURLY_OFFER_GUIDANCE = 'Enter the price for one hour of work.'

export type OfferPriceLine = { label: string; amount: string; automaticLabel?: boolean; automaticAmount?: boolean }

function defaultPriceDescription(pricingType: string) {
  if (pricingType === 'fixed') return 'Fixed price'
  if (pricingType === 'hourly') return 'Labour'
  return ''
}

// A posted fixed total can seed a new offer, never an hourly or unit rate.
export function fixedJobAmount(type?: string | null, price?: number | string | null) {
  const amount = Number(price)
  return type === 'fixed' && Number.isFinite(amount) && amount > 0 && amount <= 10000000
    && Math.abs(amount * 100 - Math.round(amount * 100)) < 0.000001 ? String(amount) : ''
}

export const OFFER_PERIODS = ['Morning','Midday','Afternoon'] as const
export const OFFER_CHAT_HINT = 'Use chat to confirm the actual day and time.'

export function initialOfferLines(offer?: { line_items?: { label: string; amount: number }[] | null; amount?: number | null }, suggested = ''): OfferPriceLine[] {
  if (offer?.line_items?.length) return offer.line_items.map(line => ({ label: line.label, amount: String(line.amount) }))
  if (offer) return [{ label: '', amount: offer.amount == null ? '' : String(offer.amount) }]
  return [{ label: defaultPriceDescription('fixed'), amount: suggested, automaticLabel: true, ...(suggested ? {automaticAmount:true} : {}) }]
}

export function updateOfferPricingDescription(lines: OfferPriceLine[], pricingType: string, suggested = ''): OfferPriceLine[] {
  return lines.map(line => ({
    ...line,
    ...(line.automaticLabel ? {label:defaultPriceDescription(pricingType)} : {}),
    ...(line.automaticAmount ? {amount:pricingType === 'fixed' && lines.length === 1 ? suggested : ''} : {}),
  }))
}

export function setOfferAmount(line: OfferPriceLine, amount: string): OfferPriceLine {
  return {...line, amount, automaticAmount:false}
}

export function addOfferLine(lines: OfferPriceLine[]): OfferPriceLine[] {
  // Itemising starts with a blank breakdown, so the posted total isn't added twice.
  return [...lines.map(line => line.automaticAmount ? setOfferAmount(line,'') : line), {label:'', amount:''}]
}

export function editOfferPriceDescription(line: OfferPriceLine, label: string): OfferPriceLine {
  return { ...line, label, automaticLabel: false }
}


// Use the same wording when composing, accepting and reviewing an offer.
export function pricingGuidance(type:string){
  switch(type){
    case 'fixed': return 'Enter the total for the work described. Say what is included.'
    case 'hourly': return HOURLY_OFFER_GUIDANCE
    case 'per_unit': return 'Enter the price for one unit. Name the unit, for example a metre of fencing.'
    case 'quote': return 'Give your best estimate. Explain what could change the final price.'
    default: return ''
  }
}

type Terms = {amount?:number|string|null;pricing_type?:string|null;quote_sent_via?:string|null;
  available_from?:string|null;available_time?:string|null;available_period?:string|null;estimated_duration?:string|null;materials?:string|null}
export function offerTerms(bid:Terms){
  const type=bid.pricing_type
  const amount=Number.isFinite(Number(bid.amount))&&Number(bid.amount)>0?formatOfferAmount(bid.amount,type):''
  if(isSeparateQuote(type))return [offerQuoteLine(bid),amount||'See quote'].filter(Boolean).join(' · ')
  const label=OFFER_PRICING_TYPES.find(t=>t.id===type)?.label
  if(!amount)return 'Price to confirm'
  return label?label+' · '+(type==='quote'?nzMoney(bid.amount):amount):amount
}

export function acceptanceDetails(bid:Terms){
  const start=bid.available_from||bid.available_period?formatOfferAvailability(bid.available_from,bid.available_time,bid.available_period):''
  const materials=OFFER_MATERIALS_OPTIONS.find(o=>o.id===bid.materials)
  const terms=bid.pricing_type==='quote'?'Agree the final price together.':
    bid.pricing_type==='hourly'?'The final cost depends on hours worked.':
    bid.pricing_type==='per_unit'?'The final cost depends on the quantity.':
    isSeparateQuote(bid.pricing_type)?'Check the separate quote or estimate before accepting.':''
  return [offerTerms(bid),terms,materials&&OFFER_MATERIALS_LABELS[materials.id as keyof typeof OFFER_MATERIALS_LABELS],
    start&&start!=='—'?(bid.available_from?'Available from ':'Time of day: ')+start:'',bid.estimated_duration?.trim()?'Estimated duration: '+bid.estimated_duration.trim():'',
    'The provider confirms arrival after acceptance.'].filter(Boolean).join('\n')
}

export const quoteRequests=[
  {label:'Request photos',draft:'Could you add a close-up and a wider photo of the work to the job? Please leave out people, addresses, gate codes and identifying landmarks.'},
  {label:'Ask for measurements',draft:'Could you share the approximate measurements or quantity so I can price the work? A rough estimate is fine.'},
  {label:'Ask about access',draft:'Are there any access limits for equipment, such as a narrow gate or steep ground? Please leave out addresses and gate codes.'},
]
