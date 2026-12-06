import { homeMode, type HomeMode } from './homeMode'

// Home mode sync between the phone and the web console. Each device keeps its
// mode with the time it was chosen; the member's account keeps the last Home
// toggle choice (user_preferences.home_mode / home_mode_updated_at). Only the
// Home toggle is synced: switches from notifications, detail pages or referral
// links stay on that device. The latest choice wins.
export type ModeStamp = { mode: HomeMode; at: string | null }
export type LocalMode = { stamp: ModeStamp | null; pending: boolean }

// Device cache keys, beside rc:home-mode:<id> (the mode itself, unchanged).
export const homeModeAtKey = (owner: string) => 'rc:home-mode-at:' + owner
// Set while a Home toggle choice hasn't reached the account yet (e.g. offline).
export const homeModePendingKey = (owner: string) => 'rc:home-mode-pending:' + owner

const time = (stamp: ModeStamp) => (stamp.at ? Date.parse(stamp.at) : NaN)

// The later of two choices. A device's choice from before sync existed has no
// time: it still beats nothing, but loses to any timed choice. Ties keep `local`.
export function newerModeStamp(local: ModeStamp | null, remote: ModeStamp | null): ModeStamp | null {
  if (!local) return remote
  if (!remote) return local
  const l = time(local), r = time(remote)
  if (Number.isNaN(r)) return local
  if (Number.isNaN(l)) return remote
  return r > l ? remote : local
}

// The account's saved mode from a user_preferences row (null if never set).
export function remoteModeStamp(row: { home_mode?: unknown; home_mode_updated_at?: unknown } | null | undefined): ModeStamp | null {
  if (!row || (row.home_mode !== 'property' && row.home_mode !== 'work')) return null
  return { mode: homeMode(row.home_mode), at: typeof row.home_mode_updated_at === 'string' ? row.home_mode_updated_at : null }
}

export const homeModeRow = (stamp: ModeStamp) => ({ home_mode: stamp.mode, home_mode_updated_at: stamp.at })

// What a device does after reading the account's mode:
// - mode: the mode to show (the later choice; Property if neither exists).
// - store: a later choice from elsewhere to keep in this device's cache.
// - push: this device's Home toggle choice that hasn't been saved yet and is
//   still the latest (made offline, say).
// - clearPending: an unsaved choice here lost to a later one elsewhere.
export function reconcileHomeMode(local: LocalMode, remote: ModeStamp | null) {
  const winner = newerModeStamp(local.stamp, remote)
  const localWins = !!winner && winner === local.stamp
  return {
    mode: winner?.mode ?? ('property' as HomeMode),
    store: !localWins && winner ? winner : null,
    push: localWins && local.pending ? local.stamp : null,
    clearPending: local.pending && !localWins,
  }
}
