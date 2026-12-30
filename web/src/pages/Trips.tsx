import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { dayKey, duration, time, useApi, type Vehicle } from '../api'
import FleetMap from '../map'
import { Loading, Problem, Simulated } from '../ui'

type Trip = { start: string; end: string; from: string | null; to: string | null; km: number; minutes: number; avg: number; max: number }
type Stop = { start: string; end: string; place: string | null; minutes: number; idle: number }
type Point = [number, number, number, string, number]

export default function Trips() {
  const [params, setParams] = useSearchParams()
  const { data: vehicles } = useApi<Vehicle[]>('vehicles')
  const id = Number(params.get('vehicle')) || vehicles?.find((v) => v.device)?.id || vehicles?.[0]?.id
  const day = params.get('day') || dayKey(new Date())
  const set = (v: Record<string, string>) => setParams({ vehicle: String(id ?? ''), day, ...v }, { replace: true })
  const move = (days: number) => { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + days); set({ day: dayKey(d) }) }
  const from = new Date(day + 'T00:00'), to = new Date(day + 'T00:00')
  to.setDate(to.getDate() + 1)
  const range = `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`
  const trips = useApi<Trip[]>(id ? `vehicles/${id}/trips?${range}` : null)
  const track = useApi<Point[]>(id ? `vehicles/${id}/track?${range}` : null)
  const stops = useApi<Stop[]>(id ? `vehicles/${id}/stops?${range}` : null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const vehicle = vehicles?.find((v) => v.id === id)

  const trip = chosen === null ? null : trips.data?.[chosen] ?? null
  const all = useMemo(() => (track.data ?? []).map((p): [number, number] => [p[0], p[1]]), [track.data])
  const points = useMemo(() => {
    const list = track.data ?? []
    return trip ? list.filter((p) => +new Date(p[3]) >= +new Date(trip.start) && +new Date(p[3]) <= +new Date(trip.end)) : list
  }, [track.data, trip])
  const highlight = useMemo(() => trip ? points.map((p): [number, number] => [p[0], p[1]]) : [], [points, trip])
  useEffect(() => { setChosen(null) }, [id, day])
  useEffect(() => { setAt(0); setPlaying(false) }, [points])
  useEffect(() => {
    if (!playing) return
    // Any trip plays back in about 25 seconds.
    const step = Math.max(1, Math.round(points.length / 250))
    const timer = setInterval(() => setAt((n) => { if (n + step >= points.length - 1) { setPlaying(false); return points.length - 1 } return n + step }), 100)
    return () => clearInterval(timer)
  }, [playing, points])

  const now = points[Math.min(at, points.length - 1)]
  const marker = useMemo(() => now && vehicle ? [{ id: 'playback', name: vehicle.name, type: vehicle.type, colour: vehicle.colour, lat: now[0], lon: now[1], course: now[4], status: now[2] >= 5 ? 'moving' as const : 'stopped' as const }] : [], [now, vehicle])
  if (!vehicles) return <Loading />

  return (
    <div className="flex h-full flex-col-reverse md:flex-row">
      <section className="flex min-h-0 flex-1 flex-col bg-white md:w-[340px] md:flex-none md:border-r md:border-line">
        <div className="grid gap-3 border-b border-line p-4">
          <h1 className="flex items-center gap-2 text-2xl font-bold">Trips and routes{vehicle?.device?.is_simulated && <Simulated />}</h1>
          <select aria-label="Vehicle" className="input" value={id ?? ''} onChange={(e) => set({ vehicle: e.target.value })}>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}{v.plate ? `, ${v.plate}` : ''}</option>)}</select>
          <div className="flex gap-1">
            <button aria-label="Previous day" onClick={() => move(-1)} className="grid size-[42px] shrink-0 place-items-center rounded-lg border border-line hover:bg-ground"><ChevronLeft size={18} /></button>
            <input aria-label="Day" type="date" className="input" value={day} max={dayKey(new Date())} onChange={(e) => e.target.value && set({ day: e.target.value })} />
            <button aria-label="Next day" disabled={day >= dayKey(new Date())} onClick={() => move(1)} className="grid size-[42px] shrink-0 place-items-center rounded-lg border border-line hover:bg-ground disabled:opacity-40"><ChevronRight size={18} /></button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {(trips.error || track.error) && <div className="p-4"><Problem>{trips.error || track.error}</Problem></div>}
          {!trips.data && !trips.error && <Loading />}
          {trips.data?.length === 0 && <p className="p-5 text-muted">No trips on this day. Short moves under 500 m are left out.</p>}
          {!!trips.data?.length && <p className="border-b border-line px-4 py-3 font-semibold">{trips.data.length} {trips.data.length === 1 ? 'trip' : 'trips'}, {Math.round(trips.data.reduce((s, t) => s + t.km, 0))} km, {duration(trips.data.reduce((s, t) => s + t.minutes, 0))} driving</p>}
          <ul>{trips.data?.map((t, i) => (
            <li key={t.start} className="border-b border-line">
              <button aria-pressed={chosen === i} onClick={() => setChosen(chosen === i ? null : i)} className={`w-full px-4 py-3 text-left ${chosen === i ? 'bg-sign-tint' : 'hover:bg-ground'}`}>
                <span className="grid grid-cols-[52px_1fr] gap-x-2">
                  <span className="font-semibold tabular-nums">{time(t.start)}</span><span>{t.from ?? 'Unknown place'}</span>
                  <span className="font-semibold tabular-nums">{time(t.end)}</span><span>{t.to ?? 'Unknown place'}</span>
                </span>
                <span className="mt-1 block text-sm text-muted">{t.km} km, {duration(t.minutes)}, average {t.avg}, top {t.max} km/h</span>
              </button>
            </li>
          ))}</ul>
          {!!stops.data?.length && <><h2 className="px-4 pb-1 pt-5 font-bold">Stops</h2><ul>{stops.data.map((s) => <li key={s.start} className="border-b border-line px-4 py-2.5"><span className="flex justify-between gap-3"><span>{s.place ?? 'Unknown place'}</span><strong className="whitespace-nowrap">{duration(s.minutes)}</strong></span><span className="text-sm text-muted">{time(s.start)} to {time(s.end)}{s.idle > 0 ? `, engine running ${duration(s.idle)}` : ''}</span></li>)}</ul></>}
        </div>
      </section>
      <div className="relative h-[46%] shrink-0 md:h-auto md:flex-1">
        <FleetMap label="Trip route" track={all} highlight={highlight} vehicles={marker} fitKey={`${id}:${day}:${chosen}:${all.length > 0}`} />
        {points.length > 1 && now && (
          <div className="absolute inset-x-3 bottom-8 flex items-center gap-3 rounded-xl bg-white p-2 pr-4 shadow-lg md:inset-x-auto md:left-1/2 md:w-[520px] md:-translate-x-1/2">
            <button onClick={() => { if (at >= points.length - 1) setAt(0); setPlaying(!playing) }} aria-label={playing ? 'Pause' : 'Play the route'} className="grid size-10 shrink-0 place-items-center rounded-lg bg-sign text-white hover:bg-sign-deep">{playing ? <Pause size={18} /> : <Play size={18} />}</button>
            <input type="range" aria-label="Position in the route" min={0} max={points.length - 1} value={Math.min(at, points.length - 1)} onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)) }} className="min-w-0 flex-1 accent-sign" />
            <span className="whitespace-nowrap text-right text-sm font-semibold tabular-nums">{time(now[3])}, {now[2]} km/h</span>
          </div>
        )}
      </div>
    </div>
  )
}
