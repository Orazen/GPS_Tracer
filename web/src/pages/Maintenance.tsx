import { useState } from 'react'
import { api, date, dayKey, useApi, type Vehicle, type VehicleRef } from '../api'
import { Button, Empty, Form, LinkButton, Loading, Modal, Page, Problem, useCanEdit, Table } from '../ui'

type Item = { id: number; vehicle_id: number; kind: string; title: string; due_on: string; done_on: string | null; cost: number | null; vehicle: VehicleRef }
const KINDS: [string, string][] = [['service', 'Service'], ['inspection', 'Inspection'], ['insurance', 'Insurance'], ['tachograph', 'Tachograph'], ['tyres', 'Tyres'], ['tax', 'Road tax'], ['other', 'Other']]

export default function Maintenance() {
  const { data, error, reload } = useApi<Item[]>('maintenance')
  const vehicles = useApi<Vehicle[]>('vehicles')
  const [adding, setAdding] = useState(false)
  const [finishing, setFinishing] = useState<Item | null>(null)
  const canEdit = useCanEdit()
  const add = canEdit && !!vehicles.data?.length && <Button onClick={() => setAdding(true)}>Add a due date</Button>
  const open = data?.filter((i) => !i.done_on) ?? [], done = data?.filter((i) => i.done_on).reverse() ?? []
  const when = (i: Item) => {
    const days = Math.round((+new Date(i.due_on + 'T12:00') - +new Date(dayKey(new Date()) + 'T12:00')) / 86400000)
    return days < 0 ? <strong className="text-stop">{-days} days overdue</strong> : days === 0 ? <strong className="text-stop">Today</strong> : days <= 14 ? <strong className="text-idle">In {days} days</strong> : <span>In {days} days</span>
  }
  return (
    <Page title="Maintenance" action={data?.length ? add : null}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="Nothing planned"><p>Keep track of services, inspections, insurance and tachograph dates per vehicle.</p>{vehicles.data?.length === 0 ? <LinkButton to="/vehicles">Add a vehicle first</LinkButton> : add}</Empty>}
      {open.length > 0 && <Table><thead><tr><th>Due</th><th>What</th><th>Vehicle</th><th>Date</th><th /></tr></thead><tbody>{open.map((i) => <tr key={i.id}><td className="whitespace-nowrap">{when(i)}</td><td><strong>{i.title}</strong><span className="block text-sm text-muted">{KINDS.find((k) => k[0] === i.kind)?.[1]}</span></td><td>{i.vehicle.name}</td><td className="whitespace-nowrap">{date(i.due_on)}</td><td className="text-right">{canEdit && <Button tone="quiet" small onClick={() => setFinishing(i)}>Mark done</Button>}</td></tr>)}</tbody></Table>}
      {done.length > 0 && <><h2 className="mb-3 mt-8 text-lg font-bold">Done</h2><Table><tbody>{done.map((i) => <tr key={i.id}><td>{i.title}</td><td>{i.vehicle.name}</td><td>{date(i.done_on)}</td><td className="num">{i.cost != null ? `€${i.cost.toFixed(2)}` : ''}</td></tr>)}</tbody></Table></>}
      {adding && <Modal title="Add a due date" onClose={() => setAdding(false)}><Form submit="Add" onSubmit={async (v) => { await api('maintenance', 'POST', v); setAdding(false); reload() }} fields={[{ name: 'vehicle_id', label: 'Vehicle', required: true, options: vehicles.data!.map((v) => [v.id, v.name]) }, { name: 'kind', label: 'Type', required: true, options: KINDS }, { name: 'title', label: 'What needs doing', required: true, placeholder: 'Annual inspection' }, { name: 'due_on', label: 'Due on', type: 'date', required: true }]} /></Modal>}
      {finishing && <Modal title={`${finishing.title} done`} onClose={() => setFinishing(null)}><Form submit="Mark done" initial={{ done_on: dayKey(new Date()) }} onSubmit={async (v) => { await api(`maintenance/${finishing.id}`, 'PUT', v); setFinishing(null); reload() }} fields={[{ name: 'done_on', label: 'Done on', type: 'date', required: true }, { name: 'cost', label: 'Cost (€)', type: 'number' }]} /></Modal>}
    </Page>
  )
}
