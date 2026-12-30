import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, ApiError, date, useApi } from '../api'
import { Button, Empty, LinkButton, Loading, Page, Problem, Simulated, Table } from '../ui'

type Kind = 'driving' | 'work' | 'available' | 'rest' | 'unknown'
type Day = { day: string; km: number; changes: [number, Kind][]; totals: Record<Kind, number> }
type Data = { driver: { id: number; name: string; card_no: string | null; card_expires: string | null }; days: Day[]; findings: { day: string; rule: string; text: string }[]; simulated: boolean }
type List = { drivers: { id: number; name: string; card_no: string | null; card_expires: string | null; last_day: string | null }[]; files: { id: number; driver_id: number; file_name: string; card_no: string | null; card_holder: string | null; from_day: string; to_day: string; is_simulated: boolean; created_at: string }[] }

/** Height tells the activities apart as well as colour, like the printout from a tachograph. */
const LOOK: Record<Kind, [string, string, number]> = { driving: ['Driving', '#00834c', 100], work: ['Other work', '#2458a6', 70], available: ['Available', '#e08a00', 45], rest: ['Rest', '#b9c6bf', 18], unknown: ['No record', 'transparent', 100] }
const h = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`
const day = (d: string) => new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

export default function Tacho() {
  const [params, setParams] = useSearchParams()
  const list = useApi<List>('tachograph')
  const id = Number(params.get('driver')) || list.data?.drivers.find((d) => d.last_day)?.id || list.data?.drivers[0]?.id
  const { data, error, reload } = useApi<Data>(id ? `tachograph/${id}` : null)
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: string; other?: File }>({})
  const send = async (file: File, other = false) => {
    setState({ busy: true })
    const body = new FormData()
    body.append('file', file); if (other) body.append('other_card', '1')
    try {
      const r = await api<{ from_day: string; to_day: string }>(`tachograph/${id}`, 'POST', body)
      setState({ done: `Imported ${date(r.from_day)} to ${date(r.to_day)}.` }); list.reload(); reload()
    } catch (e) { const m = (e as ApiError).message; setState({ error: m, other: m.startsWith('This card belongs') ? file : undefined }) }
  }
  if (!list.data) return list.error ? <Page title="Tachograph"><Problem>{list.error}</Problem></Page> : <Loading />
  if (!list.data.drivers.length) return <Page title="Tachograph"><Empty title="No drivers yet"><p>Add a driver, then import the file from their driver card.</p><LinkButton to="/drivers">Add a driver</LinkButton></Empty></Page>
  const flagged = new Map<string, string[]>()
  for (const f of data?.findings ?? []) flagged.set(f.day, [...flagged.get(f.day) ?? [], f.text])
  const files = list.data.files.filter((f) => f.driver_id === id)
  return (
    <Page title="Tachograph" action={<><input ref={input} type="file" accept=".ddd,.c1b,.esm,.tgd,.v1b" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send(f) }} /><Button disabled={state.busy} onClick={() => input.current!.click()}><Upload size={17} />{state.busy ? 'Reading…' : 'Import driver card file'}</Button></>}>
      <div className="mb-5 flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className="w-64"><span className="mb-1 block font-semibold">Driver</span><select className="input" value={id} onChange={(e) => { setState({}); setParams({ driver: e.target.value }, { replace: true }) }}>{list.data.drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        {data && <p className="pb-2">{data.driver.card_no ? <>Card <span className="font-mono">{data.driver.card_no}</span>{data.driver.card_expires && `, valid until ${date(data.driver.card_expires)}`}</> : 'No card imported yet'} {data.simulated && <Simulated />}</p>}
      </div>
      <Problem>{error || state.error}</Problem>
      {state.other && <p className="mb-4"><Button small tone="plain" onClick={() => send(state.other!, true)}>It is the right driver, import anyway</Button></p>}
      {state.done && <p role="status" className="mb-4 font-semibold text-moving">{state.done}</p>}
      {data?.days.length === 0 && <Empty title="No card data yet"><p>Download the driver card with a card reader or the tachograph key, then import the .DDD file here. An ordinary GPS tracker does not deliver this data.</p></Empty>}
      {!!data?.days.length && <>
        <section className="card mb-6 p-5"><h2 className="mb-1 text-lg font-bold">{data.findings.length ? `${data.findings.length} ${data.findings.length === 1 ? 'point' : 'points'} to check` : 'Nothing stands out'}</h2>
          <p className="max-w-3xl text-sm text-muted">Compared with the main driving and rest times of Regulation (EC) 561/2006. This is a trial check, not proof of a violation or of compliance. It has not been tested with genuine driver cards yet.</p>
          {data.findings.length > 0 && <ul className="mt-3 grid gap-2">{data.findings.map((f, i) => <li key={i} className="flex flex-wrap gap-x-3 border-t border-line pt-2"><strong className="w-28 whitespace-nowrap text-stop">{day(f.day)}</strong><span>{f.text}</span></li>)}</ul>}
        </section>
        <section className="card overflow-hidden"><div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-4 py-3 text-sm">{(['driving', 'work', 'available', 'rest'] as const).map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className="inline-block w-3 rounded-sm" style={{ background: LOOK[k][1], height: LOOK[k][2] / 6 }} />{LOOK[k][0]}</span>)}<span className="ml-auto text-muted">Times are UTC, as on the card</span></div>
          <ol>{[...data.days].reverse().map((d) => <li key={d.day} className="grid items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 last:border-0 md:grid-cols-[110px_1fr_250px]">
            <strong className={`whitespace-nowrap ${flagged.has(d.day) ? 'text-stop' : ''}`} title={flagged.get(d.day)?.join('. ')}>{day(d.day)}</strong>
            <div className="relative h-9 border-b border-line" role="img" aria-label={`${day(d.day)}: ${h(d.totals.driving)} driving, ${h(d.totals.work)} other work, ${h(d.totals.rest)} rest`}>
              {[6, 12, 18].map((t) => <span key={t} className="absolute inset-y-0 border-l border-line" style={{ left: `${t / 24 * 100}%` }} />)}
              {d.changes.map(([from, kind], i) => { const to = d.changes[i + 1]?.[0] ?? 1440; return <span key={i} title={`${LOOK[kind][0]}, ${h(from)} to ${h(to)}`} className={`absolute bottom-0 ${kind === 'unknown' ? 'border border-dashed border-[#b9c6bf]' : ''}`} style={{ left: `${from / 14.4}%`, width: `${(to - from) / 14.4}%`, height: `${LOOK[kind][2]}%`, background: LOOK[kind][1] }} /> })}
            </div>
            <p className="text-sm tabular-nums md:text-right">{d.totals.driving + d.totals.work > 0 ? <><strong>{h(d.totals.driving)}</strong> driving, {h(d.totals.work)} work, {d.km} km</> : <span className="text-muted">No driving</span>}</p></li>)}</ol>
          <p className="hidden border-t border-line px-4 py-2 text-xs text-muted md:block">The thin lines mark 6:00, 12:00 and 18:00.</p></section>
        {files.length > 0 && <><h2 className="mb-3 mt-8 text-lg font-bold">Imported files</h2><Table><thead><tr><th>File</th><th>Card holder</th><th>Days</th><th /></tr></thead><tbody>{files.map((f) => <tr key={f.id}><td><strong>{f.file_name}</strong> {f.is_simulated && <Simulated />}</td><td>{f.card_holder}</td><td>{date(f.from_day)} to {date(f.to_day)}</td><td className="text-right"><a className="font-semibold text-sign underline underline-offset-2" href={`/api/tachograph/files/${f.id}`}>Download original</a></td></tr>)}</tbody></Table></>}
      </>}
    </Page>
  )
}
