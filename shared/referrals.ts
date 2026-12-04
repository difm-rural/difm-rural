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
