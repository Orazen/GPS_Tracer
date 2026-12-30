import { useMemo, useState } from 'react'
import { api, useApi } from '../api'
import FleetMap, { type Circle } from '../map'
import { Button, Confirm, Field, Problem, useCanEdit } from '../ui'

export default function Zones() {
  const { data, error, reload } = useApi<(Circle & { id: number; restricted: boolean })[]>('zones')
  const [draft, setDraft] = useState<{ lat: number; lon: number; radius: number; name: string; restricted: boolean } | null>(null)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<(Circle & { id: number; restricted: boolean }) | null>(null)
  const [focus, setFocus] = useState<Circle | null>(null)
  const [problem, setProblem] = useState('')
  const canEdit = useCanEdit()
  const circles = useMemo(() => focus && !draft ? [focus] : [...(data ?? []), ...(draft ? [{ id: 'draft', ...draft }] : [])], [data, draft, focus])
  const save = async () => { try { await api('zones', 'POST', draft); setDraft(null); setAdding(false); setProblem(''); reload() } catch (e) { setProblem((e as Error).message) } }
  const close = () => { setAdding(false); setDraft(null); setProblem('') }
  return (
    <div className="flex h-full flex-col-reverse md:flex-row">
      <section className="min-h-0 flex-1 overflow-y-auto bg-white p-4 md:w-[340px] md:flex-none md:border-r md:border-line">
        <div className="mb-2 flex items-center justify-between"><h1 className="text-2xl font-bold">Geofences</h1>{canEdit && !adding && <Button small onClick={() => { setAdding(true); setFocus(null) }}>Add zone</Button>}</div>
        <p className="mb-4 text-muted">You get an alert when a vehicle arrives at a zone or leaves it.</p>
        <Problem>{error || problem}</Problem>
        {adding && (draft
          ? <form className="mb-5 grid gap-4 rounded-xl bg-ground p-4" onSubmit={(e) => { e.preventDefault(); save() }}>
              <Field label="Name"><input autoFocus required className="input" placeholder="Depot" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></Field>
              <Field label={`Size: ${draft.radius >= 1000 ? `${draft.radius / 1000} km` : `${draft.radius} m`} around the centre`}><input type="range" className="w-full accent-sign" min={100} max={10000} step={100} value={draft.radius} onChange={(e) => setDraft({ ...draft, radius: Number(e.target.value) })} /></Field>
              <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 size-4 accent-sign" checked={draft.restricted} onChange={(e) => setDraft({ ...draft, restricted: e.target.checked })} /><span><strong>Restricted area</strong><span className="block text-sm text-muted">A vehicle going in counts as a warning.</span></span></label>
              <div className="flex gap-2"><Button type="submit">Save zone</Button><Button tone="plain" onClick={close}>Cancel</Button></div>
            </form>
          : <div className="mb-5 rounded-xl bg-sign-tint p-4"><p className="font-semibold">Click the map where the centre should be.</p><button className="mt-2 font-semibold text-sign underline underline-offset-2" onClick={close}>Cancel</button></div>)}
        <ul>{data?.map((z) => <li key={z.id} className="flex items-center justify-between gap-2 border-b border-line py-1.5"><button className="flex-1 rounded-lg px-2 py-1.5 text-left hover:bg-ground" onClick={() => setFocus(focus?.id === z.id ? null : z)} aria-pressed={focus?.id === z.id}><strong className="block">{z.name}</strong><span className="text-sm text-muted">{z.radius / 1000} km around the centre{z.restricted && <strong className="text-stop">, restricted</strong>}</span></button>{canEdit && <Button small tone="quiet" className="!text-stop" onClick={() => setRemoving(z)}>Remove</Button>}</li>)}</ul>
        {data?.length === 0 && !adding && <p>No zones yet. Start with your depot.</p>}
      </section>
      <div className={`h-[46%] shrink-0 md:h-auto md:flex-1 ${adding && !draft ? '[&_canvas]:!cursor-crosshair' : ''}`}><FleetMap label="Zones" circles={circles} fitKey={`${!!data}:${focus?.id}`} onClick={(lat, lon) => { if (adding) setDraft({ name: '', radius: 1000, restricted: false, ...draft, lat, lon }) }} /></div>
      {removing && <Confirm title={`Remove ${removing.name}?`} text="Alerts for this zone stop. Past alerts stay." action="Remove zone" onClose={() => setRemoving(null)} onConfirm={async () => { await api(`zones/${removing.id}`, 'DELETE'); setFocus(null); reload() }} />}
    </div>
  )
}
