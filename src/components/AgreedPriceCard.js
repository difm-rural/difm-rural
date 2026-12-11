import React, { useRef, useState } from 'react'
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native'
import Button from './Button'
import { Chip } from './DateChips'
import { colors } from '../theme/tokens'
import { supabase } from '../lib/supabase'
import { formatMoney } from '../../shared/formatting.js'
import {
  AGREED_PRICE_NOTE_MAX, agreedPriceLine, canSetAgreedPrice, hasAgreedPrice, materialsLabel, parseAgreedAmount,
} from '../../shared/agreedPrice'

const MATERIALS = [[true, 'Included'], [false, 'Extra'], [null, 'Not said']]

// The agreed price on a confirmed booking (20261226090000). Either person can
// set or change it; each change is recorded in the booking's history, posted as
// a chat line and sent to the other person. The estimate stays underneath as
// the "Original estimate" (the screen's summary card).
export default function AgreedPriceCard({ booking, viewerRole, setByName, otherFirstName, onSaved }) {
  const agreed = hasAgreedPrice(booking)
  const canSet = canSetAgreedPrice(booking, viewerRole)
  const [editing, setEditing] = useState(false)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [materials, setMaterials] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)

  if (!agreed && !canSet) return null

  function startEdit() {
    setAmount(agreed ? String(Number(booking.agreed_price)) : '')
    setNote(booking.agreed_price_note || '')
    setMaterials(booking.agreed_price_materials_included ?? null)
    setError('')
    setEditing(true)
  }

  async function save() {
    if (busy.current) return
    const value = parseAgreedAmount(amount)
    if (value === null) { setError('Enter the agreed price in dollars, e.g. 450.'); return }
    busy.current = true
    setSaving(true)
    setError('')
    const { error: rpcError } = await supabase.rpc('set_booking_agreed_price', {
      p_booking: booking.id, p_amount: value, p_note: note.trim() || null, p_materials_included: materials,
    })
    busy.current = false
    setSaving(false)
    if (rpcError) { setError("Couldn't save the agreed price. Please try again."); return }
    setEditing(false)
    Alert.alert('Agreed price saved', `${otherFirstName || 'The other person'} has been told.`)
    onSaved?.()
  }

  return (
    <View style={styles.card} nativeID="agreed-price">
      <Text style={styles.label}>Agreed price</Text>
      {agreed ? (
        <>
          <Text style={styles.line} accessibilityLiveRegion="polite">{agreedPriceLine(booking, setByName)}</Text>
          {!!materialsLabel(booking.agreed_price_materials_included) && <Text style={styles.body}>{materialsLabel(booking.agreed_price_materials_included)}</Text>}
          {!!booking.agreed_price_note && <Text style={styles.body}>{booking.agreed_price_note}</Text>}
        </>
      ) : (
        <Text style={styles.body}>Once you've agreed a price with {otherFirstName || 'the other person'}, record it here. Payment is still sorted between you.</Text>
      )}
      {canSet && !editing && (
        <Button variant="secondary" title={agreed ? 'Change agreed price' : 'Set agreed price'} onPress={startEdit} style={styles.button} />
      )}
      {editing && (
        <View style={styles.form}>
          <Text style={styles.inputLabel}>Amount (NZD) *</Text>
          <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad"
            placeholder="e.g. 450" placeholderTextColor={colors.textMuted} accessibilityLabel="Agreed price in dollars" />
          <Text style={styles.inputLabel}>Materials</Text>
          <View style={styles.chips}>
            {MATERIALS.map(([value, label]) => (
              <Chip key={label} label={label} selected={materials === value} onPress={() => setMaterials(value)} />
            ))}
          </View>
          <Text style={styles.inputLabel}>What's included (optional)</Text>
          <TextInput style={[styles.input, styles.note]} value={note} onChangeText={setNote} multiline maxLength={AGREED_PRICE_NOTE_MAX}
            placeholder="e.g. 120 m of 7-wire, two days" placeholderTextColor={colors.textMuted} textAlignVertical="top"
            accessibilityLabel="What's included, optional" />
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <Button title={saving ? 'Saving…' : 'Save agreed price'} onPress={save} loading={saving} disabled={saving} style={styles.button} />
          <Button variant="secondary" title="Cancel" onPress={() => setEditing(false)} disabled={saving} style={styles.button} />
          {agreed && <Text style={styles.hint}>Was {formatMoney(booking.agreed_price)}. The change is recorded and {otherFirstName || 'the other person'} is told.</Text>}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 16, marginBottom: 14, gap: 8 },
  label: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8 },
  line: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, lineHeight: 22 },
  body: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  form: { gap: 8 },
  inputLabel: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginTop: 4 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.textPrimary },
  note: { minHeight: 72 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  error: { color: colors.danger },
  button: { alignSelf: 'stretch', marginTop: 4 },
})
