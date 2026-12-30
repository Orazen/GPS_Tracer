import { useMemo, useState, type ReactNode } from 'react'
import { api, date, dateTime, useApi, type Vehicle } from '../api'
import { Button, Confirm, Empty, Form, LinkButton, Loading, Modal, Page, Plate, Problem, Table, useCanEdit, type FormField } from '../ui'

export type Named = { id: number; name: string }
export type Partner = Named & { kind: string; vat_no: string | null; email: string | null; phone: string | null; address: string | null }
export type Material = Named & { category: string; buy_price: number | null; sell_price: number | null }
type Visit = { id: number; partner_id: number; material_id: number | null; direction: string; starts_at: string; plate: string | null; driver_name: string | null; status: string; note: string | null; partner: Named; material: Named | null }
type Cost = { id: number; vehicle_id: number; kind: string; amount: number; litres: number | null; spent_on: string; note: string | null; vehicle: Named }
type Row = Record<string, unknown> & { id: number }

const KIND: Record<string, string> = { customer: 'Customer', supplier: 'Supplier', both: 'Customer and supplier' }
export const COST: [string, string][] = [['fuel', 'Fuel'], ['toll', 'Tolls'], ['repair', 'Repair'], ['insurance', 'Insurance'], ['tax', 'Tax'], ['fine', 'Fine'], ['other', 'Other']]
const VISIT: Record<string, [string, string]> = { planned: ['Expected', 'text-stopped'], arrived: ['Arrived', 'text-moving'], cancelled: ['Cancelled', 'text-muted'] }
export const euro = (n: number) => '€' + n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const kg = (n: number) => n.toLocaleString('en-GB') + ' kg'
export const names = (list: Named[] | undefined): [number, string][] => (list ?? []).map((x) => [x.id, x.name])
const local = (iso: string) => { const d = new Date(iso); return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }

type Setup = { title: string; one: string; empty: string; heads: string[]; cells: (r: never) => ReactNode; fields: FormField[]; blocked?: ReactNode; out?: (v: Record<string, unknown>) => Record<string, unknown>; back?: (r: Row) => Row; note?: string; filter?: { label: string; test: (r: never) => boolean }[]; extra?: (r: never) => ReactNode }

/** One list page for records that only need adding, changing and removing. */
function List({ path, setup }: { path: string; setup: Setup }) {
  const { data, error, reload } = useApi<Row[]>(path)
  const [editing, setEditing] = useState<Row | 'new' | null>(null)
  const [removing, setRemoving] = useState<Row | null>(null)
  const [tab, setTab] = useState(0)
  const canEdit = useCanEdit()
  const add = canEdit && (setup.blocked ?? <Button onClick={() => setEditing('new')}>Add {setup.one}</Button>)
  const edit = editing === 'new' ? null : editing
  const list = data?.filter((r) => !setup.filter || setup.filter[tab].test(r as never))
  return (
    <Page title={setup.title} action={data?.length ? add : null}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title={`No ${setup.title.toLowerCase()} yet`}><p>{setup.empty}</p>{add}</Empty>}
      {!!data?.length && setup.filter && <div className="mb-4 flex flex-wrap gap-1" role="group" aria-label="Show">{setup.filter.map((f, i) => <Button key={f.label} small tone={tab === i ? 'main' : 'quiet'} aria-pressed={tab === i} onClick={() => setTab(i)}>{f.label}</Button>)}</div>}
      {!!data?.length && !list?.length && <p className="text-muted">Nothing here.</p>}
      {!!list?.length && <Table><thead><tr>{setup.heads.map((h) => <th key={h} className={h.startsWith('>') ? '!text-right' : ''}>{h.replace('>', '')}</th>)}<th /></tr></thead>
        <tbody>{list.map((r) => <tr key={r.id}>{setup.cells(r as never)}<td><span className="flex justify-end gap-1">{canEdit && setup.extra?.(r as never)}{canEdit && <Button tone="quiet" small onClick={() => setEditing(r)}>Edit</Button>}</span></td></tr>)}</tbody></Table>}
      {setup.note && !!data?.length && <p className="mt-3 max-w-3xl text-sm text-muted">{setup.note}</p>}
      {editing && <Modal title={edit ? `Edit ${setup.one}` : `Add ${setup.one}`} onClose={() => setEditing(null)}>
        <Form submit={edit ? 'Save changes' : `Add ${setup.one}`} initial={(edit ? setup.back?.(edit) ?? edit : {}) as never} fields={setup.fields}
          onSubmit={async (v) => { await api(edit ? `${path}/${edit.id}` : path, edit ? 'PUT' : 'POST', setup.out?.(v) ?? v); setEditing(null); reload() }}>
          {edit && <button type="button" className="justify-self-start font-semibold text-stop underline underline-offset-2" onClick={() => { setRemoving(edit); setEditing(null) }}>Remove this {setup.one}</button>}
        </Form></Modal>}
      {removing && <Confirm title={`Remove this ${setup.one}?`} text="The record is deleted for good." action={`Remove ${setup.one}`} onClose={() => setRemoving(null)} onConfirm={async () => { await api(`${path}/${removing.id}`, 'DELETE'); reload() }} />}
    </Page>
  )
}

