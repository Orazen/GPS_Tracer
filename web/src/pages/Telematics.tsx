import { Camera, MapPin, User } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ago, time, useApi, type LiveVehicle, type Sample } from '../api'
import type { LiveData } from '../App'
import { SPOTS, VehicleArt, VehiclePicture } from '../art'
import { Chart, concern, Dial, METRICS, read, show, stale, type Key } from '../dials'
import FleetMap from '../map'
import { Empty, LinkButton, Loading, Page, Plate, Problem, Simulated, StatusLabel, useCanEdit, useSession } from '../ui'

const RANGES = [3, 12, 24]

export default function Telematics({ live }: { live: { data?: LiveData; error?: string } }) {
  const [params, setParams] = useSearchParams()
  const canEdit = useCanEdit()
  const vehicles = live.data?.vehicles
  if (!vehicles) return live.error ? <Page title="Telematics"><Problem>{live.error}</Problem></Page> : <Loading />
  if (!vehicles.length) return <Page title="Telematics"><Empty title="No vehicle data yet"><p>Speed, fuel and engine values appear here once a tracker is connected.</p>{canEdit && <LinkButton to="/devices/new">Connect a tracker</LinkButton>}</Empty></Page>
  const v = vehicles.find((x) => x.id === Number(params.get('vehicle'))) ?? vehicles.find((x) => x.fix?.rpm !== undefined) ?? vehicles.find((x) => x.fix) ?? vehicles[0]
  return (
    <Page title="Telematics">
      <Problem>{live.error}</Problem>
      <div role="group" aria-label="Choose a vehicle" className="-mx-4 mb-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-2 pt-1 md:mx-0 md:px-1">
        {vehicles.map((x) => (
          <button key={x.id} aria-pressed={x.id === v.id} onClick={() => setParams({ vehicle: String(x.id) }, { replace: true })}
            className={`pick w-40 shrink-0 snap-start rounded-xl border bg-white p-2 text-left ${x.id === v.id ? 'border-sign outline-2 outline-sign' : 'border-line hover:border-sign'}`}>
            <VehiclePicture v={x} moving={x.status === 'moving'} className="mb-1.5 h-16" />
            <span className="flex justify-between gap-1 px-0.5 font-bold"><span className="truncate">{x.name}</span>{x.status === 'moving' && <span className="whitespace-nowrap tabular-nums">{x.fix!.speed}<span className="text-xs font-semibold text-muted"> km/h</span></span>}</span>
            <span className="px-0.5 text-sm"><StatusLabel status={x.status} /></span>
          </button>
        ))}
      </div>
      <Dashboard key={v.id} v={v} />
    </Page>
  )
}

