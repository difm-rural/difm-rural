import AsyncStorage from '@react-native-async-storage/async-storage'
import {saveGuestIntent} from '../lib/guestIntent'
import DevelopmentBadge from '../components/DevelopmentBadge'
import { resolvePublicJobLocations } from '../lib/jobDiscovery'
import React, { useEffect, useRef, useState } from 'react'
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { colors } from '../theme/tokens'
import Icon from '../components/Icon'
import useNearbyBrowsing from '../hooks/useNearbyBrowsing'
import NearbyControls from '../components/NearbyControls'
import { filterNearby } from '../lib/nearbyBrowsing'
import EmptyState from '../components/EmptyState'
import { SkeletonList } from '../components/SkeletonCard'
import JobCard from '../components/JobCard'
import ServiceListCard from '../components/ServiceListCard'
import Button from '../components/Button'
import { KindTag } from '../components/SideHeader'
import SignInPrompt from '../components/SignInPrompt'
import { JOB_PUBLIC_LIST_COLUMNS, LIST_LIMIT } from '../../shared/selectColumns'

// Browse cards (layout A), first 3 of each, then "See all →" (docs/UI_PATTERNS.md).
const PREVIEW_COUNT = 3

function BrowseSection({ title, items, onPressItem, onSeeAll }) {
  if (!items.length) return null
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{title}</Text><TouchableOpacity onPress={onSeeAll} accessibilityRole="button" accessibilityLabel={`See all ${title.toLowerCase()}`}><Text style={styles.seeAll}>See all →</Text></TouchableOpacity></View>
      <View style={styles.browseList}>
        {items.slice(0, PREVIEW_COUNT).map(item => (item._type === 'service' || item.itemType === 'service')
          ? <ServiceListCard key={`service-${item.id}`} item={item} onPress={() => onPressItem(item)} />
          : <JobCard key={`job-${item.id}`} job={item} distanceKm={item._distanceKm} style={styles.browseJobCard} onPress={() => onPressItem(item)} />)}
      </View>
    </View>
  )
}

