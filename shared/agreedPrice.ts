// Existing booking totals remain visible alongside the original estimate.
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

export function hasAgreedPrice(b: AgreedPriceBooking | null | undefined): boolean {
  return b?.agreed_price !== null && b?.agreed_price !== undefined && String(b.agreed_price).trim() !== ''
}

// Check for outstanding confirmations only while payment is still open.
export function canReviewTotal(b: AgreedPriceBooking | null | undefined, role: string | null | undefined): boolean {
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
