import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, LngLatBoundsLike, Map as MapInstance } from 'maplibre-gl'
// Vite does not find the map's worker by itself, so bundle it and say where it is.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useRef, useState } from 'react'
import type { Status } from './api'
import { topView } from './art'
import { STATUS, useSession } from './ui'

export type MapVehicle = { id: number | string; name: string; lat: number; lon: number; course: number; status: Status; type?: string; colour?: string | null; speed?: number }
export type Circle = { id: number | string; name: string; lat: number; lon: number; radius: number }
export type Pin = { lat: number; lon: number; label: string; color?: string }
maplibregl.setWorkerUrl(workerUrl)

type Props = {
  vehicles?: MapVehicle[]; selected?: number | string | null; onSelect?: (id: number | string) => void
  /** The mouse rests on a vehicle, or null once it leaves. */
  onHover?: (id: number | string | null, rect?: DOMRect) => void
  track?: [number, number][]; highlight?: [number, number][]; circles?: Circle[]; pins?: Pin[]
  onClick?: (lat: number, lon: number) => void
  /** The view refits only when this value changes, so live updates never move the map. */
  fitKey?: string; label: string
  /** Keep the chosen vehicle in the middle until the person drags the map. */
  follow?: boolean; onFollowEnd?: () => void
  /** A single point to mark, such as the moment under the pointer in a chart. */
  spot?: { lat: number; lon: number } | null
}

/** Positions arrive every few seconds, so a marker rolls to each new one instead of jumping. */
type Rolling = { marker: maplibregl.Marker; look: string; angle: number; from: [number, number]; to: [number, number]; start: number }
const ROLL_MS = 4600
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const line = (points: [number, number][] = []) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: points.map(([lat, lon]) => [lon, lat]) } })
function ring(c: Circle) {
  const points = Array.from({ length: 65 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI
    return [c.lon + (c.radius / (111320 * Math.cos((c.lat * Math.PI) / 180))) * Math.sin(a), c.lat + (c.radius / 110574) * Math.cos(a)]
  })
  return { type: 'Feature' as const, properties: { name: c.name }, geometry: { type: 'Polygon' as const, coordinates: [points] } }
}

