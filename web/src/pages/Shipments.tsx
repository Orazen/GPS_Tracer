import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, ApiError, date, dateTime, time, useApi, type Place, type VehicleRef, type Vehicle, type Driver } from '../api'
import PlacePicker from '../PlacePicker'
import type { Load } from './Loads'
import { Button, Confirm, Copy, Empty, Field, LinkButton, Loading, Modal, Page, Problem, useCanEdit } from '../ui'

type Shipment = { id: number; reference: string; customer: string; cargo: string | null; pickup: string; dropoff: string; vehicle_id: number | null; status: string; due_at: string | null; delivered_at: string | null; received_by: string | null; tracking_token: string; vehicle: VehicleRef | null; driver: { name: string } | null; estimate: { km: number; eta: string; progress: number } | null }
const LABEL: Record<string, string> = { planned: 'Planned', in_transit: 'On the way', delivered: 'Delivered', cancelled: 'Cancelled' }

export default function Shipments() {
  const { data, error, reload } = useApi<Shipment[]>('shipments', 15000)
  const vehicles = useApi<Vehicle[]>('vehicles')
  const drivers = useApi<Driver[]>('drivers')
  const [params, setParams] = useSearchParams()
  const load = useApi<Load>(params.get('load') ? `loads/${params.get('load')}` : null)
  const [tab, setTab] = useState('open')
  const [adding, setAdding] = useState(false)
  const [delivering, setDelivering] = useState<Shipment | null>(null)
  const [removing, setRemoving] = useState<Shipment | null>(null)
  const [problem, setProblem] = useState('')
  const canEdit = useCanEdit()
  const update = async (s: Shipment, values: object) => { try { setProblem(''); await api(`shipments/${s.id}`, 'PUT', values) } catch (e) { setProblem((e as Error).message) } reload() }
  const add = canEdit && <Button onClick={() => setAdding(true)}>New shipment</Button>
  const rank: Record<string, number> = { in_transit: 0, planned: 1 }
  const list = (data ?? []).filter((s) => (tab === 'open') === (s.status in rank)).sort((a, b) => (rank[a.status] ?? 2) - (rank[b.status] ?? 2))

  return (
    <Page title="Shipments" action={data?.length ? add : null}>
      <Problem>{error || problem}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="No shipments yet"><p>Create one, assign a vehicle, and send your customer a link to follow it.</p>{add}</Empty>}
      {!!data?.length && <>
        <div className="mb-4 flex gap-1" role="group" aria-label="Show">{[['open', 'Open'], ['done', 'Finished']].map(([k, l]) => <Button key={k} small tone={tab === k ? 'main' : 'quiet'} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</Button>)}</div>
        {!list.length && <p className="text-muted">Nothing here right now.</p>}
        <ul className="grid gap-3">{list.map((s) => {
          const late = s.status !== 'delivered' && s.due_at && (s.estimate ? new Date(s.estimate.eta) > new Date(s.due_at) : new Date(s.due_at) < new Date())
          return (
            <li key={s.id} className="card p-4 md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-lg font-bold">{s.pickup} to {s.dropoff}</h2><p>{s.customer}, {s.reference}{s.cargo ? `. ${s.cargo}` : ''}</p></div>
                <span className={`font-bold ${s.status === 'in_transit' ? 'text-moving' : s.status === 'planned' ? 'text-stopped' : 'text-muted'}`}>{LABEL[s.status]}</span>
              </div>
              {s.estimate && <div className="mt-3"><div className="h-2 overflow-hidden rounded-full bg-ground" role="progressbar" aria-label="Distance covered" aria-valuenow={s.estimate.progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-moving" style={{ width: `${s.estimate.progress}%` }} /></div><p className="mt-1.5 text-sm">About {s.estimate.km} km left. Arrival around {time(s.estimate.eta)}, a rough estimate.</p></div>}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                {canEdit && s.status === 'planned'
                  ? <label className="flex items-center gap-2 text-sm">Vehicle<select className="input !h-9 !w-40" value={s.vehicle_id ?? ''} onChange={(e) => update(s, { vehicle_id: Number(e.target.value) || null })}><option value="">None</option>{vehicles.data?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
                  : <span className="text-sm">{s.vehicle?.name ?? 'No vehicle'}</span>}
                {s.driver && <span className="text-sm">{s.driver.name}</span>}
                {s.status === 'delivered' ? <span className="text-sm">Delivered {dateTime(s.delivered_at)}{s.received_by ? `, received by ${s.received_by}` : ''}</span> : s.due_at && <span className={`text-sm ${late ? 'font-bold text-stop' : ''}`}>Due {date(s.due_at)}, {time(s.due_at)}{late ? (s.estimate ? ', likely late' : ', overdue') : ''}</span>}
                <span className="ml-auto flex flex-wrap gap-2">
                  {canEdit && s.status === 'planned' && <><Button small tone="quiet" className="!text-stop" onClick={() => setRemoving(s)}>Delete</Button><Button small onClick={() => update(s, { status: 'in_transit' })}>Start</Button></>}
                  {canEdit && s.status === 'in_transit' && <Button small onClick={() => setDelivering(s)}>Mark delivered</Button>}
                  {s.status !== 'cancelled' && <><Copy text={`${location.origin}/track/${s.tracking_token}`} label="Copy customer link" /><LinkButton small tone="quiet" to={`/track/${s.tracking_token}`}>Preview</LinkButton></>}
                </span>
              </div>
            </li>
          )
        })}</ul>
      </>}
      {(adding || load.data) && canEdit && <NewShipment load={load.data} drivers={drivers.data ?? []} vehicles={vehicles.data ?? []} onClose={() => { setAdding(false); setParams({}, { replace: true }) }} onDone={() => { setAdding(false); setParams({}, { replace: true }); setTab('open'); reload() }} />}
      {delivering && <Deliver s={delivering} onClose={() => setDelivering(null)} onDone={(received_by) => { update(delivering, { status: 'delivered', received_by }); setDelivering(null) }} />}
      {removing && <Confirm title={`Delete ${removing.reference}?`} text="The shipment and its customer link stop working. This cannot be undone." action="Delete shipment" onClose={() => setRemoving(null)} onConfirm={async () => { await api(`shipments/${removing.id}`, 'DELETE'); reload() }} />}
    </Page>
  )
}

function Deliver({ s, onClose, onDone }: { s: Shipment; onClose: () => void; onDone: (name: string | null) => void }) {
  const [name, setName] = useState('')
  return <Modal title={`${s.reference} delivered?`} onClose={onClose}><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); onDone(name.trim() || null) }}><Field label="Received by" help="Shown to the customer on their tracking page."><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field><div><Button type="submit">Mark delivered</Button></div></form></Modal>
}

