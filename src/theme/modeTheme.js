import { MODE_THEMES } from './tokens'
import { useMode } from '../context/ModeContext'
import { modeContrastIssues } from '../../shared/colorContrast'

// The MODE colour layer (see MODE_THEMES in tokens.js): the current mode's
// palette, or a given mode's (the Home toggle colours each tab in its own mode).
// House = My Property (getting help), wrench = My Work (offering help): the
// Home toggle and the mode strip on the tabs.
export const MODE_ICONS = { property: 'home', work: 'build' }

export function modeTheme(mode) {
  return MODE_THEMES[mode] || MODE_THEMES.property
}

export function useModeTheme() {
  return modeTheme(useMode().mode)
}

// Development only: a MODE_THEMES edit that makes text hard to read warns on startup.
if (typeof __DEV__ !== 'undefined' && __DEV__) {
  for (const issue of modeContrastIssues(MODE_THEMES))
    console.warn(`MODE_THEMES.${issue.mode}: ${issue.pair} contrast is ${issue.ratio}:1, under 4.5:1. Change it in src/theme/tokens.js.`)
}
