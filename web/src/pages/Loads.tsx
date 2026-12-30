import { ArrowDownToLine, ArrowUpFromLine, Search } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { api, dateTime, useApi } from '../api'
import { Button, Empty, Form, LinkButton, Loading, Modal, Page, Plate, Problem, Table, useCanEdit } from '../ui'
import { kg, names, type Material, type Named, type Partner } from './Records'

export type Load = { id: number; number: string; code: string; direction: 'in' | 'out'; status: 'open' | 'done' | 'cancelled'; partner_id: number; material_id: number; order_id: number | null; plate: string; driver_name: string | null; gross_kg: number | null; tare_kg: number | null; net_kg: number | null; gross_at: string | null; tare_at: string | null; price: number | null; created_at: string; partner: Named; material: Named & { category: string }; order: { id: number; number: string } | null; vehicle: Named | null }
export type Order = { id: number; number: string; partner_id: number; material_id: number; kg: number; price: number; due_on: string | null; status: 'open' | 'delivered' | 'cancelled'; remaining: number; partner: Named; material: Named }
type Visit = { id: number; direction: string; partner_id: number; material_id: number | null; plate: string | null; driver_name: string | null }

export function LoadState({ load }: { load: Load }) {
  const [text, color] = load.status === 'done' ? ['Weighed', 'text-moving'] : load.status === 'cancelled' ? ['Cancelled', 'text-muted']
    : load.gross_kg == null && load.tare_kg == null ? ['Waiting for the first weight', 'text-stopped'] : ['Waiting for the second weight', 'text-idle']
  return <span className={`font-semibold ${color}`}>{text}</span>
}

export default function Loads() {
  const { data, error, reload } = useApi<Load[]>('loads', 15000)
  const partners = useApi<Partner[]>('partners'), materials = useApi<Material[]>('materials'), orders = useApi<Order[]>('orders'), visits = useApi<Visit[]>('appointments')
  const [params, setParams] = useSearchParams()
  const [find, setFind] = useState('')
  const [tab, setTab] = useState('all')
  const go = useNavigate()
  const canEdit = useCanEdit()
  const ready = partners.data && materials.data && orders.data && visits.data
  const visit = visits.data?.find((v) => v.id === Number(params.get('appointment')))
  const order = orders.data?.find((o) => o.id === Number(params.get('order')))
  const from = visit ?? (order ? { direction: 'out', partner_id: order.partner_id, material_id: order.material_id, plate: null, driver_name: null } : null)
  const close = () => setParams({}, { replace: true })
  const add = canEdit && (ready && (!partners.data!.length || !materials.data!.length)
    ? <LinkButton to={partners.data!.length ? '/stock' : '/partners'}>{partners.data!.length ? 'Add a material first' : 'Add a partner first'}</LinkButton>
    : <Button onClick={() => setParams({ new: '1' })}>New load</Button>)
  const word = find.trim().toLowerCase()
  const list = data?.filter((l) => (tab === 'all' || l.status === tab) && (!word || [l.number, l.plate, l.partner.name, l.material.name].some((x) => x.toLowerCase().includes(word))))
  return (
    <Page title="Loads" action={data?.length ? add : null}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="No loads yet"><p>Create a load when a truck arrives, then weigh it full and empty. The stock follows by itself.</p>{add}</Empty>}
      {!!data?.length && <>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="relative min-w-60 flex-1"><span className="sr-only">Find a load</span><Search size={17} className="absolute left-3 top-3 text-muted" /><input className="input !pl-9" placeholder="Number, plate, company or material" value={find} onChange={(e) => setFind(e.target.value)} /></label>
          <div className="flex gap-1" role="group" aria-label="Show">{[['all', 'All'], ['open', 'On the yard'], ['done', 'Weighed']].map(([k, l]) => <Button key={k} small tone={tab === k ? 'main' : 'quiet'} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</Button>)}</div>
        </div>
        {!list!.length ? <p className="text-muted">No load matches.</p> : <Table><thead><tr><th>Load</th><th>Company</th><th>Material</th><th>Truck</th><th className="!text-right">Net weight</th><th>Status</th><th /></tr></thead>
          <tbody>{list!.map((l) => <tr key={l.id}>
            <td className="whitespace-nowrap"><strong className="inline-flex items-center gap-2">{l.direction === 'in' ? <ArrowDownToLine size={17} className="text-stopped" aria-label="Incoming" /> : <ArrowUpFromLine size={17} className="text-idle" aria-label="Outgoing" />}{l.number}</strong><span className="block text-sm text-muted">{dateTime(l.created_at)}</span></td>
            <td>{l.partner.name}</td><td>{l.material.name}</td><td><Plate>{l.plate}</Plate></td><td className="num font-semibold">{l.net_kg != null ? kg(l.net_kg) : ''}</td><td><LoadState load={l} /></td>
            <td className="text-right"><LinkButton small tone={l.status === 'open' && canEdit ? 'main' : 'quiet'} to={`/loads/${l.code}`}>{l.status === 'open' && canEdit ? 'Weigh' : 'Open'}</LinkButton></td></tr>)}</tbody></Table>}
        <p className="mt-3 text-sm text-muted">Every ticket has a QR code. Scan it with a phone camera to open that load.</p>
      </>}
      {params.get('new') && ready && canEdit && <Modal title={order ? `Load for order ${order.number}` : 'New load'} onClose={close}>
        <NewLoad key={params.toString()} from={from} order={order} appointment={visit?.id} partners={partners.data!} materials={materials.data!} orders={orders.data!} onDone={(l) => { reload(); go(`/loads/${l.code}`) }} />
      </Modal>}
    </Page>
  )
}

