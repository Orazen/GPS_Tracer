import { useState } from 'react'
import { Link } from 'react-router'
import { api, dateTime, useApi } from '../api'
import { Button, Confirm, Empty, Form, Loading, Modal, Page, Problem, Table, useCanEdit, useMoney } from '../ui'
import { euro, kg, type Material, type Named } from './Records'

type Item = Material & { on_hand: number; reserved: number; free: number }
type Data = { materials: Item[]; movements: { id: number; kg: number; note: string | null; created_at: string; material: Named; user: { name: string } | null; source_load: { number: string; code: string } | null }[] }

export default function Stock() {
  const { data, error, reload } = useApi<Data>('stock', 20000)
  const [editing, setEditing] = useState<Item | 'new' | null>(null)
  const [counting, setCounting] = useState<Item | null>(null)
  const [removing, setRemoving] = useState<Item | null>(null)
  const canEdit = useCanEdit(), money = useMoney()
  const add = canEdit && <Button onClick={() => setEditing('new')}>Add material</Button>
  const edit = editing === 'new' ? null : editing
  const most = Math.max(1, ...(data?.materials.map((m) => m.on_hand) ?? []))
  const worth = data?.materials.reduce((s, m) => s + m.on_hand / 1000 * (m.sell_price ?? 0), 0) ?? 0
  return (
    <Page title="Inventory" action={data?.materials.length ? add : null}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.materials.length === 0 && <Empty title="No materials yet"><p>Add the materials you trade, with their usual prices.</p>{add}</Empty>}
      {!!data?.materials.length && <>
        <p className="mb-4 text-muted">{kg(data.materials.reduce((s, m) => s + m.on_hand, 0))} on the yard{money ? `, worth about ${euro(Math.round(worth))} at your usual selling prices` : ''}.</p>
        <ul className="grid gap-3 md:grid-cols-2">{data.materials.map((m) => <li key={m.id} className="card p-4">
          <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold">{m.name}</h2><p className="text-sm text-muted">{m.category}{m.sell_price != null ? `, sells at ${euro(m.sell_price)} per tonne` : ''}</p></div><p className="whitespace-nowrap text-xl font-extrabold tabular-nums">{kg(m.on_hand)}</p></div>
          <div className="mt-3 flex h-3 gap-[2px] overflow-hidden rounded bg-ground" aria-hidden title={`${kg(m.free)} free, ${kg(m.reserved)} reserved`}><span className="bg-sign" style={{ width: `${Math.max(0, m.free) / most * 100}%` }} />{m.reserved > 0 && <span className="bg-idle" style={{ width: `${Math.min(m.reserved, m.on_hand) / most * 100}%` }} />}</div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><p className="text-sm"><span className="mr-1.5 inline-block size-2.5 rounded-sm bg-sign" />{kg(m.free)} free{m.reserved > 0 && <><span className="ml-3 mr-1.5 inline-block size-2.5 rounded-sm bg-idle" />{kg(m.reserved)} reserved</>}</p>
            <span className="flex">{money && <Button small tone="quiet" onClick={() => setCounting(m)}>Count</Button>}{canEdit && <Button small tone="quiet" onClick={() => setEditing(m)}>Edit</Button>}</span></div>
        </li>)}</ul>
        <h2 className="mb-3 mt-8 text-lg font-bold">Movements</h2>
        {data.movements.length ? <Table><thead><tr><th>When</th><th>Material</th><th>Why</th><th>By</th><th className="!text-right">Change</th></tr></thead><tbody>{data.movements.map((v) => <tr key={v.id}><td className="whitespace-nowrap">{dateTime(v.created_at)}</td><td><strong>{v.material.name}</strong></td><td>{v.source_load && <Link className="font-semibold text-sign underline underline-offset-2" to={`/loads/${v.source_load.code}`}>{v.source_load.number}</Link>}{v.note && <span className="ml-1">{v.note}</span>}</td><td>{v.user?.name}</td><td className={`num font-semibold ${v.kg > 0 ? 'text-moving' : ''}`}>{v.kg > 0 ? '+' : ''}{kg(v.kg)}</td></tr>)}</tbody></Table> : <p className="text-muted">Nothing has moved yet.</p>}
        <p className="mt-3 max-w-3xl text-sm text-muted">Movements are never changed or deleted. Material from different suppliers lies in one pile, so an outgoing load cannot be traced back to a single delivery.</p>
      </>}
      {editing && <Modal title={edit ? `Edit ${edit.name}` : 'Add material'} onClose={() => setEditing(null)}><Form submit={edit ? 'Save changes' : 'Add material'} initial={(edit ?? {}) as never} onSubmit={async (v) => { await api(edit ? `materials/${edit.id}` : 'materials', edit ? 'PUT' : 'POST', v); setEditing(null); reload() }}
        fields={[{ name: 'name', label: 'Name', required: true }, { name: 'category', label: 'Category', required: true, placeholder: 'Ferrous' }, { name: 'buy_price', label: 'Usual buying price per tonne (€)', type: 'number' }, { name: 'sell_price', label: 'Usual selling price per tonne (€)', type: 'number' }]}>
        {edit && <button type="button" className="justify-self-start font-semibold text-stop underline underline-offset-2" onClick={() => { setRemoving(edit); setEditing(null) }}>Remove this material</button>}</Form></Modal>}
      {counting && <Modal title={`Count ${counting.name}`} onClose={() => setCounting(null)}><p className="mb-4">The records say {kg(counting.on_hand)}. The difference is added as its own movement.</p><Form submit="Save count" onSubmit={async (v) => { await api(`stock/${counting.id}/correct`, 'POST', v); setCounting(null); reload() }} fields={[{ name: 'counted', label: 'Counted weight (kg)', type: 'number', required: true }, { name: 'note', label: 'Reason', required: true, placeholder: 'Monthly count' }]} /></Modal>}
      {removing && <Confirm title={`Remove ${removing.name}?`} text="Only a material that was never used can be removed." action="Remove material" onClose={() => setRemoving(null)} onConfirm={async () => { await api(`materials/${removing.id}`, 'DELETE'); reload() }} />}
    </Page>
  )
}
