import { resolvePublicJobLocations } from '../lib/jobDiscovery'
import React, { useEffect, useRef, useState } from 'react'
import {
  Keyboard,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import useNearbyBrowsing from '../hooks/useNearbyBrowsing'
import NearbyControls from '../components/NearbyControls'
import { filterNearby } from '../lib/nearbyBrowsing'
import { supabase } from '../lib/supabase'
import { colors } from '../theme/tokens'
import Icon from '../components/Icon'
import SideHeader from '../components/SideHeader'
import SignInPrompt from '../components/SignInPrompt'
import Button from '../components/Button'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { saveGuestIntent } from '../lib/guestIntent'
import EmptyState from '../components/EmptyState'
import { SkeletonList } from '../components/SkeletonCard'
import JobCard from '../components/JobCard'
import { CATEGORY_FILTERS } from '../lib/categories'
import { JOB_PUBLIC_LIST_COLUMNS, LIST_LIMIT } from '../../shared/selectColumns'

const FILTERS = CATEGORY_FILTERS

// Browse cards (layout A), all of them: this is the full guest job feed
// (docs/UI_PATTERNS.md).
function BrowseSection({ title, items, onPressItem }) {
  if (!items.length) return null
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.browseList}>
        {items.map(item => (
          <JobCard key={item.id} job={item} distanceKm={item._distanceKm} style={styles.browseJobCard} onPress={() => onPressItem(item)} />
        ))}
      </View>
    </View>
  )
}

export default function GuestJobFeedScreen({ navigation }) {
  const insets = useSafeAreaInsets()
  const nearby = useNearbyBrowsing()
  const [jobs, setJobs] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [filter, setFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [signIn, setSignIn] = useState(null)
  const loadingRef = useRef(false)

  useEffect(() => { init() }, [])

  async function init() {
    if (loadingRef.current) return
    loadingRef.current = true
    try { await fetchJobs(); setLoadError(false) }
    catch { setLoadError(true) }
    finally { loadingRef.current = false; setLoading(false); setRefreshing(false) }
  }

  async function fetchJobs() {
    const { data: jobsData, error } = await supabase
      .from('jobs_public')
      .select(JOB_PUBLIC_LIST_COLUMNS)
      .eq('status', 'open')
      .eq('visibility', 'public')
      .order('created_at', { ascending: false }).limit(LIST_LIMIT)

    if (error) throw error
    const raw = await resolvePublicJobLocations(jobsData || [])
    if (raw.length === 0) { setJobs([]); setLoading(false); setRefreshing(false); return }

    const requesterIds = [...new Set(raw.map(j => j.requester_id).filter(Boolean))]
    // Offers are private — no bid counts on the public board.
    const { data: profilesData } = requesterIds.length > 0
      ? await supabase.from('profiles_public').select('id, full_name, avatar_url').in('id', requesterIds)
      : { data: [] }

    setJobs(raw.map(j => ({
      ...j,
      _type: 'job',
      profiles: profilesData?.find(p => p.id === j.requester_id) || null,
    })))
    setLoading(false)
    setRefreshing(false)
  }

  function onRefresh() {
    setRefreshing(true)
    init()
  }

  const filtered = (() => {
    let items = [...jobs]
    if (filter !== 'All') items = items.filter(i => i.category === filter)
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      items = items.filter(i =>
        [i.title, i.description, i.category, i.location_area, i.location_name].some(v => String(v || '').toLowerCase().includes(q))
      )
    }
    return items
  })()

  const result = filterNearby(filtered, nearby)
  const bothEmpty = result.items.length === 0

  return (
    <View style={styles.screen}>

      {/* Only the JOBS · WANTED strip stays fixed; title, search and chips scroll
          (docs/UI_PATTERNS.md), like the signed-in Jobs tab. */}
      <SideHeader kind="job" label="JOBS · WANTED" topInset={insets.top} />

      <ScrollView alwaysBounceVertical keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Text style={styles.backBtnText}><Icon name="chevron-back" size={14} color={colors.primary} /> Back</Text>
          </TouchableOpacity>
          <Text style={styles.title} accessibilityRole="header">Jobs</Text>
          <Text style={styles.subtitle}>The community job board</Text>
          <View style={styles.searchWrap}>
            <Icon name="search-outline" size={18} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search fencing, water, tractor..."
              placeholderTextColor={colors.textMuted}
              value={search}
              onChangeText={setSearch}
              onSubmitEditing={Keyboard.dismiss}
              returnKeyType="done"
              blurOnSubmit
              accessibilityLabel="Search jobs"
            />
          </View>
          {/* Posting needs an account: the shared sign-in prompt, back here after. */}
          <Button title="Post a job" icon="add" style={styles.postBtn} accessibilityLabel="Post a job"
            onPress={() => setSignIn({ title: 'Sign in to post a job', message: 'Create a free account or sign in. Nothing is posted until you review and send it.', save: () => saveGuestIntent(AsyncStorage, 'post-job') })} />
        </View>

        {/* Filter chips (horizontal scrolling is fine for chips) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={styles.filterBar}
          contentContainerStyle={styles.filterContent}>
          {FILTERS.map(f => (
            <TouchableOpacity
              key={f.id}
              style={[styles.chip, filter === f.id && styles.chipActive]}
              onPress={() => setFilter(f.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === f.id }}>
              <Text style={[styles.chipText, filter === f.id && styles.chipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <NearbyControls nearby={nearby} unlocated={result.unlocated} />
        {loading ? <SkeletonList count={3} style={{ paddingHorizontal: 16, paddingTop: 16 }} />
          : loadError ? <EmptyState icon="cloud-offline-outline" title="Couldn't load jobs" body="Check your connection and try again." actionLabel="Retry" onAction={onRefresh} />
          : bothEmpty ? <EmptyState icon="search-outline" title={result.active ? `No matching jobs within ${nearby.radius} km` : filter !== 'All' || search.trim() ? 'No jobs match' : 'No open jobs yet'}
            body={result.active ? 'Try a wider distance or browse All New Zealand.' : 'Try another search, or pull down to refresh.'}
            actionLabel={result.active ? 'All New Zealand' : 'Clear search'} onAction={result.active ? () => nearby.setRadius(null) : () => { setSearch(''); setFilter('All') }} />
          : <BrowseSection title={result.active ? 'Near you' : 'Open jobs'} items={result.items}
              onPressItem={item => navigation.navigate('GuestJobDetail', { job: item })} />}
      </ScrollView>
      <SignInPrompt prompt={signIn} navigation={navigation} onClose={() => setSignIn(null)} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },

  // Same look as the signed-in Jobs tab header (light, not the old green banner).
  header: { backgroundColor: colors.background, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 4 },
  backBtn: { marginBottom: 6, alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  backBtnText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  title: { color: colors.textPrimary, fontSize: 28, fontWeight: '700' },
  subtitle: { color: colors.textSecondary, fontSize: 14, marginTop: 2, marginBottom: 9 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 15, color: colors.textPrimary, minHeight: 44 },
  postBtn: { marginTop: 12 },

  filterBar: { flexGrow: 0, backgroundColor: colors.background },
  filterContent: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipActive:     { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText:       { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  chipTextActive: { color: colors.white },

  section: { marginTop: 20 },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  browseList: { paddingHorizontal: 16, gap: 10 },
  browseJobCard: { marginBottom: 0 },

  noMore:     { paddingVertical: 20, alignItems: 'center' },
  noMoreText: { fontSize: 13, color: colors.textMuted },
})
