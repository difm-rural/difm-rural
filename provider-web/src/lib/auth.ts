import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { safeReturnPath } from '@/lib/return-path'

// Any signed-in member can use the console. New members complete or defer
// setup before continuing to their original destination.
export async function requireProvider(returnTo='/', allowSetup=false) {
  const supabase = await createClient()
  // getClaims verifies the access token locally against the project's ES256
  // signing keys (cached JWKS), instead of a round trip to the Auth server on
  // every page and action. The proxy has already refreshed an expiring session.
  const { data: auth } = await supabase.auth.getClaims()
  const claims = auth?.claims
  const user = claims?.sub ? { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : null } : null
  if (!user) redirect('/login'+(returnTo==='/'?'':'?next='+encodeURIComponent(safeReturnPath(returnTo))))

  const [{ data: profile, error }, { data: priv, error: privateError }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, region, primary_role, role').eq('id', user.id).maybeSingle(),
    supabase.from('profile_private').select('onboarding_completed').eq('id', user.id).maybeSingle(),
  ])

  if(error || privateError || !profile)throw new Error('Could not load your profile. Please refresh and try again.')
  const own = { ...profile, onboarding_completed: priv?.onboarding_completed }
  if(!allowSetup && own.onboarding_completed===false)redirect('/setup?next='+encodeURIComponent(safeReturnPath(returnTo)))

  return { supabase, user, profile: own }
}
