import { LogOut, Navigation } from 'lucide-react'
import { useState } from 'react'
import { api, date, dateTime, time, useApi } from '../api'
import { VehicleArt } from '../art'
import { Button, Form, Loading, Modal, Plate, Problem } from '../ui'
import { InstallButton } from '../install'

type Job = { id: number; reference: string; customer: string; cargo: string | null; pickup: string; pickup_lat: number; pickup_lon: number; dropoff: string; dropoff_lat: number; dropoff_lon: number; status: string; due_at: string | null; delivered_at: string | null; received_by: string | null; vehicle: { name: string; plate: string | null } | null }
type Data = { vehicle: { name: string; plate: string | null; type: string; colour: string | null } | null; shipments: Job[] }

/** What a driver sees on their phone: today's vehicle and deliveries, nothing about anyone else. */
export default function My({ name, company, onSignOut }: { name: string; company: string; onSignOut: () => void }) {
  const { data, error, reload } = useApi<Data>('my', 20000)
  const [done, setDone] = useState<Job | null>(null)
  const [problem, setProblem] = useState('')
  const start = async (j: Job) => { setProblem(''); try { await api(`my/shipments/${j.id}`, 'PUT', { status: 'in_transit' }) } catch (e) { setProblem((e as Error).message) } reload() }
  const way = (j: Job) => { const [a, b] = j.status === 'planned' ? [j.pickup_lat, j.pickup_lon] : [j.dropoff_lat, j.dropoff_lon]; return `https://www.openstreetmap.org/?mlat=${a}&mlon=${b}#map=14/${a}/${b}` }
  const open = data?.shipments.filter((j) => j.status !== 'delivered') ?? [], past = data?.shipments.filter((j) => j.status === 'delivered') ?? []
  return (
    <div className="h-full overflow-y-auto">
      <header className="flex items-center justify-between bg-sign px-4 py-3 text-white"><p><strong className="block">{name}</strong><span className="text-sm text-white/85">{company}</span></p><div className="flex"><InstallButton className="flex h-11 items-center gap-2 rounded-lg px-3 font-semibold hover:bg-sign-deep" /><button onClick={onSignOut} className="flex h-11 items-center gap-2 rounded-lg px-3 font-semibold hover:bg-sign-deep"><LogOut size={18} />Sign out</button></div></header>
      <main className="mx-auto max-w-xl px-4 py-5">
        <Problem>{error || problem}</Problem>
        {!data && !error && <Loading />}
        {data && <>
          {data.vehicle ? <section className="card mb-5 flex items-center gap-4 p-4"><div className="w-32 shrink-0"><VehicleArt type={data.vehicle.type} colour={data.vehicle.colour} /></div><div><p className="text-sm text-muted">Your vehicle</p><h1 className="text-xl font-bold">{data.vehicle.name}</h1><Plate>{data.vehicle.plate}</Plate></div></section> : <p className="mb-5">No vehicle is assigned to you right now.</p>}
          <h2 className="mb-3 text-lg font-bold">Deliveries</h2>
          {!open.length && <p className="text-muted">Nothing planned. The office adds deliveries here.</p>}
          <ul className="grid gap-3">{open.map((j) => <li key={j.id} className="card p-4">
            <div className="flex justify-between gap-3"><h3 className="text-lg font-bold">{j.pickup} to {j.dropoff}</h3><span className={`whitespace-nowrap font-bold ${j.status === 'planned' ? 'text-stopped' : 'text-moving'}`}>{j.status === 'planned' ? 'Planned' : 'On the way'}</span></div>
            <p>{j.customer}, {j.reference}{j.cargo ? `. ${j.cargo}` : ''}</p>{j.due_at && <p className="mt-1 font-semibold">Due {date(j.due_at)}, {time(j.due_at)}</p>}
            <div className="mt-4 grid grid-cols-2 gap-2"><a href={way(j)} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-[#b9c6bf] font-semibold"><Navigation size={18} />Map</a>{j.status === 'planned' ? <Button className="!h-12" onClick={() => start(j)}>Start</Button> : <Button className="!h-12" onClick={() => setDone(j)}>Delivered</Button>}</div>
          </li>)}</ul>
          {past.length > 0 && <><h2 className="mb-2 mt-6 font-bold">Done in the last two days</h2><ul>{past.map((j) => <li key={j.id} className="border-b border-line py-2">{j.dropoff}, {j.customer}<span className="block text-sm text-muted">{dateTime(j.delivered_at)}{j.received_by ? `, received by ${j.received_by}` : ''}</span></li>)}</ul></>}
          <p className="mt-8 text-sm text-muted">The vehicle’s position is recorded by its GPS tracker. Your company must have told you how it is used.</p>
        </>}
      </main>
      {done && <Modal title={`${done.reference} delivered?`} onClose={() => setDone(null)}><Form submit="Mark delivered" onSubmit={async (v) => { await api(`my/shipments/${done.id}`, 'PUT', { ...v, status: 'delivered' }); setDone(null); reload() }} fields={[{ name: 'received_by', label: 'Received by', required: true, help: 'Name of the person who took the goods.' }]} /></Modal>}
    </div>
  )
}
