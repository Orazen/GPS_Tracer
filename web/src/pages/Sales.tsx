import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, date, dayKey, useApi } from '../api'
import { Button, Confirm, Empty, Form, LinkButton, Loading, Modal, Page, Problem, Table, useCanEdit, useMoney } from '../ui'
import type { Order } from './Loads'
import { euro, kg, names, type Material, type Named, type Partner } from './Records'

type Invoice = { id: number; number: string; kind: 'sale' | 'purchase'; description: string; total: number; paid: number; issued_on: string; due_on: string; partner: Named; source_load: { number: string; code: string } | null }
const STATE = { open: ['Open', 'text-stopped'], delivered: ['Delivered', 'text-moving'], cancelled: ['Cancelled', 'text-muted'] } as const

export default function Sales() {
  const [params, setParams] = useSearchParams()
  const money = useMoney()
  const tab = money && params.get('tab') === 'invoices' ? 'invoices' : 'orders'
  return tab === 'orders' ? <Orders tabs={money && <Tabs tab={tab} set={(t) => setParams({ tab: t }, { replace: true })} />} /> : <Invoices tabs={<Tabs tab={tab} set={(t) => setParams({ tab: t }, { replace: true })} />} />
}

const Tabs = ({ tab, set }: { tab: string; set: (t: string) => void }) => <div className="mb-4 flex gap-1" role="group" aria-label="Show">{[['orders', 'Sales orders'], ['invoices', 'Invoice records and payments']].map(([k, l]) => <Button key={k} small tone={tab === k ? 'main' : 'quiet'} aria-pressed={tab === k} onClick={() => set(k)}>{l}</Button>)}</div>

function Orders({ tabs }: { tabs: React.ReactNode }) {
  const { data, error, reload } = useApi<Order[]>('orders', 20000)
  const partners = useApi<Partner[]>('partners'), stock = useApi<{ materials: (Material & { free: number })[] }>('stock')
  const [adding, setAdding] = useState(false)
  const [cancelling, setCancelling] = useState<Order | null>(null)
  const canEdit = useCanEdit()
  const buyers = partners.data?.filter((p) => p.kind !== 'supplier') ?? []
  const add = canEdit && partners.data && stock.data && (buyers.length && stock.data.materials.length ? <Button onClick={() => { stock.reload(); setAdding(true) }}>New sales order</Button> : <LinkButton to={buyers.length ? '/stock' : '/partners'}>{buyers.length ? 'Add a material first' : 'Add a customer first'}</LinkButton>)
  return (
    <Page title="Sales" action={data?.length ? add : null}>
      {tabs}<Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="No sales orders yet"><p>An order reserves material, so nobody else can sell it.</p>{add}</Empty>}
      {!!data?.length && <Table><thead><tr><th>Order</th><th>Material</th><th className="!text-right">Ordered</th><th className="!text-right">Still to deliver</th><th className="!text-right">Value</th><th>Due</th><th>Status</th><th /></tr></thead><tbody>{data.map((o) => <tr key={o.id}>
        <td><strong>{o.number}</strong><span className="block text-sm text-muted">{o.partner.name}</span></td><td>{o.material.name}</td><td className="num">{kg(o.kg)}</td><td className="num">{o.remaining ? kg(o.remaining) : ''}</td><td className="num">{euro(o.kg / 1000 * o.price)}</td>
        <td className={`whitespace-nowrap ${o.status === 'open' && o.due_on && o.due_on < dayKey(new Date()) ? 'font-bold text-stop' : ''}`}>{date(o.due_on)}</td><td className={`font-semibold ${STATE[o.status][1]}`}>{STATE[o.status][0]}</td>
        <td><span className="flex justify-end gap-1">{canEdit && o.status === 'open' && <><Button small tone="quiet" className="!text-stop" onClick={() => setCancelling(o)}>Cancel</Button><LinkButton small to={`/loads?new=1&order=${o.id}`}>Load truck</LinkButton></>}</span></td></tr>)}</tbody></Table>}
      {adding && <Modal title="New sales order" onClose={() => setAdding(false)}><Form submit="Create order" onSubmit={async (v) => { await api('orders', 'POST', { ...v, kg: Math.round(Number(v.kg)) }); setAdding(false); reload() }}
        fields={[{ name: 'partner_id', label: 'Customer', required: true, options: names(buyers) }, { name: 'material_id', label: 'Material', required: true, options: stock.data!.materials.map((m) => [m.id, `${m.name}, ${kg(Math.max(0, m.free))} free`]) }, { name: 'kg', label: 'Weight (kg)', type: 'number', required: true }, { name: 'price', label: 'Price per tonne (€)', type: 'number', required: true }, { name: 'due_on', label: 'Deliver by', type: 'date' }]} /></Modal>}
      {cancelling && <Confirm title={`Cancel order ${cancelling.number}?`} text="The reserved material becomes free again." action="Cancel order" onClose={() => setCancelling(null)} onConfirm={async () => { await api(`orders/${cancelling.id}/cancel`, 'POST'); reload() }} />}
    </Page>
  )
}

