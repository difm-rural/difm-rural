import {formatMoney as nzMoney} from '../../../shared/formatting.js'
import { postedAgo, resolvePublicJobLocations } from '../../lib/jobDiscovery'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  FlatList,
  Keyboard,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../../lib/supabase'
import { colors } from '../../theme/tokens'
import { useUser } from '../../context/UserContext'
import { canProvide } from '../../lib/roles'
import { fetchActiveNextMoves } from '../../lib/nextMove'
import { jobsOnTheGo } from '../../../shared/homeCompact'
import { coarseSuburb, reverseGeocode } from '../../lib/location'
import { fetchWatchlistIds, addToWatchlist, removeFromWatchlist } from '../../lib/watchlist'
import { saveJobSearch, SAVED_INTEREST_FREQUENCIES } from '../../lib/savedInterests'
import JobCard from '../../components/JobCard'
import MyWorkRow from '../../components/MyWorkRow'
import SkeletonCard from '../../components/SkeletonCard'
import SideHeader from '../../components/SideHeader'
import EmptyState from '../../components/EmptyState'
import Button from '../../components/Button'
import Icon from '../../components/Icon'
import NearbyControls from '../../components/NearbyControls'
import useNearbyBrowsing from '../../hooks/useNearbyBrowsing'
import { filterNearby } from '../../lib/nearbyBrowsing'


const SORT_OPTIONS = [
  { value: 'nearest', label: 'Nearest first' },
  { value: 'newest',  label: 'Newest first' },
]
function jobMatchesSearch(job, query) {
  if (!query.trim()) return true
  const q = query.trim().toLowerCase()
  return [job.title, job.description, job.category, job.location_area, job.location_name].some(
    v => String(v || '').toLowerCase().includes(q)
  )
}

// Rows shown per "Your open jobs" / "Your offers" section; the rest are in Activity.
const MY_WORK_ROWS = 3

function firstName(fullName) {
  return String(fullName || '').trim().split(/\s+/)[0] || 'the poster'
}

function filledAgo(iso) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

