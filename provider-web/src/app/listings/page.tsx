import {modeCssVars} from '@/lib/mode-css'
import Link from '@/components/navigation-link'
import { Plus } from 'lucide-react'
import { requireProvider } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { ManageCard, type Listing } from './manage-card'
import { LISTING_AVAILABILITY_COLUMNS } from '@shared/listingAvailability'
import { normaliseServicePerformance } from '@shared/servicePerformance'

export const dynamic = 'force-dynamic'

export default async function ListingsPage({ searchParams }: { searchParams: Promise<{ published?: string; saved?: string }> }) {
  const { published, saved } = await searchParams
  const { supabase, user, profile } = await requireProvider()

  // RLS also exposes everyone's active services, so filter to mine (incl. paused/closed).
  const { data } = await supabase
    .from('services')
    .select(`id, title, kind, pricing_type, rate, unit_label, website_url, is_active, closed_at, close_reason, photos, card_headline, card_supporting_text, card_style, category, location_name, availability,${LISTING_AVAILABILITY_COLUMNS}`)
    .eq('provider_id', user.id)
  const rows = (data ?? []) as Listing[]

  // Views · enquiries · bookings for every listing, in one call. Best-effort:
  // cards simply show no counts if this fails.
  const performance: Record<string, ReturnType<typeof normaliseServicePerformance>> = {}
  try {
    const { data: perf } = await supabase.rpc('get_my_services_performance')
    for (const row of (perf ?? []) as { service_id: string }[]) performance[row.service_id] = normaliseServicePerformance(row)
  } catch { /* counts are optional */ }

  // Sort: live first, then paused, then closed (closed at the bottom).
  const rank = (s: Listing) => (s.closed_at ? 2 : s.is_active ? 0 : 1)
  rows.sort((a, b) => rank(a) - rank(b))

  return (
    <AppShell providerName={(profile?.full_name as string) ?? 'Member'}>
      <section className="page listings mode-owned" style={modeCssVars('work')}>
        <header className="dash-head">
          <div>
            <h1>My listings</h1>
          </div>
          <div className="dash-head-aside">
            <p className="muted dash-sub">{rows.length} listing{rows.length === 1 ? '' : 's'}</p>
            <Link href="/listings/new" className="lform-save as-link"><Plus size={15} /> Create a listing</Link>
          </div>
        </header>

        {published === '1' && <p className="status-banner" role="status">Listing published.</p>}
        {saved === '1' && <p className="status-banner" role="status">Listing changes saved.</p>}

        {rows.length === 0 ? (
          <div className="home-empty">
            <h2>No listings yet</h2>
            <p>Create a listing to start reaching locals nearby.</p>
            <Link href="/listings/new" className="lform-save as-link">Create your first listing</Link>
          </div>
        ) : (
          <div className="manage-grid">
            {rows.map(s => <ManageCard key={s.id} s={s} performance={performance[s.id] ?? null} />)}
          </div>
        )}
      </section>
    </AppShell>
  )
}
