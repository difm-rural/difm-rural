import React, { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import FullScreenSheet from './FullScreenSheet'
import Button from './Button'
import DateChips from './DateChips'
import NativeDateTimePicker, { openDateTimePicker } from './NativeDateTimePicker'
import { colors } from '../theme/tokens'
import { supabase } from '../lib/supabase'
import {
  DELIVERY_WINDOWS, PAYMENT_METHODS, initialDeliveryDay, nzLongDate, parsePaymentDetails, paymentDetailsText, paymentFormError,
} from '../../shared/bookingPayment'

// Paid-in-advance bookings (shared/bookingPayment.ts):
//   BookingPaymentSheet  - provider sends how to pay (posted into the booking chat)
//   DeliveryConfirmSheet - provider confirms with a delivery day + rough time of day

function Chips({ options, value, onChange }) {
  return (
    <View style={styles.options}>
      {options.map(o => (
        <TouchableOpacity key={o.id} style={[styles.option, value === o.id && styles.optionActive]} onPress={() => onChange(o.id)}
          accessibilityRole="button" accessibilityState={{ selected: value === o.id }} accessibilityLabel={o.label}>
          <Text style={[styles.optionText, value === o.id && styles.optionTextActive]}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

// The details from the last payment message this provider sent (any booking).
async function lastPaymentDetails(providerId) {
  if (!providerId) return {}
  try {
    const { data } = await supabase.from('bookings').select('payment_message_id')
      .eq('provider_id', providerId).not('payment_message_id', 'is', null)
      .order('payment_details_sent_at', { ascending: false }).limit(1)
    const id = data?.[0]?.payment_message_id
    if (!id) return {}
    const { data: msg } = await supabase.from('service_booking_messages').select('content').eq('id', id).maybeSingle()
    return parsePaymentDetails(msg?.content)
  } catch {
    return {}
  }
}

export function BookingPaymentSheet({ visible, bookingId, providerId, title, requesterFirst, onClose, onSent }) {
  const [method, setMethod] = useState('bank_transfer')
  const [accountName, setAccountName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sending = useRef(false)

  useEffect(() => {
    if (!visible) return
    setError(''); setNote(''); setReference(title ? `Booking: ${title}`.slice(0, 120) : '')
    // Prefill from last time; the provider can change anything.
    let active = true
    lastPaymentDetails(providerId).then(prev => {
      if (!active) return
      if (prev.method) setMethod(prev.method)
      setAccountName(prev.accountName || '')
      setAccountNumber(prev.accountNumber || '')
    })
    return () => { active = false }
  }, [visible])

  const form = { method, accountName, accountNumber, reference, note }
  const problem = paymentFormError(form)

  async function send() {
    if (sending.current || problem) { setError(problem); return }
    sending.current = true; setBusy(true); setError('')
    try {
      const { error: rpcError } = await supabase.rpc('send_booking_payment_details', {
        p_booking: bookingId, p_method: method, p_details: paymentDetailsText(form),
      })
      if (rpcError) { setError(rpcError.message || 'Could not send. Refresh and try again.'); return }
      onSent?.({ payment_method: method, payment_details_sent_at: new Date().toISOString(), requester_paid_at: null })
    } catch (e) {
      setError(e?.message || 'Could not send. Refresh and try again.')
    } finally {
      sending.current = false; setBusy(false)
    }
  }

  return (
    <FullScreenSheet visible={visible} title="Send payment details" onClose={onClose}
      footer={<Button title="Send to chat" onPress={send} loading={busy} disabled={!!problem} />}>
      <Text style={styles.intro}>Your listing is paid in advance. This sends {requesterFirst} a note in the booking chat with how to pay you. Confirm the booking and a delivery day once you've been paid.</Text>
      <Text style={styles.section}>How would you like to be paid?</Text>
      <Chips options={PAYMENT_METHODS} value={method} onChange={setMethod} />
      {method === 'bank_transfer' && (
        <View>
          <Text style={styles.label}>Account name</Text>
          <TextInput style={styles.input} value={accountName} onChangeText={setAccountName} maxLength={120} accessibilityLabel="Account name" />
          <Text style={styles.label}>Account number</Text>
          <TextInput style={styles.input} value={accountNumber} onChangeText={setAccountNumber} maxLength={40}
            placeholder="00-0000-0000000-00" placeholderTextColor={colors.textMuted} keyboardType="numbers-and-punctuation" accessibilityLabel="Account number" />
          <Text style={styles.label}>Reference</Text>
          <TextInput style={styles.input} value={reference} onChangeText={setReference} maxLength={120} accessibilityLabel="Reference" />
        </View>
      )}
      <Text style={styles.section}>{method === 'other' ? 'How should they pay?' : 'Anything else?'} {method !== 'other' && <Text style={styles.optional}>(optional)</Text>}</Text>
      <TextInput style={[styles.input, styles.noteInput]} value={note} onChangeText={setNote} maxLength={500} multiline
        placeholder={method === 'cash' ? 'e.g. cash on delivery is fine' : 'e.g. pay by Friday to keep the slot'} placeholderTextColor={colors.textMuted}
        accessibilityLabel="Note" />
      <View style={styles.previewBox}>
        <Text style={styles.previewHead}>Message to {requesterFirst}</Text>
        <Text style={styles.previewText}>{'Payment details for this booking:\n' + paymentDetailsText(form)}</Text>
      </View>
      {!!error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
    </FullScreenSheet>
  )
}

function localIso(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// requestedDate: the booking's scheduled_date. The form starts on that day, or
// today when they asked for "As soon as possible".
export function DeliveryConfirmSheet({ visible, bookingId, requesterFirst, paidSaid, requestedDate, onClose, onConfirmed }) {
  const [date, setDate] = useState(() => new Date())
  const [daySelected, setDaySelected] = useState(false)
  const [window, setWindow] = useState(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sending = useRef(false)

  useEffect(() => {
    if (!visible) return
    const start = initialDeliveryDay(requestedDate, localIso(new Date()))
    if (start) {
      const [y, m, d] = start.split('-').map(Number)
      setDate(new Date(y, m - 1, d)); setDaySelected(true)
    } else {
      setDate(new Date()); setDaySelected(false)
    }
    setWindow(null); setError('')
  }, [visible])

  const today = new Date(); today.setHours(0, 0, 0, 0)
  const pick = d => { setDate(d); setDaySelected(true) }
  const picker = { value: date, minimumDate: today, onSelect: pick }
  const missing = !daySelected ? 'Choose a date' : !window ? 'Choose morning, lunch or afternoon' : ''

  async function confirm() {
    if (sending.current || missing) return
    sending.current = true; setBusy(true); setError('')
    try {
      const day = localIso(date)
      const { error: rpcError } = await supabase.rpc('confirm_upfront_booking', { p_booking: bookingId, p_date: day, p_window: window })
      if (rpcError) { setError(rpcError.message || 'Could not confirm. Refresh and try again.'); return }
      onConfirmed?.({ status: 'confirmed', delivery_date: day, delivery_window: window })
    } catch (e) {
      setError(e?.message || 'Could not confirm. Refresh and try again.')
    } finally {
      sending.current = false; setBusy(false)
    }
  }

  return (
    <FullScreenSheet visible={visible} title="Confirm booking" onClose={onClose}
      footer={<>
        {!!missing && <Text style={styles.missing}>{missing}</Text>}
        <Button title="Confirm booking" onPress={confirm} loading={busy} disabled={!!missing} />
      </>}>
      <Text style={styles.intro}>{paidSaid
        ? `${requesterFirst} says they've paid. Check your account before confirming.`
        : `${requesterFirst} hasn't said they've paid yet. Confirm now only if you're happy to (for example, you know them).`}</Text>
      <Text style={styles.section}>Date</Text>
      {daySelected && <Text style={styles.dateCaption} accessibilityLiveRegion="polite">{nzLongDate(localIso(date))}</Text>}
      <DateChips value={daySelected ? date : null} minimumDate={today} onSelect={pick}
        onOpen={() => openDateTimePicker({ ...picker, onShow: () => setPickerOpen(true) })} />
      <NativeDateTimePicker visible={pickerOpen} {...picker} onDone={() => setPickerOpen(false)} />
      <Text style={styles.section}>Roughly when?</Text>
      <Chips options={DELIVERY_WINDOWS} value={window} onChange={setWindow} />
      <Text style={styles.hint}>An estimate only. {requesterFirst} sees it in the chat and on the booking.</Text>
      {!!error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
    </FullScreenSheet>
  )
}

const styles = StyleSheet.create({
  intro: { color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 4 },
  section: { color: colors.textPrimary, fontSize: 15, fontWeight: '800', marginTop: 16, marginBottom: 8 },
  optional: { color: colors.textMuted, fontWeight: '500' },
  label: { color: colors.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 4, marginTop: 8 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.textPrimary },
  noteInput: { minHeight: 64, textAlignVertical: 'top', marginBottom: 10 },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  dateCaption: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginBottom: 8 },
  missing: { color: colors.textSecondary, fontSize: 13, fontWeight: '600', textAlign: 'center', marginBottom: 8 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  option: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, minHeight: 40, justifyContent: 'center', backgroundColor: colors.white },
  optionActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  optionText: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  optionTextActive: { color: colors.white },
  previewBox: { backgroundColor: colors.background, borderRadius: 10, padding: 12, marginTop: 4, marginBottom: 8 },
  previewHead: { fontSize: 12, fontWeight: '800', color: colors.textSecondary, marginBottom: 4 },
  previewText: { fontSize: 13, color: colors.textPrimary, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 13, fontWeight: '600', marginTop: 6, marginBottom: 4 },
})
