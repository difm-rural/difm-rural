import { cache } from 'react'
import { cookies } from 'next/headers'
import { homeMode, type HomeMode } from '@shared/homeMode'
import { createClient } from '@/lib/supabase/server'
import { modeCookieName } from '@/lib/mode-cookie'

// The signed-in member and their Home mode for this request, from the session
// claims (verified locally, like requireProvider) and the mode cookie. Cached
// per request, so the layout, its viewport and pages share one read.
export const viewerMode = cache(async (): Promise<{ owner: string | null; mode: HomeMode }> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const owner = typeof data?.claims?.sub === 'string' ? data.claims.sub : null
  if (!owner) return { owner: null, mode: 'property' }
  const store = await cookies()
  return { owner, mode: homeMode(store.get(modeCookieName(owner))?.value) }
})
