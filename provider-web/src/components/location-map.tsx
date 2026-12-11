'use client'

import Script from 'next/script'
import {useEffect, useRef, useState, type ReactNode} from 'react'
import {Crosshair, MapPin} from 'lucide-react'
import {areaCentre, areaLabel, type DisplayLocation, type MapPoint} from '@shared/displayLocation'
import {createPublicAreaCache, lookupPublicArea} from '@shared/publicJobArea'
import {mapGeometryKey} from '@/lib/map-geometry'

// Web twin of src/components/LocationMap.js. What may be drawn is decided by
// shared/displayLocation (which only reads what the database already masked):
//   exact → a pin; area → a translucent ~4 km circle (or the mapped polygon)
//   with no pin; null → nothing (the caller's fallback).
// Only ever looks up a public place name, never an address.
const lookUpAreaCentre = createPublicAreaCache(area => lookupPublicArea(process.env.NEXT_PUBLIC_SUPABASE_URL + '/functions/v1/maps-proxy', area))

const MAP_HEIGHT = 180
const EXACT_ZOOM = 15
// The type colour (--job-icon / --listing-icon from globals.css) at the app's
// area-fill opacities (jobAreaFill / listingAreaFill in src/theme/tokens.js).
const FILL_OPACITY = {job: 0.18, listing: 0.16}
function typeColour(kind: 'job' | 'listing') {
  const colour = getComputedStyle(document.documentElement).getPropertyValue('--' + kind + '-icon').trim()
  return {stroke: colour, fill: colour, fillOpacity: FILL_OPACITY[kind]}
}

type Point = {lat: number; lng: number}
type Bounds = {north: number; south: number; east: number; west: number}
type Overlay = {setMap(map: unknown): void}
type MapView = {fitBounds(bounds: Bounds, padding?: number): void; setCenter(point: Point): void; setZoom(zoom: number): void}
type Maps = {
  Map: new (element: HTMLElement, options: object) => MapView
  Marker: new (options: object) => Overlay
  Circle: new (options: object) => Overlay
  Polygon: new (options: object) => Overlay
}

const toPoint = (p: MapPoint): Point => ({lat: p.latitude, lng: p.longitude})

function boundsAround(centre: MapPoint, radiusM: number): Bounds {
  // Same framing as the app: the circle fills most of the preview.
  const latDelta = (radiusM * 1.3) / 111000
  const lngDelta = latDelta / Math.max(Math.cos((centre.latitude * Math.PI) / 180), 0.2)
  return {north: centre.latitude + latDelta, south: centre.latitude - latDelta, east: centre.longitude + lngDelta, west: centre.longitude - lngDelta}
}

function boundsOf(points: MapPoint[]): Bounds {
  const lats = points.map(p => p.latitude), lngs = points.map(p => p.longitude)
  const pad = (span: number) => Math.max(span * 0.3, 0.002)
  const north = Math.max(...lats), south = Math.min(...lats), east = Math.max(...lngs), west = Math.min(...lngs)
  return {north: north + pad(north - south), south: south - pad(north - south), east: east + pad(east - west), west: west - pad(east - west)}
}

// Resolves an area's suburb centre; `undefined` while still looking.
function useAreaCentroid(query: string | null) {
  const [state, setState] = useState<{query: string | null; point: MapPoint | null | undefined}>({query: null, point: undefined})
  useEffect(() => {
    if (!query) return
    let live = true
    // Any failure ends as null, which areaCentre turns into the rounded
    // server point or nothing.
    lookUpAreaCentre(query).catch(() => null).then(point => { if (live) setState({query, point: point || null}) })
    return () => { live = false }
  }, [query])
  if (!query) return null
  return state.query === query ? state.point : undefined
}

export type LocationMapProps = {
  location: DisplayLocation | null
  kind?: 'job' | 'listing'
  // Small muted line directly under the map (and under the fallback).
  note?: string | null
  // Shown instead when no map can be drawn: no location, the area lookup
  // failed with no rounded point, or Google Maps is unavailable.
  fallback?: ReactNode
}

