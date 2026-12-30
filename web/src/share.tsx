import { LocateFixed, LoaderCircle, Moon, Navigation, Square, TriangleAlert } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useParams } from 'react-router'
import { ago } from './api'
import { Logo } from './App'
import { InstallCard } from './install'
import { Button, Loading, useSession } from './ui'

const FleetMap = lazy(() => import('./map'))

type Target = { id: number; key: string; name: string }
type Point = { time: number; lat: number; lon: number; speed: number; course: number | null; accuracy: number; battery: number | null }
type Phase = 'off' | 'searching' | 'on' | 'denied' | 'ended'
type State = { target: Target | null; phase: Phase; last: Point | null; sentAt: string | null; waiting: number; awake: boolean }

const MOVING_EVERY = 10, STILL_EVERY = 60, KEEP = 1500
const read = <T,>(name: string, empty: T): T => { try { return JSON.parse(localStorage.getItem(name) ?? '') as T } catch { return empty } }
const write = (name: string, value: unknown) => { try { value === null ? localStorage.removeItem(name) : localStorage.setItem(name, JSON.stringify(value)) } catch { /* private window: works until the page closes */ } }

// Lives outside React, so sharing goes on while the person looks at other pages.
let state: State = { target: null, phase: 'off', last: null, sentAt: null, waiting: 0, awake: true }
let queue: Point[] = []
let previous: Point | null = null
let watch: number | null = null, timer: number | undefined, sending = false, lock: WakeLockSentinel | null = null, battery: number | null = null
const listeners = new Set<() => void>()
const set = (part: Partial<State>) => { state = { ...state, ...part }; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useSharing = () => useSyncExternalStore(subscribe, () => state)
const url = (t: Target) => `/api/phone/${t.id}/${t.key}`

function metres(a: Point, b: Point) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r
  return Math.hypot(x, y) * 6371000
}

function heard(p: GeolocationPosition) {
  if (!state.target) return
  const c = p.coords, before = state.last
  const point: Point = { time: Math.round(p.timestamp / 1000), lat: +c.latitude.toFixed(6), lon: +c.longitude.toFixed(6), speed: 0, course: c.heading != null && c.heading >= 0 ? Math.round(c.heading) : null, accuracy: Math.round(c.accuracy), battery }
  const gap = before ? point.time - before.time : Infinity, far = before ? metres(before, point) : 0
  // Not every phone reports speed (iPhones then say -1). Then work it out, but only from a move larger than the GPS error.
  if (!previous || point.time - previous.time > 60) previous = before
  const step = previous ? metres(previous, point) : 0, took = previous ? point.time - previous.time : 0
  if (c.speed != null && c.speed >= 0) point.speed = Math.round(c.speed * 3.6)
  else if (took > 0 && took < 300 && step > Math.max(20, c.accuracy)) point.speed = Math.round(Math.min(step / took * 3.6, 200))
  if (!previous || took >= 5 || step > Math.max(20, c.accuracy)) previous = point
  if (before && gap < (point.speed >= 5 || far > Math.max(25, c.accuracy) ? MOVING_EVERY : STILL_EVERY)) return state.phase === 'on' ? undefined : set({ phase: 'on' })
  queue = [...queue, point].slice(-KEEP); write('share-queue', queue)
  set({ phase: 'on', last: point, waiting: queue.length })
  flush()
}

async function flush() {
  const target = state.target
  if (sending || !target || !queue.length || !navigator.onLine) return
  sending = true
  try {
    const part = queue.slice(0, 50)
    const response = await fetch(url(target), { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ points: part }) })
    if (response.status === 404) { stop('ended'); return }
    const done = response.ok ? (await response.json()).sent as number : response.status === 422 ? part.length : 0
    if (done && state.target === target) {
      queue = queue.slice(done); write('share-queue', queue)
      set({ waiting: queue.length, sentAt: response.ok ? new Date().toISOString() : state.sentAt })
      if (queue.length) setTimeout(flush, 200)
    }
  } catch { /* no network: the points stay in the queue */ } finally { sending = false }
}

const failed = (e: GeolocationPositionError) => { if (e.code === e.PERMISSION_DENIED) stop('denied'); else if (state.phase !== 'on') set({ phase: 'searching' }) }
async function stayAwake() {
  if (!state.target || document.hidden || lock) return
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null }); set({ awake: true }) } catch { set({ awake: false }) }
}
const options: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 }
function listen() {
  if (watch !== null) navigator.geolocation.clearWatch(watch)
  watch = navigator.geolocation.watchPosition(heard, failed, options)
}

