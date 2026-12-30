import { Activity, ArrowLeft, Crosshair, Fuel, Navigation, Route as RouteIcon, UserRound } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ago, dateTime, duration, time, useApi, type LiveVehicle, type Sample, type Status } from '../api'
import type { LiveData } from '../App'
import { VehiclePicture } from '../art'
import { concern, Dial, METRICS, read, show, stale } from '../dials'
import FleetMap from '../map'
import { until } from './DriverProfile'
import { euro } from './Records'
import { useTruckPopup } from './TruckPopup'
import { LinkButton, Empty, Loading, Page, Plate, Problem, Simulated, StatusLabel, useCanEdit, useSession } from '../ui'

const FILTERS: [string, string, Status[]][] = [
  ['all', 'All', []], ['moving', 'Moving', ['moving']], ['parked', 'Parked', ['stopped', 'idle']], ['offline', 'Offline', ['offline', 'waiting', 'none']],
]

export default function Live({ live }: { live: { data?: LiveData; error?: string } }) {
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState('all')
  const [follow, setFollow] = useState(true)
  const selected = Number(params.get('vehicle')) || null
  const select = (id: number | null) => { setFollow(true); setParams(id ? { vehicle: String(id) } : {}) }
  const canEdit = useCanEdit()
  const vehicles = live.data?.vehicles
  const hover = useTruckPopup(vehicles ?? [])
  const shown = useMemo(() => {
    const wanted = FILTERS.find((f) => f[0] === filter)![2]
    return (vehicles ?? []).filter((v) => !wanted.length || wanted.includes(v.status))
  }, [vehicles, filter])
  const onMap = useMemo(() => (vehicles ?? []).filter((v) => v.fix && (v.id === selected || shown.includes(v))).map((v) => ({ id: v.id, name: v.name, lat: v.fix!.lat, lon: v.fix!.lon, course: v.fix!.course, speed: v.fix!.speed, status: v.status, type: v.type, colour: v.colour })), [vehicles, shown, selected])
  const current = vehicles?.find((v) => v.id === selected)
  // The road behind the chosen vehicle: its last two hours.
  const [since, setSince] = useState(0)
  useEffect(() => { setSince(Date.now() - 2 * 3600000) }, [selected])
  const past = useApi<Sample[]>(selected && since ? `vehicles/${selected}/telemetry?from=${encodeURIComponent(new Date(since).toISOString())}&to=${encodeURIComponent(new Date(since + 47 * 3600000).toISOString())}` : null, 12000)
  const trail = useMemo(() => (past.data ?? []).map((p): [number, number] => [p.lat, p.lon]), [past.data])

  if (!vehicles) return live.error ? <Page title="Live tracking"><Problem>{live.error}</Problem></Page> : <Loading />
  if (!vehicles.length) return (
    <Page title="Live tracking">
      <Empty title="Put your first vehicle on the map">
        <p>Connect a GPS tracker, or use a phone as one to try it today.</p>
        {canEdit && <LinkButton to="/devices/new">Connect a device</LinkButton>}
      </Empty>
    </Page>
  )
  return (
    <div className="flex h-full flex-col-reverse md:flex-row">
      {hover.popup}
      <section aria-label="Vehicles" className="flex min-h-0 flex-1 flex-col bg-white md:w-[360px] md:flex-none md:border-r md:border-line">
        {live.error && <div className="p-3 pb-0"><Problem>{live.error}</Problem></div>}
        {current ? <Details key={current.id} v={current} onBack={() => select(null)} /> : <>
          <h1 className="sr-only">Live tracking</h1>
          <div className="grid grid-cols-4 border-b border-line" role="group" aria-label="Show">
            {FILTERS.map(([key, label, statuses]) => (
              <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)} className={`flex flex-col items-center border-b-[3px] pb-2 pt-3 transition-colors ${filter === key ? 'border-sign bg-sign-tint' : 'border-transparent hover:bg-ground'}`}>
                <span className="text-2xl font-extrabold leading-none tabular-nums">{vehicles.filter((v) => !statuses.length || statuses.includes(v.status)).length}</span><span className="mt-1 text-sm">{label}</span>
              </button>
            ))}
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {shown.map((v) => (
              <li key={v.id} className="border-b border-line">
                <button onClick={() => { hover.close(); select(v.id) }} onPointerEnter={(e) => { if (e.pointerType === 'mouse') hover.onHover(v.id, e.currentTarget.getBoundingClientRect()) }} onPointerLeave={() => hover.onHover(null)} className="pick grid w-full grid-cols-[92px_1fr] items-center gap-3 px-3 py-2.5 text-left hover:bg-ground">
                  <VehiclePicture v={v} moving={v.status === 'moving'} className="h-[58px]" />
                  <span className="min-w-0">
                    <span className="flex items-baseline justify-between gap-2"><span className="truncate font-bold">{v.name}</span>{v.status === 'moving' && <span className="whitespace-nowrap font-extrabold tabular-nums">{v.fix!.speed}<span className="text-xs font-semibold text-muted"> km/h</span></span>}</span>
                    <span className="flex items-center gap-1 truncate text-sm"><UserRound size={14} className="shrink-0 text-sign" aria-label="Driver" />{v.driver ?? 'No driver'}</span>
                    <span className="block truncate text-sm text-muted">{v.place ?? 'No position yet'}</span>
                    <span className="flex items-center justify-between gap-2 text-sm"><StatusLabel status={v.status} />{v.fix?.fuel !== undefined && <span className="inline-flex items-center gap-1 text-muted" title="Fuel level"><Fuel size={14} aria-label="Fuel" />{v.fix.fuel}%</span>}{v.simulated && <Simulated />}</span>
                  </span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="p-5 text-muted">No vehicles in this group right now.</li>}
          </ul>
        </>}
      </section>
      <div className="relative h-[46%] shrink-0 md:h-auto md:flex-1">
        <FleetMap label="Vehicles on the map" vehicles={onMap} selected={selected} onHover={hover.onHover} onSelect={(id) => { hover.close(); select(id as number) }} track={selected ? trail : []} highlight={selected ? trail : []} follow={!!current?.fix && follow} onFollowEnd={() => setFollow(false)} fitKey={`${filter}:${selected}`} />
        {current?.fix && <button aria-pressed={follow} onClick={() => setFollow(!follow)} className={`absolute left-3 top-3 inline-flex h-10 items-center gap-2 rounded-lg px-3 font-semibold shadow-md ${follow ? 'bg-sign text-white' : 'bg-white text-ink'}`}><Crosshair size={18} className={follow && current.status === 'moving' ? 'breathing' : ''} />{follow ? `Following ${current.name}` : 'Follow'}</button>}
      </div>
    </div>
  )
}

