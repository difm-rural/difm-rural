import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: row }, { data: priv }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, display_name').eq('id', user.id).maybeSingle(),
    supabase.from('profile_private').select('is_admin').eq('id', user.id).maybeSingle(),
  ])
  const profile = row ? { ...row, is_admin: !!priv?.is_admin } : null

  if (!profile?.is_admin) redirect('/not-authorised')
  return { supabase, user, profile }
}
