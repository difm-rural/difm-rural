import {publicAreaError} from '../../../shared/publicArea'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert, Keyboard,
  KeyboardAvoidingView, Platform, ScrollView,
  StyleSheet, Text, TouchableOpacity, View,
} from 'react-native'
import * as Location from 'expo-location'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import PostJobHeader from './PostJobHeader'
import { tracedLocation } from '../../../shared/jobEdit'
import JobLocationMap from '../../components/JobLocationMap'
import AddressAutocomplete from '../../components/AddressAutocomplete'
import { reverseGeocode, coarseSuburb } from '../../lib/location'
import { usePostJob } from '../../context/PostJobContext'
import { colors } from '../../theme/tokens'
import Icon from '../../components/Icon'
import Button from '../../components/Button'

const MAP_HEIGHT = 260

function SummaryBar({ category }) {
  if (!category) return null
  return (
    <View style={styles.summaryBar}>
      <View style={styles.summaryRow}>
        <Text style={styles.summaryLabel}>Category</Text>
        <Text style={styles.summaryValue} numberOfLines={1}>{category}</Text>
      </View>
    </View>
  )
}

export default function PostJobStep2Location({ navigation, route }) {
  const insets    = useSafeAreaInsets()
  const mapRef    = useRef(null)
  const scrollRef = useRef(null)
  const { jobData, updateJobData, markAutomatic } = usePostJob()

  const isEditMode = route.params?.mode === 'edit'

  const [latitude,     setLatitude]     = useState(jobData.latitude)
  const [longitude,    setLongitude]    = useState(jobData.longitude)
  const [jobAddress,   setJobAddress]   = useState(jobData.jobAddress)
  const [locationNote, setLocationNote] = useState(jobData.locationNote)
  const [areaPolygon,  setAreaPolygon]  = useState(jobData.areaPolygon || [])
  const [areaHectares, setAreaHectares] = useState(jobData.areaHectares)
  const [mapType,      setMapType]      = useState('satellite')
  // The privacy toggle is ON by default for every new job.
  const [hideExactLocation, setHideExactLocation] = useState(
    jobData.hideExactLocation ?? true
  )
  const [locationArea, setLocationArea] = useState(jobData.locationArea || '')

  // GPS on mount for new jobs with no location yet
  useEffect(() => {
    if (isEditMode || jobData.draftRevision || jobData.latitude) {
      if (jobData.latitude) {
        setTimeout(() => {
          mapRef.current?.animateToRegion({
            latitude:       jobData.latitude,
            longitude:      jobData.longitude,
            latitudeDelta:  0.005,
            longitudeDelta: 0.005,
          }, 800)
        }, 300)
      }
      return
    }
    acquireGpsLocation()
  }, [])

  async function acquireGpsLocation() {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') return
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
      markAutomatic({ latitude: loc.coords.latitude, longitude: loc.coords.longitude })
      setLatitude(loc.coords.latitude)
      setLongitude(loc.coords.longitude)
      mapRef.current?.animateToRegion({
        latitude:       loc.coords.latitude,
        longitude:      loc.coords.longitude,
        latitudeDelta:  0.005,
        longitudeDelta: 0.005,
      }, 1000)
      const address = await reverseGeocode(loc.coords.latitude, loc.coords.longitude)
      markAutomatic({ jobAddress: address })
      setJobAddress(address)
    } catch {
      // location unavailable — user stays at NZ default
    }
  }

  // AreaTracer result
  useEffect(() => {
    if (!route.params?.areaResult) return
    const traced = tracedLocation({ editing: !!jobData._editJobId, points: areaPolygon,
      pin: { latitude, longitude }, result: route.params.areaResult })
    if (traced) {
      setAreaPolygon(traced.areaPolygon)
      setAreaHectares(traced.areaHectares)
    }
    if (traced?.pin) {
      const { pin } = traced
      setLatitude(pin.latitude)
      setLongitude(pin.longitude)
      setTimeout(() => {
        mapRef.current?.animateToRegion({
          latitude:       pin.latitude,
          longitude:      pin.longitude,
          latitudeDelta:  0.005,
          longitudeDelta: 0.005,
        }, 800)
      }, 100)
    }
    navigation.setParams({ areaResult: undefined })
  }, [route.params?.areaResult])

  // Keep context in sync
  useEffect(() => {
    updateJobData({ latitude, longitude, jobAddress, locationNote, areaPolygon, areaHectares, hideExactLocation, locationArea })
  }, [latitude, longitude, jobAddress, locationNote, areaPolygon, areaHectares, hideExactLocation, locationArea])

  // The public area is the coarse form of the address (suburb / town). While the
  // exact address is hidden, keep it in sync — this is what shows publicly, and
  // is the short text the address field displays. An edit keeps the saved area until
  // the address or this choice changes.
  const savedJob = isEditMode ? route.params?.job : jobData.draftRevision ? {
    location_name:jobData.jobAddress,location_area:jobData.locationArea,hide_exact_location:jobData.hideExactLocation
  } : null
  useEffect(() => {
    if (savedJob && jobAddress === (savedJob.location_name || '') && hideExactLocation === !!savedJob.hide_exact_location) {
      setLocationArea(savedJob.location_area || '')
      return
    }
    if (hideExactLocation) setLocationArea(coarseSuburb(jobAddress) || '')
  }, [jobAddress, hideExactLocation])

  const handleLocationSelect = useCallback(async ({ latitude: lat, longitude: lng }) => {
    setLatitude(lat)
    setLongitude(lng)
    setAreaPolygon([])
    setAreaHectares(null)
    const address = await reverseGeocode(lat, lng)
    setJobAddress(address)
  }, [])

  const handleAddressSelect = useCallback(({ address, latitude: lat, longitude: lng }) => {
    if (!lat || !lng) return
    setLatitude(lat)
    setLongitude(lng)
    setJobAddress(address)
    setAreaPolygon([])
    setAreaHectares(null)
    setTimeout(() => {
      mapRef.current?.animateToRegion({
        latitude:       lat,
        longitude:      lng,
        latitudeDelta:  0.003,
        longitudeDelta: 0.003,
      }, 800)
    }, 100)
  }, [])

  const handleCurrentLocation = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('Location unavailable', 'Please enable location permissions in Settings.')
        return
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
      const lat = loc.coords.latitude
      const lng = loc.coords.longitude
      setLatitude(lat)
      setLongitude(lng)
      setAreaPolygon([])
      setAreaHectares(null)
      mapRef.current?.animateToRegion({
        latitude:       lat,
        longitude:      lng,
        latitudeDelta:  0.005,
        longitudeDelta: 0.005,
      }, 1000)
      const address = await reverseGeocode(lat, lng)
      setJobAddress(address)
    } catch {
      Alert.alert('Location unavailable', 'Please enable location permissions in Settings.')
    }
  }, [])

  function handleTraceArea() {
    navigation.navigate('AreaTracer', {
      initialPoints: areaPolygon.length > 0 ? areaPolygon : [],
      initialCenter: (latitude && longitude) ? { latitude, longitude } : null,
      returnTo:      route.name,
    })
  }

  function handleBack() {
    navigation.goBack()
  }

  const areaError=publicAreaError(locationArea,false)
  function handleSkip() {
    if(areaError){Alert.alert('Check public town or area',areaError);return}
    navigation.navigate('PostJobStep3Details', { ...route.params })
  }

  function handleNext() {
    Keyboard.dismiss()
    if(areaError){Alert.alert('Check public town or area',areaError);return}
    if (!latitude && areaPolygon.length === 0) {
      Alert.alert(
        'No location set',
        'Pin the job on the map or trace the work area. You can also continue without a map location.',
        [
          { text: 'Set location', style: 'cancel' },
          { text: 'Skip map location', onPress: () => navigation.navigate('PostJobStep3Details', { ...route.params }) },
        ]
      )
      return
    }
    navigation.navigate('PostJobStep3Details', { ...route.params })
  }

  const hasArea = areaPolygon.length > 0
  // When the exact address is hidden, show only the coarse area in the search
  // field — the full address stays in state for the provider you accept.
  const shortAddr = coarseSuburb(jobAddress) || locationArea || ''

  return (
    <View style={styles.screen}>
      <PostJobHeader currentStep={2} title={route.params?.mode === 'repeat' ? 'Repeat a job' : undefined} onBack={handleBack} />

      <View style={styles.searchBarWrap}>
        <AddressAutocomplete
          placeholder="Search for job location..."
          value={hideExactLocation ? shortAddr : jobAddress}
          onSelect={handleAddressSelect}
        />
      </View>

      <View style={styles.controlsRegion}>
        <View style={styles.pillsRow}>
          <TouchableOpacity
            style={styles.pill}
            onPress={handleTraceArea}
            accessibilityRole="button"
            accessibilityLabel={hasArea ? 'Edit traced work area' : 'Trace work area'}>
            <Icon name="map-outline" size={16} color={colors.primary} />
            <Text style={styles.pillText}>{hasArea ? 'Edit work area' : 'Trace work area'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.pillSkip}
            onPress={handleSkip}
            accessibilityRole="button"
            accessibilityLabel="Skip map location"
            accessibilityHint="Continues without a map pin. Your town or area is still used."
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={styles.pillSkipText}>Skip map location</Text>
          </TouchableOpacity>
        </View>

        {hasArea && (
          <View style={styles.areaChip}>
            <Text style={styles.areaChipText}><Icon name="checkmark" size={12} color={colors.primary} /> {areaHectares} ha traced</Text>
            <TouchableOpacity
              onPress={() => { setAreaPolygon([]); setAreaHectares(null) }}
              accessibilityRole="button" accessibilityLabel="Remove traced area"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Icon name="close" size={14} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.privacyBox}>
          <TouchableOpacity
            style={styles.privacyToggle}
            onPress={() => setHideExactLocation(v => !v)}
            activeOpacity={0.7}
            accessibilityRole="switch"
            accessibilityState={{ checked: hideExactLocation }}
            accessibilityLabel="Hide my approximate distance too">
            <View style={[styles.checkbox, hideExactLocation && styles.checkboxOn]}>
              {hideExactLocation && <Icon name="checkmark" size={14} color={colors.white} />}
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.privacyTitleRow}>
                <Icon
                  name={hideExactLocation ? 'lock-closed' : 'lock-open-outline'}
                  size={14}
                  color={hideExactLocation ? colors.primary : colors.textMuted}
                />
                <Text style={styles.privacyTitle}>Hide my approximate distance too</Text>
              </View>
              <Text style={styles.privacySub}>
                {hideExactLocation
                  ? `Providers see only ${shortAddr ? '“' + shortAddr + '”' : 'your area'}, not how far away it is. The exact address, map pin and access note go only to the provider you accept.`
                  : `Providers see ${shortAddr ? '“' + shortAddr + '”' : 'your area'} and roughly how far away it is (to about 1 km). The exact address, map pin and access note go only to the provider you accept.`}
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.mapHint}>
        <Icon name="location-outline" size={14} color={colors.primary} />
        <Text style={styles.mapHintText}>
          Zoom and tap the map to drop a pin on the exact location, if required.
        </Text>
      </View>

      <View style={styles.mapContainer}>
        <JobLocationMap
          ref={mapRef}
          latitude={latitude}
          longitude={longitude}
          mapType={mapType}
          onLocationSelect={handleLocationSelect}
        />

        <View style={styles.mapTypeBar}>
          {[['standard','Map'],['satellite','Sat'],['hybrid','Hybrid']].map(([t, label]) => (
            <TouchableOpacity
              key={t}
              style={[styles.mapTypeBtn, mapType === t && styles.mapTypeBtnActive]}
              onPress={() => setMapType(t)}
              accessibilityRole="button"
              accessibilityState={{ selected: mapType === t }}>
              <Text style={[styles.mapTypeBtnText, mapType === t && styles.mapTypeBtnTextActive]}>
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.mapControls}>
          <TouchableOpacity
            style={styles.mapControlBtn}
            onPress={() => mapRef.current?.zoomIn()}
            accessibilityRole="button"
            accessibilityLabel="Zoom in">
            <Icon name="add" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.mapControlBtn}
            onPress={() => mapRef.current?.zoomOut()}
            accessibilityRole="button"
            accessibilityLabel="Zoom out">
            <Icon name="remove" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.mapControlBtn}
            onPress={handleCurrentLocation}
            accessibilityRole="button"
            accessibilityLabel="Use my location">
            <Icon name="locate" size={20} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex1}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
        enabled={Platform.OS === 'android'}>
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={true}
          showsVerticalScrollIndicator={false}>

          <SummaryBar category={jobData.category} />
          {!!areaError && <Text accessibilityRole="alert" style={{color:colors.danger}}>{areaError}</Text>}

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
              title="Next — Details"
              icon="arrow-forward"
              onPress={handleNext}
              style={{ flex: 1 }}
              accessibilityLabel="Next step"
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen:  { flex: 1, backgroundColor: colors.background },
  flex1:   { flex: 1 },

  summaryBar: {
    backgroundColor: colors.primaryTint,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primaryTintLine,
    padding: 10,
    marginBottom: 10,
    gap: 4,
  },
  summaryRow:   { flexDirection: 'row', gap: 8, alignItems: 'center' },
  summaryLabel: { fontSize: 9, fontWeight: '700', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.8, minWidth: 52 },
  summaryValue: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.textPrimary },

  searchBarWrap: {
    zIndex: 999,
    elevation: 999,
    padding: 10,
    // Page colour: this used to continue the green wizard header.
    backgroundColor: colors.background,
  },

  // Sits between the address field and the map. Low zIndex so the address
  // autocomplete dropdown overlays it.
  controlsRegion: {
    zIndex: 1,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 4,
    backgroundColor: colors.background,
  },

  mapContainer: { height: MAP_HEIGHT, position: 'relative' },
  mapTypeBar: {
    position: 'absolute', bottom: 10, left: 8,
    flexDirection: 'row',
    backgroundColor: colors.glass,
    borderRadius: 16, overflow: 'hidden',
    shadowColor: colors.black, shadowOpacity: 0.12, shadowRadius: 3,
    elevation: 3, zIndex: 10,
  },
  mapTypeBtn:           { paddingHorizontal: 10, paddingVertical: 6, minHeight: 30, justifyContent: 'center' },
  mapTypeBtnActive:     { backgroundColor: colors.primary },
  mapTypeBtnText:       { fontSize: 11, fontWeight: '600', color: colors.textPrimary },
  mapTypeBtnTextActive: { color: colors.white },
  mapControls:   { position: 'absolute', top: 10, right: 8, gap: 6, zIndex: 10 },
  mapControlBtn: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: colors.glass,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: colors.black, shadowOpacity: 0.12, shadowRadius: 3, elevation: 3,
  },
  mapControlText: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, lineHeight: 20 },

  scroll:        { flex: 1 },
  scrollContent: { padding: 14, paddingBottom: 24 },

  mapHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.primaryTint,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.primaryTintLine,
  },
  mapHintText: { flex: 1, fontSize: 12, color: colors.textSecondary, lineHeight: 16 },

  pillsRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 10 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 0.5,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  pillIcon:     { fontSize: 13 },
  pillText:     { fontSize: 12, fontWeight: '500', color: colors.textPrimary },
  pillSkip:     { marginLeft: 'auto' },
  pillSkipText: { fontSize: 12, color: colors.textMuted, textDecorationLine: 'underline' },

  areaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignSelf: 'flex-start',
    marginBottom: 10,
    gap: 6,
  },
  areaChipText:   { fontSize: 13, fontWeight: '700', color: colors.primary },
  areaChipRemove: { fontSize: 12, color: colors.primary, fontWeight: '700' },

  privacyBox:    { backgroundColor: colors.white, borderRadius: 12, borderWidth: 0.5, borderColor: colors.border, padding: 14, marginTop: 4 },
  privacyToggle: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  checkbox:      { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.textGhost, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxOn:    { backgroundColor: colors.primary, borderColor: colors.primary },
  privacyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  privacyTitle:  { fontSize: 14, fontWeight: '700', color: colors.textPrimary, flexShrink: 1 },
  privacySub:    { fontSize: 12, color: colors.textSecondary, marginTop: 3, lineHeight: 17 },

  footer: {
    backgroundColor: colors.white,
    borderTopWidth: 0.5,
    borderTopColor: colors.border,
    paddingTop: 12,
    paddingHorizontal: 16,
  },
  footerBtns:  { flexDirection: 'row', gap: 10 },
  // Neutral so it doesn't compete with the primary green "Next".
  backBtn:     { borderWidth: 1.5, borderColor: colors.border, borderRadius: 12, paddingVertical: 15, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  backBtnText: { color: colors.textSecondary, fontSize: 14, fontWeight: '600' },
})
