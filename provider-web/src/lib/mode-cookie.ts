// The Home mode cookie, per member: rc_mode_<userId> = 'property' | 'work'.
// Server pages read it to render the current mode; the browser writes it when
// the mode changes (alongside localStorage rc:home-mode:<id>). No server imports,
// so both the layout and client components can use it.
export const MODE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365
export const modeCookieName = (owner: string) => 'rc_mode_' + owner.replace(/[^a-zA-Z0-9-]/g, '')
