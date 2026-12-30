import { useMemo, useState } from 'react'
import { dayKey, saveCsv, useApi } from '../api'
import { Button, Loading, Page, Problem, Table } from '../ui'
import { euro, kg } from './Records'

type Row = { id: number; name: string; plate: string | null; km: number; trips: number; hours: number; max: number | null; speeding: number; fuel: number | null }
type More = {
  vehicles: { id: number; name: string; speeding: number; zones: number; idle: number | null; maintenance: number | null; costs: number | null; litres: number }[]
  shipments: { started: number; delivered: number; late: number }; materials: { name: string; in: number; out: number; loads: number }[]
  drivers: { name: string; days: number; driving: number; work: number; km: number; checks: number }[]; money: { sales: number; purchases: number; costs: number } | null
}
type Report = { vehicles: Row[]; daily: { at: string; km: number }[] }

export default function Reports() {
  const [days, setDays] = useState(7)
  const range = useMemo(() => {
    const from = new Date(), to = new Date()
    from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - days + 1); to.setHours(24, 0, 0, 0)
    return { from, to }
  }, [days])
  const { data, error } = useApi<Report>(`reports/fleet?from=${encodeURIComponent(range.from.toISOString())}&to=${encodeURIComponent(range.to.toISOString())}`)
  const daily = useMemo(() => {
    const total = new Map<string, number>()
    for (let i = 0; i < days; i++) { const d = new Date(range.from); d.setDate(d.getDate() + i); total.set(dayKey(d), 0) }
    for (const t of data?.daily ?? []) { const k = dayKey(new Date(t.at)); if (total.has(k)) total.set(k, total.get(k)! + t.km) }
    return [...total]
  }, [data, days, range])
  const peak = Math.max(1, ...daily.map((d) => d[1]))
  const sum = (k: 'km' | 'trips' | 'hours' | 'speeding' | 'fuel') => (data?.vehicles ?? []).reduce((s, r) => s + (r[k] ?? 0), 0)
  const download = () => {
    saveCsv(`fleet-${dayKey(range.from)}-${days}-days`, [['Vehicle', 'Plate', 'Distance km', 'Trips', 'Driving hours', 'Top speed km/h', 'Speeding alerts', 'Estimated fuel l'], ...data!.vehicles.map((r) => [r.name, r.plate, r.km, r.trips, r.hours, r.max, r.speeding, r.fuel])])
  }
  const label = (k: string) => new Date(k + 'T12:00').toLocaleDateString('en-GB', days <= 7 ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short' })
  return (
    <Page title="Reports" action={<div className="no-print flex flex-wrap gap-2">{[7, 30].map((d) => <Button key={d} small tone={days === d ? 'main' : 'plain'} aria-pressed={days === d} onClick={() => setDays(d)}>Last {d} days</Button>)}<Button small tone="plain" disabled={!data} onClick={download}>Download CSV</Button><Button small tone="plain" onClick={() => window.print()}>Print</Button></div>}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data && <>
        <dl className="card mb-6 grid grid-cols-2 md:grid-cols-4">{([['Distance', Math.round(sum('km')).toLocaleString('en-GB'), 'km'], ['Driving time', Math.round(sum('hours')).toLocaleString('en-GB'), 'h'], ['Trips', sum('trips'), ''], ['Fuel, estimated', Math.round(sum('fuel')).toLocaleString('en-GB'), 'l']] as const).map(([k, v, u]) => <div key={k} className="p-4"><dt className="text-muted">{k}</dt><dd className="text-3xl font-extrabold tabular-nums">{v}<span className="ml-1 text-base font-semibold text-muted">{u}</span></dd></div>)}</dl>
        <section className="card mb-6 p-5">
          <h2 className="mb-5 text-lg font-bold">Kilometres per day</h2>
          <ol className="flex h-44 items-end gap-[3px] md:gap-2">{daily.map(([k, km], i) => (
            <li key={k} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${label(k)}: ${Math.round(km)} km`}>
              <span className={`mb-1 text-xs font-semibold tabular-nums ${days > 7 ? 'sr-only' : ''}`}>{km > 0 ? Math.round(km).toLocaleString('en-GB') : ''}</span>
              <span className="w-full max-w-16 rounded-t bg-sign" style={{ height: `${(km / peak) * 75}%`, minHeight: km > 0 ? 3 : 0 }} />
              <span className="mt-1.5 h-5 whitespace-nowrap border-t border-line text-xs text-muted">{days <= 7 || i % 7 === 0 ? label(k) : '\u00a0'}</span>
            </li>
          ))}</ol>
        </section>
        <Table><thead><tr><th>Vehicle</th><th className="!text-right">Distance</th><th className="!text-right">Trips</th><th className="!text-right">Driving</th><th className="!text-right">Top speed</th><th className="!text-right">Speeding alerts</th><th className="!text-right">Fuel, estimated</th></tr></thead>
          <tbody>{data.vehicles.map((r) => <tr key={r.id}><td><strong>{r.name}</strong></td><td className="num">{r.km} km</td><td className="num">{r.trips}</td><td className="num">{r.hours} h</td><td className="num">{r.max != null ? `${r.max} km/h` : 'n/a'}</td><td className={`num ${r.speeding ? 'font-bold text-stop' : ''}`}>{r.speeding}</td><td className="num">{r.fuel != null ? `${r.fuel} l` : ''}</td></tr>)}</tbody></Table>
        {days > 8 && <p className="mt-3 text-sm text-muted">Top speed is available for the 7-day report only.</p>}
        <p className="mt-3 text-sm text-muted">Fuel is worked out from distance and each vehicle’s usual consumption. It is not a sensor reading.</p>
      </>}
      <Business days={days} range={range} fleet={data?.vehicles} />
    </Page>
  )
}

function Section({ title, onSave, children }: { title: string; onSave: () => void; children: React.ReactNode }) {
  return <section className="mt-10"><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-bold">{title}</h2><Button small tone="plain" className="no-print" onClick={onSave}>Download CSV</Button></div>{children}</section>
}

function Business({ days, range, fleet }: { days: number; range: { from: Date; to: Date }; fleet?: Row[] }) {
  const { data, error } = useApi<More>(`reports/business?from=${encodeURIComponent(range.from.toISOString())}&to=${encodeURIComponent(range.to.toISOString())}`)
  if (!data) return <div className="mt-8"><Problem>{error}</Problem></div>
  const file = (name: string) => `${name}-${dayKey(range.from)}-${days}-days`
  const hours = (id: number) => fleet?.find((f) => f.id === id)?.hours ?? 0
  // Driving time as a share of all hours in the period.
  const used = (id: number) => Math.round(hours(id) / (days * 24) * 100)
  const m = data.money
  return <>
    <Section title="How vehicles are used" onSave={() => saveCsv(file('vehicle-use'), [['Vehicle', 'Driving share %', 'Engine idling h', 'Speeding alerts', 'Geofence alerts', ...(m ? ['Fuel bought l', 'Costs EUR', 'Maintenance EUR'] : [])], ...data.vehicles.map((v) => [v.name, used(v.id), v.idle, v.speeding, v.zones, ...(m ? [v.litres, v.costs, v.maintenance] : [])])])}>
      <Table><thead><tr><th>Vehicle</th><th className="!text-right">Driving share</th><th className="!text-right">Engine idling</th><th className="!text-right">Speeding</th><th className="!text-right">Geofences</th>{m && <><th className="!text-right">Fuel bought</th><th className="!text-right">Costs</th><th className="!text-right">Maintenance</th></>}</tr></thead>
        <tbody>{data.vehicles.map((v) => <tr key={v.id}><td><strong>{v.name}</strong></td><td className="num">{used(v.id)}%</td><td className="num">{v.idle != null ? `${v.idle} h` : 'n/a'}</td><td className="num">{v.speeding}</td><td className="num">{v.zones}</td>{m && <><td className="num">{v.litres} l</td><td className="num">{euro(v.costs ?? 0)}</td><td className="num">{euro(v.maintenance ?? 0)}</td></>}</tr>)}</tbody></Table>
      <p className="mt-2 text-sm text-muted">Driving share compares driving time with all {days * 24} hours in the period, nights included.</p></Section>
    <Section title="Shipments" onSave={() => saveCsv(file('shipments'), [['Started', 'Delivered', 'Delivered late'], [data.shipments.started, data.shipments.delivered, data.shipments.late]])}>
      <dl className="card grid grid-cols-3">{[['Started', data.shipments.started], ['Delivered', data.shipments.delivered], ['Of those, late', data.shipments.late]].map(([k, v]) => <div key={k} className="p-4"><dt className="text-muted">{k}</dt><dd className="text-3xl font-extrabold tabular-nums">{v}</dd></div>)}</dl></Section>
    {data.materials.length > 0 && <Section title="Material in and out" onSave={() => saveCsv(file('materials'), [['Material', 'Loads', 'In kg', 'Out kg'], ...data.materials.map((x) => [x.name, x.loads, x.in, x.out])])}>
      <Table><thead><tr><th>Material</th><th className="!text-right">Loads</th><th className="!text-right">In</th><th className="!text-right">Out</th></tr></thead><tbody>{data.materials.map((x) => <tr key={x.name}><td><strong>{x.name}</strong></td><td className="num">{x.loads}</td><td className="num">{kg(x.in)}</td><td className="num">{kg(x.out)}</td></tr>)}</tbody></Table></Section>}
    {data.drivers.length > 0 && <Section title="Drivers, from imported driver cards" onSave={() => saveCsv(file('drivers'), [['Driver', 'Days with data', 'Driving h', 'Other work h', 'Distance km', 'Points to check'], ...data.drivers.map((x) => [x.name, x.days, x.driving, x.work, x.km, x.checks])])}>
      <Table><thead><tr><th>Driver</th><th className="!text-right">Days with data</th><th className="!text-right">Driving</th><th className="!text-right">Other work</th><th className="!text-right">Distance</th><th className="!text-right">Points to check</th></tr></thead><tbody>{data.drivers.map((x) => <tr key={x.name}><td><strong>{x.name}</strong></td><td className="num">{x.days}</td><td className="num">{x.driving} h</td><td className="num">{x.work} h</td><td className="num">{x.km} km</td><td className={`num ${x.checks ? 'font-bold text-stop' : ''}`}>{x.checks}</td></tr>)}</tbody></Table></Section>}
    {m && <Section title="Money, before VAT" onSave={() => saveCsv(file('money'), [['Sales EUR', 'Purchases EUR', 'Vehicle costs EUR'], [m.sales, m.purchases, m.costs]])}>
      <dl className="card grid sm:grid-cols-3">{[['Sales invoiced', m.sales], ['Material bought', m.purchases], ['Vehicle costs', m.costs]].map(([k, v]) => <div key={k} className="p-4"><dt className="text-muted">{k}</dt><dd className="text-2xl font-extrabold tabular-nums">{euro(v as number)}</dd></div>)}</dl></Section>}
  </>
}
