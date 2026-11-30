import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Icon from './Icon'
import { colors } from '../theme/tokens'
import { formatArrivalWindow } from '../lib/workSchedule'

function Row({ icon, title, detail, onPress, last }) {
  return (
    <TouchableOpacity
      style={[styles.row, !last && styles.rowBorder]}
      onPress={onPress}
      activeOpacity={0.72}
      accessibilityRole="button"
      accessibilityLabel={title}>
      <View style={styles.iconBox}><Icon name={icon} size={20} color={colors.primary} /></View>
      <View style={styles.copy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDetail}>{detail}</Text>
      </View>
      <Icon name="chevron-forward" size={18} color={colors.textMuted} />
    </TouchableOpacity>
  )
}

export default function WorkScheduleCard({
  schedule,
  canSetWindow,
  onSetWindow,
  onAddCalendar,
  onRunningLate,
  deliveryLabel = '',
}) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {/* The text takes the remaining width and wraps, so a long date never
            pushes the calendar icon off the card's edge. */}
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>WORK SCHEDULE</Text>
          <Text style={styles.title}>
            {schedule ? formatArrivalWindow(schedule) : deliveryLabel ? `Delivery ${deliveryLabel}` : 'Arrival time not confirmed'}
          </Text>
        </View>
        <Icon name="calendar-outline" size={23} color={colors.primary} />
      </View>
      {!schedule ? (
        canSetWindow ? (
          <Row
            icon="time-outline"
            title={deliveryLabel ? 'Set an exact arrival time (optional)' : 'Confirm arrival window'}
            detail={deliveryLabel ? 'The delivery day is agreed. Add a time if you want calendar reminders.' : 'Set the shared time before adding calendar reminders.'}
            onPress={onSetWindow}
            last
          />
        ) : (
          <View style={styles.waiting}>
            <Text style={styles.waitingText}>{deliveryLabel ? 'The delivery day is agreed. The provider may add an exact arrival time.' : 'Waiting for the provider to confirm an arrival window.'}</Text>
          </View>
        )
      ) : (
        <>
          <Row
            icon="calendar-number-outline"
            title="Add to phone calendar"
            detail="Includes an evening-before and two-hour reminder."
            onPress={onAddCalendar}
            last={!canSetWindow}
          />
          {/* Arrival changes are the provider's (canSetWindow is true only for them).
              Delays are sent in chat; there is no separate "running late" action. */}
          {canSetWindow ? (
            <>
              <Row
                icon="time-outline"
                title="Update arrival window"
                detail="The requester will be notified of the change."
                onPress={onSetWindow}
                last
              />
            </>
          ) : null}
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
    overflow: 'hidden',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, padding: 16 },
  headerText: { flex: 1, minWidth: 0 },
  eyebrow: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 0.9, marginBottom: 5 },
  title: { color: colors.textPrimary, fontSize: 17, fontWeight: '700' },
  row: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: '#f0f1ef' },
  iconBox: { width: 38, height: 38, borderRadius: 9, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1 },
  rowTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '700', marginBottom: 2 },
  rowDetail: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  waiting: { borderTopWidth: 1, borderTopColor: '#f0f1ef', padding: 16 },
  waitingText: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
})
