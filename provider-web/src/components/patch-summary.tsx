import type {SupabaseClient} from '@supabase/supabase-js'
import {ArrowRight, MapPin, Wrench} from 'lucide-react'
import Link from '@/components/navigation-link'
import {
  type AreaSummary, normaliseAreaSummary, PATCH_DAYS, PATCH_KINDS, PATCH_STAT_LABELS, patchAccessibilityLabel, patchFooter, patchVerdict, quietPatch,
} from '@shared/patchSummary'

// "Your patch this week" (Home → My Work), the web twin of the app's
// PatchSummaryCard. Counts only, from the provider_area_summary RPC. Home renders
// it inside <Suspense fallback={<PatchSummarySkeleton/>}> so the rest of Home
// doesn't wait for it.
export async function PatchSummary({supabase, userId}: {supabase: SupabaseClient; userId: string}) {
  let summary: AreaSummary | null = null, failed = false, hasLocation = true
  try {
    const [{data, error}, place] = await Promise.all([
      supabase.rpc('provider_area_summary', {p_days: PATCH_DAYS}),
      supabase.from('profile_private').select('latitude,longitude').eq('id', userId).maybeSingle(),
    ])
    if (error) failed = true
    else summary = normaliseAreaSummary(data)
    // Counts are all 0 without a profile location; say so rather than "0 new jobs".
    if (!place.error && place.data) hasLocation = place.data.latitude != null && place.data.longitude != null
  } catch { failed = true }

  if (failed || !summary) return <div className="card patch-card patch-error" role="alert">
    <span>Couldn’t load jobs near you.</span><Link href="/" className="card-link">Retry</Link>
  </div>

  if (!summary.is_active) return <Link href="/account/profile#capabilities" className="home-network-row patch-prompt">
    <Wrench size={20} aria-hidden="true"/><span>Tell us what work you do to see local jobs</span><ArrowRight size={18} aria-hidden="true"/>
  </Link>

  const values = {new: summary.new_nearby, offered: summary.offered, need_offer: summary.need_offer}
  const heading=<>
    <span className="patch-kicker"><MapPin size={15} aria-hidden="true"/>Your patch this week</span>
    <strong className="patch-verdict">{hasLocation ? patchVerdict(summary) : 'Add your location to see jobs near you'}</strong>
  </>
  const details=<>
    <div className="patch-stats">
      {PATCH_KINDS.map(kind => <Link key={kind} href={'/jobs?patch=' + kind} className="patch-stat"
        aria-label={`${PATCH_STAT_LABELS[kind]}: ${values[kind]}. Show these jobs`}>
        <strong>{values[kind]}</strong><span>{PATCH_STAT_LABELS[kind]}</span>
      </Link>)}
    </div>
    <Link href="/account/notifications#travel-area" className="patch-footer" aria-label="Change your travel area and the work you do">
      <span>{patchFooter(summary)}</span><ArrowRight size={15} aria-hidden="true"/>
    </Link>
  </>
  return quietPatch(summary,hasLocation)
    ? <details className="card patch-card patch-quiet">
        <summary><span>{heading}</span><span className="patch-toggle">Details</span></summary>
        {details}
      </details>
    : <section className="card patch-card" aria-label={patchAccessibilityLabel(summary)}>{heading}{details}</section>
}

export function PatchSummarySkeleton() {
  return <div className="card patch-card patch-skeleton" aria-busy="true" aria-label="Loading your patch this week">
    <span className="patch-bone" style={{width: 140, height: 12}}/>
    <span className="patch-bone" style={{width: '70%', height: 20}}/>
    <div className="patch-stats">{PATCH_KINDS.map(kind => <span key={kind} className="patch-bone patch-stat-bone"/>)}</div>
    <span className="patch-bone" style={{width: '55%', height: 12}}/>
  </div>
}
