import React, { useCallback, useState } from 'react'
import { Text, TouchableOpacity, View, StyleSheet } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { supabase } from '../lib/supabase'
import { onBadgeRefresh } from '../lib/badgeEvents'
import { unreadThreads } from '../../shared/unreadThreads'

export function useUnreadThreads() {
  const [threads, setThreads] = useState(null)
  useFocusEffect(useCallback(() => {
    let active = true, request = 0
    async function refresh() {
      const current = ++request
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) { if (active && current === request) setThreads([]); return }
        const rows = []
        for (let offset = 0; active && current === request; offset += 250) {
          const { data, error } = await supabase.from('notifications').select('body,metadata')
            .eq('user_id', session.user.id).eq('read', false).eq('type', 'new_message')
            .order('created_at', { ascending: false }).order('id').range(offset, offset + 249)
          if (error || !data) return
          rows.push(...data)
          if (data.length < 250) break
        }
        if (active && current === request) setThreads(unreadThreads(rows))
      } catch { /* Keep the previous count until the next refresh. */ }
    }
    refresh()
    const stop = onBadgeRefresh(refresh)
    return () => { active = false; stop() }
  }, []))
  return threads
}

export function UnreadMessages({ threads, navigation, jobId, bookingId, home, title }) {
  const items = (threads || []).filter(t => home || (t.kind === 'job' && t.id === jobId) || (t.kind === 'booking' && t.id === bookingId))
  if (!items.length) return null
  return <View style={styles.panel} accessibilityLiveRegion="polite">
    {items.slice(0, home ? 2 : items.length).map(t =>
      <TouchableOpacity key={[t.kind,t.id,t.person].join(':')} accessibilityRole="button" style={styles.row}
        onPress={() => navigation.navigate('Chat', {
          [t.kind === 'booking' ? 'bookingId' : t.kind === 'job' ? 'jobId' : 'serviceId']: t.id,
          otherUserId: t.person, otherUserName: t.label.match(/^New message from (.*?) about "/)?.[1] || 'Member',
          jobTitle: title || t.label.match(/ about "(.*)"$/)?.[1] || 'Messages',
        })}>
        <Text style={styles.heading}>{t.label}</Text>
        <Text style={styles.action}>{t.count} unread · Read and reply ›</Text>
      </TouchableOpacity>)}
    {home && items.length > 2 && <TouchableOpacity style={styles.row} accessibilityRole="button"
      onPress={() => navigation.getParent()?.navigate('Activity',{screen:'Messages',initial:false,params:{unread:true}})}>
      <Text style={styles.heading}>All unread conversations ({items.length}) ›</Text>
    </TouchableOpacity>}
  </View>
}

const styles = StyleSheet.create({
  panel: { marginVertical: 10, borderRadius: 12, backgroundColor: '#e6f4ed', borderWidth: 1, borderColor: '#8bb59d' },
  row: { paddingHorizontal: 15, paddingVertical: 13, minHeight: 48 },
  heading: { color: '#173e30', fontWeight: '700', fontSize: 16 },
  action: { marginTop: 5, color: '#215940', fontWeight: '600', fontSize: 15 },
})
