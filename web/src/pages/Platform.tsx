import { useState } from 'react'
import { api, date, useApi } from '../api'
import { euro } from './Records'
import { useNavigate } from 'react-router'
import { Button, Form, Loading, Modal, Page, Problem, Table, useSession } from '../ui'

type Company = { id: number; name: string; plan: string; device_limit: number; active: boolean; is_demo: boolean; devices_count: number; users_count: number; vehicles_count: number; price_per_vehicle: number; trial_ends: string | null }
type Data = { companies: Company[]; records: { id: number; company: string; period: string; vehicles: number; price: number; total: number; paid_on: string | null }[]; unknown: { identifier: string; ip: string; protocol: string | null; at: string }[]; engineUp: boolean; demo: boolean; publicHost: string | null }

/** For whoever runs the service: customers, their limits, and trackers nobody has registered. */
export default function Platform() {
  const { data, error, reload } = useApi<Data>('admin', 15000)
  const [problem, setProblem] = useState('')
  const act = async (path: string) => { setProblem(''); try { await api(path, 'POST') } catch (e) { setProblem((e as Error).message) } reload() }
  const [adding, setAdding] = useState(false)
  const { refresh } = useSession()
  const go = useNavigate()
  const openDemo = async () => { try { await api('demo', 'POST'); go('/'); await refresh() } catch (e) { setProblem((e as Error).message) } }
  const [editing, setEditing] = useState<Company | null>(null)
  if (!data) return error ? <Page title="Platform"><Problem>{error}</Problem></Page> : <Loading />
  return (
    <Page title="Platform" action={<span className="flex gap-2">{data.demo && <Button tone="plain" onClick={openDemo}>Open demo fleet</Button>}<Button onClick={() => setAdding(true)}>Add a company</Button></span>}>
      <p className="mb-5">GPS engine: <strong className={data.engineUp ? 'text-moving' : 'text-stop'}>{data.engineUp ? 'running' : 'not answering'}</strong>. Trackers connect to: <strong>{data.publicHost ?? 'this computer only'}</strong></p>
      <h2 className="mb-3 text-lg font-bold">Companies</h2>
      <Table><thead><tr><th>Company</th><th>Plan</th><th className="!text-right">Trackers</th><th className="!text-right">People</th><th className="!text-right">Per month</th><th>State</th><th /></tr></thead><tbody>{data.companies.map((c) => <tr key={c.id}><td><strong>{c.name}</strong>{c.is_demo && <span className="text-muted"> (demo)</span>}</td><td>{c.plan}</td><td className="num">{c.devices_count} of {c.device_limit}</td><td className="num">{c.users_count}</td><td className="num">{euro(c.price_per_vehicle * c.vehicles_count)}<span className="block text-sm text-muted">{c.vehicles_count} × {euro(c.price_per_vehicle)}{c.trial_ends ? `, trial until ${date(c.trial_ends)}` : ''}</span></td><td>{c.active ? 'Active' : <strong className="text-stop">Suspended</strong>}</td><td><span className="flex justify-end gap-1"><Button small tone="quiet" onClick={() => act(`admin/companies/${c.id}/bill`)}>Record this month</Button><Button small tone="quiet" onClick={() => setEditing(c)}>Edit</Button></span></td></tr>)}</tbody></Table>
      {problem && <div className="mt-3"><Problem>{problem}</Problem></div>}
      <h2 className="mb-1 mt-8 text-lg font-bold">Subscription records</h2><p className="mb-3 text-muted">Your own notes of who owes what. No card is charged and no fiscal invoice is sent.</p>
      {data.records.length ? <Table><thead><tr><th>Company</th><th>Month</th><th className="!text-right">Vehicles</th><th className="!text-right">Amount</th><th>State</th></tr></thead><tbody>{data.records.map((r) => <tr key={r.id}><td><strong>{r.company}</strong></td><td>{r.period}</td><td className="num">{r.vehicles}</td><td className="num">{euro(r.total)}</td><td>{r.paid_on ? `Paid ${date(r.paid_on)}` : <Button small tone="plain" onClick={() => act(`admin/subscriptions/${r.id}/paid`)}>Mark paid</Button>}</td></tr>)}</tbody></Table> : <p>None yet.</p>}
      <h2 className="mb-1 mt-8 text-lg font-bold">Unregistered trackers</h2><p className="mb-3 text-muted">These reached the server, but nobody has added them yet. Compare the ID with a tracker that will not connect.</p>
      {data.unknown.length ? <Table><thead><tr><th>ID</th><th>Protocol</th><th>From</th><th>Last try</th></tr></thead><tbody>{data.unknown.map((u) => <tr key={u.identifier}><td className="font-mono">{u.identifier}</td><td>{u.protocol ?? 'Unknown'}</td><td>{u.ip}</td><td>{u.at}</td></tr>)}</tbody></Table> : <p>None.</p>}
      {adding && <Modal title="Add a company" onClose={() => setAdding(false)}><Form submit="Add company" initial={{ device_limit: 25 }} onSubmit={async (v) => { await api('admin/companies', 'POST', v); setAdding(false); reload() }} fields={[{ name: 'company', label: 'Company name', required: true }, { name: 'device_limit', label: 'Tracker limit', type: 'number', required: true }, { name: 'name', label: 'Owner’s name', required: true }, { name: 'email', label: 'Owner’s email', type: 'email', required: true, autoComplete: 'off' }, { name: 'password', label: 'First password', type: 'password', required: true, help: 'At least 10 characters. Pass it on yourself. They can change it after signing in.', autoComplete: 'new-password' }]} /></Modal>}
      {editing && <Modal title={editing.name} onClose={() => setEditing(null)}><Form submit="Save" initial={{ plan: editing.plan, device_limit: editing.device_limit, price_per_vehicle: editing.price_per_vehicle, trial_ends: editing.trial_ends, active: editing.active ? '1' : '0' }} onSubmit={async (v) => { await api(`admin/companies/${editing.id}`, 'PUT', { ...v, active: v.active === '1' }); setEditing(null); reload() }} fields={[{ name: 'plan', label: 'Plan', required: true, options: [['pilot', 'Pilot'], ['fleet', 'Fleet'], ['business', 'Business']] }, { name: 'device_limit', label: 'Tracker limit', type: 'number', required: true }, { name: 'price_per_vehicle', label: 'Price per vehicle and month (€)', type: 'number', required: true }, { name: 'trial_ends', label: 'Free trial until', type: 'date' }, { name: 'active', label: 'State', required: true, options: [['1', 'Active'], ['0', 'Suspended, nobody can sign in']] }]} /></Modal>}
    </Page>
  )
}
