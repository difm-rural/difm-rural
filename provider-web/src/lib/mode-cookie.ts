import { homeMode, type HomeMode } from '@shared/homeMode'
import type { ModeStamp } from '@shared/homeModeSync'

// The Home mode cookie, per member: rc_mode_<userId> = '<mode>~<ms>', the mode
// and when it was chosen (a bare '<mode>' from before sync is still read).
// Server pages read it to render the current mode; the browser writes it when
// the mode changes (alongside localStorage rc:home-mode:<id>). No server
// imports, so both the layout and client components can use it.
export const MODE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365
export const modeCookieName = (owner: string) => 'rc_mode_' + owner.replace(/[^a-zA-Z0-9-]/g, '')

export function modeCookieValue(stamp: ModeStamp) {
  const ms = stamp.at ? Date.parse(stamp.at) : NaN
  return Number.isNaN(ms) ? stamp.mode : stamp.mode + '~' + ms
}

export function parseModeCookie(value: string | null | undefined): ModeStamp | null {
  if (!value) return null
  const [mode, ms] = value.split('~')
  if (mode !== 'property' && mode !== 'work') return null
  const time = Number(ms)
  return { mode: homeMode(mode) as HomeMode, at: ms && Number.isFinite(time) ? new Date(time).toISOString() : null }
}