function Dashboard({ v }: { v: LiveVehicle }) {
  const { session } = useSession()
  const canEdit = useCanEdit()
  const company = session.user!.company.speed_limit
  const [metric, setMetric] = useState<Key>('speed')
  const [hours, setHours] = useState(3)
  const [at, setAt] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  // The window stays open at the end, so refreshing keeps the same address and the chart does not blink.
  const path = useMemo(() => {
    const from = Date.now() - hours * 3600000
    return `vehicles/${v.id}/telemetry?from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(from + 47 * 3600000).toISOString())}`
  }, [v.id, hours])
  const history = useApi<Sample[]>(path, 20000)
  const samples = history.data ?? []
  const f = v.fix, limit = v.limit ?? company
  const m = METRICS.find((x) => x.key === metric)!
  const enough = samples.filter((s) => read(s, metric) !== undefined).length > 1
  const spot = at === null ? null : samples[Math.min(at, samples.length - 1)]
  const trail = useMemo(() => samples.map((s): [number, number] => [s.lat, s.lon]), [history.data])
  const here = useMemo(() => f ? [{ id: v.id, name: v.name, lat: f.lat, lon: f.lon, course: f.course, status: v.status, type: v.type, colour: v.colour, speed: f.speed }] : [], [v])
  const missing = METRICS.filter((x) => read(f, x.key) === undefined)
  const spots = SPOTS[v.type] ?? SPOTS.truck
  const points: [Key, { x: number; y: number } | undefined][] = [['rpm', spots.engine], ['fuel', spots.fuel], ['power', spots.battery], ['speed', spots.wheels]]

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section className="card flex flex-col overflow-hidden" aria-label={v.name}>
        <div className="relative flex flex-1 flex-col justify-center bg-gradient-to-b from-[#eaf1ed] to-[#d5e0da]">
          {v.photo ? <img src={v.photo} alt={v.name} className="h-56 w-full flex-1 object-cover md:h-64" /> : (
            <div className="relative mx-auto w-full max-w-[540px] px-4 pb-3 pt-14">
              <div className="relative">
                <VehicleArt type={v.type} colour={v.colour} moving={v.status === 'moving'} road className="w-full" />
                {points.map(([key, p]) => {
                  const x = METRICS.find((q) => q.key === key)!, n = read(f, key)
                  return p && n !== undefined && (
                    <button key={key} onClick={() => setMetric(key)} aria-label={`Show ${x.label.toLowerCase()}, now ${show(n, key)} ${x.unit}`} aria-pressed={metric === key} className="hotspot" style={{ left: `${p.x / 3.2}%`, top: `${p.y / 1.32}%` }}>
                      <span className="hotspot-dot"><x.icon size={15} /></span><span className="hotspot-tip">{show(n, key)} {x.unit}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          {canEdit && <LinkButton to={`/vehicles?edit=${v.id}`} tone="plain" small className="!absolute right-3 top-3"><Camera size={16} />{v.photo ? 'Change photo' : 'Add photo'}</LinkButton>}
        </div>
        <div className="p-4">
          <div className="flex flex-wrap items-center gap-2"><h2 className="text-2xl font-bold">{v.name}</h2>{v.plate && <Plate>{v.plate}</Plate>}{v.simulated && <Simulated />}<span className="ml-auto"><StatusLabel status={v.status} /></span></div>
          <p className="text-muted">{[v.makeModel, v.tracker].filter(Boolean).join(', ')}</p>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1"><span className="inline-flex items-center gap-1.5"><MapPin size={16} className="text-sign" />{v.place ?? 'No position yet'}, {ago(v.fixedAt)}</span><span className="inline-flex items-center gap-1.5"><User size={16} className="text-sign" />{v.driver ?? 'No driver'}</span></p>
        </div>
      </section>

      <section className="card flex flex-col p-4" aria-label="Values now">
        {f && stale(v) && <p className="mb-3 rounded-lg bg-warn-tint px-3 py-2 font-semibold text-idle">Last values received, {ago(v.fixedAt)}</p>}
        <div className="mb-3 flex justify-center gap-6">
          <Dial label="Speed" unit="km/h" value={f?.speed} max={130} mark={limit} alarm={!!concern(v, 'speed', company)} />
          {f?.rpm !== undefined && <Dial label="Engine" unit="rpm" value={f.rpm} max={v.type === 'truck' ? 2500 : 5000} />}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {METRICS.filter((x) => read(f, x.key) !== undefined).map((x) => {
            const n = read(f, x.key)!, warn = concern(v, x.key, company)
            return (
              <button key={x.key} aria-pressed={metric === x.key} onClick={() => setMetric(x.key)} className={`tile rounded-xl border p-2.5 text-left ${metric === x.key ? 'border-sign bg-sign-tint' : 'border-line hover:border-sign'}`}>
                <span className="flex items-center gap-1.5 text-sm text-muted"><x.icon size={16} className="text-sign" />{x.label}</span>
                <span className="block text-xl font-extrabold leading-tight tabular-nums">{show(n, x.key)}<span className="ml-1 text-sm font-semibold text-muted">{x.unit}</span></span>
                {x.unit === '%' && <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line"><span className={`block h-full rounded-full transition-[width] duration-700 ${warn ? 'bg-stop' : 'bg-sign'}`} style={{ width: `${n}%` }} /></span>}
                {warn && <span className="text-sm font-semibold text-stop">{warn}</span>}
              </button>
            )
          })}
        </div>
        {f && missing.length > 0 && <details open={missing.length > 3} className="mt-3 text-sm text-muted"><summary className="font-semibold text-sign">{missing.length} {missing.length === 1 ? 'value is' : 'values are'} not sent by this tracker</summary><ul className="mt-1 grid gap-1">{missing.map((x) => <li key={x.key}><strong className="text-ink">{x.label}.</strong> {x.about}</li>)}</ul></details>}
        {!f && <p className="text-muted">No data yet. {canEdit && 'Connect a tracker to see live values.'}</p>}
      </section>

      <section className="card p-4 lg:col-span-2" aria-label="History">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold"><m.icon size={19} className="text-sign" />{m.label}{v.simulated && <Simulated />}</h2>
          <div className="flex items-center gap-1" role="group" aria-label="Time range">
            {RANGES.map((h) => <button key={h} aria-pressed={hours === h} onClick={() => { setHours(h); setAt(null) }} className={`h-9 rounded-lg px-3 text-sm font-semibold ${hours === h ? 'bg-sign text-white' : 'text-sign hover:bg-sign-tint'}`}>{h} hours</button>)}
          </div>
        </div>
        <Problem>{history.error}</Problem>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            {enough ? <Chart samples={samples} metric={metric} limit={metric === 'speed' ? limit : undefined} at={at} onAt={setAt} />
              : <p className="grid h-[230px] place-items-center rounded-lg bg-ground p-6 text-center text-muted">{!history.data && !history.error ? 'Loading…' : read(f, metric) === undefined ? `This tracker does not send ${m.label.toLowerCase()}. ${m.about}` : 'Nothing recorded in this period.'}</p>}
            {enough && <button onClick={() => setTable(!table)} aria-expanded={table} className="mt-1 text-sm font-semibold text-sign underline underline-offset-2">{table ? 'Hide table' : 'Show as table'}</button>}
            {enough && table && <div className="mt-2 max-h-60 overflow-y-auto rounded-lg border border-line"><table className="w-full text-sm tabular-nums"><thead><tr className="text-left text-muted"><th className="px-3 py-1.5 font-semibold">Time</th><th className="px-3 py-1.5 text-right font-semibold">{m.label} ({m.unit})</th></tr></thead><tbody>{samples.filter((_, i) => i % Math.max(1, Math.floor(samples.length / 48)) === 0).map((s) => <tr key={s.at} className="border-t border-line"><td className="px-3 py-1">{time(s.at)}</td><td className="px-3 py-1 text-right">{read(s, metric) === undefined ? 'Not sent' : show(read(s, metric)!, metric)}</td></tr>)}</tbody></table></div>}
          </div>
          <div>
            <div className="h-[230px] overflow-hidden rounded-lg"><FleetMap label={`Where ${v.name} was`} vehicles={here} highlight={trail} track={trail} spot={spot} fitKey={`${v.id}:${hours}:${trail.length > 0}`} /></div>
            <p className="mt-1 text-sm text-muted">Move along the chart to see where the vehicle was.</p>
          </div>
        </div>
      </section>
    </div>
  )
}
