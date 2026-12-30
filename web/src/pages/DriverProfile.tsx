import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { Camera, IdCard, Pencil, Phone, Trash2 } from 'lucide-react'
import { api, date, dayKey, duration, shrink, useApi, type DriverProfile as Profile } from '../api'
import { DriverPicture } from '../art'
import { Button, LinkButton, Loading, Modal, Problem, useCanEdit } from '../ui'

/** Red once past, amber in the last 30 days. */
export const until = (d: string) => <span className={d < dayKey(new Date()) ? 'text-stop' : +new Date(d) < Date.now() + 30 * 86400000 ? 'text-idle' : ''}>{date(d)}</span>

export function age(born: string) {
  const b = new Date(born), n = new Date()
  return n.getFullYear() - b.getFullYear() - (n.getMonth() * 100 + n.getDate() < b.getMonth() * 100 + b.getDate() ? 1 : 0)
}

export const Facts = ({ rows }: { rows: [string, React.ReactNode][] }) => <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">{rows.map(([k, x]) => <div key={k} className="min-w-0"><dt className="text-muted">{k}</dt><dd className="break-words font-semibold">{x || <span className="font-normal text-muted">Not noted</span>}</dd></div>)}</dl>
const call = (n: string | null) => n && <a className="underline underline-offset-2" href={`tel:${n}`}>{n}</a>

