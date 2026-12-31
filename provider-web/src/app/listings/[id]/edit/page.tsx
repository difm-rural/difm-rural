import {modeCssVars} from '@/lib/mode-css'
import {withPrivateListingLocations} from '@shared/privateListingLocation'
import {LISTING_AVAILABILITY_COLUMNS} from '@shared/listingAvailability'
import Link from '@/components/navigation-link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { requireProvider } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { ListingForm, type EditListing } from '../../listing-form'
import { SideKicker } from '@/components/side-kicker'

export const dynamic = 'force-dynamic'

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { supabase, user, profile } = await requireProvider()

  // RLS plus the explicit provider_id filter: a provider can only load their own row.
  const { data: listing } = await supabase
    .from('services')
    .select(`id, kind, title, category, description, location_name, service_towns, latitude, longitude, travel_range_km, working_hours, available_until, pricing_type, rate, unit_label, minimum_units, max_units, payment_timing, payment_methods, website_url, materials, pricing_add_ons, pricing_variants, pricing_terms, min_charge, card_headline, card_supporting_text, card_style, availability, photos,${LISTING_AVAILABILITY_COLUMNS}`)
    .eq('id', id)
    .eq('provider_id', user.id)
    .maybeSingle()

  if (!listing) notFound()
  const [privateListing]=await withPrivateListingLocations(supabase,[listing])

  return (
    <AppShell refreshOnAlerts={false} providerName={(profile?.full_name as string) ?? 'Provider'}>
      <section className="page mode-owned" style={modeCssVars('work')}>
        <Link href="/listings" className="card-link"><ArrowLeft size={14} /> Back to My offerings</Link>
        <header className="work-head listing-head"><SideKicker side="listing" label="Offerings"/><h1>Edit offering</h1></header>
        <ListingForm mode="edit" userId={user.id} listing={privateListing as EditListing} />
      </section>
    </AppShell>
  )
}
