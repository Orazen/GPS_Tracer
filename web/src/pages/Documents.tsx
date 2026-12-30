import { useState } from 'react'
import { api, ApiError, date, useApi, type Driver, type Vehicle } from '../api'
import { Button, Confirm, Empty, Field, Loading, Modal, Page, Problem, Table, useCanEdit } from '../ui'
import type { Named } from './Records'

type Doc = { id: number; kind: string; title: string; expires_on: string | null; file_name: string | null; vehicle: Named | null; driver: Named | null }
const KINDS: [string, string][] = [['registration', 'Registration'], ['insurance', 'Insurance'], ['inspection', 'Roadworthiness'], ['licence', 'Licence'], ['permit', 'Permit'], ['contract', 'Contract'], ['other', 'Other']]
const days = (d: string) => Math.ceil((+new Date(d + 'T12:00') - Date.now()) / 86400000)

export default function Documents() {
  const { data, error, reload } = useApi<Doc[]>('documents')
  const vehicles = useApi<Vehicle[]>('vehicles'), drivers = useApi<Driver[]>('drivers')
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Doc | null>(null)
  const canEdit = useCanEdit()
  const add = canEdit && <Button onClick={() => setAdding(true)}>Add document</Button>
  return (
    <Page title="Documents" action={data?.length ? add : null}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="No documents yet"><p>Keep registration, insurance and driver papers here. You are warned 60 days before one runs out.</p>{add}</Empty>}
      {!!data?.length && <Table><thead><tr><th>Document</th><th>For</th><th>Valid until</th><th>File</th><th /></tr></thead><tbody>{data.map((d) => <tr key={d.id}>
        <td><strong>{d.title}</strong><span className="block text-sm text-muted">{KINDS.find((k) => k[0] === d.kind)?.[1]}</span></td><td>{d.vehicle?.name ?? d.driver?.name}</td>
        <td className="whitespace-nowrap">{d.expires_on ? <span className={days(d.expires_on) < 0 ? 'font-bold text-stop' : days(d.expires_on) <= 30 ? 'font-bold text-idle' : ''}>{date(d.expires_on)}{days(d.expires_on) < 0 ? ', expired' : days(d.expires_on) <= 60 ? `, ${days(d.expires_on)} days left` : ''}</span> : 'No end date'}</td>
        <td>{d.file_name && (canEdit ? <a className="font-semibold text-sign underline underline-offset-2" href={`/api/documents/${d.id}/file`}>{d.file_name}</a> : 'Yes')}</td><td className="text-right">{canEdit && <Button small tone="quiet" className="!text-stop" onClick={() => setRemoving(d)}>Remove</Button>}</td></tr>)}</tbody></Table>}
      {adding && <Modal title="Add document" onClose={() => setAdding(false)}><Add vehicles={vehicles.data ?? []} drivers={drivers.data ?? []} onDone={() => { setAdding(false); reload() }} /></Modal>}
      {removing && <Confirm title={`Remove ${removing.title}?`} text="The record and its file are deleted for good." action="Remove document" onClose={() => setRemoving(null)} onConfirm={async () => { await api(`documents/${removing.id}`, 'DELETE'); reload() }} />}
    </Page>
  )
}

function Add({ vehicles, drivers, onDone }: { vehicles: Named[]; drivers: Named[]; onDone: () => void }) {
  const [error, setError] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (form: HTMLFormElement) => {
    const body = new FormData(form)
    const [what, id] = String(body.get('for')).split(':')
    body.delete('for'); body.append(`${what}_id`, id)
    if (!(body.get('file') as File).size) body.delete('file')
    setBusy(true); setError(null)
    try { await api('documents', 'POST', body); onDone() } catch (e) { setError(e as ApiError); setBusy(false) }
  }
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); send(e.currentTarget) }}>
      {error && <Problem>{Object.values(error.fields)[0]?.[0] ?? error.message}</Problem>}
      <Field label="For"><select name="for" className="input" required><optgroup label="Vehicles">{vehicles.map((v) => <option key={v.id} value={`vehicle:${v.id}`}>{v.name}</option>)}</optgroup><optgroup label="Drivers">{drivers.map((d) => <option key={d.id} value={`driver:${d.id}`}>{d.name}</option>)}</optgroup></select></Field>
      <Field label="Type"><select name="kind" className="input">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Title"><input name="title" className="input" required maxLength={160} placeholder="Insurance policy 2027" /></Field>
      <Field label="Valid until"><input name="expires_on" type="date" className="input" /></Field>
      <Field label="File" help="PDF, JPG or PNG, up to 2 MB."><input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" className="input !h-auto !py-2" /></Field>
      <div><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Add document'}</Button></div>
    </form>
  )
}
