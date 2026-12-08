import { supabase } from './supabase'
import { normaliseAreaSummary } from '../../shared/patchSummary'

// "Your patch this week" — aggregates only (provider_area_summary RPC).
export async function fetchAreaSummary(days = 7) {
  const { data, error } = await supabase.rpc('provider_area_summary', { p_days: days })
  if (error) throw error
  return normaliseAreaSummary(data)
}

// Job ids behind one of the card's stats ('new' | 'offered' | 'need_offer'),
// for the Jobs board filter. Jobs are then read through jobs_public as usual.
export async function fetchAreaJobIds(kind, days = 7) {
  const { data, error } = await supabase.rpc('provider_area_job_ids', { p_kind: kind, p_days: days })
  if (error) throw error
  return (data || []).map(row => (typeof row === 'string' ? row : row?.provider_area_job_ids)).filter(Boolean)
}
