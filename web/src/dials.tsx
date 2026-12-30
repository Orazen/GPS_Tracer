import { useEffect, useRef, useState } from 'react'
import { Battery, Fuel, Gauge as GaugeIcon, Milestone, Thermometer, Weight, Activity, type LucideIcon } from 'lucide-react'
import { time, type Fix, type LiveVehicle, type Sample } from './api'

export type Key = 'speed' | 'fuel' | 'rpm' | 'coolant' | 'power' | 'load' | 'odometer'
export const METRICS: { key: Key; label: string; unit: string; icon: LucideIcon; about: string; max?: number; bars?: boolean }[] = [
  { key: 'speed', label: 'Speed', unit: 'km/h', icon: GaugeIcon, about: 'From GPS, so every tracker sends it.', max: 100 },
  { key: 'fuel', label: 'Fuel level', unit: '%', icon: Fuel, about: 'Needs a tracker that reads the vehicle computer, or a fuel sensor.', max: 100 },
  { key: 'rpm', label: 'Engine speed', unit: 'rpm', icon: Activity, about: 'Needs a tracker that reads the vehicle computer.', max: 2000 },
  { key: 'coolant', label: 'Coolant', unit: '°C', icon: Thermometer, about: 'Needs a tracker that reads the vehicle computer.', max: 110 },
  { key: 'power', label: 'Vehicle battery', unit: 'V', icon: Battery, about: 'Sent by most trackers wired to the vehicle battery.' },
  { key: 'load', label: 'Engine load', unit: '%', icon: Weight, about: 'Needs a tracker that reads the vehicle computer.', max: 100 },
  { key: 'odometer', label: 'Odometer', unit: 'km', icon: Milestone, about: 'Sent by many wired trackers. A GPS odometer is an estimate.' },
]
export const read = (f: Fix | Sample | null | undefined, key: Key): number | undefined => f?.[key] ?? undefined
export const show = (n: number, key: Key) => key === 'power' ? n.toFixed(1) : n.toLocaleString('en-GB')

/** Values this old are the last ones received, not what the vehicle is doing now. */
export const stale = (v: LiveVehicle) => !!v.fixedAt && Date.now() - +new Date(v.fixedAt) > 15 * 60000

/** A short plain warning, or nothing when the value looks normal. */
export function concern(v: LiveVehicle, key: Key, companyLimit: number): string | null {
  const n = read(v.fix, key)
  if (n === undefined || stale(v)) return null
  if (key === 'speed' && n > (v.limit ?? companyLimit)) return 'Over the limit'
  if (key === 'fuel' && n <= 15) return 'Low'
  if (key === 'coolant' && n >= 105) return 'Too hot'
  if (key === 'power' && n < (n > 16 ? 23.6 : 11.8)) return 'Low'
  return null
}

const point = (deg: number, r: number) => [60 + r * Math.cos((deg * Math.PI) / 180), 60 + r * Math.sin((deg * Math.PI) / 180)]
/** A round dial like the one in a cab. */
export function Dial({ value, max, unit, label, mark, alarm }: { value: number | undefined; max: number; unit: string; label: string; mark?: number; alarm?: boolean }) {
  const [x1, y1] = point(150, 50), [x2, y2] = point(30, 50)
  const arc = `M${x1} ${y1}A50 50 0 1 1 ${x2} ${y2}`
  const part = Math.min(1, Math.max(0, (value ?? 0) / max))
  const at = 150 + 240 * Math.min(1, (mark ?? 0) / max)
  const [a, b] = [point(at, 41), point(at, 59)]
  return (
    <figure className="w-full max-w-44 text-center">
      <svg viewBox="0 0 120 98" className="w-full" role="img" aria-label={`${label}: ${value ?? 'no data'} ${value === undefined ? '' : unit}`}>
        <path d={arc} fill="none" stroke="var(--color-line)" strokeWidth="9" strokeLinecap="round" />
        <path d={arc} fill="none" pathLength={100} stroke={alarm ? 'var(--color-stop)' : 'var(--color-sign)'} strokeWidth="9" strokeLinecap="round" className="dial-fill" style={{ strokeDasharray: `${part * 100} 200`, opacity: part ? 1 : 0 }} />
        {mark !== undefined && <path d={`M${a}L${b}`} stroke="var(--color-ink)" strokeWidth="2.5" />}
        <text x="60" y="68" textAnchor="middle" fontSize={(value ?? 0) >= 1000 ? 24 : 30} fontWeight="800" fill="var(--color-ink)" style={{ fontVariantNumeric: 'tabular-nums' }}>{value === undefined ? '–' : value.toLocaleString('en-GB')}</text>
        <text x="60" y="84" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--color-muted)">{unit}</text>
      </svg>
      <figcaption className="text-sm font-semibold">{label}{mark !== undefined && <span className="font-normal text-muted">, limit {mark}</span>}</figcaption>
    </figure>
  )
}

