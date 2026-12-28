import {formatDate as nzDate} from '../../../shared/formatting.js'
import {moneyInputError} from '../../../shared/postingMoney'
import React, { useEffect, useState } from 'react'
import {
  Keyboard, KeyboardAvoidingView, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import PostJobHeader from './PostJobHeader'
import { usePostJob } from '../../context/PostJobContext'
import { colors } from '../../theme/tokens'
import Icon from '../../components/Icon'
import Button from '../../components/Button'

const PRICE_OPTIONS = [
  { id: 'fixed', icon: 'cash-outline',      label: 'Fixed price',    desc: 'Set your budget upfront' },
  { id: 'open',  icon: 'pricetags-outline', label: 'Open to offers', desc: 'Let providers quote you' },
]

const MATERIALS_OPTIONS = [
  // Same words as Review, job detail and the web.
  { id: 'none',      label: 'No materials needed', icon: 'remove-circle-outline' },
  { id: 'requester', label: 'I supply materials',  icon: 'home-outline' },
  { id: 'provider',  label: 'Provider to supply',  icon: 'construct-outline' },
]

const SCHEDULE_LABELS = {
  asap:     'As soon as possible',
  specific: 'On a specific date',
  range:    'Over a period',
  flexible: "I'm flexible",
}

function formatDate(iso) {
  if (!iso) return null
  return nzDate(new Date(iso))
}

function SummaryBar({ items }) {
  const visible = items.filter(it => it && it.value)
  if (!visible.length) return null
  return (
    <View style={styles.summaryBar}>
      {visible.map((item, i) => (
        <View key={i} style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>{item.label}</Text>
          <Text style={styles.summaryValue} numberOfLines={1}>{item.value}</Text>
        </View>
      ))}
    </View>
  )
}

export default function PostJobStep4Budget({ navigation, route }) {
  const insets = useSafeAreaInsets()
  const { jobData, updateJobData } = usePostJob()

  const [priceType,     setPriceType]     = useState(jobData.priceType || 'open')
  const [price,         setPrice]         = useState(jobData.price)
  // A new job starts on "No materials needed". An edit shows only what was saved, so
  // a job without a choice isn't given one.
  const isEdit = !!jobData._editJobId
  const [materialsType, setMaterialsType] = useState(jobData.materialsType || (isEdit ? '' : 'none'))

  const locationSummary = jobData.jobAddress
    ? `${String(jobData.jobAddress).split(',').slice(-2).join(',').trim()}`
    : jobData.areaPolygon?.length > 0
      ? `${jobData.areaHectares} ha traced`
      : jobData.latitude ? 'Location set' : null

  const scheduleLabel   = SCHEDULE_LABELS[jobData.scheduleType] || jobData.scheduleType
  const scheduleDisplay = jobData.scheduleType === 'specific' && jobData.scheduledDate
    ? `${scheduleLabel} — ${formatDate(jobData.scheduledDate)}`
    : jobData.scheduleType === 'range' && jobData.dateFrom && jobData.dateTo
    ? `${formatDate(jobData.dateFrom)} – ${formatDate(jobData.dateTo)}`
    : scheduleLabel

  // Keep context in sync
  useEffect(() => {
    updateJobData({ priceType, price, materialsType })
  }, [priceType, price, materialsType])

  const [attempted,setAttempted]=useState(false)
  // Fixed price needs an amount above $0; Open to offers needs none.
  const budgetError = priceType === 'fixed'
    ? (String(price ?? '').trim() ? moneyInputError(price,'Budget') : 'Enter a budget above $0, or choose Open to offers.')
    : ''
  function canProceed() {
    if (!materialsType && !isEdit) return false
    if (!priceType) return false
    return !budgetError
  }

  function handleBack() {
    navigation.goBack()
  }

  function handleNext() {
    Keyboard.dismiss()
    setAttempted(true)
    if (!canProceed()) return
    navigation.navigate('PostJobStep5Review', { ...route.params })
  }

  return (
    <View style={styles.screen}>
      <PostJobHeader currentStep={4} title={route.params?.mode === 'repeat' ? 'Repeat a job' : undefined} onBack={handleBack} />

      <KeyboardAvoidingView
        style={styles.flex1}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
        enabled={Platform.OS === 'android'}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={true}
          showsVerticalScrollIndicator={false}>

          <SummaryBar items={[
            locationSummary ? { label: 'Location', value: locationSummary } : null,
            jobData.category ? { label: 'Category', value: jobData.category } : null,
            { label: 'When',     value: scheduleDisplay },
          ]} />

          <View style={styles.card}>
            <Text style={styles.cardQuestion}>Unsure of the cost? Leave it open to offers.</Text>
            {attempted && !priceType && <Text accessibilityRole="alert" style={{color:colors.danger}}>Choose how to set the budget.</Text>}
            <View style={[styles.priceOptions, attempted && !priceType && {borderColor:colors.danger,borderWidth:2}]}>
              {PRICE_OPTIONS.map(opt => (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.priceTile, priceType === opt.id && styles.priceTileActive]}
                  onPress={() => setPriceType(opt.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: priceType === opt.id }}>
                  <Icon name={priceType === opt.id ? 'checkmark-circle' : opt.icon} size={24} color={colors.primary} />
                  <Text style={[styles.priceTileLabel, priceType === opt.id && styles.priceTileLabelActive]}>
                    {opt.label}
                  </Text>
                  <Text style={styles.priceTileDesc}>{opt.desc}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {priceType === 'fixed' && (
            <View style={styles.card}>
              <Text style={styles.cardQuestion}>What's your budget?</Text>
              <View style={styles.amountRow}>
                <View style={styles.currencyTag}>
                  <Text style={styles.currencyText}>$</Text>
                </View>
                <TextInput
                  style={[styles.amountInput, attempted && !!budgetError && {borderColor:colors.danger,borderWidth:2}]}
                  placeholder="e.g. 250"
                  placeholderTextColor={colors.textMuted}
                  value={price}
                  onChangeText={setPrice}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                  accessibilityLabel="Price in dollars"
                />
              </View>
              {(attempted||!!String(price??'').trim()) && !!budgetError && <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 10 }}>{budgetError}</Text>}
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.cardQuestion}>Who supplies the materials?</Text>
            {attempted && !materialsType && !isEdit && <Text accessibilityRole="alert" style={{color:colors.danger}}>Choose who supplies the materials.</Text>}
            <View style={[styles.tilesRow, attempted && !materialsType && !isEdit && {borderColor:colors.danger,borderWidth:2}]}>
              {MATERIALS_OPTIONS.map(opt => (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.tile, materialsType === opt.id && styles.tileActive]}
                  onPress={() => setMaterialsType(opt.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: materialsType === opt.id }}>
                  <Icon name={materialsType === opt.id ? 'checkmark-circle' : opt.icon} size={22} color={colors.primary} />
                  <Text style={[styles.tileLabel, materialsType === opt.id && styles.tileLabelActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.settleBox}>
            <Icon name="chatbubbles-outline" size={18} color={colors.textSecondary} />
            <Text style={styles.settleText}>
              You'll agree the price with the provider and settle up directly — Rural Connections doesn't handle payments.
            </Text>
          </View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.footerBtns}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={handleBack}
              accessibilityRole="button"
              accessibilityLabel="Go back">
              <Text style={styles.backBtnText}><Icon name="chevron-back" size={14} color={colors.textSecondary} /> Back</Text>
            </TouchableOpacity>
            <Button
              title="Review"
              icon="arrow-forward"
              onPress={handleNext}

              style={{ flex: 1 }}
              accessibilityLabel="Review job"
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen:        { flex: 1, backgroundColor: colors.background },
  flex1:         { flex: 1 },
  scroll:        { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 24 },

  summaryBar: {
    backgroundColor: colors.primaryTint,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primaryTintLine,
    padding: 10,
    marginBottom: 12,
    gap: 4,
  },
  summaryRow:   { flexDirection: 'row', gap: 8, alignItems: 'center' },
  summaryLabel: { fontSize: 9, fontWeight: '700', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.8, minWidth: 52 },
  summaryValue: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.textPrimary },

  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.primary,
    padding: 16,
    marginBottom: 12,
  },
  cardQuestion: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 12 },

  priceOptions:        { flexDirection: 'row', gap: 10 },
  priceTile:           { flex: 1, padding: 16, backgroundColor: colors.surfaceMuted, borderRadius: 12, alignItems: 'center', borderWidth: 1.5, borderColor: colors.border },
  priceTileActive:     { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  priceIcon:           { fontSize: 26, marginBottom: 6 },
  priceTileLabel:      { fontSize: 14, fontWeight: '700', color: colors.textSecondary, textAlign: 'center', marginBottom: 4 },
  priceTileLabelActive: { color: colors.primary },
  priceTileDesc:       { fontSize: 12, color: colors.textMuted, textAlign: 'center' },

  tilesRow:        { flexDirection: 'row', gap: 8 },
  tile:            { flex: 1, backgroundColor: colors.surfaceMuted, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, padding: 10, alignItems: 'center', gap: 4 },
  tileActive:      { backgroundColor: colors.primaryTint, borderColor: colors.primary },
  tileLabel:       { fontSize: 11, fontWeight: '600', color: colors.textSecondary, textAlign: 'center', lineHeight: 14 },
  tileLabelActive: { color: colors.primary },

  amountRow:    { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  currencyTag:  { backgroundColor: colors.primaryLight, borderRadius: 10, padding: 14, borderWidth: 1, borderColor: colors.primaryTintLine },
  currencyText: { fontSize: 16, fontWeight: '700', color: colors.primary },
  amountInput:  {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.textPrimary,
  },

  settleBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.primaryTint,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.primaryTintLine,
    gap: 10,
    marginTop: 4,
  },
  settleText: { flex: 1, fontSize: 13, color: colors.primary, lineHeight: 19 },

  footer: {
    backgroundColor: colors.white,
    borderTopWidth: 0.5,
    borderTopColor: colors.border,
    paddingTop: 12,
    paddingHorizontal: 16,
  },
  footerBtns:      { flexDirection: 'row', gap: 10 },
  // Neutral so it doesn't compete with the primary green "Next".
  backBtn:         { borderWidth: 1.5, borderColor: colors.border, borderRadius: 12, paddingVertical: 15, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  backBtnText:     { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
})