export function start(target: Target) {
  if (!('geolocation' in navigator)) return set({ phase: 'denied' })
  if (state.target?.id !== target.id) { queue = read<{ id: number }>('share-target', { id: 0 }).id === target.id ? read<Point[]>('share-queue', []) : [] }
  write('share-target', target); write('share-queue', queue)
  previous = null
  set({ target, phase: 'searching', last: null, waiting: queue.length })
  ;(navigator as { getBattery?: () => Promise<{ level: number }> }).getBattery?.().then((b) => { battery = Math.round(b.level * 100) }).catch(() => null)
  listen(); stayAwake(); clearInterval(timer)
  // A phone lying still may report nothing by itself, so ask once a minute. This also sends what is waiting.
  timer = window.setInterval(() => { if (!document.hidden && (!state.last || Date.now() / 1000 - state.last.time >= STILL_EVERY)) navigator.geolocation.getCurrentPosition(heard, failed, options); flush() }, 15000)
}

export function stop(phase: Phase = 'off') {
  if (watch !== null) navigator.geolocation?.clearWatch(watch)
  watch = null; clearInterval(timer); lock?.release().catch(() => null); lock = null; queue = []
  write('share-target', null); write('share-queue', null)
  set({ target: null, phase, last: null, waiting: 0, sentAt: null })
}

// Phones stop a web app that is not on screen. Pick up again the moment it comes back.
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.target) { listen(); stayAwake(); flush() } })
window.addEventListener('online', flush)
const saved = read<Target | null>('share-target', null)
if (saved) start(saved)

export function SharePanel({ target }: { target: Target }) {
  const s = useSharing()
  const mine = s.target?.id === target.id
  const [, tick] = useState(0)
  const [dark, setDark] = useState(false)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(t) }, [])
  if (!mine) return (
    <div className="card overflow-hidden">
      <div className="grid justify-items-center gap-3 p-6 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-sign-tint text-sign"><LocateFixed size={30} /></span>
        <p className="max-w-sm">Your office sees where this phone is until you press Stop.</p>
        {s.phase === 'denied' && <Warn>Location is blocked for this site. Open the browser or phone settings, allow location for TraceTruck, then try again.</Warn>}
        {s.phase === 'ended' && <Warn>This link no longer works. Ask your office for a new one.</Warn>}
        {!window.isSecureContext && <Warn>Phones only share location with a secure address that starts with https.</Warn>}
        <button onClick={() => start(target)} className="flex h-14 w-full max-w-sm items-center justify-center gap-3 rounded-xl bg-sign text-lg font-bold text-white hover:bg-sign-deep"><Navigation size={20} />Share this phone’s location</button>
        <p className="text-sm text-muted">Your phone asks for permission. Choose “Allow”.</p>
      </div>
    </div>
  )
  if (dark) return <DarkScreen onClose={() => setDark(false)} />
  return (
    <div className="card overflow-hidden" aria-live="polite">
      <div className="flex items-center gap-3 border-b border-line p-4">
        {s.phase === 'on' ? <span className="relative grid size-4 shrink-0 place-items-center"><span className="absolute size-4 rounded-full bg-moving/40 motion-safe:animate-ping" /><span className="size-3 rounded-full bg-moving" /></span> : <LoaderCircle size={18} className="shrink-0 animate-spin text-muted" />}
        <p className="grow"><strong className="block text-lg leading-tight">{s.phase === 'on' ? 'Sharing location' : 'Looking for GPS'}</strong><span className="text-sm text-muted">{s.phase !== 'on' ? 'Go near a window or outside. It can take a minute.' : s.waiting > 1 ? `${s.waiting} positions wait for internet. Nothing is lost.` : s.sentAt ? `Last sent ${ago(s.sentAt)}` : 'Sending the first position…'}</span></p>
        <button onClick={() => stop()} className="flex h-11 items-center gap-2 rounded-lg border border-stop px-4 font-bold text-stop hover:bg-stop-tint"><Square size={14} fill="currentColor" />Stop</button>
      </div>
      {s.last && <>
        <div className="h-56"><Suspense fallback={<Loading />}><FleetMap label="Where this phone is" vehicles={[{ id: 'phone', name: target.name, type: 'truck', colour: null, lat: s.last.lat, lon: s.last.lon, course: s.last.course ?? 0, speed: s.last.speed, status: s.last.speed >= 5 ? 'moving' : 'stopped' } as never]} fitKey={String(target.id)} /></Suspense></div>
        <dl className="grid grid-cols-2 divide-x divide-line border-t border-line text-center"><div className="p-3"><dt className="text-sm text-muted">Speed</dt><dd className="text-2xl font-extrabold">{s.last.speed} km/h</dd></div><div className="p-3"><dt className="text-sm text-muted">Accuracy</dt><dd className="text-2xl font-extrabold">{s.last.accuracy} m</dd></div></dl>
      </>}
      <div className="border-t border-line p-4"><Button tone="plain" className="w-full" onClick={() => setDark(true)}><Moon size={18} />Dark screen while driving</Button><p className="mt-2 text-sm text-muted">The screen goes black but sharing continues. Do not press the lock button.</p></div>
      <p className="border-t border-line bg-warn-tint px-4 py-3 text-sm"><strong>Keep TraceTruck open on the screen.</strong> When the phone locks or you open another app, sharing pauses. It continues when you come back.{!s.awake && ' This phone may switch its screen off by itself, so set the screen to stay on.'}</p>
    </div>
  )
}
/** Phones stop a web app when the screen locks. A black page keeps it running without a bright screen. */
function DarkScreen({ onClose }: { onClose: () => void }) {
  const s = useSharing(), tapped = useRef(0)
  const tap = () => { const now = Date.now(); if (now - tapped.current < 700) onClose(); tapped.current = now }
  return createPortal(<button type="button" autoFocus onClick={tap} className="fixed inset-0 z-50 grid touch-manipulation select-none place-items-center bg-black text-center text-[#6f7a74] outline-none"><span><span className="mx-auto mb-3 block size-2.5 rounded-full bg-moving" />{s.phase !== 'on' ? 'Looking for GPS' : s.waiting > 1 ? 'Waiting for internet' : 'Sharing location'}<span className="mt-1 block text-sm">Tap twice to go back</span></span></button>, document.body)
}
const Warn = ({ children }: { children: React.ReactNode }) => <p role="alert" className="flex max-w-sm gap-2 rounded-lg bg-warn-tint px-3 py-2 text-left"><TriangleAlert size={18} className="mt-0.5 shrink-0" /><span>{children}</span></p>

