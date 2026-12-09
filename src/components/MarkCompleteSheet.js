import React from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'
import Button from './Button'
import { colors } from '../theme/tokens'
import { formatWorkDateTime } from '../../shared/formatting.js'

// arrivalAt: the agreed arrival. Completing before it is allowed (plans change),
// but the sheet says so plainly first.
export default function MarkCompleteSheet({ visible, otherFirstName, busy, error, onClose, onConfirm, arrivalAt = null }) {
  const early = !!arrivalAt && new Date(arrivalAt).getTime() > Date.now()
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={busy ? undefined : onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>Mark job as complete?</Text>
          {early && <Text style={styles.warning}>This was booked for {formatWorkDateTime(arrivalAt)}, which hasn't come yet. Only complete it if the work is already done.</Text>}
          <Text style={styles.body}>Confirm that you've finished the work. The requester will be notified and can leave a review.</Text>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            <Button variant="secondary" title="Not yet" onPress={onClose} disabled={busy} style={styles.action} />
            <Button title={busy ? 'Saving…' : 'Complete job'} onPress={onConfirm} loading={busy} disabled={busy} style={styles.action} />
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(12,28,22,0.48)', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: colors.white, borderRadius: 16, padding: 20, gap: 12 },
  title: { color: colors.textPrimary, fontSize: 20, fontWeight: '700' },
  body: { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger },
  warning: { color: colors.textPrimary, backgroundColor: colors.accentLight, borderRadius: 10, padding: 12, fontSize: 14, lineHeight: 20 },
  actions: { gap: 12 },
  action: { alignSelf: 'stretch' },
})
