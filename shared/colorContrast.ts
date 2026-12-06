// WCAG 2.x contrast for #RRGGBB colours, plus the mode-palette check that
// src/theme/modeTheme.js runs in development (a bad MODE_THEMES edit warns).

export const MIN_TEXT_CONTRAST = 4.5

function luminance(hex: string) {
  const value = hex.replace('#', '')
  const channels = [0, 2, 4].map(at => parseInt(value.slice(at, at + 2), 16) / 255)
  const [r, g, b] = channels.map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

type ModePalette = { dark: string, primary: string, onPrimary: string, tint: string, ink: string, page: string }

// `weight` of `fg` blended over `bg` in sRGB, as CSS color-mix(in srgb, …) does.
export function mixHex(fg: string, bg: string, weight: number) {
  const parts = (hex: string) => [0, 2, 4].map(at => parseInt(hex.replace('#', '').slice(at, at + 2), 16))
  const [a, b] = [parts(fg), parts(bg)]
  return '#' + a.map((value, i) => Math.round(value * weight + b[i] * (1 - weight)).toString(16).padStart(2, '0')).join('').toUpperCase()
}

// provider-web's sidebar (background = the mode's dark): text is onPrimary,
// softened for secondary lines. Derived here so the check covers what's drawn.
export function sidebarText(theme: Pick<ModePalette, 'onPrimary' | 'dark'>) {
  return { text: mixHex(theme.onPrimary, theme.dark, 0.88), muted: mixHex(theme.onPrimary, theme.dark, 0.7) }
}

// The text pairs every mode palette must keep readable: [foreground, background].
// onPrimary/dark: the mode strip (src/components/ModeStrip.js) on Jobs, Listings and Activity.
const PAIRS: [keyof ModePalette, keyof ModePalette][] = [['onPrimary', 'primary'], ['onPrimary', 'dark'], ['ink', 'tint'], ['primary', 'page']]

export function modeContrastReport(themes: Record<string, ModePalette>) {
  const round = (ratio: number) => Math.round(ratio * 100) / 100
  return Object.entries(themes).flatMap(([mode, theme]) => {
    const sidebar = sidebarText(theme)
    return [
      ...PAIRS.map(([fg, bg]) => ({ mode, pair: `${fg}/${bg}`, ratio: round(contrastRatio(theme[fg], theme[bg])) })),
      // provider-web sidebar nav text and secondary text on the mode's dark.
      { mode, pair: 'sidebarText/dark', ratio: round(contrastRatio(sidebar.text, theme.dark)) },
      { mode, pair: 'sidebarMuted/dark', ratio: round(contrastRatio(sidebar.muted, theme.dark)) },
    ]
  })
}

export function modeContrastIssues(themes: Record<string, ModePalette>) {
  return modeContrastReport(themes).filter(row => row.ratio < MIN_TEXT_CONTRAST)
}
