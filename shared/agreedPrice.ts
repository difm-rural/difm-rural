// The agreed price on a booking (20261226090000): set or changed by either
// person once it is confirmed. It sits above the calculated estimate, which is
// then shown smaller as the "Original estimate". App and website both use these.
import {formatDate, formatMoney} from './formatting.js'

export type AgreedPriceBooking = {
  status?: string | null
  payment_received_at?: string | null
  agreed_price?: number | string | null
  agreed_price_note?: string | null
  agreed_price_materials_included?: boolean | null
  agreed_price_set_by?: string | null
  agreed_price_set_at?: string | null
}

export const AGREED_PRICE_STATUSES = ['confirmed', 'in_progress', 'completed']
export const AGREED_PRICE_NOTE_MAX = 300

export function hasAgreedPrice(b: AgreedPriceBooking | null | undefined): boolean {
  return b?.agreed_price !== null && b?.agreed_price !== undefined && String(b.agreed_price).trim() !== ''
}

// Either person may set or change it once the booking is confirmed.
export function canSetAgreedPrice(b: AgreedPriceBooking | null | undefined, role: string | null | undefined): boolean {
  return !b?.payment_received_at && (role === 'provider' || role === 'requester') && AGREED_PRICE_STATUSES.includes(String(b?.status || ''))
}

// "Agreed price $450 · set by Pat Provider · 11 Dec 2026"
export function agreedPriceLine(b: AgreedPriceBooking, setByName?: string | null): string {
  const name = (setByName || '').trim()
  return 'Agreed price ' + formatMoney(b.agreed_price) + (name ? ' · set by ' + name : '') + (b.agreed_price_set_at ? ' · ' + formatDate(b.agreed_price_set_at) : '')
}

export function materialsLabel(included: boolean | null | undefined): string | null {
  return included === true ? 'Materials included' : included === false ? 'Materials extra' : null
}

// The label for the calculated figure: always an estimate, and the "Original
// estimate" once a price has been agreed.
export function estimateLabel(b: AgreedPriceBooking | null | undefined, plain = 'Estimate'): string {
  return hasAgreedPrice(b) ? 'Original estimate' : plain
}

// "450", "$450.50", "1,200" → a number of dollars; null when not a valid price.
export function parseAgreedAmount(input: unknown): number | null {
  const text = String(input ?? '').replace(/[$,\s]/g, '').replace(/NZD$/i, '')
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const value = Number(text)
  return value > 0 && value < 1000000 ? value : null
}
