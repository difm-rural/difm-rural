import type {SupabaseClient} from '@supabase/supabase-js'
import {browsingOrigin} from '@/lib/browsing-origin'

// "Recently filled near you" (last on Home, both modes), the web twin of the app's
// FilledNearbySummary: one total line, then one chip per category, over the last
// 30 days. The total is the sum of the chips, so the two always agree. Counts only,
// from a privacy-safe RPC (coarse grid, no addresses). Not tappable. Renders nothing
// when there's nothing to show or it can't load.
const RADIUS_KM = 50   // the app's default browsing distance

export async function FilledNearby({supabase, userId}: {supabase: SupabaseClient; userId: string}) {
  let rows: {category: string; filled: number}[] = [], near = false
  try {
    const {point} = await browsingOrigin(supabase, userId)
    near = !!point
    const geo = point ? {p_lat: point.latitude, p_lng: point.longitude, p_radius_km: RADIUS_KM} : {}
    const {data, error} = await supabase.rpc('filled_jobs_by_category', {...geo, p_days: 30})
    if (!error && Array.isArray(data)) rows = data.filter(r => r?.category && Number(r.filled) > 0)
  } catch {}
  if (!rows.length) return null

  const count = rows.reduce((sum, r) => sum + Number(r.filled), 0)
  return <section className="filled-home" aria-labelledby="filled-home-heading">
    <h2 id="filled-home-heading">{near ? 'Recently filled near you' : 'Recently filled'}</h2>
    <p className="muted">{`${count} job${count === 1 ? '' : 's'} filled ${near ? 'near you' : 'across New Zealand'} in the last 30 days`}</p>
    <ul className="filled-tiles">{rows.map(r => <li key={r.category} className="filled-tile">{`${r.category} · ${r.filled}`}</li>)}</ul>
  </section>
}
