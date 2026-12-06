import React, { useEffect, useState } from 'react'
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { colors } from '../theme/tokens'
import Icon from '../components/Icon'
import Button from '../components/Button'
import { ConnectionAvatar } from '../components/ConnectionAvatar'
import { formatLastWorked, timesWorkedLabel } from '../lib/connections'
import { completedRelationshipJobs, relationshipColumn, relationshipSide } from '../../shared/relationshipHistory'
import { JOB_PUBLIC_COLUMNS } from '../../shared/selectColumns'

export default function ConnectionDetailScreen({ navigation, route }) {
  const insets = useSafeAreaInsets()
  const { connection } = route.params
  const side = relationshipSide(route.params.side)
  const isLocal = side==='locals'
  const provider = connection.person
  const providerId = connection.personId
  const name = provider?.full_name || 'Member'

  const [services, setServices] = useState([])
  const [loadingServices, setLoadingServices] = useState(isLocal)
  const [history,setHistory] = useState(null)
  const [historyError,setHistoryError] = useState(false)
  const [opening,setOpening] = useState(false)

  useEffect(() => {
    if(!isLocal)return
    let active = true
    ;(async () => {
      const { data } = await supabase
        .from('services_public')
        .select('*')
        .eq('provider_id', providerId)
        .eq('is_active', true)
        .is('closed_at', null)
        .order('created_at', { ascending: false })
      if (active) {
        setServices(data || [])
        setLoadingServices(false)
      }
    })()
    return () => { active = false }
  }, [providerId,isLocal])

  useEffect(()=>{
    let active=true
    async function load(){
      try{
        const {data:{user}}=await supabase.auth.getUser()
        if(!user||connection[relationshipColumn(side)]!==user.id)throw new Error('Unavailable')
        const rows=await completedRelationshipJobs(supabase,connection.requester_id,connection.provider_id)
        if(active){setHistory(rows);setHistoryError(false)}
      }catch{if(active)setHistoryError(true)}
    }
    setHistory(null)
    load()
    return ()=>{active=false}
  },[connection,side])

  async function openJob(item){
    if(opening)return
    setOpening(true)
    try{
      const {data,error}=await supabase.from('jobs_public').select(JOB_PUBLIC_COLUMNS).eq('id',item.id)
        .eq('requester_id',connection.requester_id).eq('status','completed').maybeSingle()
      if(error||!data)throw new Error('Unavailable')
      if(navigation.getState().routeNames.includes('JobDetail'))navigation.navigate('JobDetail',{job:data})
      else navigation.getParent()?.navigate('Activity',{screen:'JobDetail',params:{job:data}})
    }catch{Alert.alert('Job unavailable','This job is no longer available.')}
    finally{setOpening(false)}
  }

  function bookService(svc) {
    navigation.navigate('ServiceDetail', {
      service: { ...svc, profile: { id: providerId, full_name: provider?.full_name, avatar_url: provider?.avatar_url } },
    })
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Text style={styles.backBtnText}><Icon name="chevron-back" size={14} color={colors.primary} /> Back</Text>
        </TouchableOpacity>
        <View style={styles.headerRow}>
          <ConnectionAvatar name={name} avatarUrl={provider?.avatar_url} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name} accessibilityRole="header" numberOfLines={1}>{name}</Text>
            <Text style={styles.meta}>{timesWorkedLabel(connection.times_worked)}</Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}>

        {/* History summary */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Your history together</Text>
          <View style={styles.statsRow}>
            <Stat number={connection.jobs_count || 0} label={`job${connection.jobs_count === 1 ? '' : 's'}`} />
            <Stat number={connection.bookings_count || 0} label={`booking${connection.bookings_count === 1 ? '' : 's'}`} />
            <Stat number={connection.times_worked || 0} label="total" />
          </View>
          <View style={styles.factRow}>
            <Icon name="calendar-outline" size={15} color={colors.textMuted} />
            <Text style={styles.factText}>
              {connection.first_engaged_at ? `First worked together ${formatLastWorked(connection.first_engaged_at)}` : 'Recently connected'}
              {connection.last_engaged_at && connection.last_engaged_at !== connection.first_engaged_at
                ? ` · most recent ${formatLastWorked(connection.last_engaged_at)}`
                : ''}
            </Text>
          </View>
          {connection.categories?.length > 0 && (
            <View style={styles.chipsRow}>
              {connection.categories.map(cat => (
                <View key={cat} style={styles.chip}><Text style={styles.chipText}>{cat}</Text></View>
              ))}
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Completed jobs</Text>
          {historyError?<Text style={styles.muted}>Could not load shared job history.</Text>:history===null
            ?<Text style={styles.muted}>Loading shared jobs…</Text>:!history.length
            ?<Text style={styles.muted}>No completed job details available.</Text>:history.map(item=>(
              <TouchableOpacity key={item.id} style={styles.serviceRow} onPress={()=>openJob(item)}
                disabled={opening} accessibilityRole="button">
                <View style={{flex:1}}><Text style={styles.serviceTitle}>{item.title}</Text>
                  <Text style={styles.serviceCat}>{formatLastWorked(item.created_at)}</Text></View>
                <Icon name="chevron-forward" size={18} color={colors.textSecondary}/>
              </TouchableOpacity>
            ))}
        </View>

        {isLocal&&provider&&<>
        <Button
          title="Invite to a job"
          icon="briefcase-outline"
          onPress={() => navigation.getParent()?.navigate('Jobs', {
            screen: 'PostJob',
            params: { inviteProviderId: providerId, inviteProviderName: provider?.full_name },
          })}
          accessibilityLabel={`Invite ${name} to a job`}
        />
        <Text style={styles.offerHint}>
          Send {name.split(' ')[0]} a private job offer — only they'll see it, unless you choose to post it publicly.
        </Text>

        {/* Re-book */}
        <Text style={styles.sectionLabel}>Book them again</Text>
        {loadingServices ? (
          <View style={styles.card}><Text style={styles.muted}>Loading their listings…</Text></View>
        ) : services.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.muted}>
              {name.split(' ')[0]} isn't offering anything right now. You can still view their profile or post a job they can offer on.
            </Text>
          </View>
        ) : (
          services.map(svc => (
            <View key={svc.id} style={styles.serviceRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.serviceTitle} numberOfLines={1}>{svc.title}</Text>
                {!!svc.category && <Text style={styles.serviceCat}>{svc.category}</Text>}
              </View>
              <Button size="sm" title="Book again" icon="calendar-outline" onPress={() => bookService(svc)} accessibilityLabel={`Book ${svc.title} again`} />
            </View>
          ))
        )}

        <Button
          variant="secondary"
          title="View full profile"
          icon="person-outline"
          onPress={() => navigation.navigate('ProviderProfile', { providerId })}
          style={{ marginTop: 16 }}
          accessibilityLabel={`View ${name}'s full profile`}
        />
        </>}
      </ScrollView>
    </View>
  )
}

function Stat({ number, label }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statNumber}>{number}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },

  header: { paddingHorizontal: 16, paddingBottom: 14, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border },
  backBtn: { marginBottom: 8 },
  backBtnText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  meta: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },

  card: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 16, marginBottom: 16 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 12 },

  statsRow: { flexDirection: 'row', marginBottom: 12 },
  stat: { flex: 1, alignItems: 'center' },
  statNumber: { fontSize: 22, fontWeight: '700', color: colors.primary },
  statLabel: { fontSize: 12, color: colors.textMuted, marginTop: 2 },

  factRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  factText: { flex: 1, fontSize: 13, color: colors.textSecondary },

  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { backgroundColor: colors.primaryLight, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 12, color: colors.primary, fontWeight: '600' },

  offerHint: { fontSize: 12.5, color: colors.textSecondary, marginTop: 8, marginBottom: 20, lineHeight: 18 },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  muted: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },

  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 10,
  },
  serviceTitle: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  serviceCat: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
})
