import type { createClient } from '@/lib/supabase/server'

// Jobs the member posted (base `jobs`: own-job reads may skip jobs_public),
// newest first. Activity's "Your jobs" and the Jobs tab in My Property share it.
export function ownJobs(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  return supabase.from('jobs').select('id,title,category,photos,status,pause_acknowledged,created_at,scheduled_date,date_from').eq('requester_id', userId).order('created_at', { ascending: false })
}
