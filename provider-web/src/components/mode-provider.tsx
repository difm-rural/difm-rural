'use client'

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { homeMode, homeModeKey, type HomeMode } from '@shared/homeMode'
import { MODE_THEMES } from '@shared/modeThemes'
import { sidebarText } from '@shared/colorContrast'
import { MODE_COOKIE_MAX_AGE, modeCookieName } from '@/lib/mode-cookie'

// The current Home mode (My Property / My Work) for the whole console.
// - Saved per member in localStorage (rc:home-mode:<id>, as before) and in the
//   rc_mode_<id> cookie, which server pages read to render the current mode.
// - useSyncExternalStore: the server render and hydration use the cookie value
//   (`initial`), so they match; the live page reads localStorage, and `storage`
//   events keep other tabs in step.
// - Every switch calls router.refresh(): it re-renders the current page with the
//   new cookie and clears the client router cache, so Jobs, Listings and
//   Activity (via the nav or browser Back) never show the old mode's sections.
//   Detail pages switch with via 'entry' (EnsureMode), which also shows a short
//   "Switched to …" notice.
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener); window.addEventListener('storage', listener)
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener) }
}
function savedMode(owner: string) {
  try { return localStorage.getItem(homeModeKey(owner)) } catch { return null }
}
function writeCookie(owner: string, mode: HomeMode) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${modeCookieName(owner)}=${mode}; Path=/; Max-Age=${MODE_COOKIE_MAX_AGE}; SameSite=Lax${secure}`
}
function cookieMode(owner: string) {
  const name = modeCookieName(owner) + '='
  return document.cookie.split('; ').find(part => part.startsWith(name))?.slice(name.length) ?? null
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

export function ModeProvider({ owner, initial, children }: { owner: string | null; initial: HomeMode; children: ReactNode }) {
  const router = useRouter()
  const stored = useSyncExternalStore(subscribe, () => (owner && savedMode(owner)) || initial, () => initial)
  // Only used when localStorage is unavailable, so the mode can still change.
  const [picked, setPicked] = useState<{ owner: string | null; mode: HomeMode } | null>(null)
  const [notice, setNotice] = useState<ModeNotice | null>(null)
  const clearNotice = useCallback(() => setNotice(null), [])
  const mode = picked?.owner === owner ? picked.mode : homeMode(stored)

  // A mode saved in this browser before the cookie existed: bring the cookie in
  // line and re-render the server pages once (then `initial` matches).
  useEffect(() => {
    if (!owner) return
    const local = savedMode(owner)
    if (!local || homeMode(local) === initial) return
    writeCookie(owner, homeMode(local))
    if (cookieMode(owner) === homeMode(local)) router.refresh()
  }, [owner, initial, router])

  function setMode(next: HomeMode, via: ModeSwitchVia = 'toggle') {
    if (!owner || next === mode) return false
    try { localStorage.setItem(homeModeKey(owner), next) } catch { setPicked({ owner, mode: next }) }
    writeCookie(owner, next)
    listeners.forEach(listener => listener())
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
