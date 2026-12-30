import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, date, useApi, type Driver, type DriverProfile as Profile } from '../api'
import { DriverPicture } from '../art'
import DriverProfile from './DriverProfile'
import { Button, Confirm, Empty, Form, LinkButton, Loading, Modal, Page, Problem, useCanEdit, Table } from '../ui'

const soon = (d: string | null) => d && +new Date(d) < Date.now() + 60 * 86400000

export default function Drivers() {
  const { data, error, reload } = useApi<Driver[]>('drivers')
  const [editing, setEditing] = useState<'new' | null>(null)
  const [removing, setRemoving] = useState<Driver | null>(null)
  const canEdit = useCanEdit()
  const add = canEdit && <Button onClick={() => setEditing('new')}>Add driver</Button>
  const [params, setParams] = useSearchParams()
  const open = Number(params.get('driver')), editId = canEdit ? Number(params.get('edit')) : 0
  // The list leaves personal details out, so editing loads the whole profile first.
  const full = useApi<Profile>(editId ? `drivers/${editId}` : null)
  const edit = editId ? full.data : null
  const show = (key?: string, id?: number) => { setEditing(null); setParams(key ? { [key]: String(id) } : {}) }
  return (
    <Page title="Drivers" action={data?.length ? add : null}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="No drivers yet"><p>Add drivers to see who is in which vehicle and when licences run out.</p>{add}</Empty>}
      {!!data?.length && <Table>
        <thead><tr><th>Name</th><th>Phone</th><th>Vehicle</th><th>Licence valid until</th><th>Privacy notice</th><th /></tr></thead>
        <tbody>{data.map((d) => (
          <tr key={d.id}><td><button onClick={() => show('driver', d.id)} className="flex items-center gap-3 text-left font-bold text-sign hover:underline"><DriverPicture d={d} className="size-11 shrink-0" />{d.name}</button></td><td className="whitespace-nowrap">{d.phone && <a className="underline underline-offset-2" href={`tel:${d.phone}`}>{d.phone}</a>}</td><td>{d.vehicles.map((v) => v.name).join(', ') || <span className="text-muted">None</span>}</td>
            <td className={soon(d.licence_expires) ? 'font-bold text-stop' : ''}>{date(d.licence_expires) || <span className="text-muted">Not set</span>}</td>
            <td>{d.privacy_notice_on ? `Given ${date(d.privacy_notice_on)}` : <span className="font-bold text-idle">Missing</span>}</td>
            <td className="text-right">{canEdit && <span className="flex justify-end gap-1"><LinkButton tone="quiet" small to={`/tachograph?driver=${d.id}`}>Hours</LinkButton><Button tone="quiet" small onClick={() => show('driver', d.id)}>Profile</Button><Button tone="quiet" small onClick={() => show('edit', d.id)}>Edit</Button></span>}</td></tr>
        ))}</tbody>
      </Table>}
      {!!data?.length && <p className="mt-4 max-w-3xl text-sm text-muted">Drivers must be told about GPS tracking before it starts. In Italy, Article 4 of Law 300/1970 may also require a union agreement or labour inspectorate approval. Ask a labour adviser before going live.</p>}
      <Problem>{full.error}</Problem>
      {open > 0 && <Modal title="Driver profile" onClose={() => show()}><DriverProfile id={open} onEdit={() => show('edit', open)} onChange={reload} /></Modal>}
      {(editing || edit) && <Modal title={edit ? `Edit ${edit.name}` : 'Add driver'} onClose={() => show()}>
        <Form submit={edit ? 'Save changes' : 'Add driver'} initial={edit ? { ...edit, vehicles: null, hours: null } as never : {}} onSubmit={async (v) => { const saved = await api<Driver>(edit ? `drivers/${edit.id}` : 'drivers', edit ? 'PUT' : 'POST', v); reload(); show('driver', saved.id) }}
          fields={[{ name: 'name', label: 'Name', required: true }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'born_on', label: 'Date of birth', type: 'date' }, { name: 'address', label: 'Address' }, { name: 'hired_on', label: 'With the company since', type: 'date' }, { name: 'emergency_name', label: 'Emergency contact' }, { name: 'emergency_phone', label: 'Emergency contact phone', type: 'tel' }, { name: 'licence_no', label: 'Licence number' }, { name: 'licence_categories', label: 'Licence categories', placeholder: 'B, C, CE' }, { name: 'licence_issued', label: 'Licence issued on', type: 'date' }, { name: 'licence_authority', label: 'Licence issued by' }, { name: 'licence_expires', label: 'Licence valid until', type: 'date' }, { name: 'card_no', label: 'Tachograph driver card number' }, { name: 'card_expires', label: 'Driver card valid until', type: 'date' }, { name: 'privacy_notice_on', label: 'GPS privacy notice given on', type: 'date' }]}>
          {edit && <button type="button" className="justify-self-start font-semibold text-stop underline underline-offset-2" onClick={() => { setRemoving(edit); show() }}>Remove this driver</button>}
        </Form>
      </Modal>}
      {removing && <Confirm title={`Remove ${removing.name}?`} text="The driver record is deleted for good. Vehicles stay, without a driver." action="Remove driver" onClose={() => setRemoving(null)} onConfirm={async () => { await api(`drivers/${removing.id}`, 'DELETE'); reload() }} />}
    </Page>
  )
}
