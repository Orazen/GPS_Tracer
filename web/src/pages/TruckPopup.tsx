import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ago, api, date, dateTime, duration, time, type DriverProfile as Profile, type LiveVehicle } from '../api'
import { DriverPicture, VehiclePicture } from '../art'
import { Plate, Simulated, StatusLabel } from '../ui'
import { age, Facts, until } from './DriverProfile'
import type { Info } from './Live'
import { euro } from './Records'

type Loaded = { at: number; info: Info; driver: Profile | null }
const FRESH_MS = 60000

const today = () => {
  const a = new Date(); a.setHours(0, 0, 0, 0)
  const b = new Date(a); b.setDate(b.getDate() + 1)
  return `from=${encodeURIComponent(a.toISOString())}&to=${encodeURIComponent(b.toISOString())}`
}

/** Opens a card with everything about a truck while the mouse rests on it. Touch screens use a tap and the panel instead. */
export function useTruckPopup(vehicles: LiveVehicle[]) {
  const [over, setOver] = useState<{ id: number; rect: DOMRect } | null>(null)
  const timer = useRef(0)
  const cache = useRef(new Map<number, Loaded>())
  const later = useCallback((work: () => void, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(work, ms) }, [])
  const enter = useCallback((id: number, rect: DOMRect) => later(() => setOver({ id, rect }), 150), [later])
  // A short wait lets the mouse travel from the truck into the card.
  const leave = useCallback(() => later(() => setOver(null), 250), [later])
  const close = useCallback(() => { clearTimeout(timer.current); setOver(null) }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!over) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [over, close])
  const v = over && vehicles.find((x) => x.id === over.id)
  const popup = v ? createPortal(<Card key={v.id} v={v} rect={over.rect} cache={cache.current} onEnter={() => clearTimeout(timer.current)} onLeave={leave} />, document.body) : null
  const onHover = useCallback((id: number | string | null, rect?: DOMRect) => { if (id === null) leave(); else enter(id as number, rect!) }, [enter, leave])
  return { popup, onHover, close }
}

