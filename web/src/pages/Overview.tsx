import { ArrowRight, Bell, CalendarClock, CheckCircle2, MapPinned, Package, Scale } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { date, dateTime, dayKey, time, useApi, type LiveVehicle, type Status } from '../api'
import type { LiveData } from '../App'
import { useTruckPopup } from './TruckPopup'
import FleetMap from '../map'
import { LinkButton, Loading, Page, Plate, Problem, STATUS } from '../ui'
import { euro, kg, type Named } from './Records'

type Data = {
  status: Partial<Record<Status, number>>; due: { on: string; what: string; who: string; to: string }[]; unread: number
  alerts: { id: number; title: string; place: string | null; happened_at: string; vehicle: Named | null }[]
  shipments: { planned: number; in_transit: number; delivered: number }
  appointments: { id: number; starts_at: string; direction: string; status: string; plate: string | null; partner: Named; material: Named | null }[]
  yard: { open: number; in: number; out: number }; stock: (Named & { on_hand: number; reserved: number })[]
  money: { toReceive: number; toPay: number; overdue: number } | null
}
const ORDER: Status[] = ['moving', 'idle', 'stopped', 'offline', 'waiting', 'none']

function Card({ title, to, link, children, className = '' }: { title: string; to: string; link: string; children: React.ReactNode; className?: string }) {
  return <section className={`card p-5 ${className}`}><div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="text-lg font-bold">{title}</h2><Link to={to} className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-sign underline-offset-2 hover:underline">{link}<ArrowRight size={15} /></Link></div>{children}</section>
}

