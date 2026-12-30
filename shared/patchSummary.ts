// "Your patch this week" (Home, My Work): the words and numbers shown on the
// card, from the provider_area_summary RPC (one row of aggregates; see
// supabase/migrations/20261214090000_provider_area_summary.sql and
// 20261223090000_patch_offered_any_job.sql).
//
// The tiles (rolling PATCH_DAYS window):
//   New nearby    open matching jobs near you posted in the window
//   Offers made   your offers made in the window on matching jobs, whatever
//                 the job's posted date (so not a subset of New nearby)
//   Available to quote open matching jobs near you with no active offer from you

// One window for the app and the website.
export const PATCH_DAYS = 7

export type AreaSummary = {
  new_nearby: number
  offered: number
  missed: number
  need_offer: number
  prev_new_nearby: number
  radius_km_used: number
  radius_widened: boolean
  categories: string[]
  is_active: boolean
}

// The three tappable stats; each opens the Jobs board filtered by
// provider_area_job_ids(kind).
export type PatchKind = 'new' | 'offered' | 'need_offer'
export const PATCH_KINDS: PatchKind[] = ['new', 'offered', 'need_offer']
export const PATCH_STAT_LABELS: Record<PatchKind, string> = {
  new: 'New nearby',
  offered: 'Offers made',
  need_offer: 'Available to quote',
}
// Banner on the filtered Jobs board. "Available to quote" = open matching jobs near
// you that you haven't offered on (other providers' offers stay private).
export const PATCH_FILTER_LABELS: Record<PatchKind, string> = {
  new: 'New near you this week',
  offered: 'Jobs you offered on this week (any posted date)',
  need_offer: 'Local jobs available for you to quote',
}

export function patchKind(value: unknown): PatchKind | null {
  return value === 'new' || value === 'offered' || value === 'need_offer' ? value : null
}

const count = (value: unknown) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

// The RPC returns a one-row table; supabase-js gives an array (or a bare row).
export function normaliseAreaSummary(data: unknown): AreaSummary | null {
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined
  if (!row || typeof row !== 'object') return null
  return {
    new_nearby: count(row.new_nearby),
    offered: count(row.offered),
    missed: count(row.missed),
    need_offer: count(row.need_offer),
    prev_new_nearby: count(row.prev_new_nearby),
    radius_km_used: count(row.radius_km_used) || 40,
    radius_widened: row.radius_widened === true,
    categories: Array.isArray(row.categories) ? row.categories.filter((c): c is string => typeof c === 'string' && !!c) : [],
    is_active: row.is_active === true,
  }
}

const jobs = (n: number) => `${n} ${n === 1 ? 'job' : 'jobs'}`

export function quietPatch(s: AreaSummary,hasLocation:boolean){
  return hasLocation && s.new_nearby===0 && s.need_offer===0
}

export function patchVerdict(s: AreaSummary): string {
  if (s.need_offer > 0) return `${s.need_offer} local ${s.need_offer === 1 ? 'job' : 'jobs'} available for you to quote`
  if (s.new_nearby > 0) return `${s.new_nearby} new ${s.new_nearby === 1 ? 'job' : 'jobs'} near you this week`
  // Nothing new, but you've been offering: don't read as a dead week.
  if (s.offered > 0) return `No new jobs this week · you offered on ${jobs(s.offered)}`
  return 'No new jobs near you this week'
}

export function patchTrend(s: AreaSummary): { text: string; label: string; diff: number } {
  const diff = s.new_nearby - s.prev_new_nearby
  if (diff === 0) return { text: 'same as last week', label: 'same as last week', diff }
  const word = diff > 0 ? 'up' : 'down'
  return { text: `${diff > 0 ? '+' : '−'}${Math.abs(diff)} vs last week`, label: `${word} ${Math.abs(diff)} on last week`, diff }
}

export function patchFooter(s: AreaSummary): string {
  const parts = [
    `Within ${s.radius_km_used} km${s.radius_widened ? ' (widened, quiet week)' : ''}`,
    s.categories.length ? s.categories.join(', ') : 'Add the work you do',
    patchTrend(s).text,
  ]
  return parts.join(' · ')
}

// Screen-reader summary of the whole card.
export function patchAccessibilityLabel(s: AreaSummary): string {
  return [
    patchVerdict(s),
    `${s.new_nearby} new nearby, ${s.offered} ${s.offered === 1 ? 'offer' : 'offers'} made, ${s.need_offer} available to quote`,
    `within ${s.radius_km_used} kilometres${s.radius_widened ? ', widened for a quiet week' : ''}`,
    `new jobs ${patchTrend(s).label}`,
  ].join('. ')
}
