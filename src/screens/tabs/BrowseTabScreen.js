import {saveGuestIntent} from '../../lib/guestIntent'
import AsyncStorage from '@react-native-async-storage/async-storage'
import React, { useCallback, useRef, useState } from 'react'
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
import { useFocusEffect, useScrollToTop } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../../lib/supabase'
import { colors } from '../../theme/tokens'
import { useModeTheme } from '../../theme/modeTheme'
import ModeStrip from '../../components/ModeStrip'
import { useMode } from '../../context/ModeContext'
import Icon from '../../components/Icon'
import ServiceListCard from '../../components/ServiceListCard'
import EmptyState from '../../components/EmptyState'
import SideHeader from '../../components/SideHeader'
import { SkeletonList } from '../../components/SkeletonCard'
import useNearbyBrowsing from '../../hooks/useNearbyBrowsing'
import NearbyControls from '../../components/NearbyControls'
import { filterNearby } from '../../lib/nearbyBrowsing'
import {HELP_FILTERS,matchesHelpFilter,matchesListingSearch} from '../../../shared/findLocalHelp'
import { availabilityDisplay } from '../../lib/providerAvailability'
import {LEAD_TIME_SORT,matchesAvailabilityFilter,sortByLeadTime} from '../../../shared/availabilityDiscovery'
import ListingFiltersSheet from '../../components/ListingFiltersSheet'
import SignInPrompt from '../../components/SignInPrompt'

// Category pill: soft mode colours when selected (tint/ink), ink text otherwise.
function FilterChip({ label, selected, onPress, accessibilityLabel, theme }) {
  return <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{selected:!!selected}} style={[styles.chip,selected&&styles.chipSelected,selected&&{backgroundColor:theme.tint}]}><Text style={[styles.chipText,{color:theme.ink},selected&&styles.chipTextSelected]}>{label}</Text></TouchableOpacity>
}

function ServiceSection({ title, count, items, onPressItem }) {
  if (!items.length) return null
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
        {!!count && <Text style={styles.sectionCount} accessibilityLiveRegion="polite">{count}</Text>}
      </View>
      <View style={styles.vList}>
        {items.map(item => (
          <ServiceListCard
            key={`service-${item.id}`}
            item={item}
            onPress={() => onPressItem(item)}
          />
        ))}
      </View>
    </View>
  )
}

