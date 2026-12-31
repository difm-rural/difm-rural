import React, { useEffect, useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import MapView, { Circle, Marker, Polygon } from 'react-native-maps'
import Icon from './Icon'
import { colors, radius, spacing } from '../theme/tokens'
import { areaCentre, areaLabel } from '../../shared/displayLocation'
import { lookUpListingPin } from '../lib/listingPin'

// Same lookup (maps-proxy places → centre) and cache as listing discovery.
// Only ever given a public place name, never an address.
const lookUpAreaCentre = lookUpListingPin

const EXACT_DELTA = 0.012
const MAP_HEIGHT = 180

function regionAround(centre, radiusM) {
  const latitudeDelta = radiusM ? (radiusM * 2.6) / 111000 : EXACT_DELTA
  const longitudeDelta = latitudeDelta / Math.max(Math.cos((centre.latitude * Math.PI) / 180), 0.2)
  return { latitude: centre.latitude, longitude: centre.longitude, latitudeDelta, longitudeDelta }
}

function regionForPolygon(points) {
  const lats = points.map(p => p.latitude), lngs = points.map(p => p.longitude)
  const minLat = Math.min(...lats), maxLat = Math.max(...lats)
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs)
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * 1.6, 0.004),
    longitudeDelta: Math.max((maxLng - minLng) * 1.6, 0.004),
  }
}

// Resolves an area's locality centroid; `undefined` while still looking.
function useAreaCentroid(query) {
  const [state, setState] = useState({ query: null, point: undefined })
  useEffect(() => {
    if (!query) return undefined
    let live = true
    // Any failure (offline, maps-proxy error, no match) ends as null, which
    // areaCentre turns into the rounded server point or nothing.
    Promise.resolve()
      .then(() => lookUpAreaCentre(query))
      .catch(() => null)
      .then(point => { if (live) setState({ query, point: point || null }) })
    return () => { live = false }
  }, [query])
  if (!query) return null
  return state.query === query ? state.point : undefined
}

// Non-interactive location preview for a detail screen.
//  location: from jobDisplayLocation / listingDisplayLocation (shared/displayLocation)
//  kind:     'job' | 'listing' (type colour for the area / work area)
//  onPress:  exact mode only; omitted → the preview is not tappable
//  badge:    optional short text over the map (e.g. a work area's hectares)
//  accessibilityLabel: optional label for the tappable (exact) preview
//  note:     optional small muted line under the map's caption
//  fallback: what to show instead when no map can be drawn (no location, or
//            the area lookup failed and there is no rounded point). Default
//            nothing: never an empty box, never a circle at 0,0.
export default function LocationMap(props) {
  const [attempt,setAttempt]=useState(0)
  const loc=props.location
  return <MapAttempt key={[attempt,loc?.mode,loc?.areaQuery,loc?.lat,loc?.lng,loc?.radiusM].join(':')} {...props} retry={()=>setAttempt(n=>n+1)}/>
}

function MapAttempt({ retry, location, kind = 'job', onPress, badge, accessibilityLabel, note, fallback = null, style }) {
  const isArea = location?.mode === 'area'
  const centroid = useAreaCentroid(isArea && !location.polygon ? location.areaQuery : null)
  const [loaded,setLoaded]=useState(false)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    if(loaded)return
    const timer=setTimeout(()=>setFailed(true),12000)
    return ()=>clearTimeout(timer)
  },[loaded])
  if (!location) return fallback
  const label = isArea ? areaLabel(location) : location.label
  if(failed)return <View style={[styles.wrap,style]}>
    <Text style={styles.note}>{label}</Text>
    {!!note&&<Text style={styles.note}>{note}</Text>}
    <Pressable accessibilityRole="button" onPress={retry} style={{padding:14}}>
      <Text style={{color:colors.primary}}>Map unavailable · Retry map</Text>
    </Pressable>
  </View>
  // Still looking up the suburb centre (cached after the first time).
  if (isArea && centroid === undefined) return <Text style={styles.note}>{label} · Finding map area…</Text>

  const fill = kind === 'listing' ? colors.listingAreaFill : colors.jobAreaFill
  const stroke = kind === 'listing' ? colors.listingIcon : colors.jobIcon
  const polygon = location.polygon
  let region, centre = null
  if (isArea) {
    centre = areaCentre(location, centroid)
    if (!polygon && !centre) return fallback
    region = polygon ? regionForPolygon(polygon) : regionAround(centre, location.radiusM)
  } else {
    centre = { latitude: location.lat, longitude: location.lng }
    region = polygon ? regionForPolygon([...polygon, centre]) : regionAround(centre)
  }
  const tappable = !isArea && typeof onPress === 'function'

  const map = (
    // pointerEvents none: no pan/zoom, and Android lite mode can't open
    // Google Maps on its own; taps reach the Pressable (exact mode) or nothing.
    <View style={styles.mapFrame} pointerEvents="none">
      <MapView
        key={`${region.latitude},${region.longitude},${region.latitudeDelta}`}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        onMapReady={Platform.OS==='ios'?()=>setLoaded(true):undefined}
        onMapLoaded={()=>setLoaded(true)}
        liteMode={Platform.OS === 'android'}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass={false}
        moveOnMarkerPress={false}>
        {polygon ? (
          <Polygon coordinates={polygon} fillColor={fill} strokeColor={stroke} strokeWidth={2} />
        ) : isArea ? (
          <Circle center={centre} radius={location.radiusM} fillColor={fill} strokeColor={stroke} strokeWidth={1.5} />
        ) : null}
        {!isArea && <Marker coordinate={centre} tracksViewChanges={false} />}
      </MapView>
      {!loaded&&<View style={[StyleSheet.absoluteFill,{backgroundColor:colors.card,alignItems:'center',justifyContent:'center'}]}><Text accessibilityLiveRegion="polite">Loading map…</Text></View>}
      {!!badge && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      )}
      {tappable && (
        <View style={styles.tapHint}>
          <Text style={styles.tapHintText}>View on map <Icon name="arrow-forward" size={12} color={colors.white} /></Text>
        </View>
      )}
    </View>
  )

  const caption = (
    <View style={styles.caption}>
      <Icon name={isArea ? 'locate-outline' : 'location'} size={14} color={isArea ? colors.textMuted : colors.primary} />
      <Text style={styles.captionText}>{label}</Text>
    </View>
  )
  const noteLine = note ? <Text style={styles.note}>{note}</Text> : null

  if (tappable) {
    return (
      <Pressable
        style={({ pressed }) => [styles.wrap, style, pressed && styles.pressed]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || `Location: ${label}. Open map`}>
        {map}
        {caption}
        {noteLine}
      </Pressable>
    )
  }
  return (
    <View style={[styles.wrap, style]} accessible accessibilityLabel={`Location map. ${label}`}>
      {map}
      {caption}
      {noteLine}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.card,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  pressed: { opacity: 0.9 },
  mapFrame: { height: MAP_HEIGHT, backgroundColor: colors.divider },
  tapHint: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    backgroundColor: colors.overlay,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badge: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: colors.white },
  tapHintText: { color: colors.white, fontSize: 12, fontWeight: '600' },
  caption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  captionText: { flex: 1, fontSize: 13, color: colors.textSecondary },
  note: { fontSize: 12, color: colors.textMuted, paddingHorizontal: spacing.md, paddingBottom: spacing.sm, marginTop: -spacing.xs },
})
