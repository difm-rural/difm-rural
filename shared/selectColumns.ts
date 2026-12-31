// Explicit columns for reads of jobs, jobs_public, bids and bookings, instead
// of select('*'). Shared by the app and the websites.
//
// - The full lists are what a detail screen reads (every column the clients use).
// - The *_LIST_COLUMNS drop what no card or list shows (a job's mapped area,
//   its repeat rule); detail screens read the job again with the full list.
// - Lists are capped at LIST_LIMIT rows, newest first.
// A new column only reaches the clients once it is added here.

// Plain string literals (not built at runtime) so the typed Supabase client can
// read them.
export const LIST_LIMIT = 200

// jobs: the owner's own reads (base table).
export const JOB_LIST_COLUMNS = 'id, requester_id, title, description, category, price_type, price, status, visibility, hide_exact_location, location_area, location_name, latitude, longitude, location_note, schedule_type, scheduled_date, date_from, date_to, materials_type, access_conditions, photos, area_hectares, cancellation_reason, cancellation_note, created_at, open_to_recommendations, scheduled_time, required_capabilities, equipment_requirements, licence_requirements, repeated_from_job_id, recurrence_frequency, accepted_at, completed_at, pause_acknowledged'
export const JOB_COLUMNS = `${JOB_LIST_COLUMNS}, area_polygon, recurrence_rule` as const

// jobs_public: everyone else's reads (exact location masked by the view).
export const JOB_PUBLIC_LIST_COLUMNS = 'id, requester_id, title, description, category, price_type, price, status, visibility, hide_exact_location, location_area, location_name, latitude, longitude, location_note, schedule_type, scheduled_date, date_from, date_to, materials_type, access_conditions, photos, area_hectares, cancellation_reason, cancellation_note, created_at, open_to_recommendations, location_exact'
export const JOB_PUBLIC_COLUMNS = `${JOB_PUBLIC_LIST_COLUMNS}, area_polygon` as const

// Exact job location after 20270201090000. jobs keeps only the coarse area.
export const JOB_PRIVATE_LOCATION_EMBED = 'private_location:job_private_locations(location_name, latitude, longitude, location_note, area_polygon)'
type JobPrivateLocation = { location_name?: string | null; latitude?: unknown; longitude?: unknown; location_note?: string | null; area_polygon?: unknown }
export function withJobPrivateLocation<T extends object>(row: T): T {
  const { private_location: embedded, ...job } = row as T & { private_location?: JobPrivateLocation | JobPrivateLocation[] | null }
  const exact = Array.isArray(embedded) ? embedded[0] : embedded
  return (exact ? { ...job, ...exact, location_exact: true } : job) as T
}

export const PROFILE_PRIVATE_COLUMNS = 'phone, address, latitude, longitude, is_admin, onboarding_completed, equipment, availability_prompted_at, allow_recommendations'
export function withProfilePrivate<T extends object>(profile: T, priv: Record<string, unknown> | null | undefined): T {
  return priv ? { ...profile, ...priv } : profile
}

export const BID_COLUMNS = 'id, job_id, provider_id, amount, message, status, created_at, line_items, available_from, available_time, available_period, estimated_duration, pricing_type, materials, payment_method, payment_details_sent_at, payment_marked_sent_at, payment_message_id, payment_sorted_at, payment_sorted_by, edited_at, quote_sent_via'

export const BOOKING_COLUMNS = 'id, service_id, requester_id, provider_id, quantity, total_amount, payment_timing, status, scheduled_date, scheduled_time, location_name, latitude, longitude, location_note, notes, created_at, quote_amount, quote_notes, quote_sent_at, quote_accepted_at, provider_archive_at, cancellation_reason, cancellation_note, pricing_snapshot, expected_duration, expected_duration_unit, payment_method, payment_details_sent_at, payment_message_id, requester_paid_at, delivery_date, delivery_window, option_label, option_price, completed_at, work_done_on, payment_received_at, payment_received_by, agreed_price, agreed_price_note, agreed_price_materials_included, agreed_price_set_by, agreed_price_set_at'

// bookings holds the approximate area only (locality, 2 dp point, no note).
// The exact address/pin/note is in booking_private_locations, which RLS shows
// only to the requester and to the provider once the booking is confirmed
// (20261228090000). Embed it and lay it over the area when it comes back.
export const BOOKING_PRIVATE_LOCATION_EMBED = 'private_location:booking_private_locations(location_name, latitude, longitude, location_note)'
type PrivateLocation = { location_name?: string | null; latitude?: unknown; longitude?: unknown; location_note?: string | null }
export function withBookingPrivateLocation<T extends object>(row: T): T & { location_exact: boolean } {
  const { private_location: embedded, ...booking } = row as T & { private_location?: PrivateLocation | PrivateLocation[] | null }
  const exact = Array.isArray(embedded) ? embedded[0] : embedded
  return (exact ? { ...booking, ...exact, location_exact: true } : { ...booking, location_exact: false }) as T & { location_exact: boolean }
}