export default function FleetMap({ vehicles = [], selected, onSelect, onHover, track, highlight, circles, pins, onClick, fitKey = '', label, follow, onFollowEnd, spot }: Props) {
  const { session } = useSession()
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapInstance>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const markers = useRef(new Map<number | string, Rolling>())
  const pinMarkers = useRef<maplibregl.Marker[]>([])
  const handlers = useRef({ onSelect, onHover, onClick, onFollowEnd })
  handlers.current = { onSelect, onHover, onClick, onFollowEnd }
  const chosen = useRef<{ id?: number | string | null; follow?: boolean }>({})
  chosen.current = { id: selected, follow }

  useEffect(() => {
    let instance: MapInstance
    try {
      instance = new maplibregl.Map({ container: box.current!, style: session.app.mapStyle, center: [12.2, 43.2], zoom: 5.2, attributionControl: { compact: true }, dragRotate: false })
    } catch { setFailed(true); return }
    instance.touchZoomRotate.disableRotation()
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    instance.on('load', () => {
      const empty = { type: 'FeatureCollection' as const, features: [] }
      for (const id of ['circles', 'track', 'highlight']) instance.addSource(id, { type: 'geojson', data: empty })
      instance.addLayer({ id: 'circles-fill', type: 'fill', source: 'circles', paint: { 'fill-color': '#2458a6', 'fill-opacity': 0.12 } })
      instance.addLayer({ id: 'circles-line', type: 'line', source: 'circles', paint: { 'line-color': '#2458a6', 'line-width': 2 } })
      instance.addLayer({ id: 'track', type: 'line', source: 'track', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#7fa997', 'line-width': 4 } })
      instance.addLayer({ id: 'highlight', type: 'line', source: 'highlight', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#005a36', 'line-width': 5 } })
      setReady(true)
    })
    instance.on('click', (e) => handlers.current.onClick?.(e.lngLat.lat, e.lngLat.lng))
    // From far away the icons shrink, so neighbours do not cover each other.
    const size = () => box.current?.style.setProperty('--truck', String(Math.min(1, Math.max(0.6, 0.6 + (instance.getZoom() - 6) * 0.1))))
    instance.on('zoom', size); size()
    instance.on('dragstart', () => { handlers.current.onFollowEnd?.(); handlers.current.onHover?.(null) })
    instance.on('zoomstart', () => handlers.current.onHover?.(null))
    map.current = instance
    let frame = 0
    const roll = (now: number) => {
      for (const [id, r] of markers.current) {
        const t = Math.min(1, (now - r.start) / ROLL_MS)
        const at: [number, number] = [r.from[0] + (r.to[0] - r.from[0]) * t, r.from[1] + (r.to[1] - r.from[1]) * t]
        if (t < 1 || r.start) r.marker.setLngLat(at)
        if (t === 1) r.start = 0
        else if (chosen.current.follow && chosen.current.id === id && !instance.isMoving()) instance.setCenter(at)
      }
      frame = requestAnimationFrame(roll)
    }
    frame = requestAnimationFrame(roll)
    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(box.current!)
    return () => { cancelAnimationFrame(frame); observer.disconnect(); markers.current.clear(); pinMarkers.current = []; instance.remove(); map.current = null; setReady(false) }
  }, [session.app.mapStyle])

  useEffect(() => {
    if (!map.current) return
    const seen = new Set<number | string>()
    for (const v of vehicles) {
      seen.add(v.id)
      let r = markers.current.get(v.id)
      const here: [number, number] = [v.lon, v.lat]
      if (!r) {
        const el = document.createElement('button')
        el.type = 'button'
        el.innerHTML = '<div class="pulse"></div><div class="body"></div><div class="tag"><i></i><span></span></div>'
        el.addEventListener('click', (e) => { e.stopPropagation(); handlers.current.onSelect?.(v.id) })
        el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !e.buttons) handlers.current.onHover?.(v.id, el.getBoundingClientRect()) })
        el.addEventListener('pointerleave', () => handlers.current.onHover?.(null))
        r = { marker: new maplibregl.Marker({ element: el }).setLngLat(here).addTo(map.current), look: '', angle: v.course, from: here, to: here, start: 0 }
        markers.current.set(v.id, r)
      }
      if (r.to[0] !== here[0] || r.to[1] !== here[1]) {
        const now = r.marker.getLngLat()
        // A long jump is a gap in the data, not a drive.
        const far = Math.abs(now.lng - here[0]) + Math.abs(now.lat - here[1]) > 0.05
        r.from = far || still() ? here : [now.lng, now.lat]; r.to = here; r.start = performance.now()
      }
      const el = r.marker.getElement()
      const [pulse, body, tag] = el.children as unknown as HTMLElement[]
      const look = `${v.type}${v.colour}`
      if (r.look !== look) { body.innerHTML = topView(v.type ?? 'truck', v.colour); r.look = look }
      // Turn the short way round, so 350 to 10 degrees is a 20 degree turn.
      r.angle += ((v.course - r.angle + 540) % 360 + 360) % 360 - 180
      body.style.transform = `rotate(${r.angle}deg)`
      el.classList.add('truck-marker')
      el.classList.toggle('selected', v.id === selected)
      el.classList.toggle('moving', v.status === 'moving')
      el.setAttribute('aria-label', `${v.name}, ${STATUS[v.status].label}`)
      pulse.style.background = (tag.children[0] as HTMLElement).style.background = STATUS[v.status].color
      tag.children[1].textContent = v.speed != null && v.status === 'moving' ? `${v.name}, ${v.speed} km/h` : v.name
    }
    for (const [id, r] of markers.current) if (!seen.has(id)) { r.marker.remove(); markers.current.delete(id) }
  }, [vehicles, selected, ready])

  useEffect(() => { if (ready) map.current?.getSource<GeoJSONSource>('track')?.setData(line(track)) }, [track, ready])
  useEffect(() => { if (ready) map.current?.getSource<GeoJSONSource>('highlight')?.setData(line(highlight)) }, [highlight, ready])
  useEffect(() => { if (ready) map.current?.getSource<GeoJSONSource>('circles')?.setData({ type: 'FeatureCollection', features: (circles ?? []).map(ring) }) }, [circles, ready])
  useEffect(() => {
    if (!spot || !map.current) return
    const el = document.createElement('div')
    el.className = 'map-spot'
    const m = new maplibregl.Marker({ element: el }).setLngLat([spot.lon, spot.lat]).addTo(map.current)
    return () => { m.remove() }
  }, [spot?.lat, spot?.lon, ready])
  useEffect(() => {
    pinMarkers.current.forEach((m) => m.remove())
    pinMarkers.current = map.current ? (pins ?? []).map((p) => {
      const m = new maplibregl.Marker({ color: p.color ?? '#005a36' }).setLngLat([p.lon, p.lat]).addTo(map.current!)
      m.getElement().setAttribute('aria-label', p.label)
      m.getElement().title = p.label
      return m
    }) : []
  }, [pins, ready])

  useEffect(() => {
    if (!ready || !map.current) return
    const picked = vehicles.find((v) => v.id === selected)
    if (picked && (follow || !track?.length)) { map.current.flyTo({ center: [picked.lon, picked.lat], zoom: Math.max(map.current.getZoom(), 12), duration: 900 }); return }
    const points: [number, number][] = highlight?.length ? highlight : track?.length ? track
      : [...vehicles.map((v): [number, number] => [v.lat, v.lon]), ...(pins ?? []).map((p): [number, number] => [p.lat, p.lon]), ...(circles ?? []).map((c): [number, number] => [c.lat, c.lon])]
    if (!points.length) return
    const lats = points.map((p) => p[0]), lons = points.map((p) => p[1])
    const min = (a: number[]) => a.reduce((x, y) => Math.min(x, y)), max = (a: number[]) => a.reduce((x, y) => Math.max(x, y))
    const bounds: LngLatBoundsLike = [[min(lons), min(lats)], [max(lons), max(lats)]]
    map.current.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 500 })
    // Only on fitKey, see the prop's comment.
  }, [fitKey, ready, follow])

  return <div className="relative h-full w-full bg-[#e6ebe8]"><div ref={box} role="region" aria-label={label} className="h-full w-full" />{failed && <p className="absolute inset-0 grid place-items-center p-6 text-center">This browser cannot draw the map. Turn on hardware acceleration, or try another browser.</p>}</div>
}
