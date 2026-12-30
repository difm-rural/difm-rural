import React, { useState } from 'react'
import { Modal, ScrollView, TextInput, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Button from './Button'
import NativeDateTimePicker, { openDateTimePicker } from './NativeDateTimePicker'
import { colors } from '../theme/tokens'
import { formatWorkDate, formatWorkDateTime } from '../../shared/formatting.js'
import { toLocalIsoDate } from '../../shared/dates'
import { EARLY_FINISH_TEXT, WORK_DATE_AHEAD_TEXT, workDateAhead } from '../../shared/bookingCompletion'

// arrivalAt: the agreed arrival. Completing before it is allowed (plans change),
// but the sheet says so plainly first.
// Bookings also pass workDate ('YYYY-MM-DD', prefilled by the screen) and
// onWorkDateChange: the day the work was done, required, with the same warning
// when it is still ahead. Jobs leave them out and look as before.
export default function MarkCompleteSheet({
  visible, otherFirstName, busy, error, onClose, onConfirm, arrivalAt = null,
  title = 'Mark job as complete?', body, confirmLabel = 'Complete job',
  jobDetails = false, workDate = null, onWorkDateChange = null,
}) {
  const [picking, setPicking] = useState(false)
  const [note, setNote] = useState('')
  const [total, setTotal] = useState('')
  const [agreed, setAgreed] = useState(false)
  const invalid = total !== '' && ((onWorkDateChange && (Number(total) <= 0 || Number(total) >= 1000000)) || !/^\d{1,8}(?:\.\d{1,2})?$/.test(total))
  const withDate = !!onWorkDateChange
  const dateAhead = withDate && workDateAhead(workDate)
  const early = !dateAhead && !!arrivalAt && new Date(arrivalAt).getTime() > Date.now()
  const pickerValue = workDate ? new Date(workDate + 'T12:00:00') : new Date()

  function choose(date) { onWorkDateChange(toLocalIsoDate(date)) }
  function openPicker() {
    openDateTimePicker({ value: pickerValue, mode: 'date', onSelect: choose, onShow: () => setPicking(true) })
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={busy ? undefined : onClose}>
      <View style={styles.backdrop}>
        <ScrollView style={{flexGrow:0}} contentContainerStyle={styles.sheet} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          {withDate && (
            <TouchableOpacity style={styles.dateRow} onPress={openPicker} disabled={busy} accessibilityRole="button"
              accessibilityLabel={`Work done on ${workDate ? formatWorkDate(workDate) : 'not chosen'}. Change`}>
              <Text style={styles.dateText}><Text style={styles.dateLead}>Work done on: </Text>{workDate ? formatWorkDate(workDate) : 'Choose a day'}</Text>
              <Text style={styles.change}>Change</Text>
            </TouchableOpacity>
          )}
          {picking && <NativeDateTimePicker visible value={pickerValue} mode="date" onSelect={choose} onDone={() => setPicking(false)} />}
          {dateAhead && <Text style={styles.warning}>{WORK_DATE_AHEAD_TEXT}</Text>}
          {early && <Text style={styles.warning}>{EARLY_FINISH_TEXT(formatWorkDateTime(arrivalAt))}</Text>}
          <Text style={styles.body}>{body || "Confirm that you've finished the work. The requester will be notified and can leave a review. Confirm payment separately once you receive it."}</Text>
          {jobDetails && <>
            <Text style={styles.body}>Completion note for the customer (optional)</Text>
            <TextInput style={styles.input} multiline maxLength={1000} value={note} onChangeText={setNote}
              accessibilityLabel="Completion note" placeholder="Work done, materials or follow-up" />
            <Text style={styles.body}>Final total in NZD (optional). Agree any changes directly with the customer first. They’ll be asked to confirm the new total.</Text>
            <TextInput style={styles.input} keyboardType="decimal-pad" value={total} onChangeText={value => { setTotal(value.trim()); setAgreed(false) }}
              accessibilityLabel="Final total" placeholder="Full amount including any changes" />
            {invalid && <Text accessibilityRole="alert" style={styles.error}>{withDate ? 'Enter a booking total between $0.01 and $999,999.99.' : 'Enter the full amount in dollars and cents.'}</Text>}
            {!!total && !invalid && <TouchableOpacity style={{minHeight:44,justifyContent:'center'}} disabled={busy} accessibilityRole="checkbox" accessibilityState={{checked:agreed,disabled:busy}} onPress={() => setAgreed(!agreed)}>
              <Text style={styles.change}>{agreed ? '☑' : '☐'} I agreed the final total of NZD ${Number(total).toFixed(2)} with the customer.</Text>
            </TouchableOpacity>}
          </>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            <Button variant="secondary" title="Not yet" onPress={onClose} disabled={busy} style={styles.action} />
            <Button title={busy ? 'Saving…' : confirmLabel} onPress={jobDetails ? () => onConfirm({note:note.trim(), final_total:total ? Number(total) : null, agreed}) : onConfirm} loading={busy} disabled={busy || invalid || (!!total && !agreed) || (withDate && !workDate)} style={styles.action} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(12,28,22,0.48)', justifyContent: 'center', padding: 20 },
  input: { borderWidth:1, borderColor:colors.border, borderRadius:8, padding:10, minHeight:48, color:colors.textPrimary },
  sheet: { backgroundColor: colors.white, borderRadius: 16, padding: 20, gap: 12 },
  title: { color: colors.textPrimary, fontSize: 20, fontWeight: '700' },
  body: { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger },
  warning: { color: colors.textPrimary, backgroundColor: colors.accentLight, borderRadius: 10, padding: 12, fontSize: 14, lineHeight: 20 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12 },
  dateText: { flex: 1, color: colors.textPrimary, fontSize: 15 },
  dateLead: { fontWeight: '700' },
  change: { color: colors.primary, fontWeight: '700' },
  actions: { gap: 12 },
  action: { alignSelf: 'stretch' },
})
