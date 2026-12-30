import { useState } from 'react'
import { ago, api, date, useApi, type Device } from '../api'
import { DevicePicture, kindOf } from '../devices'
import { Button, LinkButton, Confirm, Empty, Form, Loading, Modal, Page, Problem, Simulated, StatusLabel, useCanEdit, useSession, Table } from '../ui'

export default function Devices() {
  const { data, error, reload } = useApi<Device[]>('devices', 10000)
  const [removing, setRemoving] = useState<Device | null>(null)
  const [sim, setSim] = useState<Device | null>(null)
  const canEdit = useCanEdit()
  const { session } = useSession()
  const user = session.user!
  const connect = canEdit && <LinkButton to="/devices/new">Connect a device</LinkButton>
  return (
    <Page title="GPS devices" action={data?.length ? connect : null}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="No trackers yet"><p>Any of more than 2,000 GPS models can connect. A phone works too.</p>{connect}</Empty>}
      {!!data?.length && <>
        <p className="mb-3 text-muted">{data.length} of {user.company.device_limit} trackers on your plan in use.</p>
        <Table>
          <thead><tr><th>Tracker</th><th>ID</th><th>Vehicle</th><th>SIM card</th><th>Last heard</th><th>Status</th><th /></tr></thead>
          <tbody>{data.map((d) => (
            <tr key={d.id}>
              <td><span className="flex items-center gap-3"><DevicePicture kind={kindOf(d.model, d.protocol)} model={d.model} className="w-14 shrink-0" /><span><strong className="block">{d.model}</strong>{d.is_simulated && <Simulated />}</span></span></td>
              <td className="font-mono text-sm">{d.identifier}</td>
              <td>{d.vehicle?.name ?? <span className="text-muted">None</span>}</td>
              <td>{d.sim_operator || d.sim_number ? <>{d.sim_operator ?? d.sim_number}{d.sim_expires && <span className="block text-sm text-muted">until {date(d.sim_expires)}</span>}</> : <span className="text-muted">Not noted</span>}</td>
              <td className="whitespace-nowrap">{ago(d.last_seen_at)}</td>
              <td><StatusLabel status={d.status} /></td>
              <td><span className="flex justify-end gap-1">{canEdit && <Button tone="quiet" small onClick={() => setSim(d)}>SIM</Button>}{canEdit && <LinkButton to={`/devices/${d.id}`} tone="quiet" small>Setup</LinkButton>}{user.role === 'owner' && <Button tone="quiet" small className="!text-stop" onClick={() => setRemoving(d)}>Remove</Button>}</span></td>
            </tr>
          ))}</tbody>
        </Table>
      </>}
      {sim && <Modal title={`SIM card in ${sim.vehicle?.name ?? sim.model}`} onClose={() => setSim(null)}><Form submit="Save SIM card" initial={sim as never} onSubmit={async (v) => { await api(`devices/${sim.id}`, 'PUT', v); setSim(null); reload() }} fields={[{ name: 'sim_operator', label: 'Operator', placeholder: '1NCE, TIM, Vodafone' }, { name: 'sim_number', label: 'Phone number', type: 'tel' }, { name: 'sim_iccid', label: 'Card number (ICCID)' }, { name: 'sim_expires', label: 'Contract or credit until', type: 'date' }, { name: 'sim_cost', label: 'Cost per month (€)', type: 'number' }]} /></Modal>}
      {removing && <Confirm title={`Remove ${removing.model}?`} text="Every position and trip this tracker recorded is deleted for good. This cannot be undone." action="Remove tracker and history" onClose={() => setRemoving(null)} onConfirm={async () => { await api(`devices/${removing.id}`, 'DELETE'); reload() }} />}
    </Page>
  )
}
