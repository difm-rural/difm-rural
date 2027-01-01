// Google Maps web requests go through the maps-proxy Supabase Edge Function
// so the API key stays server-side (see supabase/functions/maps-proxy).
const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '')
export const MAPS_PROXY_URL = (process.env.EXPO_PUBLIC_MAPS_PROXY_URL || (supabaseUrl ? `${supabaseUrl}/functions/v1/maps-proxy` : '')).replace(/\/$/, '')

if (!MAPS_PROXY_URL) {
  throw new Error(
    'Set EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_MAPS_PROXY_URL (see .env.example).',
  )
}
