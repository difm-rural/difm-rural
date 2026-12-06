import { cache } from 'react'
import { cookies } from 'next/headers'
import { type HomeMode } from '@shared/homeMode'
import { newerModeStamp, remoteModeStamp } from '@shared/homeModeSync'
import { createClient } from '@/lib/supabase/server'
import { modeCookieName, parseModeCookie } from '@/lib/mode-cookie'

// The signed-in member and their Home mode for this request: the later of this
// browser's choice (the mode cookie) and the account's (user_preferences, the
// last Home toggle on any device). Claims are verified locally, like
// requireProvider. Cached per request, so the layout, its viewport and pages
// share one read. ModeProvider brings the cookie and localStorage in line.
export const viewerMode = cache(async (): Promise<{ owner: string | null; mode: HomeMode; at: string | null }> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const owner = typeof data?.claims?.sub === 'string' ? data.claims.sub : null
  if (!owner) return { owner: null, mode: 'property', at: null }
  const [store, saved] = await Promise.all([
    cookies(),
    supabase.from('user_preferences').select('home_mode,home_mode_updated_at').eq('user_id', owner).maybeSingle(),
  ])
  // A failed read just means this browser's choice stands.
  const account = saved.error ? null : remoteModeStamp(saved.data)
  const winner = newerModeStamp(parseModeCookie(store.get(modeCookieName(owner))?.value), account)
  return { owner, mode: winner?.mode ?? 'property', at: winner?.at ?? null }
})
