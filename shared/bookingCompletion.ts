// Completing a booking records the day the work was done (bookings.work_done_on,
// 20261225090000). App and website prefill it the same way and, like jobs,
// warn when it is still ahead.
import {nzCalendarDay, nzToday} from './postingDates'

type BookingDates = {delivery_date?: string | null; scheduled_date?: string | null}

// The agreed arrival day, else the paid-in-advance delivery day, else the
// requested day, else today. A day still ahead is kept as it is, so the early
// warning shows (completing early is allowed, but said plainly).
export function workDatePrefill(arrivalAt: unknown, booking: BookingDates | null | undefined, now = new Date()): string {
  return nzCalendarDay(arrivalAt) || nzCalendarDay(booking?.delivery_date) || nzCalendarDay(booking?.scheduled_date) || nzToday(now)
}

// True when the chosen work day is after today (NZ).
export function workDateAhead(day: string | null | undefined, now = new Date()): boolean {
  return !!day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day > nzToday(now)
}

// Valid range for the date input: a year back (the DB also checks against the
// booking's own creation date) up to a year ahead.
export function workDateBounds(now = new Date()): {min: string; max: string} {
  const today = nzToday(now)
  const shift = (years: number) => String(Number(today.slice(0, 4)) + years) + today.slice(4)
  return {min: shift(-1), max: shift(1)}
}

export const EARLY_FINISH_TEXT = (when: string) => `This was booked for ${when}, which hasn't come yet. Only complete it if the work is already done.`
export const WORK_DATE_AHEAD_TEXT = "That day hasn't come yet. Only complete the booking if the work is already done."
