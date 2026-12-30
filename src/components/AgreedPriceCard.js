import {useWorkPrice} from '../lib/useWorkPrice'
import {requestBadgeRefresh} from '../lib/badgeEvents'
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

export default function AgreedPriceCard({booking:original,bidId,viewerRole,setByName,otherFirstName,onSaved}){
  const enabled=bidId || canSetAgreedPrice(original,viewerRole)
  const state=useWorkPrice(bidId,enabled&&!bidId?original.id:null,original?.status)
  const terms=state?.data,pending=terms?.pending
  const booking={...original,status:bidId?'confirmed':original?.status,
    agreed_price:terms?.total??original?.agreed_price,
    agreed_price_note:terms?.note??original?.agreed_price_note,
    agreed_price_materials_included:terms?.materials??original?.agreed_price_materials_included}
  const agreed = hasAgreedPrice(booking)
  const canSet = !terms?.paid && canSetAgreedPrice(booking, viewerRole)
  const [editing, setEditing] = useState(false)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [materials, setMaterials] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)

  if(state?.error)return <Text accessibilityRole="alert">Could not check the price. Reopen this screen to try again.</Text>
  if (!agreed && !canSet) return null
  if(enabled&&!terms)return <Text>Checking price…</Text>

  function startEdit() {
    setAmount(agreed ? String(Number(booking.agreed_price)) : '')
    setNote(booking.agreed_price_note || '')
    setMaterials(booking.agreed_price_materials_included ?? null)
    setError('')
    setEditing(true)
  }

  async function save(action='propose') {
    if (busy.current) return
    const value=action==='propose'?parseAgreedAmount(amount):null
    if(action==='propose'&&value===null){setError('Enter a valid proposed total.');return}
    busy.current=true
    setSaving(true)
    setError('')
    try{
      const result=await supabase.rpc('work_price_action',{
        p_bid:bidId||null,p_booking:bidId?null:booking.id,p_action:action,
        p_change:pending?.id||null,p_amount:value,p_note:note.trim()||null,
        p_materials:materials,p_expected:terms.total,
      })
      if(result.error)throw result.error
      setEditing(false)
      if(action==='propose')Alert.alert('Price sent for approval','The current price stays in place until the other person agrees.')
      onSaved?.()
    }catch{setError('Could not update the price. Check for a payment, issued invoice or newer proposal.')}
    finally{busy.current=false;setSaving(false);requestBadgeRefresh()}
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
        <Text style={styles.body}>Propose a total for {otherFirstName || 'the other person'} to approve. You pay each other directly.</Text>
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!pending&&<>
        <Text style={styles.line}>Proposed total · {formatMoney(pending.amount)}</Text>
        {!!pending.note&&<Text style={styles.body}>{pending.note}</Text>}
        {!!materialsLabel(pending.materials)&&<Text>{materialsLabel(pending.materials)}</Text>}
        {pending.mine?<><Text>Waiting for approval.</Text>
          <Button variant="secondary" title="Withdraw proposal" disabled={saving} onPress={()=>save('withdraw')}/></>
          :<><Button title={'Agree to '+formatMoney(pending.amount)} disabled={saving} onPress={()=>save('accept')}/>
            <Button variant="secondary" title="Decline proposal" disabled={saving} onPress={()=>save('decline')}/></>}
      </>}
      {canSet && !pending && !editing && (
        <Button variant="secondary" title={agreed ? 'Change agreed price' : 'Set agreed price'} onPress={startEdit} style={styles.button} />
      )}
      {canSet && !pending && editing && (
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
          <Button title={saving ? 'Saving…' : 'Send for approval'} onPress={()=>save()} loading={saving} disabled={saving} style={styles.button} />
          <Button variant="secondary" title="Cancel" onPress={() => setEditing(false)} disabled={saving} style={styles.button} />
          {agreed && <Text style={styles.hint}>Was {formatMoney(booking.agreed_price)}. This price stays in place until both people agree.</Text>}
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
