import { JOB_PRIVATE_LOCATION_EMBED, PROFILE_PRIVATE_COLUMNS, withJobPrivateLocation, withProfilePrivate } from '../../shared/selectColumns'

const OWN_PROFILE_COLUMNS = 'id, full_name, display_name, business_name, avatar_url, bio, skills, qualifications, region, primary_role, role, created_at, availability_status, availability_until, availability_updated_at'

export async function loadOwnProfile(supabase, userId, columns = OWN_PROFILE_COLUMNS) {
  const [{ data: profile, error }, { data: priv, error: privateError }] = await Promise.all([
    supabase.from('profiles').select(columns).eq('id', userId).maybeSingle(),
    supabase.from('profile_private').select(PROFILE_PRIVATE_COLUMNS).eq('id', userId).maybeSingle(),
  ])
  if (error || privateError) return { data: null, error: error || privateError }
  return { data: profile ? withProfilePrivate(profile, priv) : null, error: null }
}

export async function loadOwnJobLocation(supabase, job) {
  if (!job?.id) return job
  const { data } = await supabase
    .from('job_private_locations')
    .select('location_name, latitude, longitude, location_note, area_polygon')
    .eq('job_id', job.id)
    .maybeSingle()
  return data ? { ...job, ...data, location_exact: true } : job
}

export { JOB_PRIVATE_LOCATION_EMBED, withJobPrivateLocation }