export default function Overview({ live }: { live: { data?: LiveData } }) {
  const go = useNavigate()
  const from = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString() }, [])
  const { data, error } = useApi<Data>(`overview?from=${encodeURIComponent(from)}`, 20000)
  const hover = useTruckPopup(live.data?.vehicles ?? [])
  const markers = useMemo(() => (live.data?.vehicles ?? []).filter((v): v is LiveVehicle & { fix: NonNullable<LiveVehicle['fix']> } => !!v.fix).map((v) => ({ id: v.id, name: v.name, type: v.type, colour: v.colour, lat: v.fix.lat, lon: v.fix.lon, course: v.fix.course, status: v.status })), [live.data])
  if (!data) return error ? <Page title="Overview"><Problem>{error}</Problem></Page> : <Loading />
  const total = Object.values(data.status).reduce((s, n) => s + n, 0)
  const today = dayKey(new Date())
  if (!total && !data.stock.length) return <Page title="Overview"><section className="card p-6"><h2 className="mb-2 text-xl font-bold">Start here</h2><ol className="grid gap-3">{[['/vehicles', 'Add a vehicle'], ['/devices/new', 'Connect a GPS device or a phone'], ['/stock', 'Add the materials you trade'], ['/partners', 'Add customers and suppliers']].map(([to, l]) => <li key={to}><Link className="font-semibold text-sign underline underline-offset-2" to={to}>{l}</Link></li>)}</ol></section></Page>
  return (
    <Page title="Overview" action={<LinkButton to="/live"><MapPinned size={17} />Live tracking</LinkButton>}>
      {hover.popup}
      <Problem>{error}</Problem>
      <section className="card mb-6 overflow-hidden md:grid md:grid-cols-[1fr_1.5fr]">
        <div className="p-5"><h2 className="text-lg font-bold">Fleet right now</h2><p className="mt-1 text-5xl font-extrabold tabular-nums text-moving">{data.status.moving ?? 0}<span className="ml-2 text-lg font-semibold text-ink">of {total} moving</span></p>
          <div className="mt-4 flex h-3 gap-[2px] overflow-hidden rounded" aria-hidden>{ORDER.filter((s) => data.status[s]).map((s) => <span key={s} style={{ flex: data.status[s], background: STATUS[s].color }} />)}</div>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1">{ORDER.filter((s) => data.status[s]).map((s) => <li key={s} className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: STATUS[s].color }} />{STATUS[s].label}<strong className="ml-auto tabular-nums">{data.status[s]}</strong></li>)}</ul></div>
        <div className="h-64 border-t border-line md:h-auto md:min-h-80 md:border-l md:border-t-0"><FleetMap label="Fleet map" vehicles={markers} onHover={hover.onHover} onSelect={(id) => go(`/live?vehicle=${id}`)} fitKey={`overview:${markers.length}`} /></div>
      </section>
      <dl className="card mb-6 grid grid-cols-2 md:grid-cols-4">{([[Package, 'On the way', data.shipments.in_transit, `${data.shipments.planned} planned, ${data.shipments.delivered} delivered today`, '/shipments'], [Scale, 'Trucks on the yard', data.yard.open, `${kg(data.yard.in)} in, ${kg(data.yard.out)} out today`, '/loads'], [CalendarClock, 'Appointments today', data.appointments.length, `${data.appointments.filter((a) => a.status === 'arrived').length} arrived`, '/appointments'], [Bell, 'New alerts', data.unread, data.unread ? 'Not read yet' : 'All read', '/alerts']] as const).map(([Icon, k, v, sub, to]) => <Link to={to} key={k} className="block p-4 hover:bg-ground"><dt className="flex items-center gap-2 text-muted"><Icon size={17} />{k}</dt><dd><span className="block text-3xl font-extrabold tabular-nums">{v}</span><span className="text-sm">{sub}</span></dd></Link>)}</dl>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="Running out soon" to="/documents" link="Documents">{data.due.length ? <ul>{data.due.slice(0, 6).map((d, i) => <li key={i} className="border-b border-line last:border-0"><Link to={d.to} className="flex justify-between gap-3 py-2 hover:underline"><span><strong>{d.who}</strong>, {d.what}</span><span className={`whitespace-nowrap ${d.on < today ? 'font-bold text-stop' : ''}`}>{date(d.on)}</span></Link></li>)}</ul> : <p className="flex items-center gap-2"><CheckCircle2 size={18} className="text-moving" />Nothing in the next 60 days.</p>}</Card>
        <Card title="Trucks expected today" to="/appointments" link="Appointments">{data.appointments.length ? <ul>{data.appointments.map((a) => <li key={a.id} className="flex items-center gap-3 border-b border-line py-2 last:border-0"><strong className="w-12 tabular-nums">{time(a.starts_at)}</strong><span className="min-w-0 flex-1">{a.partner.name}<span className="block text-sm text-muted">{a.direction === 'in' ? 'Brings' : 'Collects'} {a.material?.name.toLowerCase() ?? 'material'}{a.status === 'arrived' ? ', arrived' : ''}</span></span>{a.plate && <Plate>{a.plate}</Plate>}</li>)}</ul> : <p className="text-muted">No trucks planned for today.</p>}</Card>
        <Card title="Stock on the yard" to="/stock" link="Inventory">{data.stock.length ? <ul>{data.stock.map((m) => <li key={m.id} className="flex justify-between border-b border-line py-2 last:border-0"><span>{m.name}{m.reserved > 0 && <span className="block text-sm text-muted">{kg(m.reserved)} reserved</span>}</span><strong className="tabular-nums">{kg(m.on_hand)}</strong></li>)}</ul> : <p className="text-muted">No materials yet.</p>}</Card>
        <Card title="Latest alerts" to="/alerts" link="Alerts">{data.alerts.length ? <ul>{data.alerts.map((a) => <li key={a.id} className="border-b border-line py-2 last:border-0"><strong>{a.vehicle?.name}</strong>: {a.title}<span className="block text-sm text-muted">{dateTime(a.happened_at)}{a.place ? `, ${a.place}` : ''}</span></li>)}</ul> : <p className="text-muted">No new alerts.</p>}</Card>
        {data.money && <Card title="Open money" to="/sales?tab=invoices" link="Invoice records" className="lg:col-span-2"><dl className="grid gap-3 sm:grid-cols-3">{[['Customers owe you', data.money.toReceive], ['Of that overdue', data.money.overdue], ['You owe suppliers', data.money.toPay]].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className={`text-2xl font-extrabold tabular-nums ${k === 'Of that overdue' && v ? 'text-stop' : ''}`}>{euro(v as number)}</dd></div>)}</dl></Card>}
      </div>
    </Page>
  )
}