export function LocationMap({location, kind = 'job', note, fallback = null}: LocationMapProps) {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
  const element = useRef<HTMLDivElement>(null)
  const [maps, setMaps] = useState<Maps>()
  const [failed, setFailed] = useState(false)
  const isArea = location?.mode === 'area'
  const centroid = useAreaCentroid(isArea && !location.polygon ? location.areaQuery : null)

  const polygon = location?.polygon || null
  let centre: MapPoint | null = null
  if (location?.mode === 'area') centre = centroid === undefined ? null : areaCentre(location, centroid)
  else if (location) centre = {latitude: location.lat, longitude: location.lng}
  const drawable = !!location && (!!polygon || !!centre)
  const geometry = drawable ? mapGeometryKey(location, centre, kind) : ''
  // One Google map per frame element, kept across renders: page refreshes hand
  // in new location objects, which used to rebuild the whole map (a flicker).
  const view = useRef<{element: HTMLElement; map: MapView} | null>(null)

  useEffect(() => {
    if (!maps || !element.current || !location || !geometry || (!polygon && !centre)) return
    const colour = typeColour(kind)
    if (view.current?.element !== element.current) {
      view.current = {element: element.current, map: new maps.Map(element.current, {
        center: centre ? toPoint(centre) : toPoint(polygon![0]),
        zoom: EXACT_ZOOM,
        // A preview: no pan, zoom, controls or clickable places.
        disableDefaultUI: true,
        gestureHandling: 'none',
        keyboardShortcuts: false,
        clickableIcons: false,
        draggable: false,
      })}
    }
    const map = view.current.map
    const overlays: Overlay[] = []
    if (polygon) {
      overlays.push(new maps.Polygon({map, paths: polygon.map(toPoint), strokeColor: colour.stroke, strokeWeight: 2, fillColor: colour.fill, fillOpacity: colour.fillOpacity, clickable: false}))
      map.fitBounds(boundsOf(location.mode === 'exact' && centre ? [...polygon, centre] : polygon), 0)
    } else if (location.mode === 'area' && centre) {
      overlays.push(new maps.Circle({map, center: toPoint(centre), radius: location.radiusM, strokeColor: colour.stroke, strokeWeight: 1.5, fillColor: colour.fill, fillOpacity: colour.fillOpacity, clickable: false}))
      map.fitBounds(boundsAround(centre, location.radiusM), 0)
    } else if (centre) {
      // A plain pin: the map may have been framing something else before.
      map.setCenter(toPoint(centre))
      map.setZoom(EXACT_ZOOM)
    }
    if (location.mode === 'exact' && centre) overlays.push(new maps.Marker({map, position: toPoint(centre), clickable: false, title: location.label}))
    return () => overlays.forEach(o => o.setMap(null))
    // geometry stands in for location, polygon, centre and kind (new objects
    // on every render): redraw only when what's drawn changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maps, geometry])

  const noteLine = note ? <p className="muted location-map-note">{note}</p> : null
  if (!location) return fallback
  // Still looking up the suburb centre (cached after the first time). Nothing
  // yet, like the app: an empty frame read as a blank green map (E2E Dec 2026).
  if (isArea && centroid === undefined) return null
  if (!drawable || !key || failed) return fallback

  const label = location.mode === 'area' ? areaLabel(location) : location.label
  return <div className="location-map" role="group" aria-label={'Location map. ' + label}>
    <Script
      id="job-google-maps"
      src={'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key)}
      onReady={() => {
        const api = (window as Window & {google?: {maps?: Maps}}).google?.maps
        if (api?.Map && api.Circle && api.Polygon) setMaps(api)
        else setFailed(true)
      }}
      onError={() => setFailed(true)}
    />
    <div ref={element} className="location-map-frame" aria-hidden="true" style={{height: MAP_HEIGHT}}/>
    <p className="location-map-caption">{location.mode === 'area' ? <Crosshair size={14} aria-hidden="true"/> : <MapPin size={14} aria-hidden="true" className="location-map-pin"/>}<span>{label}</span></p>
    {noteLine}
  </div>
}
