'use client'

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { homeMode, homeModeKey, type HomeMode } from '@shared/homeMode'
import { homeModeAtKey, homeModePendingKey, homeModeRow, newerModeStamp, reconcileHomeMode, type LocalMode, type ModeStamp } from '@shared/homeModeSync'
import { MODE_THEMES } from '@shared/modeThemes'
import { sidebarText } from '@shared/colorContrast'
import { MODE_COOKIE_MAX_AGE, modeCookieName, modeCookieValue } from '@/lib/mode-cookie'
import { createClient } from '@/lib/supabase/client'

// The current Home mode (My Property / My Work) for the whole console.
// - Saved per member in localStorage (rc:home-mode:<id> plus when it was chosen)
//   and in the rc_mode_<id> cookie, which server pages read to render the mode.
// - The Home toggle choice also syncs with the member's account
//   (user_preferences, shared with the phone; shared/homeModeSync.ts). The
//   server picks the later of the cookie and the account (`initial`/`initialAt`);
//   on load this browser adopts a later choice from elsewhere, or saves its own
//   unsaved (offline) toggle choice, also when the browser comes back online.
// - useSyncExternalStore: the server render and hydration use `initial`, so they
//   match; the live page uses the later of localStorage and `initial`, and
//   `storage` events keep other tabs in step.
// - Every switch calls router.refresh(): it re-renders the current page with the
//   new cookie and clears the client router cache, so Jobs, Listings and
//   Activity (via the nav or browser Back) never show the old mode's sections.
//   Detail pages switch with via 'entry' (EnsureMode): this browser only, with a
//   short "Switched to …" notice.
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener); window.addEventListener('storage', listener)
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener) }
}
const notify = () => listeners.forEach(listener => listener())
function readLocal(owner: string): LocalMode {
  try {
    const mode = localStorage.getItem(homeModeKey(owner))
    return { stamp: mode ? { mode: homeMode(mode), at: localStorage.getItem(homeModeAtKey(owner)) || null } : null, pending: localStorage.getItem(homeModePendingKey(owner)) === '1' }
  } catch { return { stamp: null, pending: false } }
}
function writeLocal(owner: string, stamp: ModeStamp, pending: boolean | null) {
  try {
    localStorage.setItem(homeModeKey(owner), stamp.mode)
    if (stamp.at) localStorage.setItem(homeModeAtKey(owner), stamp.at); else localStorage.removeItem(homeModeAtKey(owner))
    if (pending === true) localStorage.setItem(homeModePendingKey(owner), '1')
    if (pending === false) localStorage.removeItem(homeModePendingKey(owner))
    return true
  } catch { return false }
}
function writeCookie(owner: string, stamp: ModeStamp) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${modeCookieName(owner)}=${modeCookieValue(stamp)}; Path=/; Max-Age=${MODE_COOKIE_MAX_AGE}; SameSite=Lax${secure}`
}
function cookieValue(owner: string) {
  const name = modeCookieName(owner) + '='
  return document.cookie.split('; ').find(part => part.startsWith(name))?.slice(name.length) ?? null
}
// Save a Home toggle choice to the account (the database keeps the latest).
// "Pending" clears only if no newer choice was made here meanwhile.
async function pushMode(owner: string, stamp: ModeStamp) {
  try {
    const { error } = await createClient().from('user_preferences').upsert({ user_id: owner, ...homeModeRow(stamp) }, { onConflict: 'user_id' })
    if (error) return false
    if (readLocal(owner).stamp?.at === stamp.at) writeLocal(owner, stamp, false)
    return true
  } catch { return false }
}

// The mode palette as CSS variables (frame colours), from shared/modeThemes.js.
export function modeCssVars(mode: HomeMode): CSSProperties {
  const theme = MODE_THEMES[mode], sidebar = sidebarText(theme)
  return {
    '--mode-dark': theme.dark, '--mode-primary': theme.primary, '--mode-on-primary': theme.onPrimary,
    '--mode-tint': theme.tint, '--mode-tint-border': theme.tintBorder, '--mode-ink': theme.ink, '--mode-page': theme.page,
    '--mode-sidebar-text': sidebar.text, '--mode-sidebar-muted': sidebar.muted,
  } as CSSProperties
}

export type ModeSwitchVia = 'toggle' | 'entry'
export type ModeNotice = { mode: HomeMode; at: number }
type ModeState = { mode: HomeMode; owner: string | null; setMode: (mode: HomeMode, via?: ModeSwitchVia) => boolean; notice: ModeNotice | null; clearNotice: () => void }
const ModeContext = createContext<ModeState>({ mode: 'property', owner: null, setMode: () => false, notice: null, clearNotice: () => {} })
export const useMode = () => useContext(ModeContext)

export function ModeProvider({ owner, initial, initialAt = null, children }: { owner: string | null; initial: HomeMode; initialAt?: string | null; children: ReactNode }) {
  const router = useRouter()
  const stored = useSyncExternalStore(subscribe,
    () => (owner && newerModeStamp(readLocal(owner).stamp, { mode: initial, at: initialAt })?.mode) || initial,
    () => initial)
  // Only used when localStorage is unavailable, so the mode can still change.
  const [picked, setPicked] = useState<{ owner: string | null; mode: HomeMode } | null>(null)
  const [notice, setNotice] = useState<ModeNotice | null>(null)
  const clearNotice = useCallback(() => setNotice(null), [])
  const mode = picked?.owner === owner ? picked.mode : homeMode(stored)

  // On load: bring this browser and the account in line (latest wins).
  useEffect(() => {
    if (!owner) return
    const local = readLocal(owner)
    const result = reconcileHomeMode(local, { mode: initial, at: initialAt })
    if (result.store) {
      // A later choice (another device, or this cookie): keep it here too.
      writeLocal(owner, result.store, result.clearPending ? false : null)
      if (cookieValue(owner) !== modeCookieValue(result.store)) writeCookie(owner, result.store)
      notify()
    } else if (local.stamp) {
      // This browser's choice is the latest: the server should render it.
      if (cookieValue(owner) !== modeCookieValue(local.stamp)) writeCookie(owner, local.stamp)
      if (local.stamp.mode !== initial && cookieValue(owner) === modeCookieValue(local.stamp)) router.refresh()
    }
    if (result.push) void pushMode(owner, result.push)
    // Back online: save a Home toggle choice that couldn't be saved earlier.
    const online = () => {
      const now = readLocal(owner)
      if (now.pending && now.stamp) void pushMode(owner, now.stamp)
    }
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [owner, initial, initialAt, router])

  function setMode(next: HomeMode, via: ModeSwitchVia = 'toggle') {
    if (!owner || next === mode) return false
    const stamp: ModeStamp = { mode: next, at: new Date().toISOString() }
    // Only the Home toggle is the member's saved choice (synced); entry switches stay here.
    if (!writeLocal(owner, stamp, via === 'toggle' ? true : null)) setPicked({ owner, mode: next })
    writeCookie(owner, stamp)
    notify()
    if (via === 'toggle') void pushMode(owner, stamp)
    if (via === 'entry') setNotice({ mode: next, at: Date.now() })
    router.refresh()
    return true
  }

  // Signed in, the page (frame, progress bar, …) gets the mode palette as --mode-*
  // variables; display: contents adds no box. Signed out, brand colours only.
  return <ModeContext.Provider value={{ mode, owner, setMode, notice, clearNotice }}>
    {owner ? <div className="mode-root" style={{ display: 'contents', ...modeCssVars(mode) }}>{children}</div> : children}
  </ModeContext.Provider>
}
