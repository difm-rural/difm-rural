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

// The text pairs every mode palette must keep readable: [foreground, background].
// onPrimary/dark: the mode strip (src/components/ModeStrip.js) on Jobs, Listings and Activity.
const PAIRS: [keyof ModePalette, keyof ModePalette][] = [['onPrimary', 'primary'], ['onPrimary', 'dark'], ['ink', 'tint'], ['primary', 'page']]

export function modeContrastReport(themes: Record<string, ModePalette>) {
  return Object.entries(themes).flatMap(([mode, theme]) => PAIRS.map(([fg, bg]) => ({
    mode, pair: `${fg}/${bg}`, ratio: Math.round(contrastRatio(theme[fg], theme[bg]) * 100) / 100,
  })))
}

export function modeContrastIssues(themes: Record<string, ModePalette>) {
  return modeContrastReport(themes).filter(row => row.ratio < MIN_TEXT_CONTRAST)
}