export function Partners() {
  return <List path="partners" setup={{
    title: 'Partners', one: 'partner', empty: 'Add the companies you buy from and sell to.', heads: ['Company', 'Type', 'VAT number', 'Contact'],
    cells: (p: Partner) => <><td><strong>{p.name}</strong>{p.address && <span className="block text-sm text-muted">{p.address}</span>}</td><td>{KIND[p.kind]}</td><td className="font-mono text-sm">{p.vat_no}</td><td>{p.email ?? p.phone}</td></>,
    filter: [{ label: 'All', test: () => true }, { label: 'Customers', test: (p: Partner) => p.kind !== 'supplier' }, { label: 'Suppliers', test: (p: Partner) => p.kind !== 'customer' }],
    fields: [{ name: 'name', label: 'Company name', required: true }, { name: 'kind', label: 'Type', required: true, options: Object.entries(KIND) }, { name: 'vat_no', label: 'VAT number' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'address', label: 'Address' }],
  }} />
}

export function Appointments() {
  const partners = useApi<Partner[]>('partners'), materials = useApi<Material[]>('materials')
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return +d }, [])
  if (!partners.data || !materials.data) return <Loading />
  return <List path="appointments" setup={{
    title: 'Appointments', one: 'appointment', empty: 'Plan when trucks come to load or unload.', heads: ['When', 'Company', 'Material', 'Truck', 'Status'],
    blocked: partners.data.length ? undefined : <LinkButton to="/partners">Add a partner first</LinkButton>,
    cells: (a: Visit) => <><td className="whitespace-nowrap"><strong>{dateTime(a.starts_at)}</strong></td><td>{a.partner.name}<span className="block text-sm text-muted">{a.direction === 'in' ? 'Brings material' : 'Collects material'}</span></td><td>{a.material?.name}</td><td>{a.plate && <Plate>{a.plate}</Plate>}{a.driver_name && <span className="ml-2 text-sm">{a.driver_name}</span>}</td><td className={`font-semibold ${VISIT[a.status][1]}`}>{VISIT[a.status][0]}</td></>,
    extra: (a: Visit) => a.status === 'planned' && <LinkButton small to={`/loads?new=1&appointment=${a.id}`}>Truck is here</LinkButton>,
    filter: [{ label: 'Coming', test: (a: Visit) => +new Date(a.starts_at) >= today && a.status !== 'cancelled' }, { label: 'Past and cancelled', test: (a: Visit) => +new Date(a.starts_at) < today || a.status === 'cancelled' }],
    back: (r) => ({ ...r, starts_at: local(r.starts_at as string) }), out: (v) => ({ ...v, starts_at: v.starts_at && new Date(v.starts_at as string).toISOString() }),
    fields: [{ name: 'direction', label: 'What for', required: true, options: [['in', 'Brings material'], ['out', 'Collects material']] }, { name: 'partner_id', label: 'Company', required: true, options: names(partners.data) }, { name: 'material_id', label: 'Material', options: names(materials.data) }, { name: 'starts_at', label: 'When', type: 'datetime-local', required: true }, { name: 'plate', label: 'Number plate' }, { name: 'driver_name', label: 'Driver' }, { name: 'status', label: 'Status', required: true, options: Object.entries(VISIT).map(([k, v]) => [k, v[0]]) }, { name: 'note', label: 'Note' }],
  }} />
}

export function Costs() {
  const vehicles = useApi<Vehicle[]>('vehicles')
  if (!vehicles.data) return <Loading />
  return <List path="expenses" setup={{
    title: 'Costs', one: 'cost', empty: 'Note fuel, tolls and other costs per vehicle to see what each one costs you.', heads: ['Date', 'Vehicle', 'Type', '>Litres', '>Amount'],
    blocked: vehicles.data.length ? undefined : <LinkButton to="/vehicles">Add a vehicle first</LinkButton>,
    cells: (c: Cost) => <><td className="whitespace-nowrap">{date(c.spent_on)}</td><td><strong>{c.vehicle.name}</strong></td><td>{COST.find((k) => k[0] === c.kind)?.[1]}{c.note && <span className="block text-sm text-muted">{c.note}</span>}</td><td className="num">{c.litres != null ? `${c.litres} l` : ''}</td><td className="num font-semibold">{euro(c.amount)}</td></>,
    note: 'Repair and service costs entered under Maintenance are counted there, so do not enter them twice.',
    fields: [{ name: 'vehicle_id', label: 'Vehicle', required: true, options: names(vehicles.data) }, { name: 'kind', label: 'Type', required: true, options: COST }, { name: 'amount', label: 'Amount (€)', type: 'number', required: true }, { name: 'litres', label: 'Litres, for fuel', type: 'number' }, { name: 'spent_on', label: 'Date', type: 'date', required: true }, { name: 'note', label: 'Note' }],
  }} />
}