/** One value over time. Pointer, touch and arrow keys all move the reading line. */
export function Chart({ samples, metric, limit, at, onAt }: { samples: Sample[]; metric: Key; limit?: number; at: number | null; onAt: (i: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(600)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const m = METRICS.find((x) => x.key === metric)!
  const H = 230, L = metric === 'odometer' ? 58 : 44, R = 12, T = 16, B = 26
  const values = samples.map((s) => read(s, metric)).filter((n): n is number => n !== undefined)
  const [t0, t1] = [+new Date(samples[0].at), +new Date(samples[samples.length - 1].at)]
  let lo = 0, hi = Math.max(m.max ?? 0, ...values, limit ?? 0)
  if (!m.max) { lo = Math.min(...values); hi = Math.max(...values); const pad = Math.max((hi - lo) * 0.15, 1); lo -= pad; hi += pad }
  const raw = (hi - lo) / 4, ten = 10 ** Math.floor(Math.log10(raw)), step = ten * ([1, 2, 5, 10].find((n) => n * ten >= raw) ?? 10)
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step
  const X = (v: string) => L + ((+new Date(v) - t0) / Math.max(1, t1 - t0)) * (w - L - R)
  const Y = (n: number) => T + (1 - (n - lo) / (hi - lo)) * (H - T - B)
  const lines: string[][] = [[]]
  let last = 0
  for (const s of samples) {
    const n = read(s, metric), t = +new Date(s.at)
    // A silence of more than ten minutes is shown as a gap.
    if (n === undefined || (last && t - last > 600000)) lines.push([])
    if (n !== undefined) lines[lines.length - 1].push(`${X(s.at).toFixed(1)} ${Y(n).toFixed(1)}`)
    last = t
  }
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step)
  const marks = w > 520 ? 5 : 3
  const times = Array.from({ length: marks }, (_, i) => new Date(t0 + ((t1 - t0) * i) / (marks - 1)).toISOString())
  const pick = (e: React.PointerEvent) => {
    const t = t0 + ((e.clientX - box.current!.getBoundingClientRect().left - L) / (w - L - R)) * (t1 - t0)
    let best = 0
    samples.forEach((s, i) => { if (Math.abs(+new Date(s.at) - t) < Math.abs(+new Date(samples[best].at) - t)) best = i })
    onAt(best)
  }
  const s = at === null ? null : samples[Math.min(at, samples.length - 1)], n = read(s, metric)
  return (
    <div ref={box} className="relative touch-pan-y select-none" tabIndex={0} role="group" aria-label={`${m.label} chart. Use the left and right arrow keys to read values.`}
      onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => onAt(null)} onBlur={() => onAt(null)}
      onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (d) { e.preventDefault(); onAt(Math.min(samples.length - 1, Math.max(0, (at ?? samples.length) + d * Math.max(1, Math.round(samples.length / 100))))) } }}>
      <svg width={w} height={H} className="block" aria-hidden>
        {ticks.map((y) => <g key={y}><path d={`M${L} ${Y(y)}H${w - R}`} stroke="var(--color-line)" /><text x={L - 8} y={Y(y) + 4} textAnchor="end" fontSize="12" fill="var(--color-muted)">{Number(y.toFixed(1)).toLocaleString('en-GB')}</text></g>)}
        {times.map((t, i) => <text key={t} x={X(t)} y={H - 6} textAnchor={i === 0 ? 'start' : i === times.length - 1 ? 'end' : 'middle'} fontSize="12" fill="var(--color-muted)">{time(t)}</text>)}
        {lines.filter((l) => l.length > 1).map((l, i) => <g key={i}><path d={`M${l.join('L')}L${l[l.length - 1].split(' ')[0]} ${Y(lo)}L${l[0].split(' ')[0]} ${Y(lo)}Z`} fill="var(--color-sign)" opacity=".09" /><path d={`M${l.join('L')}`} fill="none" stroke="var(--color-sign)" strokeWidth="2" strokeLinejoin="round" /></g>)}
        {limit !== undefined && <><path d={`M${L} ${Y(limit)}H${w - R}`} stroke="var(--color-ink)" strokeDasharray="5 4" /><text x={w - R} y={Y(limit) - 5} textAnchor="end" fontSize="12" fontWeight="600" fill="var(--color-ink)" stroke="white" strokeWidth="4" paintOrder="stroke">Limit {limit}</text></>}
        {s && <path d={`M${X(s.at)} ${T}V${H - B}`} stroke="var(--color-ink)" strokeOpacity=".5" />}
        {s && n !== undefined && <circle cx={X(s.at)} cy={Y(n)} r="5" fill="var(--color-sign)" stroke="white" strokeWidth="2" />}
      </svg>
      {s && <div className="pointer-events-none absolute top-0 rounded-lg bg-ink px-2.5 pb-1 pt-1.5 text-sm leading-tight text-white" style={X(s.at) > w / 2 ? { right: w - X(s.at) + 10 } : { left: X(s.at) + 10 }}>
        <strong className="block tabular-nums">{n === undefined ? 'Not sent' : `${show(n, metric)} ${m.unit}`}</strong><span className="opacity-85">{time(s.at)}</span>
      </div>}
    </div>
  )
}