// A compact pill that opens a small option sheet — used for sort + distance.
function OptionPill({ label, icon, options, value, onChange }) {
  const [open, setOpen] = useState(false)
  const current = options.find(o => o.value === value)
  return (
    <>
      <TouchableOpacity
        style={styles.pill}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label || ''}`}>
        {!!icon && <Icon name={icon} size={13} color={colors.primary} />}
        <Text style={styles.pillText} numberOfLines={1}>{current?.label || label}</Text>
        <Icon name="chevron-down" size={14} color={colors.textMuted} />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={styles.pickerBackdrop} activeOpacity={1} onPress={() => setOpen(false)}>
          <View style={styles.pickerSheet}>
            <Text style={styles.pickerTitle}>{label}</Text>
            {options.map(o => (
              <TouchableOpacity
                key={String(o.value)}
                style={styles.pickerRow}
                onPress={() => { onChange(o.value); setOpen(false) }}
                accessibilityRole="button"
                accessibilityState={{ selected: o.value === value }}>
                <Text style={[styles.pickerRowText, o.value === value && styles.pickerRowTextActive]}>{o.label}</Text>
                {o.value === value && <Icon name="checkmark" size={18} color={colors.primary} />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  )
}

export default function JobsTabScreen({ navigation }) {
  const insets = useSafeAreaInsets()
  const { profile } = useUser()
  const isRequester = true
  const isProvider  = canProvide(profile)

  const [userId, setUserId]           = useState(null)
  const [boardJobs, setBoardJobs]     = useState([])
  const [myOpenJobs, setMyOpenJobs]   = useState([])
  const [myBidJobs, setMyBidJobs]     = useState([])
  const [inFlight, setInFlight]       = useState([])
  const [watchedIds, setWatchedIds]   = useState(new Set())
  const nearby = useNearbyBrowsing()
  const coords = nearby.point, radius = nearby.radius ?? 'any'
  const [boardError, setBoardError] = useState(false)
  const [loading, setLoading]         = useState(true)
  const [refreshing, setRefreshing]   = useState(false)
  const [search, setSearch]           = useState('')
  const [sort, setSort]               = useState('nearest')
  const [saveOpen, setSaveOpen]       = useState(false)
  const [saveName, setSaveName]       = useState('')
  const [saveLocation, setSaveLocation] = useState('')
  const [saveFrequency, setSaveFrequency] = useState('instant')
  const [savePush, setSavePush]       = useState(true)
  const [saveEmail, setSaveEmail]     = useState(false)
  const [saving, setSaving]           = useState(false)
  const userIdRef = useRef(null)
  const loadingRef = useRef(false)
  const [filled, setFilled] = useState([])
  const [filledCount, setFilledCount] = useState(0)

  useFocusEffect(useCallback(() => { load() }, []))

  // Privacy-safe recent activity (coarse category + area only), near the device coords.
  useEffect(() => {
    let alive = true
    const geo = coords ? { p_lat: coords.latitude, p_lng: coords.longitude, p_radius_km: 50 } : {}
    Promise.all([
      supabase.rpc('recently_filled_jobs', { ...geo, p_limit: 12 }),
      supabase.rpc('filled_jobs_count', geo),
    ]).then(([rf, fc]) => {
      if (!alive) return
      if (!rf.error && Array.isArray(rf.data)) setFilled(rf.data)
      if (!fc.error && typeof fc.data === 'number') setFilledCount(fc.data)
    }).catch(() => {})
    return () => { alive = false }
  }, [coords?.latitude, coords?.longitude])

  async function load() {
    if (loadingRef.current) return
    loadingRef.current = true
    try {
    const { data: { user } } = await supabase.auth.getUser()
    userIdRef.current = user?.id || null
    setUserId(user?.id || null)

    const results = await Promise.allSettled([
      fetchBoard(user?.id),
      user?.id && isRequester ? fetchMyOpenJobs(user.id) : Promise.resolve(),
      // Anyone (not just providers) can place an offer, so anyone may have offers
      // to track — fetch regardless of the provider flag.
      user?.id ? fetchMyBids(user.id) : Promise.resolve(),
      user?.id ? fetchWatchlistIds(user.id).then(setWatchedIds) : Promise.resolve(),
      // Agreed jobs on either side (same source as Home's On the go).
      user?.id ? fetchActiveNextMoves(user.id, true).then(setInFlight) : Promise.resolve(),
    ])
    setBoardError(results[0].status === 'rejected')
    } catch { setBoardError(true) }
    finally { loadingRef.current = false; setLoading(false); setRefreshing(false) }
  }

  async function fetchBoard(uid) {
    const { data: jobsData, error } = await supabase
      .from('jobs_public')
      .select('*')
      .eq('status', 'open')
      .eq('visibility', 'public')
      .order('created_at', { ascending: false })

    if (error) throw error
    const raw = await resolvePublicJobLocations((jobsData || []).filter(j => j.requester_id !== uid))
    if (raw.length === 0) { setBoardJobs([]); return }

    const requesterIds = [...new Set(raw.map(j => j.requester_id))]
    // Offers are private — the board never shows counts.
    const { data: profilesData } = await supabase
      .from('profiles_public').select('id, full_name, avatar_url').in('id', requesterIds)

    setBoardJobs(raw.map(job => ({
      ...job,
      profiles: profilesData?.find(p => p.id === job.requester_id) || null,
    })))
  }

  async function fetchMyOpenJobs(uid) {
    const { data: jobsData } = await supabase
      .from('jobs')
      .select('*')
      .eq('requester_id', uid)
      .eq('status', 'open')
      .order('created_at', { ascending: false })

    const jobs = jobsData || []
    if (jobs.length === 0) { setMyOpenJobs([]); return }

    const { data: bidsData } = await supabase
      .from('bids')
      .select('job_id')
      .in('job_id', jobs.map(j => j.id))
      .eq('status', 'pending')
    const bidCountMap = {}
    bidsData?.forEach(b => { bidCountMap[b.job_id] = (bidCountMap[b.job_id] || 0) + 1 })

    setMyOpenJobs(jobs.map(j => ({ ...j, bidCount: bidCountMap[j.id] || 0 })))
  }

  async function fetchMyBids(uid) {
    const { data: bidsData } = await supabase
      .from('bids')
      .select('*')
      .eq('provider_id', uid)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })

    const bids = bidsData || []
    if (bids.length === 0) { setMyBidJobs([]); return }
    // Read jobs via the masking view so a pending bid can't reveal a hidden
    // job's exact address before the provider is accepted.
    const jobIds = [...new Set(bids.map(b => b.job_id).filter(Boolean))]
    const { data: jobsData } = await supabase.from('jobs_public').select('*').in('id', jobIds)
    const jobMap = {}
    ;(jobsData || []).forEach(j => { jobMap[j.id] = j })
    // Posters' first names for "Waiting on <name>"; a failed read falls back to "the poster".
    const requesterIds = [...new Set((jobsData || []).map(j => j.requester_id).filter(Boolean))]
    const names = {}
    if (requesterIds.length) {
      const { data: profiles, error } = await supabase.from('profiles_public').select('id, full_name').in('id', requesterIds)
      if (!error) (profiles || []).forEach(p => { names[p.id] = p.full_name })
    }
    setMyBidJobs(bids
      .map(b => {
        const job = jobMap[b.job_id] || null
        return { ...b, jobs: job, ownerName: (job && names[job.requester_id]) || 'the poster' }
      })
      .filter(b => b.jobs?.status === 'open'))
  }

  async function handleWatchToggle(jobId, currentlyWatched) {
    if (!userIdRef.current) return
    setWatchedIds(prev => {
      const next = new Set(prev)
      if (currentlyWatched) next.delete(jobId)
      else next.add(jobId)
      return next
    })
    if (currentlyWatched) await removeFromWatchlist(userIdRef.current, jobId)
    else await addToWatchlist(userIdRef.current, jobId)
  }

  function onRefresh() {
    setRefreshing(true)
    load()
  }

  function clearFilters() {
    setSearch('')
    nearby.setRadius(null)
  }

  const hasActiveFilter = !!search.trim() || (!!coords && radius !== 'any')

  async function openSaveSearch() {
    if (!userId) {
      Alert.alert('Sign in required', 'Sign in to create job alerts for matching work.')
      return
    }
    if (radius !== 'any' && !coords) {
      Alert.alert('Location unavailable', 'Allow location access before saving a distance-based search.')
      return
    }
    let place = nearby.label || saveLocation
    if (radius !== 'any' && coords && !place) {
      const address = await reverseGeocode(coords.latitude, coords.longitude)
      place = coarseSuburb(address) || 'your location'
      setSaveLocation(place)
    }
    const subject = search.trim() || 'Open jobs'
    const scope = radius !== 'any' ? ` within ${radius} km of ${place || 'your location'}` : ''
    setSaveName(`${subject}${scope}`)
    setSaveOpen(true)
  }

  async function confirmSaveSearch() {
    if (!saveName.trim()) return
    setSaving(true)
    try {
      await saveJobSearch(userId, {
        name: saveName,
        query: search,
        category: null,
        locationName: radius === 'any' ? null : saveLocation,
        latitude: radius === 'any' ? null : coords?.latitude,
        longitude: radius === 'any' ? null : coords?.longitude,
        radiusKm: radius === 'any' ? null : radius,
        frequency: saveFrequency,
        pushEnabled: savePush,
        emailEnabled: saveEmail,
      })
      setSaveOpen(false)
      Alert.alert('Job alert created', saveFrequency === 'off'
        ? 'You can find and manage it in Account → Saved searches & alerts.'
        : `We’ll send ${saveFrequency === 'instant' ? 'an alert' : 'a daily summary'} when new jobs match.`)
    } catch (error) {
      Alert.alert('Could not create this job alert', error.message)
    } finally {
      setSaving(false)
    }
  }

  const nearbyResult = filterNearby(boardJobs.filter(job => jobMatchesSearch(job, search)), nearby, sort)
  const visibleJobs = nearbyResult.items

  // Board jobs the viewing provider has already offered on → surfaced on the card.
  const myOfferByJobId = new Map(myBidJobs.map(b => [b.job_id, b.amount]))

  // On the go: agreed jobs you're doing or that someone is doing for you. Open
  // jobs and pending offers already have their own rows above, so only
  // accepted jobs appear here. Waiting-on-you first, at most 3, one line each.
  const onTheGo = jobsOnTheGo(inFlight)
  function openInFlight(item) {
    if (item.viewerRole === 'provider') navigation.navigate('JobDetail', { job: item.item })
    else navigation.navigate('ManageTask', { job: item.item, bidCount: 0 })
  }

  // Section title, plus "See all N" (to Activity) when there are more rows than shown.
  function myWorkHeader(title, total) {
    return (
      <View style={styles.goHeader}>
        <Text style={[styles.railTitle, { paddingHorizontal: 0, marginBottom: 0 }]}>{title}</Text>
        {total > MY_WORK_ROWS && (
          <TouchableOpacity onPress={() => navigation.getParent()?.navigate('Activity')}
            accessibilityRole="button" accessibilityLabel={`See all ${total} in Activity`}>
            <Text style={styles.goSeeAll}>See all {total}</Text>
          </TouchableOpacity>
        )}
      </View>
    )
  }

  // Any personal section above the board? If so, draw a divider before it so the
  // switch from "your stuff" to the open board reads clearly.
  const hasPersonalSection =
    isRequester ||
    (isRequester && myOpenJobs.length > 0) ||
    myBidJobs.length > 0 ||
    onTheGo.total > 0

  const listHeader = (
    <View>
      {/* Post a job — compact intro + full-width button. Shown for everyone,
          since anyone can request (post jobs) now. */}
      {isRequester && (
        <View style={styles.postBlock}>
          <Text style={styles.postIntro}>
            Need something done? Post a job and nearby locals will quote you.
          </Text>
          <Button
            title="Post a job"
            icon="add"
            onPress={() => navigation.navigate('PostJob', { origin: 'Jobs' })}
            accessibilityLabel="Post a job"
          />
        </View>
      )}

      {isRequester && myOpenJobs.length > 0 && (
        <View style={styles.railSection}>
          {myWorkHeader('Your open jobs', myOpenJobs.length)}
          <View style={[styles.goCard, styles.myWorkCard]}>
            {myOpenJobs.slice(0, MY_WORK_ROWS).map((job, i, shown) => {
              const bidCount = job.bidCount || 0
              return (
                <MyWorkRow
                  key={`mine-${job.id}`}
                  title={job.title}
                  photoUrl={Array.isArray(job.photos) ? job.photos[0] : null}
                  category={job.category}
                  jobId={job.id}
                  line={`Posted ${postedAgo(job.created_at)}`}
                  pill={bidCount > 0
                    ? { label: `${bidCount} offer${bidCount === 1 ? '' : 's'}`, tone: 'action' }
                    : { label: 'No offers yet', tone: 'muted' }}
                  needsAction={bidCount > 0}
                  isLast={i === shown.length - 1}
                  onPress={() => navigation.navigate('ManageTask', { job, bidCount })}
                />
              )
            })}
          </View>
        </View>
      )}

      {/* Offers you've placed, awaiting an answer */}
      {myBidJobs.length > 0 && (
        <View style={styles.railSection}>
          {myWorkHeader('Your offers', myBidJobs.length)}
          <View style={[styles.goCard, styles.myWorkCard]}>
            {myBidJobs.slice(0, MY_WORK_ROWS).map((bid, i, shown) => (
              <MyWorkRow
                key={`bid-${bid.id}`}
                title={bid.jobs.title}
                photoUrl={Array.isArray(bid.jobs.photos) ? bid.jobs.photos[0] : null}
                category={bid.jobs.category}
                jobId={bid.jobs.id}
                line={coarseSuburb(bid.jobs.location_area || bid.jobs.location_name) || bid.jobs.location_area || 'Area only'}
                pill={{ label: `Your offer ${nzMoney(bid.amount)}`, tone: 'offer' }}
                subline={`Waiting on ${firstName(bid.ownerName)}`}
                isLast={i === shown.length - 1}
                onPress={() => navigation.navigate('JobDetail', { job: bid.jobs })}
              />
            ))}
          </View>
        </View>
      )}

      {onTheGo.total > 0 && (
        <View style={styles.railSection}>
          <View style={styles.goHeader}>
            <Text style={[styles.railTitle, { paddingHorizontal: 0, marginBottom: 0 }]}>On the go</Text>
            {onTheGo.more > 0 && <TouchableOpacity onPress={() => navigation.getParent()?.navigate('Activity')}
              accessibilityRole="button" accessibilityLabel={`See all ${onTheGo.total} in Activity`}>
              <Text style={styles.goSeeAll}>See all</Text>
            </TouchableOpacity>}
          </View>
          <View style={styles.goCard}>
            {onTheGo.shown.map((item, i) => (
              <TouchableOpacity key={item.id} style={[styles.goRow, i < onTheGo.shown.length - 1 && styles.goRowBorder]}
                onPress={() => openInFlight(item)} accessibilityRole="button" accessibilityLabel={item.line}>
                {item.needsAction && <View style={styles.goDot} />}
                <Text style={styles.goText} numberOfLines={1}>{item.line}</Text>
                <Icon name="chevron-forward" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* Divider marks the switch from your own items to the open board */}
      {hasPersonalSection && <View style={styles.sectionDivider} />}

      {/* Board heading + distance / sort controls */}
      <View style={styles.boardHeader}>
        <Text style={styles.boardTitle} numberOfLines={1}>
          {isProvider ? 'Open jobs' : 'What others need'}
        </Text>
          <View style={styles.boardControls}>
          <OptionPill label="Sort" icon="swap-vertical-outline" options={SORT_OPTIONS} value={sort} onChange={setSort} />
        </View>
      </View>
      <NearbyControls nearby={nearby} unlocated={nearbyResult.unlocated} />
      {hasActiveFilter && (
        <View style={styles.saveSearchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.saveSearchTitle}>{visibleJobs.length} matching {visibleJobs.length === 1 ? 'job' : 'jobs'}</Text>
            <Text style={styles.saveSearchSub}>Get notified when similar jobs are posted.</Text>
          </View>
          <TouchableOpacity
            style={styles.saveSearchButton}
            onPress={openSaveSearch}
            accessibilityRole="button"
            accessibilityLabel="Create job alert">
            <Icon name="notifications-outline" size={17} color={colors.primary} />
            <Text style={styles.saveSearchButtonText}>Create job alert</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  )

  // Empty state — the message depends on WHY nothing is showing.
  function renderEmpty() {
    if (boardError) return <EmptyState icon="cloud-offline-outline" title="Couldn’t load jobs" body="Check your connection and try again." actionLabel="Retry" onAction={onRefresh} />
    if (hasActiveFilter) {
      let title, body
      if (search.trim()) {
        title = 'No jobs match your search'
        body = `Nothing matches “${search.trim()}”. Try a different term.`
      } else {
        title = `No jobs within ${radius} km`
        body = 'Try a wider distance or a different search.'
      }
      return (
        <EmptyState
          panel
          image={require('../../../assets/brand/barn-ghost.png')}
          title={title}
          body={body}
          actionLabel="Clear filters"
          actionIcon="close"
          onAction={clearFilters}
        />
      )
    }
    return (
      <EmptyState
        panel
        image={require('../../../assets/brand/barn-ghost.png')}
        title="No open jobs right now"
        body="Check back soon — new jobs appear here as neighbours post them."
      />
    )
  }

  if (loading) {
    return (
      <View style={styles.screen}>
        <SideHeader kind="job" label="JOBS · WANTED" topInset={insets.top} />
        <View style={[styles.header, { paddingTop: 0 }]}>
          <Text style={styles.headerTitle} accessibilityRole="header">Jobs</Text>
        </View>
        <View style={{ padding: 16 }}>
          {[1, 2, 3].map(i => <SkeletonCard key={i} />)}
        </View>
      </View>
    )
  }

  return (
    <View style={styles.screen}>
      <Modal visible={saveOpen} transparent animationType="slide" onRequestClose={() => setSaveOpen(false)}>
        <View style={styles.saveBackdrop}>
          <View style={[styles.saveSheet, { paddingBottom: Math.max(insets.bottom, 18) }]}>
            <View style={styles.saveSheetHeader}>
              <View>
                <Text style={styles.saveKicker}>Job alerts</Text>
                <Text style={styles.saveTitle}>Create job alert</Text>
              </View>
              <TouchableOpacity onPress={() => setSaveOpen(false)} accessibilityLabel="Close">
                <Icon name="close" size={24} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.saveLabel}>Name</Text>
            <TextInput
              style={styles.saveInput}
              value={saveName}
              onChangeText={setSaveName}
              placeholder="e.g. Fence repairs near Warkworth"
              placeholderTextColor={colors.textMuted}
            />
            <Text style={styles.saveLabel}>How often?</Text>
            {SAVED_INTEREST_FREQUENCIES.map(option => (
              <TouchableOpacity
                key={option.value}
                style={[styles.frequencyOption, saveFrequency === option.value && styles.frequencyOptionActive]}
                onPress={() => setSaveFrequency(option.value)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.frequencyOptionTitle}>{option.label}</Text>
                  <Text style={styles.frequencyOptionDescription}>{option.description}</Text>
                </View>
                <Icon name={saveFrequency === option.value ? 'radio-button-on' : 'radio-button-off'} size={21} color={colors.primary} />
              </TouchableOpacity>
            ))}
            {saveFrequency !== 'off' && (
              <View style={styles.channelOptions}>
                <View style={styles.channelOption}>
                  <View><Text style={styles.channelTitle}>Push notification</Text><Text style={styles.channelDescription}>Best for timely matches</Text></View>
                  <Switch value={savePush} onValueChange={setSavePush} trackColor={{ false: colors.border, true: colors.primary }} thumbColor={colors.white} />
                </View>
                <View style={styles.channelOption}>
                  <View><Text style={styles.channelTitle}>Email</Text><Text style={styles.channelDescription}>Send to your account email</Text></View>
                  <Switch value={saveEmail} onValueChange={setSaveEmail} trackColor={{ false: colors.border, true: colors.primary }} thumbColor={colors.white} />
                </View>
              </View>
            )}
            <Button title="Create job alert" icon="notifications-outline" onPress={confirmSaveSearch} loading={saving} disabled={!saveName.trim()} style={{ marginTop: 16 }} />
            <TouchableOpacity style={styles.manageLink} onPress={() => { setSaveOpen(false); navigation.navigate('SavedInterests') }}>
              <Text style={styles.manageLinkText}>Manage saved searches & alerts</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <SideHeader
        kind="job"
        label="JOBS · WANTED"
        topInset={insets.top}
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
      <View style={[styles.header, { paddingTop: 0 }]}>
        <Text style={styles.headerTitle} accessibilityRole="header">Jobs</Text>
        <Text style={styles.headerSub}>The community job board</Text>
        <View style={styles.searchWrap}>
          <Icon name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search fencing, water, animal care..."
            placeholderTextColor={colors.textMuted}
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={Keyboard.dismiss}
            returnKeyType="search"
            accessibilityLabel="Search jobs"
          />
          {search.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearch('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <Icon name="close-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <FlatList
        data={boardError ? [] : visibleJobs}
        keyExtractor={job => job.id}
        ListHeaderComponent={listHeader}
        renderItem={({ item: job }) => (
          <View style={styles.boardCardWrap}>
            <JobCard
              job={job}
              bidCount={job.bidCount || 0}
              distanceKm={job._distanceKm}
              isWatched={watchedIds.has(job.id)}
              onWatchToggle={userId ? handleWatchToggle : undefined}
              offered={myOfferByJobId.has(job.id)}
              offerAmount={myOfferByJobId.get(job.id) ?? null}
              onPress={() => navigation.navigate('JobDetail', { job })}
            />
          </View>
        )}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={filled.length > 0 ? (
          <View style={styles.filledStrip}>
            <Text style={styles.filledTitle}>{coords ? 'Recently filled near you' : 'Recently filled'}</Text>
            <View style={styles.filledTiles}>
              {filled.map((r, i) => <Text key={i} style={styles.filledTile}>{r.category} · {r.area} · Filled {filledAgo(r.filled_at)}</Text>)}
            </View>
            {filledCount > 0 && <Text style={styles.filledCount}>{filledCount} job{filledCount === 1 ? '' : 's'} filled {coords ? 'near you' : 'across New Zealand'} this month</Text>}
          </View>
        ) : null}
        contentContainerStyle={{ paddingBottom: insets.bottom + 88 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },

  filledStrip: { paddingHorizontal: 16, paddingTop: 18, marginTop: 6, borderTopWidth: 1, borderTopColor: colors.border },
  filledTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginBottom: 10 },
  filledTiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filledTile: { fontSize: 12, color: colors.textSecondary, backgroundColor: '#eef5ef', borderColor: colors.border, borderWidth: 1, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12, overflow: 'hidden' },
  filledCount: { fontSize: 13, color: colors.textMuted, marginTop: 10 },

  header: {
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  brandLabel:  { color: colors.accent, fontSize: 12, letterSpacing: 1.5, fontWeight: '700', textTransform: 'uppercase', marginBottom: 6 },
  sideStrip:   { height: 5, width: '100%' },
  brandSide:   { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  jobBrandLabel: { color: colors.jobInk, marginBottom: 0 },
  brandRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12 },
  helpBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  helpText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  headerTitle: { color: colors.textPrimary, fontSize: 28, fontWeight: '700' },
  headerSub:   { color: colors.textSecondary, fontSize: 14, marginTop: 2, marginBottom: 9 },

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
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.textPrimary,
  },

  postBlock: { paddingHorizontal: 16, marginTop: 12 },
  postIntro: { fontSize: 13, color: colors.textSecondary, lineHeight: 18, marginBottom: 10 },

  railSection: { marginTop: 14 },
  goHeader:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 8 },
  goSeeAll:    { fontSize: 13, fontWeight: '600', color: colors.primary },
  goCard:      { marginHorizontal: 16, backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  goRow:       { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingVertical: 10 },
  goRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  goDot:       { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  goText:      { flex: 1, fontSize: 15, color: colors.textPrimary },

  railTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  myWorkCard:  { paddingHorizontal: 0, overflow: 'hidden' },

  sectionDivider: {
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.primary,
    marginHorizontal: 16,
    marginTop: 16,
  },
  boardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 11,
    marginBottom: 10,
  },
  boardTitle: { flexShrink: 1, marginRight: 8, fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  boardControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  // Sort / distance pill
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.textPrimary, maxWidth: 130 },

  // Option picker sheet
  pickerBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  pickerSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 34,
  },
  pickerTitle: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 8 },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
  },
  pickerRowText: { fontSize: 16, color: colors.textPrimary },
  pickerRowTextActive: { color: colors.primary, fontWeight: '700' },

  // Filters + sort row
  saveSearchRow: { marginHorizontal: 16, marginBottom: 14, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, flexDirection: 'row', alignItems: 'center', gap: 10 },
  saveSearchTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  saveSearchSub: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, marginTop: 2 },
  saveSearchButton: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: colors.primary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9 },
  saveSearchButtonText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  saveBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.42)', justifyContent: 'flex-end' },
  saveSheet: { backgroundColor: colors.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '90%' },
  saveSheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  saveKicker: { color: colors.accent, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  saveTitle: { color: colors.textPrimary, fontSize: 22, fontWeight: '700', marginTop: 2 },
  saveLabel: { color: colors.textPrimary, fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 8 },
  saveInput: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, color: colors.textPrimary, fontSize: 14, marginBottom: 8 },
  frequencyOption: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 11, marginBottom: 7 },
  frequencyOptionActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  frequencyOptionTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: '700' },
  frequencyOptionDescription: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  channelOptions: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 6, paddingTop: 5 },
  channelOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  channelTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  channelDescription: { color: colors.textSecondary, fontSize: 11, marginTop: 1 },
  manageLink: { alignItems: 'center', paddingVertical: 12 },
  manageLinkText: { color: colors.primary, fontSize: 13, fontWeight: '600' },

  boardCardWrap: { paddingHorizontal: 16 },
})
