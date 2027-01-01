import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, spacing, typography } from '../theme/tokens'
import { modeTheme } from '../theme/modeTheme'
import { HOME_MODES } from '../../shared/homeMode'
import Icon from './Icon'

// The header of every multi-step create/edit flow (Post a job, Add / Edit an
// offering). It sits on the Home page colour of the flow's mode with no colour
// band, so a flow reads as part of the mode it belongs to:
//
//   MY PROPERTY · POST A JOB        ← eyebrow, Home's eyebrow type, mode accent
//   Post a job                      ← title, dark text
//   Step 2 of 5 · Location          ← muted
//   ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬         ← mode accent on a light grey track
//
//   mode         'property' | 'work' — the flow's mode (MODE_THEMES / HOME_MODES)
//   flow         the flow's name, shown after the mode in the eyebrow
//   title        heading text
//   step, steps  current step (1-based) and the step names
//   onBack       optional: shows a Back button (left) when given
//   onCancel     Cancel (right): a neutral text button; the flow keeps its own
//                discard-confirm behaviour inside onCancel
//   onStepPress  optional (index) => void: completed steps become tappable
//   busy         disables Cancel and step jumps (e.g. while uploading)
export default function WizardHeader({
  mode = 'property', flow, title, step = 1, steps = [], onBack, onCancel, onStepPress,
  busy = false, cancelLabel = 'Cancel', cancelHint, draftStatus, onSaveExit, onRetryDraft,
}) {
  const insets = useSafeAreaInsets()
  const theme = modeTheme(mode)
  const modeLabel = (HOME_MODES.find(item => item.id === mode) || HOME_MODES[0]).label
  const total = steps.length
  const stepName = steps[step - 1]
  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.xs, backgroundColor: theme.page }]}>
      <View style={styles.actions}>
        {onBack ? <TouchableOpacity
          style={styles.ghostBtn}
          onPress={onBack}
          hitSlop={HIT}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <View style={styles.backInner}>
            <Icon name="chevron-back" size={16} color={colors.textSecondary} />
            <Text style={styles.ghostText}>Back</Text>
          </View>
        </TouchableOpacity> : <View />}
        {onCancel ? <TouchableOpacity
          style={[styles.ghostBtn, styles.cancelBtn, busy && styles.busy]}
          onPress={onCancel}
          disabled={busy}
          hitSlop={HIT}
          accessibilityRole="button"
          accessibilityLabel={cancelLabel}
          accessibilityState={{ disabled: busy }}
          accessibilityHint={cancelHint}>
          <Text style={styles.ghostText}>Cancel</Text>
        </TouchableOpacity> : null}
      </View>
      <Text style={[styles.eyebrow, { color: theme.primary }]}>{modeLabel} · {flow}</Text>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      {total > 0 && <View style={styles.progress}>
        <Text style={styles.progressText}>Step {step} of {total}{stepName ? ` · ${stepName}` : ''}</Text>
        <View style={styles.track} accessible={!onStepPress} accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: total, now: step }}>
          {steps.map((name, i) => {
            const n = i + 1
            const bar = <View style={[styles.segment, { backgroundColor: n <= step ? theme.primary : colors.border }]} />
            return onStepPress
              ? <TouchableOpacity key={n} style={styles.segmentHit} disabled={n >= step || busy}
                  accessibilityRole="button" accessibilityState={{disabled:n>=step||busy,selected:n===step}} accessibilityLabel={'Go to ' + name}
                  onPress={() => onStepPress(i)}>{bar}</TouchableOpacity>
              : <View key={n} style={styles.segmentHit}>{bar}</View>
          })}
        </View>
      </View>}
      {draftStatus&&<View style={styles.actions}>
        <Text accessibilityLiveRegion="polite" style={[styles.progressText,{flex:1}]}>{draftStatus}</Text>
        {onRetryDraft&&draftStatus.startsWith('Draft not saved')&&<TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.ghostBtn} onPress={onRetryDraft}>
          <Text style={[styles.ghostText,{color:theme.primary}]}>Retry saving</Text>
        </TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.ghostBtn} onPress={onSaveExit}>
          <Text style={[styles.ghostText,{color:theme.primary}]}>Save &amp; exit</Text>
        </TouchableOpacity>
      </View>}
    </View>
  )
}

const HIT = { top: 8, bottom: 8, left: 8, right: 8 }

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  ghostBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  cancelBtn: { alignItems: 'flex-end' },
  backInner: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  busy: { opacity: 0.5 },
  ghostText: { color: colors.textSecondary, fontSize: typography.sizeMd, fontWeight: '600' },
  // Same type as Home's eyebrow ("YOUR PROPERTY · GETTING HELP").
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  title: { marginTop: 2, fontSize: typography.sizeXl, lineHeight: 26, fontWeight: '700', color: colors.textPrimary },
  progress: { marginTop: spacing.sm, gap: 2 },
  progressText: { color: colors.textSecondary, fontSize: typography.sizeSm, fontWeight: '600' },
  track: { flexDirection: 'row', gap: spacing.xs },
  segmentHit: { flex: 1, minHeight: 44, justifyContent: 'center' },
  segment: { height: 4, borderRadius: 2 },
})
