import { useState } from 'react'
import { api, type Place } from './api'
import { Button, Field } from './ui'

export default function PlacePicker({ label, value, onChange, error }: { label: string; value: Place | null; onChange: (p: Place | null) => void; error?: string }) {
  const [text, setText] = useState(value?.label ?? '')
  const [found, setFound] = useState<Place[] | null>(null)
  const [busy, setBusy] = useState(false)
  const search = async () => {
    if (text.trim().length < 2) return
    setBusy(true)
    try { setFound(await api<Place[]>('places?q=' + encodeURIComponent(text.trim()))) } catch { setFound([]) }
    setBusy(false)
  }
  return (
    <div>
      <Field label={label} error={error}>
        <span className="flex gap-2">
          <input className="input" value={text} placeholder="Town or street address" onChange={(e) => { setText(e.target.value); setFound(null); if (value) onChange(null) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search() } }} />
          <Button tone="plain" onClick={search} disabled={busy}>{busy ? 'Looking…' : 'Find'}</Button>
        </span>
      </Field>
      {value && <p className="mt-1 text-sm font-semibold text-moving">Place found</p>}
      {found && !value && (found.length ? <ul className="card mt-2 max-h-48 overflow-y-auto">{found.map((p) => <li key={p.label + p.lat}><button type="button" className="w-full px-3 py-2 text-left hover:bg-sign-tint" onClick={() => { onChange(p); setText(p.label); setFound(null) }}>{p.label}</button></li>)}</ul> : <p className="mt-1 text-sm">Nothing found. Try the town name alone.</p>)}
    </div>
  )
}
