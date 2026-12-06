export const colors = {
  primary:        '#2d6a4f',
  primaryLight:   '#e8f5e9',
  primaryDark:    '#085041',
  primaryMuted:   '#95d5b2',
  accent:         '#c71418',
  accentLight:    '#fce9e9',
  white:          '#ffffff',
  background:     '#f5f5f5',
  card:           '#ffffff',
  border:         '#e0e0e0',
  textPrimary:    '#222222',
  textSecondary:  '#666666',
  textMuted:      '#999999',
  textGhost:      '#c9c9c9',
  textOnPrimary:  '#ffffff',
  danger:         '#c0392b',
  dangerLight:    '#fdecea',
  warning:        '#BA7517',
  warningLight:   '#fff3e0',
  info:           '#1565c0',
  infoLight:      '#e3f2fd',
  success:        '#2d6a4f',
  successLight:   '#e8f5e9',
  amber:          '#FFD700',
  // Dimmed backdrop behind bottom sheets.
  overlay:        'rgba(0,0,0,0.45)',
  overlayStrong:  'rgba(0,0,0,0.6)',
  black:          '#000000',   // shadows and full-black backdrops only
  surfaceMuted:   '#f9f9f9',   // input and choice-tile fill on white cards
  divider:        '#f0f0f0',   // hairline between rows inside a card
  primaryTint:    '#f0faf5',   // light green summary / selected-tile fill
  primaryTintLine:'#c3e6d4',   // its border
  warningLine:    '#f0c98a',   // border of a warning box (fill: warningLight)
  // Over the green (primary) wizard header.
  glass:          'rgba(255,255,255,0.92)',
  onPrimaryMuted: 'rgba(255,255,255,0.6)',
  onPrimaryFaint: 'rgba(255,255,255,0.22)',

  // Marketplace side colours. Amber = jobs (work someone wants done),
  // blue = listings (what locals are offering). Green stays for buttons and
  // the selected tab. *Ink shades are for text only — never put jobIcon
  // (#ba7517) or listingIcon (#1565c0) on small text (fails contrast).
  jobFill:        '#fbefd9',
  jobLine:        '#ecd3a3',
  jobIcon:        '#ba7517',
  jobInk:         '#7a4f00',
  listingFill:    '#e6eef9',
  listingLine:    '#bcd0ea',
  listingIcon:    '#1565c0',
  listingInk:     '#0f4c94',
  // Lighter side tints for the icon + label when they sit on a dark/green
  // header (the ink shades disappear on green). Mirrors provider-web's
  // --job-icon-on-dark / --listing-icon-on-dark.
  jobIconOnDark:     '#e9a23b',
  listingIconOnDark: '#8db8f0',
}

// ─── Mode colours ─────────────────────────────────────────────────────────
// The app has two colour layers:
//  • MODE layer (the app frame): follows the Home mode, My Property or My
//    Work, so members always know which one they're in. Read it with
//    useModeTheme() (src/theme/modeTheme.js). Used for: Home's page, mode
//    toggle, primary/secondary actions and its NavRow cards; the bottom tab
//    bar's active icon/label and avatar ring; the tab screens' page colour.
//  • TYPE layer (unchanged, `colors.job*` / `colors.listing*` above): jobs
//    (wanted, amber) and listings (offered, blue) keep their colours on every
//    screen, whatever the mode. Brand green (`colors.primary`) stays on
//    buttons and controls outside Home.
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

export const spacing = {
  xs:   4,
  sm:   8,
  md:   12,
  lg:   16,
  xl:   20,
  xxl:  24,
  xxxl: 32,
}

// Strict radius scale. Cards/containers = lg (12), controls (buttons/inputs)
// = md (8), chips/small = sm (6), pills/avatars = full. Cards are flat:
// hairline border, no shadow.
export const radius = {
  sm:   6,
  md:   8,
  card: 12,
  lg:   12,
  xl:   16,
  full: 999,
}

export const typography = {
  sizeXs:       11,
  sizeSm:       13,
  sizeMd:       15,
  sizeLg:       17,
  sizeXl:       20,
  sizeXxl:      26,
  sizeDisplay:  32,
  weightRegular: '400',
  weightMedium:  '500',
  weightBold:    '600',
  lineHeightBody: 1.6,
}

export const elevation = {
  level0: {},
  level1: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  level2: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.10,
    shadowRadius: 12,
    elevation: 6,
  },
}

export const touchTarget = {
  minHeight: 44,
  minWidth:  44,
}

// Full-height image strip on the left of Job / Listing cards.
export const cardMedia = { width: 116, minHeight: 132 }