function NewLoad({ from, order, appointment, partners, materials, orders, onDone }: { from: Omit<Visit, 'id'> | null; order?: Order; appointment?: number; partners: Partner[]; materials: Material[]; orders: Order[]; onDone: (l: Load) => void }) {
  const [direction, setDirection] = useState(from?.direction ?? 'in')
  const open = orders.filter((o) => o.status === 'open')
  const fits = partners.filter((p) => p.kind === 'both' || p.kind === (direction === 'in' ? 'supplier' : 'customer') || p.id === from?.partner_id)
  return <>
    {!order && <div className="mb-4 grid grid-cols-2 gap-2" role="group" aria-label="Direction">{[['in', 'Truck brings material'], ['out', 'Truck collects material']].map(([k, l]) => <Button key={k} tone={direction === k ? 'main' : 'plain'} className="!whitespace-normal" aria-pressed={direction === k} onClick={() => setDirection(k)}>{l}</Button>)}</div>}
    <Form key={direction} submit="Create load" initial={{ partner_id: from?.partner_id ?? null, material_id: from?.material_id ?? null, plate: from?.plate ?? null, driver_name: from?.driver_name ?? null, order_id: order?.id ?? null }}
      onSubmit={async (v) => {
        const chosen = open.find((o) => o.id === Number(v.order_id))
        onDone(await api<Load>('loads', 'POST', { ...v, ...(chosen ? { partner_id: chosen.partner_id, material_id: chosen.material_id } : {}), direction, appointment_id: appointment ?? null }))
      }}
      fields={[
        ...(direction === 'out' && open.length ? [{ name: 'order_id', label: 'Sales order', options: open.map((o): [number, string] => [o.id, `${o.number}, ${o.partner.name}, ${o.material.name}, ${kg(o.remaining)} left`]), help: 'An order sets the customer, the material and the price.' }] : []),
        { name: 'plate', label: 'Number plate', required: true }, { name: 'driver_name', label: 'Driver' },
        { name: 'partner_id', label: direction === 'in' ? 'Supplier' : 'Customer', required: true, options: names(fits) }, { name: 'material_id', label: 'Material', required: true, options: names(materials) },
        { name: 'price', label: 'Price per tonne (€)', type: 'number', help: 'Leave empty to use the material’s usual price.' },
      ]} />
  </>
}
