import { useCallback, useEffect, useRef, useState } from 'react'
import { SectionGroup } from '../Section'
import { ScrapError, newIdempotencyKey } from '../../api/scrap'

/**
 * Pieces shared by the three scrap-service screens (Scrap, Inventory, Sales).
 * Every figure on them comes from the scrap API through the dashboard proxy;
 * nothing here invents a number.
 */

export function Panel({ icon, title, sub, end, children }) {
  return (
    <SectionGroup icon={icon} title={title} sub={sub} end={end} card="panel">
      {children}
    </SectionGroup>
  )
}

/** Read hook: { data, err, loading, reload }. Errors become text, never a crash. */
export function useScrap(fetcher, deps = []) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(true)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const d = await fetcher()
      if (alive.current) { setData(d); setErr(null) }
    } catch (e) {
      if (alive.current) setErr(e)
    } finally {
      if (alive.current) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => { reload() }, [reload])
  return { data, err, loading, reload }
}

/**
 * Write hook for one form. Keeps ONE idempotency key per logical submission, so a
 * retry after a network failure replays instead of posting twice; a success
 * rotates the key for the next record.
 */
export function useSubmit(t) {
  const keyRef = useRef(newIdempotencyKey())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [ok, setOk] = useState(null)

  const submit = useCallback(async (action, okMessage) => {
    setBusy(true)
    setErr(null)
    setOk(null)
    try {
      const result = await action(keyRef.current)
      keyRef.current = newIdempotencyKey()
      setOk(okMessage || t('scrapSaved'))
      return result
    } catch (e) {
      setErr(errorText(t, e))
      return null
    } finally {
      setBusy(false)
    }
  }, [t])

  return { submit, busy, err, ok, clear: () => { setErr(null); setOk(null) } }
}

// Server refusals the operator will actually meet, translated; anything else is
// shown as the server wrote it rather than guessed at.
const KNOWN_DETAILS = [
  ['would make stock negative', 'scrapErrNegative'],
  ['already has an active weigh ticket', 'scrapErrWeighed'],
  ['is already delivered', 'scrapErrConfirmed'],
]

/** One line of text for any scrap error, in the user's language. */
export function errorText(t, e) {
  if (e instanceof ScrapError) {
    if (e.unauthorised) return t('scrapErrAuth')
    if (e.forbidden) return t('scrapErrForbidden')
    if (e.status === 409) {
      const known = KNOWN_DETAILS.find(([needle]) => (e.detail || '').includes(needle))
      return `${t('scrapErrConflict')}: ${known ? t(known[1]) : e.detail || ''}`.replace(/: $/, '')
    }
    if (e.status === 404) return `${t('scrapErrNotFound')}${e.detail ? `: ${e.detail}` : ''}`
    return e.detail || e.message
  }
  return t('serverError')
}

export function Feedback({ err, ok }) {
  return (
    <>
      {ok && <p className="small ok" role="status">{ok}</p>}
      {err && <p className="err" role="alert">{err}</p>}
    </>
  )
}

export function LoadError({ t, err, onRetry }) {
  if (!err) return null
  return (
    <p className="err" role="alert">
      {errorText(t, err)}{' '}
      {onRetry && <button type="button" className="btn tiny ghost" onClick={onRetry}>{t('retry')}</button>}
    </p>
  )
}

/** Read-only users (Traccar `readonly`) see data but no forms; the server enforces it too. */
export const canWrite = (user) => !!user && user.readonly !== true

export function fmtQty(n, unit = 'kg', lang = 'it') {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—'
  const v = Number(n).toLocaleString(lang === 'en' ? 'en-GB' : 'it-IT', { maximumFractionDigits: 2, useGrouping: 'always' })
  return unit ? `${v} ${unit}` : v
}

export function fmtMoney(n, currency = 'EUR', lang = 'it') {
  if (n === null || n === undefined) return '—'
  try {
    return Number(n).toLocaleString(lang === 'en' ? 'en-GB' : 'it-IT', { style: 'currency', currency, useGrouping: 'always' })
  } catch {
    return `${n} ${currency}`
  }
}

export function fmtDate(iso, lang = 'it') {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString(lang === 'en' ? 'en-GB' : 'it-IT', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

/** Status word -> chip class. Unknown values stay neutral rather than guessing. */
export function statusClass(s) {
  switch (s) {
    case 'delivered':
    case 'closed':
    case 'confirmed':
    case 'invoiced':
      return 'sev-ok'
    case 'cancelled':
      return 'sev-breach'
    case 'weighed':
    case 'in_transit':
    case 'pending':
      return 'sev-unknown'
    default:
      return 'sev-muted'
  }
}

export function StatusChip({ t, value }) {
  return <span className={`sev ${statusClass(value)}`}>{t(`st_${value}`) === `st_${value}` ? value : t(`st_${value}`)}</span>
}

/** Read the named fields of a form into a plain object, blanks dropped. */
export function formValues(form) {
  const out = {}
  for (const [k, v] of new FormData(form).entries()) {
    const s = typeof v === 'string' ? v.trim() : v
    if (s !== '') out[k] = s
  }
  return out
}

export const LOAD_STATUSES = ['created', 'weighed', 'in_transit', 'delivered', 'closed', 'cancelled']
export const ORDER_STATUSES = ['draft', 'confirmed', 'delivered', 'invoiced', 'cancelled']
export const MOVEMENT_TYPES = ['receipt', 'issue', 'transfer_in', 'transfer_out', 'adjustment', 'reservation', 'release']