/** Always visible while sharing, so nobody shares without knowing. */
export function SharingPill() {
  const s = useSharing(), { pathname } = useLocation()
  if (!s.target || pathname.startsWith('/phone/') || pathname === `/devices/${s.target.id}`) return null
  return <div role="status" className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full bg-ink py-1.5 pl-4 pr-1.5 text-sm font-semibold text-white shadow-lg md:bottom-5"><span className="size-2.5 rounded-full bg-[#37c98a]" />Sharing this phone<button onClick={() => stop()} className="h-9 rounded-full bg-white px-3.5 font-bold text-ink">Stop</button></div>
}

/** What a driver sees after opening the link. No sign-in. */
export default function PhonePage() {
  const { id, key } = useParams()
  const { session } = useSession()
  const sharing = useSharing().target?.id === Number(id)
  const [info, setInfo] = useState<{ vehicle: string | null; company: string } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let gone = false
    fetch(`/api/phone/${id}/${key}`, { headers: { Accept: 'application/json' } }).then(async (r) => { const d = await r.json(); if (!gone) r.ok ? setInfo(d) : setError(r.status === 404 ? d.message : 'The server is busy. Try again in a minute.') }).catch(() => { if (!gone) setError('No connection to the server. Check your internet.') })
    return () => { gone = true }
  }, [id, key])
  return (
    <div className="min-h-full">
      <header className="flex items-center justify-between bg-sign px-4 py-3 text-white"><Logo name={session.app.name} /></header>
      <main className="mx-auto grid max-w-lg gap-4 p-4">
        {error ? <div className="card grid justify-items-center gap-4 p-6 text-center"><p>{error}</p><Button onClick={() => location.reload()}>Try again</Button></div> : !info ? <Loading /> : <>
          <h1 className="text-2xl font-extrabold leading-tight">{info.vehicle ?? 'This phone'}<span className="block text-base font-normal text-muted">{info.company}</span></h1>
          {!sharing && <InstallCard />}
          <SharePanel target={{ id: Number(id), key: key!, name: info.vehicle ?? 'This phone' }} />
          {sharing && <InstallCard />}
        </>}
      </main>
    </div>
  )
}