export default function BrowseTabScreen({ navigation, route }) {
  function requirePostSignIn() {
    setSignIn({ title: 'Sign in to post a job', message: 'Create a free account or sign in. Nothing is posted until you review and send it.', save: () => saveGuestIntent(AsyncStorage, 'post-job') })
  }
  const insets = useSafeAreaInsets()
  // Mode palette (MODE layer): page colour, plus this tab's main buttons, selected
  // pills and chips (primary/onPrimary filled, tint/ink soft). Cards keep type colours.
  const theme = useModeTheme()
  const modePage = { backgroundColor: theme.page }
  const [currentUserId, setCurrentUserId] = useState(null)
  const [services,    setServices]    = useState([])
  const nearby = useNearbyBrowsing()
  const [loading,     setLoading]     = useState(true)
  const [refreshing,  setRefreshing]  = useState(false)
  const [search,      setSearch]      = useState('')
  const [kind,setKind]=useState('')
  const [loadError, setLoadError] = useState(false)
  // Release 2.1: appended after existing state so declaration order is unchanged.
  const [availabilityFilter, setAvailabilityFilter] = useState('')
  const [sort, setSort] = useState('default')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [signIn, setSignIn] = useState(null) // the shared sign-in prompt (guests)
  // Work mode: your own listings and the booking requests on them (counts only).
  const [myListingCount, setMyListingCount] = useState(null)
  const [requestCount, setRequestCount] = useState(null)
  // Home mode decides what this tab shows (approved mode table): Property =
  // browse listings to get help; Work = manage your listings and their requests.
  // Sections are hidden, not removed; the mode strip and How it works always show.
  const { mode } = useMode()
  const propertyMode = mode === 'property'
  const loadingRef = useRef(false)
  // Tapping the active Services tab scrolls back up to the search.
  const scrollRef = useRef(null)
  useScrollToTop(scrollRef)

  useFocusEffect(useCallback(() => { load() }, []))
  const category=route?.params?.category
  useFocusEffect(useCallback(()=>{
    if(category){
      setSearch(category)
      navigation.setParams({category:undefined})
    }
  },[category,navigation]))

  async function load() {
    if (loadingRef.current) return
    loadingRef.current = true
    try {
    const { data: { user } } = await supabase.auth.getUser()
    setCurrentUserId(user?.id || null)
    if (user?.id) fetchMyListingCounts(user.id)

    await fetchServices()
    setLoadError(false)
    } catch {
      setLoadError(true)
    } finally {
      loadingRef.current = false
      setLoading(false)
      setRefreshing(false)
    }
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
    const [{ data: profilesData }, { data: reviewsData }] = providerIds.length > 0
      ? await Promise.all([
        supabase.from('profiles_public').select('id, full_name, business_name, avatar_url, availability_status, availability_until, availability_updated_at').in('id', providerIds),
        supabase.from('reviews').select('reviewee_id, rating').in('reviewee_id', providerIds),
      ])
      : [{ data: [] }, { data: [] }]

    const profileMap = {}
    const ratingMap  = {}
    profilesData?.forEach(p => { profileMap[p.id] = p })
    reviewsData?.forEach(r => {
      if (!ratingMap[r.reviewee_id]) ratingMap[r.reviewee_id] = { total: 0, count: 0 }
      ratingMap[r.reviewee_id].total += r.rating || 0
      ratingMap[r.reviewee_id].count += 1
    })

    setServices(raw.map(s => {
      const summary = ratingMap[s.provider_id] || { total: 0, count: 0 }
      const provider = profileMap[s.provider_id] || null
      const availability = availabilityDisplay(
        provider?.availability_status,
        provider?.availability_until,
        provider?.availability_updated_at,
      )
      return {
        ...s,
        _type: 'service',
        profile: provider,
        _availabilityRank: availability.tone === 'positive' ? 0 : availability.tone === 'limited' ? 1 : availability.stale ? 3 : 2,
        ratingAverage: summary.count > 0 ? summary.total / summary.count : 0,
        ratingCount:   summary.count,
      }
    }))
  }

  // Counts for the Work-mode rows; a failed read leaves them unknown (null) so
  // the rows show no number and the empty state stays hidden.
  async function fetchMyListingCounts(uid) {
    const [listings, requests] = await Promise.all([
      supabase.from('services').select('id', { count: 'exact', head: true }).eq('provider_id', uid).is('closed_at', null),
      // Only new requests that need your response; the row opens all received requests and bookings.
      supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('provider_id', uid).eq('status', 'pending'),
    ]).catch(() => [{ error: true }, { error: true }])
    setMyListingCount(listings?.error ? null : listings?.count ?? 0)
    setRequestCount(requests?.error ? null : requests?.count ?? 0)
  }

  function onRefresh() {
    if (loadingRef.current) return
    setRefreshing(true)
    load()
  }

  function handlePress(item) {
    // Tapping any card — including your own listings — opens the requester-facing
    // preview. Editing happens via the secondary "My listings" action.
    navigation.navigate('ServiceDetail', { service: item })
  }

  const result = filterNearby(services.filter(item => matchesHelpFilter(item,kind) && matchesListingSearch(item, search) && matchesAvailabilityFilter(item, availabilityFilter)), nearby)
  // filterNearby keeps the default order (nearest, then newest); the lead-time sort is stable on top of it.
  const filtered = sort === LEAD_TIME_SORT ? sortByLeadTime(result.items) : result.items
  // Filters-button badge: one per non-default option inside the sheet.
  const filterCount = (availabilityFilter ? 1 : 0) + (sort === LEAD_TIME_SORT ? 1 : 0)
  const optionsActive = !!kind || filterCount > 0
  function applyFilters(next) { setAvailabilityFilter(next.availability); setSort(next.sort); setFiltersOpen(false) }
  function resetFilters() { setAvailabilityFilter(''); setSort('default') }
  const isEmpty = filtered.length === 0

  return (
    <View style={[styles.screen, modePage]}>

      <ModeStrip topInset={insets.top} />
      <SideHeader
        kind="listing"
        label="OFFERINGS"
        neutral
        right={
          <TouchableOpacity
            style={styles.helpBtn}
            onPress={() => navigation.navigate('HowItWorks')}
            accessibilityRole="button"
            accessibilityLabel="How it works">
            <Text style={styles.helpText}>How it works</Text>
          </TouchableOpacity>
        }
      />
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        alwaysBounceVertical
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 80 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}>
      {/* Title, search, chips and Manage scroll with the list; only the
          LISTINGS label above stays fixed. */}
      {propertyMode && <>
      <View style={[styles.header, modePage, { paddingTop: 0 }]}>
        <Text style={styles.title}>Find local help</Text>
        <Text style={styles.subtitle}>Services, grazing, equipment and rural goods</Text>
        <View style={styles.searchRow}>
        <TextInput
          style={styles.searchInput}
          placeholder="What are you looking for?"
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={Keyboard.dismiss}
          returnKeyType="done"
          blurOnSubmit
          accessibilityLabel="Search offerings"
        />
        <TouchableOpacity
          style={[styles.filtersBtn, filterCount > 0 && [styles.filtersBtnActive, { borderColor: theme.tintBorder, backgroundColor: theme.tint }]]}
          onPress={() => setFiltersOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={filterCount > 0 ? `Filters, ${filterCount} active` : 'Filters'}>
          <Icon name="options-outline" size={20} color={theme.ink}/>
          <Text style={[styles.filtersText, { color: theme.ink }]}>Filters</Text>
          {filterCount > 0 && <View style={[styles.filtersBadge, { backgroundColor: theme.primary }]}><Text style={[styles.filtersBadgeText, { color: theme.onPrimary }]}>{filterCount}</Text></View>}
        </TouchableOpacity>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:20,gap:8,paddingBottom:8}} style={{flexGrow:0}}>
        {HELP_FILTERS.map(([value,label])=><FilterChip key={value} label={label} selected={kind===value} onPress={()=>setKind(value)} theme={theme}/>)}
      </ScrollView>
      </>}
      {/* Work: Manage my listings first, then the booking requests on them. */}
      {currentUserId && !propertyMode && (
        <TouchableOpacity
          style={styles.manageListings}
          onPress={() => navigation.navigate('MyServices')}
          accessibilityRole="button"
          accessibilityLabel="Manage my offerings">
          <Icon name="list-outline" size={20} color={theme.ink}/>
          <Text style={[styles.manageListingsText, { color: theme.ink }]}>Manage my offerings</Text>
          <Icon name="chevron-forward" size={16} color={colors.textMuted}/>

        </TouchableOpacity>
      )}
      {currentUserId && !propertyMode && (
        <TouchableOpacity
          style={styles.manageListings}
          onPress={() => navigation.getParent()?.navigate('Activity', { screen: 'ActivityMain', params: { homeFocus: 'requests' } })}
          accessibilityRole="button"
          accessibilityLabel={requestCount > 0 ? `Booking requests, ${requestCount} need your response` : 'Booking requests'}>
          <Icon name="calendar-outline" size={20} color={theme.ink}/>
          <Text style={[styles.manageListingsText, { color: theme.ink }]}>Booking requests{requestCount > 0 ? ` (${requestCount})` : ''}</Text>
          <Icon name="chevron-forward" size={16} color={colors.textMuted}/>
        </TouchableOpacity>
      )}
      {currentUserId && !propertyMode && myListingCount === 0 && (
        <EmptyState theme={theme}
          icon="pricetags-outline"
          title="You haven't added any offerings yet"
          body="Offer a service, grazing, equipment or rural goods to locals."
          actionLabel="Add an offering"
          actionIcon="add"
          onAction={() => navigation.navigate('CreateService', { newListing: Date.now() })}
        />
      )}
      {propertyMode && <>
      <NearbyControls nearby={nearby} unlocated={result.unlocated} />
      {loading ? (
        <SkeletonList count={3} style={{ paddingHorizontal: 16, paddingTop: 16 }} />
      ) : loadError ? (
        <EmptyState theme={theme} icon="cloud-offline-outline"
          title="Couldn't load offerings"
          body="Check your connection and try again."
          actionLabel="Retry" onAction={onRefresh} />
      ) : isEmpty && result.active ? (
        <EmptyState theme={theme} icon="location-outline" title={search.trim() ? `No nearby offerings match “${search.trim()}”` : `No offerings within ${nearby.radius} km`}
          body="Try a wider distance or browse All New Zealand." actionLabel="All New Zealand" onAction={() => nearby.setRadius(null)} />
      ) : isEmpty && search.trim() ? (
        <EmptyState theme={theme} icon="search-outline"
          title={`No offerings match “${search.trim()}”`}
          body="Try another word or clear your search."
          actionLabel="Clear search" onAction={() => setSearch('')} />
      ) : isEmpty ? (
          <EmptyState theme={theme}
            icon="pricetags-outline"
            title={kind||availabilityFilter?'No offerings match this filter':'Nothing offered nearby yet'}
            body={availabilityFilter?'Try another availability option or reset filters.':'Check back soon, or post a job to get offers from locals.'}
            actionLabel={availabilityFilter?'Reset filters':'Post a job'}
            actionIcon={availabilityFilter?undefined:'arrow-forward'}
            onAction={availabilityFilter ? resetFilters : () => {
              if (!currentUserId) requirePostSignIn()
              else navigation.getParent()?.navigate('Jobs', { screen: 'PostJob', params: { origin: 'Browse' } })
            }}
          />
      ) : (
        <>
          <ServiceSection title={result.active ? 'Near you' : 'All offerings'} count={optionsActive ? `${filtered.length} offering${filtered.length===1?'':'s'}` : ''} items={filtered} onPressItem={handlePress} />
        </>
      )}
      {!loading&&!loadError&&isEmpty&&(search.trim()||result.active||kind||availabilityFilter)&&<TouchableOpacity onPress={()=>{if(!currentUserId)requirePostSignIn();else navigation.getParent()?.navigate('Jobs',{screen:'PostJob',params:{origin:'Browse'}})}} accessibilityRole="button" style={{padding:20}}><Text style={{color:theme.primary,fontWeight:'700'}}>Can’t find suitable help? Post a job →</Text></TouchableOpacity>}
      </>}
      </ScrollView>
      <ListingFiltersSheet
        visible={filtersOpen}
        availability={availabilityFilter}
        sort={sort}
        defaultSortLabel={result.active ? 'Nearest first' : 'Newest first'}
        onApply={applyFilters}
        onClose={() => setFiltersOpen(false)}
      />
      <SignInPrompt prompt={signIn} navigation={navigation} onClose={() => setSignIn(null)} />
    </View>
  )
}

