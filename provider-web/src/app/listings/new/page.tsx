import {modeCssVars} from '@/lib/mode-css'
import Link from '@/components/navigation-link'
import { ArrowLeft } from 'lucide-react'
import { requireProvider } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { ListingForm } from '../listing-form'
import { SideKicker } from '@/components/side-kicker'

export const dynamic = 'force-dynamic'

export default async function NewListingPage({ searchParams }: { searchParams: Promise<{ resume?: string; draft?:string }> }) {
  const { user, profile, supabase } = await requireProvider()
  const { resume,draft } = await searchParams
  // No business name yet: the form suggests adding one (dismissible).
  const { data: names } = await supabase.from('profiles').select('business_name').eq('id', user.id).maybeSingle()
  return (
    <AppShell refreshOnAlerts={false} providerName={(profile?.full_name as string) ?? 'Provider'}>
      <section className="page mode-owned" style={modeCssVars('work')}>
        <Link href="/listings" className="card-link"><ArrowLeft size={14} /> Back to My offerings</Link>
        <header className="work-head listing-head"><SideKicker side="listing" label="Offerings"/><h1>Add an offering</h1></header>
        <ListingForm key={user.id+(draft||'')} recoveryId={draft} mode="new" userId={user.id} askBusinessName={!!names && !names.business_name} resumeDraft={resume === '1'} />
      </section>
    </AppShell>
  )
}
