import { X } from 'lucide-react'
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ApiError, type Session, type Status } from './api'

export const SessionContext = createContext<{ session: Session; refresh: () => Promise<void> }>(null!)
export const useSession = () => useContext(SessionContext)
/** Viewers can look but not change anything. The server enforces the same rule. */
export const useCanEdit = () => useSession().session.user?.role !== 'viewer'

/** Prices, invoices and costs are for the owner and the fleet manager only. */
export const useMoney = () => ['owner', 'manager'].includes(useSession().session.user?.role ?? '')

export const STATUS: Record<Status, { label: string; color: string }> = {
  moving: { label: 'Moving', color: 'var(--color-moving)' },
  idle: { label: 'Engine on', color: 'var(--color-idle)' },
  stopped: { label: 'Parked', color: 'var(--color-stopped)' },
  offline: { label: 'Offline', color: 'var(--color-offline)' },
  waiting: { label: 'Waiting for tracker', color: 'var(--color-idle)' },
  none: { label: 'No tracker', color: 'var(--color-offline)' },
}

export function StatusLabel({ status }: { status: Status }) {
  const s = STATUS[status]
  return <span className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap" style={{ color: s.color }}><span className="size-2.5 rounded-full -mt-0.5" style={{ background: s.color }} />{s.label}</span>
}

export function Plate({ children }: { children: ReactNode }) {
  if (!children) return null
  return <span className="inline-flex items-stretch overflow-hidden rounded-[4px] border border-ink/50 bg-white font-mono text-[13px] font-semibold leading-5 whitespace-nowrap"><span className="w-1.5 bg-[#1b459c]" aria-hidden /><span className="px-1.5 pt-px">{children}</span></span>
}

export function Simulated() {
  return <span className="chip inline-block rounded bg-warn-tint px-1.5 text-xs font-semibold text-idle whitespace-nowrap">Simulated</span>
}

type Look = { tone?: 'main' | 'plain' | 'danger' | 'quiet'; small?: boolean; className?: string }
const TONES = {
  main: 'bg-sign text-white hover:bg-sign-deep',
  plain: 'bg-white text-ink border border-[#b9c6bf] hover:bg-ground',
  danger: 'bg-white text-stop border border-stop/40 hover:bg-stop-tint',
  quiet: 'text-sign hover:bg-sign-tint',
}
const look = ({ tone = 'main', small, className = '' }: Look) =>
  `inline-flex items-center justify-center gap-2 rounded-lg pt-[0.12em] font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${small ? 'h-9 px-3 text-sm' : 'h-[42px] px-4'} ${TONES[tone]} ${className}`

export function Button({ tone, small, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & Look) {
  return <button type="button" {...props} className={look({ tone, small, className })} />
}
export function LinkButton({ to, tone, small, className, children }: Look & { to: string; children: ReactNode }) {
  return to.startsWith('http')
    ? <a href={to} target="_blank" rel="noreferrer" className={look({ tone, small, className })}>{children}</a>
    : <Link to={to} className={look({ tone, small, className })}>{children}</Link>
}

export function Page({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 md:px-8 md:py-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">{title}</h1>{action}</div>
      {children}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="card flex flex-col items-start gap-3 p-6"><h2 className="text-lg font-bold">{title}</h2>{children}</div>
}

export function Problem({ children }: { children?: ReactNode }) {
  return children ? <p role="alert" className="mb-4 rounded-lg bg-stop-tint px-3 py-2 font-medium text-stop">{children}</p> : null
}

/** On phones each row becomes a card, and every value takes its column title as a label. */
export function Table({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLTableElement>(null)
  useEffect(() => {
    const titles = [...ref.current!.querySelectorAll('thead th')].map((th) => th.textContent ?? '')
    for (const row of ref.current!.querySelectorAll<HTMLTableRowElement>('tbody tr')) [...row.cells].forEach((cell, i) => { cell.dataset.label = titles[i] ?? '' })
  })
  return <div className="card table-wrap"><table ref={ref} className="list">{children}</table></div>
}

export const Loading = () => <p className="p-6 text-muted">Loading…</p>

export function Field({ label, help, error, children }: { label: string; help?: ReactNode; error?: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1 block font-semibold">{label}</span>{children}{help && <span className="mt-1 block text-sm text-muted">{help}</span>}{error && <span className="mt-1 block text-sm font-medium text-stop">{error}</span>}</label>
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose() }} aria-label={title}
      className="m-auto w-[min(560px,calc(100vw-24px))] max-h-[calc(100dvh-24px)] rounded-2xl bg-white p-0 text-ink backdrop:bg-ink/45">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-3">
        <h2 className="text-lg font-bold">{title}</h2>
        <button onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-lg hover:bg-ground"><X size={20} /></button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  )
}

export type FormField = { name: string; label: string; type?: string; options?: [string | number, string][]; help?: string; required?: boolean; placeholder?: string; autoComplete?: string }
type Values = Record<string, string | number | null>

/** A plain form: sends empty fields as null and puts server messages under the right field. */
export function Form({ fields, initial = {}, submit, onSubmit, children }: { fields: FormField[]; initial?: Values; submit: string; onSubmit: (values: Values) => Promise<unknown>; children?: ReactNode }) {
  const [values, setValues] = useState<Values>(() => Object.fromEntries(fields.map((f) => [f.name, initial[f.name] ?? (f.required && f.options ? f.options[0]?.[0] ?? '' : '')])))
  const [error, setError] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await onSubmit(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === '' ? null : v]))) }
    catch (e) { setError(e as ApiError) }
    setBusy(false)
  }
  const known = error && fields.some((f) => error.fields?.[f.name])
  return (
    <form onSubmit={send} className="grid gap-4">
      {error && !known && <Problem>{error.message}</Problem>}
      {fields.map((f) => (
        <Field key={f.name} label={f.label} help={f.help} error={error?.fields?.[f.name]?.[0]}>
          {f.options
            ? <select className="input" value={values[f.name] ?? ''} required={f.required} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}>
                {!f.required && <option value="">None</option>}
                {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            : <input className="input" type={f.type ?? 'text'} step={f.type === 'number' ? 'any' : undefined} placeholder={f.placeholder} autoComplete={f.autoComplete} required={f.required} value={values[f.name] ?? ''} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} />}
        </Field>
      ))}
      {children}
      <div><Button type="submit" disabled={busy}>{busy ? 'Saving…' : submit}</Button></div>
    </form>
  )
}

export function Confirm({ title, text, action, onConfirm, onClose }: { title: string; text: string; action: string; onConfirm: () => Promise<unknown>; onClose: () => void }) {
  const [error, setError] = useState('')
  return (
    <Modal title={title} onClose={onClose}>
      <Problem>{error}</Problem>
      <p className="mb-5">{text}</p>
      <div className="flex gap-2">
        <Button tone="danger" onClick={() => onConfirm().then(onClose, (e: Error) => setError(e.message))}>{action}</Button>
        <Button tone="plain" onClick={onClose}>Keep it</Button>
      </div>
    </Modal>
  )
}

export function Copy({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [state, setState] = useState(label)
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('Copied') } catch { window.prompt('Copy this:', text) }
    setTimeout(() => setState(label), 1500)
  }
  return <Button tone="plain" small onClick={copy}>{state}</Button>
}