const styles = StyleSheet.create({
  chip: {padding:10,borderRadius:18,backgroundColor:colors.white},
  chipSelected: {backgroundColor:colors.primaryLight},
  chipText: {color:colors.primary,fontWeight:'400'},
  chipTextSelected: {fontWeight:'700'},
  searchRow: {flexDirection:'row',alignItems:'center',gap:8},
  filtersBtn: {minHeight:46,paddingHorizontal:12,borderRadius:24,borderWidth:1,borderColor:colors.border,backgroundColor:colors.white,flexDirection:'row',alignItems:'center',gap:6},
  filtersBtnActive: {borderColor:colors.primary,backgroundColor:colors.primaryLight},
  filtersText: {fontSize:14,fontWeight:'600',color:colors.primary},
  filtersBadge: {minWidth:18,height:18,borderRadius:9,paddingHorizontal:5,backgroundColor:colors.primary,alignItems:'center',justifyContent:'center'},
  filtersBadgeText: {fontSize:11,fontWeight:'700',color:colors.white},
  sectionCount: {fontSize:13,color:colors.textSecondary},
  manageListings: {marginHorizontal:20,paddingVertical:10,minHeight:44,flexDirection:'row',alignItems:'center',gap:10},
  manageListingsText: {flex:1,minWidth:0,fontSize:14,fontWeight:'600',color:colors.primary},
  screen: { flex: 1, backgroundColor: colors.background },

  header: {
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    paddingBottom: 18,
  },
  brandRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12 },
  helpBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  helpText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  brandLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  sideStrip: { height: 5, width: '100%' },
  brandSide: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  listingBrandLabel: { color: colors.listingInk, marginBottom: 0 },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 2,
    lineHeight: 32,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.white,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.textPrimary,
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
  },

  manageBanner: {
    backgroundColor: colors.primary,
    marginHorizontal: 14,
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: 12,
  },
  manageBannerTitle: { fontSize: 14, color: colors.white, fontWeight: '600', marginBottom: 3 },
  manageBannerText: { fontSize: 12, color: colors.white, opacity: 0.85, lineHeight: 16 },


  section: { marginTop: 20 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  vList: { paddingHorizontal: 16, gap: 10 },

  noMore:     { paddingVertical: 20, alignItems: 'center' },
  noMoreText: { fontSize: 13, color: colors.textMuted },
})