function NewShipment({ load, drivers, vehicles, onClose, onDone }: { load?: Load; drivers: Driver[]; vehicles: Vehicle[]; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState({ reference: load?.number ?? '', customer: load?.partner.name ?? '', cargo: load ? `${load.material.name}, ${(load.net_kg ?? 0).toLocaleString('en-GB')} kg` : '', vehicle_id: '', driver_id: '', due_at: '' })
  const [from, setFrom] = useState<Place | null>(null)
  const [to, setTo] = useState<Place | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value })
  const [tried, setTried] = useState(false)
  const send = async () => {
    setTried(true)
    if (!from || !to) return
    setBusy(true); setError(null)
    try {
      await api('shipments', 'POST', { ...v, cargo: v.cargo || null, vehicle_id: Number(v.vehicle_id) || null, driver_id: Number(v.driver_id) || vehicles.find((x) => x.id === Number(v.vehicle_id))?.driver_id || null, load_id: load?.id ?? null, due_at: v.due_at ? new Date(v.due_at).toISOString() : null, pickup: from.label, pickup_lat: from.lat, pickup_lon: from.lon, dropoff: to.label, dropoff_lat: to.lat, dropoff_lon: to.lon })
      onDone()
    } catch (e) { setError(e as ApiError); setBusy(false) }
  }
  const missing = (p: Place | null) => tried && !p ? 'Press Find and pick a place from the list.' : undefined
  return (
    <Modal title="New shipment" onClose={onClose}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); send() }}>
        {error && <Problem>{error.message}</Problem>}
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Customer"><input className="input" required value={v.customer} onChange={set('customer')} /></Field><Field label="Reference"><input className="input" required placeholder="Order or CMR number" value={v.reference} onChange={set('reference')} /></Field></div>
        <PlacePicker label="Pickup" value={from} onChange={setFrom} error={missing(from)} />
        <PlacePicker label="Delivery" value={to} onChange={setTo} error={missing(to)} />
        <Field label="Cargo"><input className="input" placeholder="12 pallets, 8 t" value={v.cargo} onChange={set('cargo')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vehicle"><select className="input" value={v.vehicle_id} onChange={set('vehicle_id')}><option value="">Decide later</option>{vehicles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Driver"><select className="input" value={v.driver_id} onChange={set('driver_id')}><option value="">The vehicle’s driver</option>{drivers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Due"><input className="input" type="datetime-local" value={v.due_at} onChange={set('due_at')} /></Field>
        </div>
        <div><Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create shipment'}</Button></div>
      </form>
    </Modal>
  )
}
