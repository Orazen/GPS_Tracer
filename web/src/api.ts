import { useCallback, useEffect, useRef, useState } from 'react'

export type Fix = { lat: number; lon: number; speed: number; course: number; ignition: boolean | null; power?: number; battery: number | null; satellites: number | null; rpm?: number; fuel?: number; coolant?: number; load?: number; odometer?: number; signal?: number }
export type Status = 'moving' | 'idle' | 'stopped' | 'offline' | 'waiting' | 'none'
export type LiveVehicle = { id: number; name: string; plate: string | null; type: string; colour: string | null; photo: string | null; makeModel: string | null; limit: number | null; tracker: string | null; driver: string | null; status: Status; simulated: boolean; fix: Fix | null; fixedAt: string | null; seenAt: string | null; place: string | null }
export type Device = { id: number; vehicle_id: number | null; model: string; protocol: string; port: number; identifier: string; sim_number: string | null; apn: string | null; sim_iccid: string | null; sim_operator: string | null; sim_expires: string | null; sim_cost: number | null; last_seen_at: string | null; fixed_at: string | null; last_fix: Fix | null; is_simulated: boolean; status: Status; vehicle?: VehicleRef | null }
export type VehicleRef = { id: number; name: string; plate: string | null }
export type Vehicle = VehicleRef & { type: string; make_model: string | null; driver_id: number | null; speed_limit: number | null; fuel_per_100km: number | null; colour: string | null; photo_url: string | null; device: Device | null; driver: { id: number; name: string } | null }
export type Driver = { id: number; name: string; phone: string | null; licence_no: string | null; licence_expires: string | null; card_no: string | null; card_expires: string | null; privacy_notice_on: string | null; photo_url: string | null; licence_categories: string | null; hired_on: string | null; vehicles: VehicleRef[] }
export type DriverProfile = Driver & { full: boolean; born_on: string | null; email: string | null; address: string | null; emergency_name: string | null; emergency_phone: string | null; licence_authority: string | null; licence_issued: string | null; licence_front_url: string | null; licence_back_url: string | null; hours: { day: string; driving: number; work: number } | null }
export type Setup = { host: string | null; port: number; open: boolean; phone_url: string | null; reach: 'hidden' | 'lan' | 'public'; intro: string | null; steps: { label: string; text: string }[]; alternative: string | null; source: string | null; phone_link: string | null; can_test: boolean }
export type Sample = { at: string; lat: number; lon: number; speed: number; rpm?: number; fuel?: number; coolant?: number; load?: number; power?: number; odometer?: number }
export type Place = { label: string; lat: number; lon: number }
export type Session = {
  app: { name: string; demo: boolean; registration: boolean; mapStyle: string }
  user: null | { name: string; email: string; role: 'owner' | 'manager' | 'dispatcher' | 'viewer' | 'driver'; platformAdmin: boolean; company: { id: number; name: string; is_demo: boolean; plan: string; device_limit: number; speed_limit: number } }
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public fields: Record<string, string[]> = {}) { super(message) }
}

const cookie = (name: string) => decodeURIComponent(document.cookie.split('; ').find((c) => c.startsWith(name + '='))?.split('=')[1] ?? '')

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response
  const file = body instanceof FormData
  try {
    response = await fetch('/api/' + path, {
      method, credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(file ? {} : { 'Content-Type': 'application/json' }), 'X-XSRF-TOKEN': cookie('XSRF-TOKEN') },
      body: body === undefined ? undefined : file ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('No connection to the server. Check that it is running.', 0)
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401 || response.status === 419) window.dispatchEvent(new Event('session-ended'))
    throw new ApiError(data?.message || 'Something went wrong on the server.', response.status, data?.errors)
  }
  return data as T
}

/** Shrinks a photo in the browser, so a 12 MB phone picture uploads quickly. */
export async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => { throw new Error('This picture could not be read. Try a JPG or PNG.') })
  const scale = Math.min(1, 1400 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale)
  const pen = canvas.getContext('2d')!
  pen.fillStyle = 'white'; pen.fillRect(0, 0, canvas.width, canvas.height); pen.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((done, fail) => canvas.toBlob((b) => b ? done(b) : fail(new Error('This picture could not be read.')), 'image/jpeg', 0.85))
}

/** Loads a path, and again every `every` milliseconds while the tab is visible. */
export function useApi<T>(path: string | null, every = 0) {
  const [state, setState] = useState<{ path: string | null; data?: T; error?: string }>({ path })
  const current = useRef(path)
  current.current = path
  const load = useCallback(async () => {
    if (!path) return
    try {
      const data = await api<T>(path)
      if (current.current === path) setState({ path, data })
    } catch (e) {
      if (current.current === path) setState((s) => ({ path, data: s.path === path ? s.data : undefined, error: (e as Error).message }))
    }
  }, [path])
  useEffect(() => {
    load()
    if (!every) return
    const timer = setInterval(() => { if (!document.hidden) load() }, every)
    return () => clearInterval(timer)
  }, [load, every])
  const fresh = state.path === path
  return { data: fresh ? state.data : undefined, error: fresh ? state.error : undefined, reload: load }
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const time = (v: string | null | undefined) => v ? new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''
export const date = (v: string | null | undefined) => v ? new Date(v.length === 10 ? v + 'T12:00' : v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
export const dateTime = (v: string | null | undefined) => v ? new Date(v).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
export function ago(v: string | null | undefined) {
  if (!v) return 'never'
  const s = Math.max(0, (Date.now() - new Date(v).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} days ago`
}
export const duration = (min: number) => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`

/** Saves rows as a CSV file. A leading =, +, - or @ would run as a formula in Excel, so it gets a quote. */
export function saveCsv(name: string, rows: unknown[][]) {
  const cell = (v: unknown) => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"` }
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }))
  const a = document.createElement('a'); a.href = url; a.download = `${name}.csv`; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