function Invoices({ tabs }: { tabs: React.ReactNode }) {
  const { data, error, reload } = useApi<Invoice[]>('invoices')
  const [paying, setPaying] = useState<Invoice | null>(null)
  const [removing, setRemoving] = useState<Invoice | null>(null)
  const today = dayKey(new Date())
  const open = (i: Invoice) => Math.round((i.total - i.paid) * 100) / 100
  const sum = (kind: string) => data?.filter((i) => i.kind === kind).reduce((s, i) => s + open(i), 0) ?? 0
  return (
    <Page title="Sales">
      {tabs}<Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="No invoice records yet"><p>Open a weighed load and choose Create invoice record.</p><LinkButton to="/loads">Go to loads</LinkButton></Empty>}
      {!!data?.length && <>
        <dl className="card mb-5 grid grid-cols-2">{[['Customers still owe you', sum('sale')], ['You still owe suppliers', sum('purchase')]].map(([k, v]) => <div key={k} className="p-4"><dt className="text-muted">{k}</dt><dd className="text-2xl font-extrabold tabular-nums">{euro(v as number)}</dd></div>)}</dl>
        <Table><thead><tr><th>Record</th><th>Load</th><th>Due</th><th className="!text-right">Total</th><th className="!text-right">Still open</th><th /></tr></thead><tbody>{data.map((i) => <tr key={i.id}>
          <td><strong>{i.number}, {i.partner.name}</strong><span className="block text-sm text-muted">{i.kind === 'sale' ? 'Sale' : 'Purchase'}, {i.description.split(',')[0]}</span></td><td>{i.source_load && <Link className="font-semibold text-sign underline underline-offset-2" to={`/loads/${i.source_load.code}`}>{i.source_load.number}</Link>}</td>
          <td className={`whitespace-nowrap ${open(i) && i.due_on < today ? 'font-bold text-stop' : ''}`}>{date(i.due_on)}</td><td className="num">{euro(i.total)}</td><td className="num font-semibold">{open(i) ? euro(open(i)) : <span className="text-moving">Paid</span>}</td>
          <td><span className="flex justify-end gap-1">{!i.paid && <Button small tone="quiet" className="!text-stop" onClick={() => setRemoving(i)}>Delete</Button>}{open(i) > 0 && <Button small tone="plain" onClick={() => setPaying(i)}>Record payment</Button>}</span></td></tr>)}</tbody></Table>
        <p className="mt-3 max-w-3xl text-sm text-muted">These are internal records. They are not Italian electronic invoices, and no money moves from here.</p>
      </>}
      {paying && <Modal title={`Payment for ${paying.number}`} onClose={() => setPaying(null)}><Form submit="Record payment" initial={{ amount: open(paying), paid_on: today }} onSubmit={async (v) => { await api(`invoices/${paying.id}/payments`, 'POST', v); setPaying(null); reload() }} fields={[{ name: 'amount', label: 'Amount (€)', type: 'number', required: true }, { name: 'paid_on', label: 'Paid on', type: 'date', required: true }, { name: 'method', label: 'How', required: true, options: [['bank', 'Bank transfer'], ['cash', 'Cash'], ['card', 'Card'], ['other', 'Other']] }]} /></Modal>}
      {removing && <Confirm title={`Delete ${removing.number}?`} text="The record is deleted for good. The load and its weight stay." action="Delete record" onClose={() => setRemoving(null)} onConfirm={async () => { await api(`invoices/${removing.id}`, 'DELETE'); reload() }} />}
    </Page>
  )
}