export type Info = {
  driver: { id: number; name: string } | null
  today: { km: number; trips: number; minutes: number; max: number } | null
  job: { reference: string; customer: string; cargo: string | null; pickup: string; dropoff: string; status: string; due_at: string | null; driver: string | null; estimate: { km: number; eta: string; progress: number } | null } | null
  due: { what: string; on: string }[]; device: { id: number; model: string; identifier: string; sim_operator: string | null; sim_number: string | null } | null
  alerts: { id: number; title: string; place: string | null; happened_at: string }[]; consumption: number | null; costs: number | null
}

const Block = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="mt-5"><h2 className="mb-1.5 font-bold">{title}</h2>{children}</section>
const Rows = ({ rows }: { rows: [string, React.ReactNode][] }) => <dl className="border-t border-line">{rows.map(([k, val]) => <div key={k} className="flex justify-between gap-4 border-b border-line py-2"><dt className="text-muted">{k}</dt><dd className="min-w-0 break-words text-right font-semibold">{val}</dd></div>)}</dl>

function Details({ v, onBack }: { v: LiveVehicle; onBack: () => void }) {
  const { session } = useSession()
  const f = v.fix, company = session.user!.company.speed_limit
  const range = useMemo(() => { const a = new Date(); a.setHours(0, 0, 0, 0); const b = new Date(a); b.setDate(b.getDate() + 1); return `from=${encodeURIComponent(a.toISOString())}&to=${encodeURIComponent(b.toISOString())}` }, [])
  const { data: info, error } = useApi<Info>(`vehicles/${v.id}/details?${range}`)
  const job = info?.job
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <button onClick={onBack} className="-ml-2 mb-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 font-semibold text-sign hover:bg-sign-tint"><ArrowLeft size={18} />All vehicles</button>
      <VehiclePicture v={v} moving={v.status === 'moving'} className="mb-3 h-28" />
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold">{v.name}</h1>{v.plate && <Plate>{v.plate}</Plate>}{v.simulated && <Simulated />}</div>
      <p className="flex flex-wrap items-center gap-x-3"><StatusLabel status={v.status} /><span className="text-muted">{v.place ?? 'Place unknown'}</span></p>
      {error && <div className="mt-3"><Problem>{error}</Problem></div>}
      {f && stale(v) && <p className="mt-2 rounded-lg bg-warn-tint px-3 py-2 text-sm font-semibold text-idle">Last values received, {ago(v.fixedAt)}</p>}
      {f && <div className="my-3 flex items-center gap-3">
        <div className="w-32 shrink-0"><Dial label="Speed" unit="km/h" value={f.speed} max={130} mark={v.limit ?? company} alarm={!!concern(v, 'speed', company)} /></div>
        <ul className="grid flex-1 gap-1.5">
          {METRICS.filter((m) => !['speed', 'load'].includes(m.key) && read(f, m.key) !== undefined).map((m) => <li key={m.key} className="flex items-center gap-2 text-sm"><m.icon size={17} className="shrink-0 text-sign" /><span className="flex-1 text-muted">{m.label}</span><strong className={`whitespace-nowrap tabular-nums ${concern(v, m.key, company) ? 'text-stop' : ''}`}>{show(read(f, m.key)!, m.key)} {m.unit}</strong></li>)}
          {f.rpm === undefined && <li className="text-sm text-muted">This tracker sends no engine data.</li>}
        </ul>
      </div>}
      <div className="mb-4 flex flex-wrap gap-2">
        <LinkButton to={`/telematics?vehicle=${v.id}`} small><Activity size={16} />Telematics</LinkButton>
        <LinkButton to={`/trips?vehicle=${v.id}`} tone="plain" small><RouteIcon size={16} />Trips</LinkButton>
        {/* Phones have no mouse for the popup, so they get a way to the driver. */}
        {info?.driver && <span className="md:hidden"><LinkButton to={`/drivers?driver=${info.driver.id}`} tone="plain" small><UserRound size={16} />Driver</LinkButton></span>}
        {f && <LinkButton to={`https://www.google.com/maps/dir/?api=1&destination=${f.lat},${f.lon}`} tone="plain" small><Navigation size={16} />Directions</LinkButton>}
      </div>
      {info && <>
        <Block title="Current job">{job ? <div className="rounded-xl border border-line p-3">
          <p className="font-bold">{job.pickup} to {job.dropoff}</p><p className="text-sm">{job.customer}, {job.reference}{job.cargo ? `. ${job.cargo}` : ''}</p>
          {job.driver && job.driver !== v.driver && <p className="text-sm">Driver for this job: <strong>{job.driver}</strong></p>}
          {job.estimate ? <><div className="mt-2 h-2 overflow-hidden rounded-full bg-ground"><div className="h-full bg-moving" style={{ width: `${job.estimate.progress}%` }} /></div><p className="mt-1 text-sm">About {job.estimate.km} km left, arrival around {time(job.estimate.eta)} (rough estimate)</p></> : <p className="text-sm font-semibold text-stopped">{job.status === 'planned' ? 'Planned, not started' : 'On the way'}</p>}
          {job.due_at && <p className="text-sm text-muted">Due {dateTime(job.due_at)}</p>}</div> : <p className="text-muted">No shipment for this vehicle.</p>}</Block>
        {info.today && <Block title="Today"><dl className="grid grid-cols-2 gap-3 rounded-xl bg-ground p-3">{[['Distance', `${info.today.km} km`], ['Driving', duration(info.today.minutes)], ['Trips', info.today.trips], ['Top speed', `${info.today.max} km/h`]].map(([k, x]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="text-lg font-extrabold tabular-nums">{x}</dd></div>)}</dl></Block>}
        <Block title="Vehicle"><Rows rows={[['Make and model', v.makeModel ?? 'Not noted'], ['Speed limit', `${v.limit ?? company} km/h`], ...(info.consumption ? [['Usual consumption', `${info.consumption} l per 100 km`] as [string, string]] : []), ...(info.costs != null ? [['Costs, last 30 days', euro(info.costs)] as [string, string]] : [])]} /></Block>
        {info.due.length > 0 && <Block title="Service and papers"><Rows rows={info.due.map((x) => [x.what, until(x.on)])} /></Block>}
      </>}
      <Block title="GPS tracker"><Rows rows={[
        ['Model', v.tracker ?? 'None'], ...(info?.device ? [['ID', <span className="font-mono text-sm">{info.device.identifier}</span>], ['SIM card', info.device.sim_operator ?? info.device.sim_number ?? 'Not noted']] as [string, React.ReactNode][] : []),
        ['Last position', ago(v.fixedAt)], ['Last heard', ago(v.seenAt)], ['Ignition', f?.ignition == null ? 'Not reported' : f.ignition ? 'On' : 'Off'],
        ...(f?.battery != null ? [['Tracker battery', `${f.battery}%`] as [string, string]] : []), ...(f?.satellites != null ? [['Satellites', String(f.satellites)] as [string, string]] : []),
      ]} /></Block>
      {!!info?.alerts.length && <Block title="Latest alerts"><ul className="border-t border-line">{info.alerts.map((a) => <li key={a.id} className="border-b border-line py-2"><strong>{a.title}</strong><span className="block text-sm text-muted">{dateTime(a.happened_at)}{a.place ? `, ${a.place}` : ''}</span></li>)}</ul></Block>}
    </div>
  )
}
