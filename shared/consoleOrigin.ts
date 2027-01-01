// Member console origin for public-site handoff and shared provider links.
// Production builds must set the matching env var; local and unit tests fall
// back to the current development console so existing flows keep working.
const DEV_CONSOLE_ORIGIN = 'https://dev.ruralconnections.nz'

export function consoleOrigin() {
  const configured = (
    process.env.NEXT_PUBLIC_PROVIDER_WEB_URL ||
    process.env.EXPO_PUBLIC_PROVIDER_WEB_URL ||
    ''
  ).replace(/\/$/, '')
  if (configured) return configured
  if (process.env.NODE_ENV === 'production' && process.env.VERCEL_ENV === 'production') {
    throw new Error('Set NEXT_PUBLIC_PROVIDER_WEB_URL for the production console origin.')
  }
  return DEV_CONSOLE_ORIGIN
}