/** Everything about one driver. Used beside the map and on the Drivers page. */
export default function DriverProfile({ id, onEdit, onChange }: { id: number; onEdit?: (d: Profile) => void; onChange?: () => void }) {
  const { data: d, error, reload } = useApi<Profile>(`drivers/${id}`)
  const canEdit = useCanEdit()
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState('')
  const [large, setLarge] = useState<{ kind: string; title: string; url: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const target = useRef('photo')
  const pick = (kind: string) => { target.current = kind; input.current?.click() }
  const change = async (kind: string, work: () => Promise<unknown>) => {
    setProblem(''); setBusy(kind)
    try { await work(); reload(); onChange?.() } catch (e) { setProblem((e as Error).message) }
    setBusy('')
  }
  const upload = (file?: File) => {
    const kind = target.current
    if (input.current) input.current.value = ''
    if (file) change(kind, async () => { const form = new FormData(); form.append('photo', await shrink(file), 'photo.jpg'); await api(`drivers/${id}/pictures/${kind}`, 'POST', form) })
  }
  if (!d) return error ? <Problem>{error}</Problem> : <Loading />
  const sides: [string, string, string | null][] = [['licence_front', 'Licence, front', d.licence_front_url], ['licence_back', 'Licence, back', d.licence_back_url]]
  return (
    <div className="grid gap-4">
      <Problem>{problem || error}</Problem>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Driver picture" className="sr-only" tabIndex={-1} onChange={(e) => upload(e.target.files?.[0])} />
      <div className="flex gap-3.5">
        <div className="w-28 shrink-0">
          {d.photo_url ? <button onClick={() => setLarge({ kind: 'photo', title: d.name, url: d.photo_url! })} aria-label={`Enlarge photo of ${d.name}`} className="block w-full"><DriverPicture d={d} className="h-32" /></button> : <DriverPicture d={d} className="h-32" />}
          {canEdit && <button onClick={() => pick('photo')} disabled={!!busy} className="mt-1 inline-flex min-h-9 w-full items-center justify-center gap-1.5 text-sm font-semibold text-sign hover:underline"><Camera size={15} />{busy === 'photo' ? 'Saving…' : d.photo_url ? 'Change' : 'Add photo'}</button>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted">Driver</p>
          <h2 className="break-words text-xl font-bold leading-tight">{d.name}</h2>
          <p className="mb-2 mt-1 text-sm text-muted">{d.vehicles.map((v) => v.name).join(', ') || 'No vehicle'}</p>
          <div className="flex flex-wrap gap-2">
            {d.phone && <a href={`tel:${d.phone}`} aria-label={`Call ${d.name}`} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-sign px-3 text-sm font-semibold text-white hover:bg-sign-deep"><Phone size={15} />Call</a>}
            {canEdit && (onEdit ? <Button tone="plain" small onClick={() => onEdit(d)}><Pencil size={15} />Edit</Button> : <LinkButton tone="plain" small to={`/drivers?edit=${id}`}><Pencil size={15} />Edit</LinkButton>)}
          </div>
        </div>
      </div>
      {!d.full ? <><Facts rows={[['Phone', call(d.phone)]]} /><p className="text-sm text-muted">Your role does not show licence and personal details.</p></> : <>
        <section aria-label="Driving licence" className="rounded-xl border border-line bg-white p-3">
          <h3 className="mb-2.5 flex items-center gap-2 font-bold"><IdCard size={19} className="text-sign" />Driving licence</h3>
          <Facts rows={[['Number', d.licence_no], ['Categories', d.licence_categories], ['Issued', date(d.licence_issued)], ['Valid until', d.licence_expires && until(d.licence_expires)], ['Issued by', d.licence_authority]]} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            {sides.map(([kind, title, url]) => url
              ? <button key={kind} onClick={() => setLarge({ kind, title: `${title}, ${d.name}`, url })} aria-label={`Enlarge ${title}`} className="text-left text-sm font-semibold"><img src={url} alt={title} className="mb-1 aspect-[1.586] w-full rounded-lg border border-line bg-ground object-cover" />{title}</button>
              : canEdit
                ? <button key={kind} onClick={() => pick(kind)} disabled={!!busy} className="grid aspect-[1.586] place-content-center justify-items-center gap-1 rounded-lg border-2 border-dashed border-line px-2 text-center text-sm font-semibold text-sign hover:border-sign hover:bg-sign-tint"><Camera size={18} />{busy === kind ? 'Saving…' : `Add ${title.split(', ')[1]} picture`}</button>
                : <p key={kind} className="grid aspect-[1.586] place-content-center rounded-lg border border-line text-center text-sm text-muted">No {title.split(', ')[1]} picture</p>)}
          </div>
        </section>
        <section aria-label="Personal details"><h3 className="mb-2 font-bold">Personal details</h3>
          <Facts rows={[['Phone', call(d.phone)], ['Email', d.email && <a className="underline underline-offset-2" href={`mailto:${d.email}`}>{d.email}</a>], ['Born', d.born_on && `${date(d.born_on)} (${age(d.born_on)})`], ['With the company since', date(d.hired_on)], ['Address', d.address], ['Emergency contact', (d.emergency_name || d.emergency_phone) && <>{d.emergency_name} {call(d.emergency_phone)}</>]]} /></section>
        <section aria-label="Work"><h3 className="mb-2 font-bold">Driver card and hours</h3>
          <Facts rows={[['Card number', d.card_no], ['Card valid until', d.card_expires && until(d.card_expires)], ['Last day driven', d.hours && `${duration(d.hours.driving)} on ${date(d.hours.day)}`], ['GPS privacy notice', d.privacy_notice_on ? `Given ${date(d.privacy_notice_on)}` : <span className="text-idle">Missing</span>]]} />
          {canEdit && <Link className="mt-2 inline-block text-sm font-semibold text-sign underline underline-offset-2" to={`/tachograph?driver=${id}`}>All hours</Link>}</section>
      </>}
      {large && <Modal title={large.title} onClose={() => setLarge(null)}>
        <img src={large.url} alt={large.title} className="mx-auto max-h-[65dvh] rounded-lg" />
        {canEdit && <div className="mt-4 flex gap-2"><Button tone="plain" small onClick={() => { setLarge(null); pick(large.kind) }}><Camera size={16} />Change</Button><Button tone="quiet" small onClick={() => { const { kind } = large; setLarge(null); change(kind, () => api(`drivers/${id}/pictures/${kind}`, 'DELETE')) }}><Trash2 size={16} />Remove picture</Button></div>}
      </Modal>}
    </div>
  )
}
