import {useWorkPrice} from '../lib/useWorkPrice'
import {requestBadgeRefresh} from '../lib/badgeEvents'
import React, { useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Button from './Button'
import { colors } from '../theme/tokens'
import { supabase } from '../lib/supabase'
import { formatMoney } from '../../shared/formatting.js'
import {
  agreedPriceLine, canReviewTotal, hasAgreedPrice, materialsLabel,
} from '../../shared/agreedPrice'

export default function AgreedPriceCard({booking,bidId,viewerRole,setByName,onSaved}){
  const enabled=bidId || canReviewTotal(booking,viewerRole)
  const state=useWorkPrice(bidId,enabled&&!bidId?booking.id:null,booking?.status)
  const pending=state?.data?.paid ? null : state?.data?.pending
  const agreed=!bidId && hasAgreedPrice(booking)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)

  if(state?.error)return <Text accessibilityRole="alert">Could not check the price. Reopen this screen to try again.</Text>
  if (!agreed && !pending) return null

  async function save(action) {
    if (busy.current || !pending) return
    busy.current=true
    setSaving(true)
    setError('')
    try{
      const result=await supabase.rpc('work_price_action',{
        p_bid:bidId||null,p_booking:bidId?null:booking.id,p_action:action,
        p_change:pending.id,
      })
      if(result.error)throw result.error
      onSaved?.()
    }catch{setError('Could not update the price. Check for a payment, issued invoice or newer proposal.')}
    finally{busy.current=false;setSaving(false);requestBadgeRefresh()}
  }

  return (
    <View style={styles.card} nativeID="agreed-price">
      {agreed && (
        <>
          <Text style={styles.line} accessibilityLiveRegion="polite">{agreedPriceLine(booking, setByName)}</Text>
          {!!materialsLabel(booking.agreed_price_materials_included) && <Text style={styles.body}>{materialsLabel(booking.agreed_price_materials_included)}</Text>}
          {!!booking.agreed_price_note && <Text style={styles.body}>{booking.agreed_price_note}</Text>}
        </>
      )}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!pending&&<>
        <Text style={styles.line}>Confirm total · {formatMoney(pending.amount)}</Text>
        {!!pending.note&&<Text style={styles.body}>{pending.note}</Text>}
        {!!materialsLabel(pending.materials)&&<Text>{materialsLabel(pending.materials)}</Text>}
        {pending.mine?<><Text>Waiting for approval.</Text>
          <Button variant="secondary" title="Withdraw proposal" disabled={saving} onPress={()=>save('withdraw')}/></>
          :<><Button title={'Agree to '+formatMoney(pending.amount)} disabled={saving} onPress={()=>save('accept')}/>
            <Button variant="secondary" title="Decline proposal" disabled={saving} onPress={()=>save('decline')}/></>}
      </>}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 16, marginBottom: 14, gap: 8 },
  line: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, lineHeight: 22 },
  body: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  error: { color: colors.danger },
})
