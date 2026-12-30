import { useState } from 'react'
import { api, dateTime, useApi, type Driver } from '../api'
import { euro, names } from './Records'
import { Button, Confirm, Form, Loading, Modal, Page, Problem, useSession, Table } from '../ui'

type Member = { id: number; name: string; email: string; role: string }
type Rules = { ignition: boolean; stopped: boolean; offline: boolean; after_hours: boolean; closed_from: string; closed_to: string; idle_minutes: number | null; email: string | null }
type Data = { company: { name: string; speed_limit: number; plan: string; device_limit: number }; devices: number; team: Member[]; rules: Rules; subscription: { id: number; period: string; vehicles: number; total: number; paid_on: string | null }[]; log: { id: number; action: string; subject: string | null; created_at: string; user: { name: string } | null }[] }
const ROLES: [string, string][] = [['dispatcher', 'Dispatcher: runs vehicles, shipments and the yard'], ['manager', 'Fleet manager: also prices, invoices and costs'], ['driver', 'Driver: only their own vehicle and deliveries'], ['viewer', 'Viewer: can only look'], ['owner', 'Owner: everything, including the team']]

export default function Account() {
  const { data, error, reload } = useApi<Data>('settings')
  const { session, refresh } = useSession()
  const drivers = useApi<Driver[]>('drivers')
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<Member | null>(null)
  const [saved, setSaved] = useState(false)
  if (!data) return error ? <Page title="Settings"><Problem>{error}</Problem></Page> : <Loading />
  return (
    <Page title="Settings">
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="card p-5"><h2 className="mb-4 text-lg font-bold">Company</h2>
          <Form submit="Save" initial={{ name: data.company.name, speed_limit: data.company.speed_limit }} onSubmit={async (v) => { await api('settings', 'PUT', v); setSaved(true); reload(); refresh() }} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'speed_limit', label: 'Speed alert above (km/h)', type: 'number', required: true, help: 'Applies to every vehicle without its own limit.' }]}>{saved && <p role="status" className="font-semibold text-moving">Saved</p>}</Form>
          <p className="mt-5 border-t border-line pt-4 text-muted">Plan: {data.company.plan}. {data.devices} of {data.company.device_limit} trackers in use.</p>
        </section>
        <section className="card p-5"><div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">Team</h2><Button small onClick={() => setInviting(true)}>Add person</Button></div>
          <ul>{data.team.map((m) => <li key={m.id} className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-0"><span className="min-w-0"><strong className="block">{m.name}</strong><span className="block truncate text-sm text-muted">{m.email}, {m.role}</span></span>{m.email !== session.user!.email && <Button small tone="quiet" className="!text-stop" onClick={() => setRemoving(m)}>Remove</Button>}</li>)}</ul>
        </section>
      </div>
      <Notify rules={data.rules} />
      {data.subscription.length > 0 && <><h2 className="mb-3 mt-8 text-lg font-bold">Subscription</h2><Table><thead><tr><th>Month</th><th className="!text-right">Vehicles</th><th className="!text-right">Amount</th><th>State</th></tr></thead><tbody>{data.subscription.map((s) => <tr key={s.id}><td><strong>{s.period}</strong></td><td className="num">{s.vehicles}</td><td className="num">{euro(s.total)}</td><td>{s.paid_on ? 'Paid' : 'Open'}</td></tr>)}</tbody></Table></>}
      <h2 className="mb-1 mt-8 text-lg font-bold">Activity log</h2><p className="mb-3 text-muted">Who looked at location history and who changed weights, stock and payments.</p>
      <Table><tbody>{data.log.map((l) => <tr key={l.id}><td className="whitespace-nowrap">{dateTime(l.created_at)}</td><td>{l.user?.name ?? 'Removed user'}</td><td>{l.action}{l.subject ? `: ${l.subject}` : ''}</td></tr>)}{!data.log.length && <tr><td className="text-muted">Nobody yet.</td></tr>}</tbody></Table>
      {inviting && <Modal title="Add person" onClose={() => setInviting(false)}><Form submit="Add person" onSubmit={async (v) => { await api('team', 'POST', v); setInviting(false); reload() }} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'role', label: 'Role', required: true, options: ROLES }, { name: 'driver_id', label: 'Which driver, for a driver login', options: names(drivers.data) }, { name: 'password', label: 'First password', type: 'password', required: true, help: 'At least 10 characters. Pass it on yourself, no email is sent.', autoComplete: 'new-password' }]} /></Modal>}
      {removing && <Confirm title={`Remove ${removing.name}?`} text="They lose access right away." action="Remove person" onClose={() => setRemoving(null)} onConfirm={async () => { await api(`team/${removing.id}`, 'DELETE'); reload() }} />}
    </Page>
  )
}

function Notify({ rules }: { rules: Rules }) {
  const [v, setV] = useState(rules)
  const [state, setState] = useState('')
  const [error, setError] = useState('')
  const save = async () => { setState(''); setError(''); try { await api('settings/alerts', 'PUT', v); setState('Saved') } catch (e) { setError((e as Error).message) } }
  const box = (k: 'offline' | 'after_hours' | 'ignition' | 'stopped', label: string) => <label className="flex items-center gap-2.5 py-1"><input type="checkbox" className="size-4 accent-sign" checked={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />{label}</label>
  return (
    <form className="card mt-6 p-5" onSubmit={(e) => { e.preventDefault(); save() }}><h2 className="mb-1 text-lg font-bold">Alerts</h2><p className="mb-3 text-muted">Speeding, geofences and tracker alarms are always on. Choose what else you want to hear about.</p>
      <Problem>{error}</Problem>
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        <div>{box('offline', 'A tracker goes offline')}{box('ignition', 'Ignition on and off')}{box('stopped', 'A vehicle stops')}{box('after_hours', 'A vehicle moves outside working hours')}
          {v.after_hours && <p className="mt-1 flex items-center gap-2 pl-6">Closed from<input aria-label="Closed from" type="time" required className="input !h-9 !w-28" value={v.closed_from} onChange={(e) => setV({ ...v, closed_from: e.target.value })} />to<input aria-label="Closed until" type="time" required className="input !h-9 !w-28" value={v.closed_to} onChange={(e) => setV({ ...v, closed_to: e.target.value })} /></p>}</div>
        <div className="grid gap-4"><label><span className="mb-1 block font-semibold">Engine running while standing still, minutes</span><input type="number" min={3} max={240} className="input" placeholder="Off" value={v.idle_minutes ?? ''} onChange={(e) => setV({ ...v, idle_minutes: e.target.value ? Number(e.target.value) : null })} /></label>
          <label><span className="mb-1 block font-semibold">Also email urgent alerts to</span><input type="email" className="input" placeholder="Nobody" value={v.email ?? ''} onChange={(e) => setV({ ...v, email: e.target.value || null })} /><span className="mt-1 block text-sm text-muted">Needs a mail server. Until one is set up, emails only go to the server log. The demo company never sends any.</span></label></div>
      </div>
      <div className="mt-4 flex items-center gap-3"><Button type="submit">Save alerts</Button>{state && <span role="status" className="font-semibold text-moving">{state}</span>}</div>
    </form>
  )
}