export default function LandingScreen({ navigation }) {
  const insets = useSafeAreaInsets()
  const nearby = useNearbyBrowsing()
  const [jobs, setJobs] = useState([])
  const [services, setServices] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [signIn, setSignIn] = useState(null)
  const [search, setSearch] = useState('')
  const [loadErrors, setLoadErrors] = useState({ jobs: false, listings: false })
  const loadingRef = useRef(false)

  useEffect(() => { load() }, [])

  async function load() {
    if (loadingRef.current) return
    loadingRef.current = true
    try {
      const results = await Promise.allSettled([fetchJobs(), fetchServices()])
      setLoadErrors({ jobs: results[0].status === 'rejected', listings: results[1].status === 'rejected' })
    } finally {
      loadingRef.current = false
      setLoading(false)
      setRefreshing(false)
    }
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
    if (raw.length === 0) { setJobs([]); return }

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
  }

  async function fetchServices() {
    const { data: servicesData, error } = await supabase
      .from('services_public')
      .select('*')
      .eq('is_active', true)
      .is('closed_at', null)
      .order('created_at', { ascending: false })

    if (error) throw error
    const raw = servicesData || []
    if (raw.length === 0) { setServices([]); return }

    const providerIds = [...new Set(raw.map(s => s.provider_id).filter(Boolean))]
    const { data: profilesData } = providerIds.length > 0
      ? await supabase.from('profiles_public').select('id, full_name, business_name, avatar_url').in('id', providerIds)
      : { data: [] }
    const profileMap = {}
    profilesData?.forEach(p => { profileMap[p.id] = p })

    setServices(raw.map(s => ({ ...s, _type: 'service', profile: profileMap[s.provider_id] || null })))
  }

  function onRefresh() {
    if (loadingRef.current) return
    setRefreshing(true)
    load()
  }

  function requireSignIn() {
    setSignIn({ title: 'Sign in to post a job', message: 'Create a free account or sign in. Nothing is posted until you review and send it.', save: () => saveGuestIntent(AsyncStorage, 'post-job') })
  }


  const q = search.trim().toLowerCase()
  const searchedJobs = q
    ? jobs.filter(j => [j.title, j.description, j.category, j.location_area, j.location_name]
        .some(v => String(v || '').toLowerCase().includes(q)))
    : jobs
  const searchedServices = q
    ? services.filter(s => [s.title, s.description, s.category, s.location_name]
        .some(v => String(v || '').toLowerCase().includes(q)))
    : services

  const jobResult = filterNearby(searchedJobs, nearby)
  const listingResult = filterNearby(searchedServices, nearby)
  const filteredJobs = jobResult.items, filteredServices = listingResult.items
  // Guest Home always shows both sides; Jobs and Listings have their own screens now.
  const showJobs = true
  const isEmpty = (showJobs ? filteredJobs.length === 0 : true) && filteredServices.length === 0
  const hasError = loadErrors.listings || (showJobs && loadErrors.jobs)
  const failedContent = loadErrors.listings && showJobs && loadErrors.jobs ? 'jobs and offerings'
    : loadErrors.listings ? 'offerings' : 'jobs'

  return (
    <View style={styles.screen}>
      <View style={[styles.topBar, { paddingTop: insets.top }]}>
        <View style={styles.topBarInner}>
          {/* No tagline: the hero below already says "Get jobs done. Find work." */}
          <Text style={styles.wordmark}>Rural Connections <DevelopmentBadge/></Text>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        alwaysBounceVertical
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 80 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">Get jobs done. Find work.</Text>
        <Text style={styles.subtitle}>Connect with rural people nearby for practical help, services, equipment and more.</Text>
        <Text style={styles.hint}>Browse freely. Sign in or join when you want to take part.</Text>
        <Button title="Sign in or join" variant="secondary" size="sm" icon="person-circle-outline" style={styles.signIn}
          onPress={() => navigation.navigate('Login')} accessibilityLabel="Sign in or join" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search jobs, services and equipment..."
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          accessibilityLabel="Search jobs and offerings"
        />
      </View>

      <View style={styles.entryCards}>
        {/* Side colours: listings (offered) blue, jobs (wanted) amber, as on the cards and tabs. */}
        {[{kind:'listing',title:'Find help',description:'Find services and people to help.',action:'Browse local help',icon:'construct-outline',iconColor:colors.listingIcon,ink:colors.listingInk,onPress:()=>navigation.navigate('ServicesList')},{kind:'job',title:'Find work',description:'Find jobs posted near you.',action:'Browse jobs',icon:'briefcase-outline',iconColor:colors.jobIcon,ink:colors.jobInk,onPress:()=>navigation.navigate('GuestJobFeed')}].map(item=><TouchableOpacity key={item.title} style={styles.entryCard} onPress={item.onPress} accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.action}`}><View style={styles.entryTop}><Icon name={item.icon} size={24} color={item.iconColor}/><KindTag kind={item.kind}/></View><Text style={styles.entryTitle}>{item.title}</Text><Text style={styles.entryDescription}>{item.description}</Text><Text style={[styles.entryAction,{color:item.ink}]}>{item.action} →</Text></TouchableOpacity>)}
      </View>
      <NearbyControls nearby={nearby} unlocated={listingResult.unlocated + (showJobs ? jobResult.unlocated : 0)} />
      {loading ? (
        <SkeletonList count={3} style={{ paddingHorizontal: 16, paddingTop: 16 }} />
      ) : <>
      {hasError && <EmptyState
        icon="cloud-offline-outline"
        title={`Couldn't load ${failedContent}`}
        body="Check your connection and try again."
        actionLabel="Retry"
        onAction={onRefresh}
      />}
      {isEmpty && !hasError ? (
        <EmptyState
          icon="map-outline"
          title={search.trim() ? `No ${showJobs ? 'jobs or offerings' : 'offerings'} match your search` : jobResult.active ? `No ${showJobs ? 'jobs or offerings' : 'offerings'} within ${nearby.radius} km` : 'Nothing listed yet'}
          body={jobResult.active ? 'Try a wider distance or browse All New Zealand.' : search.trim() ? `Nothing matches “${search.trim()}”. Try another word or clear your search.`
            : 'Be the first in your area — check back soon, or post a job to get started.'}
          actionLabel={jobResult.active ? 'All New Zealand' : search.trim() ? 'Clear search' : 'Post a job'}
          onAction={jobResult.active ? () => nearby.setRadius(null) : search.trim() ? () => setSearch('') : requireSignIn}
        />
      ) : (
        <>
          {showJobs && (
            <BrowseSection
              title="Open jobs"
              onSeeAll={()=>navigation.navigate('GuestJobFeed')}
              items={filteredJobs}
              onPressItem={item => navigation.navigate('GuestJobDetail', { job: item })}
            />
          )}
          <BrowseSection
            title="Available offerings"
            onSeeAll={()=>navigation.navigate('ServicesList')}
            items={filteredServices}
            onPressItem={item => navigation.navigate('ServiceDetail', { service: item })}
          />
        </>
      )}
      </>}
      </ScrollView>

      <View style={[styles.tabBar, { paddingBottom: insets.bottom || 10 }]}>
        {/* Same tabs, icons and side colours as signed in (minus Activity). */}
        <TouchableOpacity
          style={styles.tab}
          accessibilityRole="button"
          accessibilityLabel="Home"
          accessibilityState={{ selected: true }}>
          <Icon name="home" size={22} color={colors.primary} />
          <Text style={[styles.tabLabel, styles.tabActive]}>Home</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.tab}
          onPress={() => navigation.navigate('GuestJobFeed')}
          accessibilityRole="button"
          accessibilityLabel="Jobs">
          <Icon name="hammer-outline" size={22} color={colors.jobIcon} />
          <Text style={styles.tabLabel}>Jobs</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.tab}
          onPress={() => navigation.navigate('ServicesList')}
          accessibilityRole="button"
          accessibilityLabel="Offerings">
          <Icon name="construct-outline" size={22} color={colors.listingIcon} />
          <Text style={styles.tabLabel}>Offerings</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.tab}
          onPress={() => navigation.navigate('Login')}
          accessibilityRole="button">
          <Icon name="person-circle-outline" size={22} color={colors.textMuted} />
          <Text style={styles.tabLabel}>Account</Text>
        </TouchableOpacity>
      </View>
      <SignInPrompt prompt={signIn} navigation={navigation} onClose={() => setSignIn(null)} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen:      { flex: 1, backgroundColor: colors.background },
  topBar:      { backgroundColor: colors.primary },
  topBarInner: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  wordmark:    { color: colors.white, fontSize: 16, fontWeight: '500', letterSpacing: 1 },
  header: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    backgroundColor: colors.background,
  },
  title: {
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  subtitle: { fontSize: 15, lineHeight: 22, color: colors.textSecondary, marginTop: 8, marginBottom: 8 },
  hint: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginBottom: 16 },
  searchInput: {
    backgroundColor: colors.white,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 15,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 48,
  },

  signIn:{alignSelf:'flex-start',marginBottom:14},
  entryCards:{flexDirection:'row',gap:14,paddingHorizontal:20,marginBottom:16},
  entryTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  entryCard:{flex:1,minWidth:0,padding:14,borderRadius:12,borderWidth:1,borderColor:colors.border,backgroundColor:colors.white},
  entryTitle:{fontSize:19,fontWeight:'700',color:colors.textPrimary,marginTop:8},
  entryDescription:{fontSize:14,lineHeight:20,color:colors.textSecondary,marginTop:6,flex:1},
  entryAction:{fontSize:14,fontWeight:'700',color:colors.primary,marginTop:12},
  sectionHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingRight:14,marginBottom:10},
  seeAll:{color:colors.primary,fontWeight:'600',paddingVertical:12},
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


  tabBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  tab:      { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 54 },
  tabIcon:  { fontSize: 20, color: colors.textMuted, lineHeight: 24 },
  tabLabel: { fontSize: 11, fontWeight: '600', color: colors.textMuted, marginTop: 2 },
  tabActive: { color: colors.primary },
})
