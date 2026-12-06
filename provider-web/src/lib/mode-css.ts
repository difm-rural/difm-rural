import type { CSSProperties } from 'react'
import type { HomeMode } from '@shared/homeMode'
import { MODE_THEMES } from '@shared/modeThemes'
import { sidebarText } from '@shared/colorContrast'

// A mode's palette as --mode-* CSS variables (from shared/modeThemes.js). Not a
// client module, so server pages can use it too: ModeProvider sets the current
// mode's on the whole console; Work-only pages (My listings, listing forms, job
// invitations, saved jobs, work availability) set My Work's on their section
// with className "mode-owned", whatever the current mode.
export function modeCssVars(mode: HomeMode): CSSProperties {
  const theme = MODE_THEMES[mode], sidebar = sidebarText(theme)
  return {
    '--mode-dark': theme.dark, '--mode-primary': theme.primary, '--mode-on-primary': theme.onPrimary,
    '--mode-tint': theme.tint, '--mode-tint-border': theme.tintBorder, '--mode-ink': theme.ink, '--mode-page': theme.page,
    '--mode-sidebar-text': sidebar.text, '--mode-sidebar-muted': sidebar.muted,
  } as CSSProperties
}
