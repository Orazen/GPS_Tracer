import { Check, Circle, Printer, Scale } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { api, date, dateTime, dayKey, useApi } from '../api'
import { Button, Confirm, Form, LinkButton, Loading, Modal, Page, Plate, Problem, useCanEdit, useMoney, useSession } from '../ui'
import { LoadState, type Load } from './Loads'
import { euro, kg } from './Records'

type Detail = Load & { appointment: { starts_at: string } | null; movements: { id: number; kg: number; note: string | null; created_at: string; user: { name: string } | null }[]; invoice: { id: number; number: string; total: number; due_on: string; payments: { amount: number }[] } | null }

export default function LoadDetail() {
  const { code } = useParams()
  const { data: l, error, reload } = useApi<Detail>(`loads/${code}`, 15000)
  const { session } = useSession()
  const canEdit = useCanEdit(), money = useMoney()
  const [asking, setAsking] = useState<'cancel' | 'invoice' | null>(null)
  if (!l) return error ? <Page title="Load"><Problem>{error}</Problem><LinkButton to="/loads">All loads</LinkButton></Page> : <Loading />
  const paid = l.invoice?.payments.reduce((s, p) => s + p.amount, 0) ?? 0
  const steps: [string, boolean, ReactNode][] = [
    ['Arrived', true, `${dateTime(l.created_at)}${l.appointment ? `, planned for ${dateTime(l.appointment.starts_at)}` : ''}`],
    ['Weighed', l.status === 'done', l.net_kg != null ? kg(l.net_kg) : null],
    [l.direction === 'in' ? 'Added to stock' : 'Taken from stock', l.status === 'done', l.movements.map((m) => <span key={m.id} className="block">{m.kg > 0 ? '+' : ''}{kg(m.kg)} {l.material.name}{m.note ? `, ${m.note.toLowerCase()}` : ''}{m.user ? `, by ${m.user.name}` : ''}</span>)],
    ...(l.order ? [['Sales order', true, <Link className="underline underline-offset-2" to="/sales">{l.order.number}</Link>] as [string, boolean, ReactNode]] : []),
    ...(money ? [
      ['Invoice record', !!l.invoice, l.invoice ? `${l.invoice.number}, ${euro(l.invoice.total)}, due ${date(l.invoice.due_on)}` : null] as [string, boolean, ReactNode],
      [l.direction === 'in' ? 'Paid to supplier' : 'Paid by customer', !!l.invoice && paid >= l.invoice.total - 0.005, l.invoice ? `${euro(paid)} of ${euro(l.invoice.total)}` : null] as [string, boolean, ReactNode],
    ] : []),
  ]
  return (
    <Page title={`Load ${l.number}`} action={<div className="no-print flex flex-wrap gap-2">
      {l.status === 'done' && l.direction === 'out' && canEdit && <LinkButton small tone="plain" to={`/shipments?load=${l.code}`}>Create shipment</LinkButton>}
      {l.status === 'done' && money && !l.invoice && <Button small onClick={() => setAsking('invoice')}>Create invoice record</Button>}
      {l.invoice && <LinkButton small tone="plain" to="/sales?tab=invoices">Payments</LinkButton>}
      <Button small tone="plain" onClick={() => window.print()}><Printer size={16} />Print ticket</Button></div>}>
      <Problem>{error}</Problem>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div className="grid gap-6">
          {l.status === 'open' && canEdit && <Weigh load={l} onDone={reload} />}
          <section className="card p-5" aria-label="Weighbridge ticket">
            <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
              <div><p className="text-sm text-muted">{session.user!.company.name}</p><h2 className="text-xl font-extrabold">Weighbridge ticket {l.number}</h2><p className="mt-1"><LoadState load={l} /></p></div>
              <a href={`/loads/${l.code}`} aria-label="Link in the QR code"><QRCodeSVG value={`${location.origin}/loads/${l.code}`} size={104} marginSize={1} /></a>
            </div>
            <dl className="grid gap-x-8 gap-y-3 py-4 sm:grid-cols-2">{([[l.direction === 'in' ? 'Supplier' : 'Customer', l.partner.name], ['Material', `${l.material.name}, ${l.material.category}`], ['Number plate', <Plate>{l.plate}</Plate>], ['Driver', l.driver_name ?? 'Not noted'], ...(money && l.price != null ? [['Price per tonne', euro(l.price)]] : [])] as [string, ReactNode][]).map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
            <dl className="grid grid-cols-3 rounded-lg bg-ground">{([['Full truck', l.gross_kg, l.gross_at], ['Empty truck', l.tare_kg, l.tare_at], ['Net weight', l.net_kg, null]] as const).map(([k, v, at], i) => <div key={k} className="p-3 sm:p-4"><dt className="text-sm text-muted">{k}</dt><dd className={`tabular-nums ${i === 2 ? 'text-xl font-extrabold text-sign sm:text-2xl' : 'text-lg font-bold'}`}>{v != null ? kg(v) : 'Open'}</dd>{at && <p className="text-xs text-muted">{dateTime(at)}</p>}</div>)}</dl>
            <p className="mt-3 text-xs text-muted">Weights were typed in by hand. An approved scale gives the legally valid weight.</p>
          </section>
        </div>
        <section className="card no-print p-5"><h2 className="mb-4 text-lg font-bold">What happened</h2>
          <ol className="grid gap-4">{steps.map(([k, done, text]) => <li key={k} className="flex gap-3">{done && l.status !== 'cancelled' ? <Check size={20} className="shrink-0 rounded-full bg-moving p-0.5 text-white" /> : <Circle size={20} className="shrink-0 text-line" />}<span className="min-w-0"><strong className={done ? '' : 'text-muted'}>{k}</strong>{text && <span className="block text-sm">{text}</span>}</span></li>)}</ol>
          {canEdit && l.status !== 'cancelled' && !l.invoice && <button className="mt-6 font-semibold text-stop underline underline-offset-2" onClick={() => setAsking('cancel')}>Cancel this load</button>}
        </section>
      </div>
      {asking === 'cancel' && <Confirm title={`Cancel ${l.number}?`} text={l.status === 'done' ? 'The stock goes back to what it was before. The load stays visible as cancelled.' : 'The load stays visible as cancelled.'} action="Cancel load" onClose={() => setAsking(null)} onConfirm={async () => { await api(`loads/${l.id}/cancel`, 'POST'); reload() }} />}
      {asking === 'invoice' && <Modal title="Create invoice record" onClose={() => setAsking(null)}>
        <p className="mb-4">{kg(l.net_kg!)} at {l.price != null ? euro(l.price) : 'no price'} per tonne is <strong>{euro(l.net_kg! / 1000 * (l.price ?? 0))}</strong> before VAT.</p>
        <Form submit="Create record" initial={{ vat_rate: l.direction === 'out' ? 22 : 0, issued_on: dayKey(new Date()), due_on: dayKey(new Date(Date.now() + 30 * 86400000)) }} onSubmit={async (v) => { await api(`loads/${l.id}/invoice`, 'POST', v); setAsking(null); reload() }}
          fields={[{ name: 'vat_rate', label: 'VAT (%)', type: 'number', required: true, help: 'Scrap is often sold under reverse charge, which means 0 here. Ask your accountant.' }, { name: 'issued_on', label: 'Date', type: 'date', required: true }, { name: 'due_on', label: 'Payment due', type: 'date', required: true }]} />
        <p className="mt-4 text-sm text-muted">This is an internal record. It is not an Italian electronic invoice and is not sent to anyone.</p></Modal>}
    </Page>
  )
}

function Weigh({ load, onDone }: { load: Load; onDone: () => void }) {
  const first = load.direction === 'in' ? 'gross' : 'tare'
  const [which, setWhich] = useState<'gross' | 'tare'>(load[`${first}_kg`] == null ? first : first === 'gross' ? 'tare' : 'gross')
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const other = which === 'gross' ? load.tare_kg : load.gross_kg
  const net = other != null && Number(value) ? (which === 'gross' ? Number(value) - other : other - Number(value)) : null
  const send = async () => {
    setError('')
    try { await api(`loads/${load.id}/weigh`, 'POST', { which, kg: Math.round(Number(value)) }); setValue(''); setWhich(which === 'gross' ? 'tare' : 'gross'); onDone() } catch (e) { setError((e as Error).message) }
  }
  return (
    <form className="card no-print border-2 !border-sign p-5" onSubmit={(e) => { e.preventDefault(); send() }}>
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><Scale size={20} className="text-sign" />Weigh the truck</h2>
      <Problem>{error}</Problem>
      <div className="mb-3 flex gap-2" role="group" aria-label="Which weight">{([['gross', 'Full'], ['tare', 'Empty']] as const).map(([k, t]) => <Button key={k} small tone={which === k ? 'main' : 'plain'} aria-pressed={which === k} onClick={() => setWhich(k)}>{t}{load[`${k}_kg`] != null ? `: ${kg(load[`${k}_kg`]!)}` : ''}</Button>)}</div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative w-52"><span className="sr-only">Weight in kilograms</span><input className="input !h-14 !pr-12 !text-2xl !font-bold tabular-nums" inputMode="numeric" type="number" min={100} max={100000} required value={value} onChange={(e) => setValue(e.target.value)} placeholder="0" /><span className="absolute right-4 top-[18px] text-muted">kg</span></label>
        <Button type="submit" className="!h-14">Save weight</Button>
        {net != null && <p className={`font-semibold ${net > 0 ? '' : 'text-stop'}`}>{net > 0 ? `Net ${kg(net)}` : 'Full must be more than empty'}</p>}
      </div>
    </form>
  )
}
