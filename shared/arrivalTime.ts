import { nzCalendarDay } from './postingDates'

// Group the same hourly shortcuts on both platforms. An offer period is
// a hint only, never a default hour or a restriction on custom times.
export const arrivalGroups = [
  {period:'Morning', hours:[7,8,9,10]},
  {period:'Midday', hours:[11,12,13]},
  {period:'Afternoon', hours:[14,15,16]},
]

export function arrivalHourLabel(hour:number) {
  return `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`
}

const clock = new Intl.DateTimeFormat('en-NZ', {
  timeZone: 'Pacific/Auckland', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function arrivalInputValue(date: Date): string {
  const day = nzCalendarDay(date)
  return day ? day + 'T' + clock.format(date) : ''
}

// Convert an Auckland wall-clock entry independent of the browser timezone.
// Check offsets on either side of a DST transition. For a repeated time,
// prefer the earlier instant unless an unchanged saved instant is available.
export function parseArrivalInput(input: string, saved?: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(input) || !nzCalendarDay(input.slice(0, 10))) return null
  if (saved && arrivalInputValue(new Date(saved)) === input) return new Date(saved)
  const wall = Date.parse(input + 'Z')
  for (const sample of [wall - 86400000, wall + 86400000]) {
    const offset = Date.parse(arrivalInputValue(new Date(sample)) + 'Z') - sample
    const instant = new Date(wall - offset)
    if (arrivalInputValue(instant) === input) return instant
  }
  return null
}

// A starting arrival time once a day is known, so Confirm isn't silently
// waiting on an empty time box: 09:00 on a later day; today, the next whole
// hour (at least 09:00). Late in the evening there's no sensible default.
export function defaultArrivalTime(day: string, now = new Date()): string {
  const today = nzCalendarDay(now)
  if (!day || !today || day < today) return ''
  if (day > today) return '09:00'
  const hour = Math.max(9, Number(clock.format(now).slice(0, 2)) + 1)
  return hour > 20 ? '' : String(hour).padStart(2, '0') + ':00'
}
