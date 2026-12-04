// Referrals ("Know someone?"), Phase 1: shared wording and rules for the app
// and the public link page. Everything here uses the job's general location
// only; the area comes from the database (referral_job_area), never an address.

export const REFERRAL_NOTE_MAX = 140
export const REFERRAL_NOTE_PLACEHOLDER = 'e.g. Did our boundary fence, really tidy'
export const REFERRAL_SITE = 'https://ruralconnections.nz'
export const REFERRAL_APP_SCHEME = 'difmrural://'
export const MAX_REFERRALS_PER_JOB = 5
export const PENDING_REFERRAL_KEY = 'pendingReferralToken'

export const referralLinkUrl = (token: string) => REFERRAL_SITE + '/r/' + encodeURIComponent(token)
export const referralAppUrl = (token: string) => REFERRAL_APP_SCHEME + 'r/' + encodeURIComponent(token)

// "<job title> near <general location> — I thought of you. <link>"
export function referralShareText(title: string, area: string, token: string) {
  return `${title} near ${area} — I thought of you. ${referralLinkUrl(token)}`
}

// A token from difmrural://r/<token> or https://ruralconnections.nz/r/<token>.
export function referralTokenFromUrl(url: string | null | undefined): string | null {
  const match = String(url || '').match(/^(?:difmrural:\/\/|https:\/\/(?:www\.)?ruralconnections\.nz\/)r\/([A-Za-z0-9_-]{16,64})(?:[/?#]|$)/)
  return match ? match[1] : null
}

export const cleanReferralNote = (note: string | null | undefined) => {
  const text = String(note ?? '').replace(/\s+/g, ' ').trim()
  return text ? text.slice(0, REFERRAL_NOTE_MAX) : null
}

// "Currently paused": the provider set themselves unavailable until a later date.
export function currentlyPaused(profile: { availability_status?: string | null; availability_until?: string | null } | null | undefined, today: string) {
  return profile?.availability_status === 'unavailable_until' && !!profile.availability_until && profile.availability_until >= today
}

export const firstName = (name: string | null | undefined, fallback = 'Someone') =>
  String(name ?? '').trim().split(/\s+/)[0] || fallback

// The database raises plain sentences for the rules (limit, duplicate, opted
// out...); show those, and a general message for anything else.
const KNOWN_REFERRAL_ERRORS = [
  'recommend yourself', 'posted this job', "isn't taking recommendations", 'no longer open',
  'your own job', '5 recommendations', 'already recommended', '140 characters',
  "isn't valid", 'already been used', 'your own recommendation link', 'Sign in',
]
export function referralErrorMessage(error: { message?: string } | null | undefined, fallback = 'Something went wrong. Check your connection and try again.') {
  const message = String(error?.message || '')
  return KNOWN_REFERRAL_ERRORS.some(part => message.includes(part)) ? message : fallback
}

// Plain listing share (no referral row in Phase 1).
export const listingShareUrl = (id: string) => REFERRAL_SITE + '/listings/' + encodeURIComponent(id)
export const listingShareText = (title: string, id: string) => `${title} on Rural Connections: ${listingShareUrl(id)}`

// ── Phase 2 ────────────────────────────────────────────────────────────────
// "Open to recommendations" (jobs.open_to_recommendations): public jobs only.
export const OPEN_TO_RECOMMENDATIONS_LABEL = 'Open to recommendations'
export const OPEN_TO_RECOMMENDATIONS_HELP = 'Let others suggest someone they trust for this job.'
export const OPEN_TO_RECOMMENDATIONS_PROMPT = 'Open to recommendations — know someone who could help?'
export const canAskForRecommendations = (visibility: string | null | undefined) => visibility === 'public'

// Same wording as the database's thank-you (notify_referral_hired).
export const referralHiredText = (referredFirstName: string, jobTitle: string) =>
  `${referredFirstName} got the ${jobTitle} job — thanks for the recommendation.`

// Profile counts (get_recommendation_counts). Each line is hidden at 0.
const count = (value: unknown) => Math.max(0, Math.floor(Number(value) || 0))
export function recommendedByLabel(value: unknown): string | null {
  const n = count(value)
  return n >= 1 ? `Recommended by ${n} member${n === 1 ? '' : 's'}` : null
}
export function recommendationsHiredLabel(value: unknown): string | null {
  const n = count(value)
  return n >= 1 ? `${n} recommendation${n === 1 ? '' : 's'} led to work` : null
}

// ── Owner's view ───────────────────────────────────────────────────────────
// Members recommended per job (one per person, dismissed ones left out), from
// referrals rows the owner can read. Share links nobody has claimed don't count.
export function recommendedCounts(rows: { job_id?: string | null; referred_user_id?: string | null; status?: string | null }[] | null | undefined) {
  const people = new Map<string, Set<string>>()
  for (const row of rows || []) {
    if (!row?.job_id || !row.referred_user_id || row.status === 'dismissed') continue
    if (!people.has(row.job_id)) people.set(row.job_id, new Set())
    people.get(row.job_id)!.add(row.referred_user_id)
  }
  return Object.fromEntries([...people].map(([job, ids]) => [job, ids.size])) as Record<string, number>
}
// The small tag on the owner's job card: "2 recommended", hidden at 0.
export const recommendedCountLabel = (value: unknown) => {
  const n = Math.max(0, Math.floor(Number(value) || 0))
  return n >= 1 ? `${n} recommended` : null
}
