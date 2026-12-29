import type { SupabaseClient } from '@supabase/supabase-js'
import type { ActivityWork, WorkKind } from './activity-policy'
import { bookingTitle } from '@shared/profileName'
import { BOOKING_COLUMNS, BOOKING_PRIVATE_LOCATION_EMBED, withBookingPrivateLocation } from '@shared/selectColumns'

export async function loadActivityWork(client: SupabaseClient, kind: WorkKind, id: string): Promise<ActivityWork | null> {
  if (kind === 'booking') {
    const { data, error } = await client.from('bookings').select(`${BOOKING_COLUMNS}, service:services_public(*), completion:booking_completions(note), ${BOOKING_PRIVATE_LOCATION_EMBED}` as unknown as '*, service:services_public(*)').eq('id', id).single()
    if (error) throw error
    if (!data) return null
    const b = withBookingPrivateLocation(data)
    return {id:b.id,kind,status:b.status,requesterId:b.requester_id,providerId:b.provider_id,
      // "<listing title> — <option label>" (bookings.option_label).
      booking:b,title:bookingTitle(b.service?.title,b.option_label),location:b.location_name,notes:b.notes,
      serviceId:b.service_id,listingKind:b.service?.kind,closedAt:b.service?.closed_at,
      cancellationReason:b.cancellation_reason,cancellationNote:b.cancellation_note}
  }
  const [{data:j,error},{data:b,error:bidError}] = await Promise.all([
    client.from('jobs_public').select('id,title,status,requester_id,location_name,description,cancellation_reason,cancellation_note').eq('id',id).single(),
    client.from('bids').select('provider_id').eq('job_id',id).eq('status','accepted').maybeSingle(),
  ])
  if(error || bidError) throw error || bidError
  if(!j)return null
  return {id:j.id,kind,status:j.status,requesterId:j.requester_id,providerId:b?.provider_id || null,title:j.title,location:j.location_name,notes:j.description,cancellationReason:j.cancellation_reason,cancellationNote:j.cancellation_note}
}
