// Mode palettes (My Property / My Work), shared by the app (re-exported from
// src/theme/tokens.js) and provider-web (@shared/modeThemes, as CSS variables).
//
// Roles: dark = deepest shade, primary = filled buttons/active states,
// tint = light card fill, tintBorder = card border, ink = text/icons on tint,
// page = screen background.
//
// Change mode colours here only. onPrimary = text/icon colour on primary (use
// dark text for light colours like yellow). Keep every text pair ≥4.5:1.
export const MODE_THEMES = {
  property: {
    dark:       '#1E4E33',
    primary:    '#2E6B47',
    onPrimary:  '#FFFFFF',
    tint:       '#E8F2EA',
    tintBorder: '#CDE2D3',
    ink:        '#173D28',
    page:       '#F7FAF7',
  },
  work: {
    dark:       '#1F2A30',
    primary:    '#37474F',
    onPrimary:  '#FFFFFF',
    tint:       '#ECEFF1',
    tintBorder: '#CFD8DC',
    ink:        '#263238',
    page:       '#F7F8F9',
  },
}
