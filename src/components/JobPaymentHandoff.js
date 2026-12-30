import {useWorkPrice} from '../lib/useWorkPrice'
import {requestBadgeRefresh} from '../lib/badgeEvents'
import {receiptAmount,receiptHint} from '../../shared/workPayment'
import {nzToday} from '../../shared/postingDates'
import {parseNzDate} from '../../shared/dates'
import {formatMoney,formatDate} from '../../shared/formatting.js'
import React, { useEffect, useRef, useState } from 'react'
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native'
import { colors } from '../theme/tokens'
import { supabase } from '../lib/supabase'
import { settlementSummary, agreedPaymentMethodLabels, paymentAcknowledgement as copy, paymentAcknowledgementActor, paymentReceivedLine } from '../../shared/paymentAcknowledgement'
import Button from './Button'

// Jobs pass bidId; bookings pass bookingId (mark_booking_payment_received,
// 20261225090000) and no method. Same card, same rules, same chat line + notice.
export default function JobPaymentHandoff({
  bidId, bookingId = null, total, detailsSentAt, customerPaidAt, method, sortedAt, sortedBy, requesterId, providerId, canUpdate, canEditMethod, onChanged,
  requesterName, providerName, onMessages,
}) {
  const saving = useRef(false)
  const [busy, setBusy] = useState(false)
  const [sorted, setSorted] = useState(!!sortedAt)
  // When it was marked: the saved time, or now right after marking it here.
  const state=useWorkPrice(bidId,bookingId,sorted)
  const terms=state?.data
  const [recording,setRecording]=useState(false)
  const [amount,setAmount]=useState('')
  const [day,setDay]=useState('')
  const agreed=terms?.total??total
  const summary = settlementSummary({total:agreed, detailsSentAt, customerPaidAt, received:sorted, provider:canUpdate})
  const [sortedWhen, setSortedWhen] = useState(sortedAt || null)
  const [actor, setActor] = useState(paymentAcknowledgementActor(sortedBy, requesterId, providerId))
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const [editingMethod, setEditingMethod] = useState(false)

  useEffect(() => {
    setSorted(!!sortedAt)
    setSortedWhen(sortedAt || null)
    setActor(paymentAcknowledgementActor(sortedBy, requesterId, providerId))
  }, [sortedAt, sortedBy, requesterId, providerId])

  async function save(undo) {
    if (!canUpdate || saving.current) return
    saving.current = true
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      const {error:rpcError}=await supabase.rpc('work_price_action',{
        p_bid:bidId||null,p_booking:bookingId||null,p_action:undo?'undo':'receive',
        p_amount:undo?null:Number(amount),p_day:undo?null:parseNzDate(day),
      })
      if (rpcError) throw rpcError
      setRecording(false)
      setSorted(!undo)
      requestBadgeRefresh()
      setSortedWhen(undo ? null : new Date().toISOString())
      setActor(undo ? null : 'provider')
      setFeedback(undo ? copy.removed : '')
    } catch {
      setError(copy.error)
      return
    } finally {
      saving.current = false
      setBusy(false)
    }
    onChanged?.()
  }

  // Marking tells the requester (notice + chat line), so confirm first.
  function mark() {
    if(!recording){
      setAmount(agreed==null?'':String(agreed));setDay(nzToday().split('-').reverse().join('/'))
      setRecording(true);setError('');return
    }
    const iso=parseNzDate(day)
    if(!iso || receiptAmount(amount,iso,nzToday(),agreed)==null){setError('Check the amount and date. '+receiptHint);return}
    Alert.alert(copy.markTitle, formatMoney(amount)+' · '+formatDate(iso)+'\n'+copy.jobCheck + copy.markDetail(requesterName), [
      { text: 'Cancel', style: 'cancel' },
      { text: copy.markConfirm, onPress: () => save(false) },
    ], { cancelable: true })
  }

  function undo() {
    Alert.alert(copy.undoTitle, copy.undoDetail, [
      { text: 'Cancel', style: 'cancel' },
      { text: copy.undoConfirm, onPress: () => save(true) },
    ], { cancelable: true })
  }

  async function updateMethod(choice) {
    if (!canEditMethod || saving.current) return
    saving.current = true
    setBusy(true)
    setFeedback('')
    setError('')
    try {
      const { error: rpcError } = await supabase.rpc('set_job_payment_method', {
        p_bid: bidId, p_method: choice, p_message: '',
      })
      if (rpcError) throw rpcError
      setEditingMethod(false)
      setFeedback('Payment method updated.')
    } catch {
      setError('Could not update the payment method. Please try again.')
      return
    } finally {
      saving.current = false
      setBusy(false)
    }
    onChanged?.()
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>Payment</Text>
      {sorted && <Text accessibilityLiveRegion="polite" style={styles.status}>{paymentReceivedLine(sortedWhen, actor === 'requester' ? requesterName : providerName)}</Text>}
      {!!summary.price && <Text style={styles.title}>{summary.price}</Text>}
      {!!summary.status && <Text accessibilityLiveRegion="polite" style={styles.body}>{summary.status}</Text>}
      {!!summary.next && <Text style={styles.body}>{summary.next}</Text>}
      {agreedPaymentMethodLabels[method] && <Text style={styles.body}>Agreed method: {agreedPaymentMethodLabels[method]}</Text>}
      {onMessages && <Button title="View messages" variant="secondary" onPress={onMessages} />}
      {!!state?.error&&<Text accessibilityRole="alert">Could not check payment. Reopen this screen to retry.</Text>}
      {!!terms?.receipt&&<Text style={styles.body}>Received {formatMoney(terms.receipt.amount)} on {formatDate(terms.receipt.day)}</Text>}
      {!!terms?.pending&&<Text style={styles.body}>Resolve the proposed price before confirming payment.</Text>}
      {recording&&!sorted&&!terms?.pending&&<>
        <Text style={styles.body}>{receiptHint}</Text>
        <Text>Amount received (NZD)</Text>
        <TextInput accessibilityLabel="Amount received" style={styles.field} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} editable={!busy}/>
        <Text>Date received (DD/MM/YYYY)</Text>
        <TextInput accessibilityLabel="Date received" style={styles.field} value={day} onChangeText={setDay} editable={!busy}/>
        <Button title="Cancel" variant="secondary" onPress={()=>{setRecording(false);setError('')}} disabled={busy}/>
      </>}
      {canUpdate && terms && !terms.pending && (!summary.free || sorted) && (
        <Button
          variant="secondary"
          title={busy ? 'Saving…' : sorted ? copy.undo : recording ? 'Confirm payment received' : bookingId ? copy.mark : copy.jobPrompt}
          onPress={sorted ? undo : mark}
          disabled={busy}
          loading={busy}
        />
      )}
      {canEditMethod && (editingMethod ? (
        <>
          {Object.entries(agreedPaymentMethodLabels).map(([id, label]) => (
            <Button key={id} title={label} variant="secondary" disabled={busy} onPress={() => updateMethod(id)} />
          ))}
          <Button title="Cancel method change" variant="secondary" disabled={busy} onPress={() => setEditingMethod(false)} />
        </>
      ) : (
        <Button title="Change payment method" variant="secondary" disabled={busy} onPress={() => setEditingMethod(true)} />
      ))}
      {!!feedback && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.body}>{feedback}</Text>}
      {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  field:{minHeight:48,fontSize:16,borderRadius:8,borderWidth:1,borderColor:colors.border,padding:10},
  card: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 8, marginBottom: 12 },
  title: { color: colors.textPrimary, fontSize: 18, fontWeight: '700' },
  status: { color: colors.primary, fontWeight: '700' },
  body: { color: colors.textSecondary, lineHeight: 20 },
  error: { color: colors.danger || '#9f2626', lineHeight: 20 },
})