function Card({ v, rect, cache, onEnter, onLeave }: { v: LiveVehicle; rect: DOMRect; cache: Map<number, Loaded>; onEnter: () => void; onLeave: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [data, setData] = useState<Loaded | undefined>(() => { const c = cache.get(v.id); return c && Date.now() - c.at < FRESH_MS ? c : undefined })
  const [error, setError] = useState('')
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  useEffect(() => {
    if (data) return
    let live = true
    ;(async () => {
      const info = await api<Info>(`vehicles/${v.id}/details?${today()}`)
      const loaded = { at: Date.now(), info, driver: info.driver ? await api<Profile>(`drivers/${info.driver.id}`) : null }
      cache.set(v.id, loaded)
      if (live) setData(loaded)
    })().catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [])
  // Listens on the element itself: the map's own markers sit outside React, which misses the move from one to the other.
  const hands = useRef({ onEnter, onLeave })
  hands.current = { onEnter, onLeave }
  useEffect(() => {
    const el = box.current!, enter = () => hands.current.onEnter(), leave = () => hands.current.onLeave()
    el.addEventListener('pointerenter', enter); el.addEventListener('pointermove', enter); el.addEventListener('pointerleave', leave)
    return () => { el.removeEventListener('pointerenter', enter); el.removeEventListener('pointermove', enter); el.removeEventListener('pointerleave', leave) }
  }, [])
  // Beside the truck where there is room, and always fully on the screen.
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = box.current!
    const right = rect.right + 10, left = rect.left - w - 10
    const x = right + w <= innerWidth - 8 ? right : left >= 8 ? left : innerWidth - w - 8
    setAt({ left: Math.max(8, x), top: Math.max(8, Math.min(innerHeight - h - 8, rect.top + rect.height / 2 - h / 2)) })
  }, [rect, data, error])
  const f = v.fix, info = data?.info, d = data?.driver, job = info?.job
  const pictures = d?.full ? [['Front', d.licence_front_url], ['Back', d.licence_back_url]] as const : []
  const title = (t: string) => <h3 className="mb-1.5 mt-3.5 font-bold">{t}</h3>
  return (
    <div ref={box} role="dialog" aria-label={`${v.name}, all details`} style={at ?? { left: 0, top: 0, visibility: 'hidden' }}
      className="fixed z-50 max-h-[calc(100dvh-16px)] w-[min(680px,calc(100vw-16px))] overflow-y-auto rounded-2xl border border-line bg-white text-ink shadow-2xl">
      <div className="grid sm:grid-cols-2">
        <section aria-label="Truck" className="p-4">
          <VehiclePicture v={v} moving={v.status === 'moving'} className="h-28" />
          <div className="mt-2.5 flex flex-wrap items-center gap-2"><h2 className="text-xl font-bold">{v.name}</h2>{v.plate && <Plate>{v.plate}</Plate>}{v.simulated && <Simulated />}</div>
          <p className="mb-2.5 flex flex-wrap items-center gap-x-3 text-sm"><StatusLabel status={v.status} /><span className="text-muted">{v.place ?? 'Place unknown'}</span></p>
          <Facts rows={[
            ['Speed', f && `${f.speed} km/h`], ['Last position', ago(v.fixedAt)],
            ...(f?.fuel !== undefined ? [['Fuel', `${f.fuel}%`] as [string, string]] : []), ...(info?.today ? [['Today', `${info.today.km} km, ${duration(info.today.minutes)}`] as [string, string]] : []),
            ['Make and model', v.makeModel], ['GPS tracker', v.tracker], ...(info?.costs != null ? [['Costs, 30 days', euro(info.costs)] as [string, string]] : []),
          ]} />
          {info && <>
            {title('Current job')}
            {job ? <div className="text-sm"><p className="font-semibold">{job.pickup} to {job.dropoff}</p><p>{job.customer}, {job.reference}{job.cargo ? `. ${job.cargo}` : ''}</p>
              {job.estimate ? <p className="text-muted">About {job.estimate.km} km left, arrival around {time(job.estimate.eta)} (rough estimate)</p> : <p className="text-muted">{job.status === 'planned' ? 'Planned, not started' : 'On the way'}{job.due_at ? `, due ${dateTime(job.due_at)}` : ''}</p>}</div> : <p className="text-sm text-muted">No shipment for this vehicle.</p>}
            {info.due.length > 0 && <>{title('Service and papers')}<ul className="grid gap-1 text-sm">{info.due.slice(0, 3).map((x) => <li key={x.what + x.on} className="flex justify-between gap-3"><span>{x.what}</span><strong className="whitespace-nowrap">{until(x.on)}</strong></li>)}</ul></>}
          </>}
        </section>
        <section aria-label="Driver" className="bg-sign-tint p-4">
          {error ? <p className="font-semibold text-stop">{error}</p> : !info ? <p className="text-muted">Loading driver…</p> : !d ? <p><span className="block text-sm text-muted">Driver</span><strong className="text-xl">Not assigned</strong></p> : <>
            <div className="flex gap-3.5"><DriverPicture d={d} className="h-28 w-24 shrink-0" />
              <div className="min-w-0"><p className="text-sm text-muted">Driver</p><h2 className="break-words text-xl font-bold leading-tight">{d.name}</h2>{d.phone && <a href={`tel:${d.phone}`} className="mt-1 inline-block font-semibold text-sign underline underline-offset-2">{d.phone}</a>}
                {d.hours && <p className="mt-1 text-sm">Drove {duration(d.hours.driving)} on {date(d.hours.day)}</p>}</div></div>
            {!d.full ? <p className="mt-3 text-sm text-muted">Your role does not show licence and personal details.</p> : <>
              {title('Driving licence')}
              <Facts rows={[['Number', d.licence_no], ['Categories', d.licence_categories], ['Issued', date(d.licence_issued)], ['Valid until', d.licence_expires && until(d.licence_expires)]]} />
              <div className="mt-2 grid grid-cols-2 gap-2">{pictures.map(([side, url]) => url ? <img key={side} src={url} alt={`Licence, ${side.toLowerCase()}`} className="aspect-[1.586] w-full rounded-lg border border-line bg-white object-cover" /> : <p key={side} className="rounded-lg border border-dashed border-muted/50 px-2 py-2 text-center text-xs text-muted">{side} picture not added</p>)}</div>
              {title('Personal details')}
              <Facts rows={[['Born', d.born_on && `${date(d.born_on)} (${age(d.born_on)})`], ['With company since', date(d.hired_on)], ['Email', d.email], ['Address', d.address], ['Emergency contact', (d.emergency_name || d.emergency_phone) && `${d.emergency_name ?? ''} ${d.emergency_phone ?? ''}`], ['Driver card', d.card_expires && <>Until {until(d.card_expires)}</>]]} />
            </>}
          </>}
        </section>
      </div>
    </div>
  )
}
