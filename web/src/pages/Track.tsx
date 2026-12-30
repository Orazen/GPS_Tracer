import { useMemo } from 'react'
import { useParams } from 'react-router'
import { ago, dateTime, time, useApi } from '../api'
import { Logo } from '../App'
import FleetMap from '../map'
import { Loading, Simulated, useSession } from '../ui'

type Tracking = { carrier: string; reference: string; cargo: string | null; status: string; pickup: { name: string; lat: number; lon: number }; dropoff: { name: string; lat: number; lon: number }; dueAt: string | null; startedAt: string | null; deliveredAt: string | null; receivedBy: string | null; vehicle: { type: string; colour: string | null } | null; position: { lat: number; lon: number; course: number; at: string } | null; estimate: { km: number; eta: string; progress: number } | null; simulated: boolean }

/** What the customer sees. No sign-in, and nothing about the rest of the fleet. */
export default function Track() {
  const { token } = useParams()
  const { session } = useSession()
  const { data: s, error } = useApi<Tracking>(`track/${token}`, 15000)
  const pins = useMemo(() => s ? [{ ...s.pickup, label: `Pickup: ${s.pickup.name}`, color: '#6d7a73' }, { ...s.dropoff, label: `Delivery: ${s.dropoff.name}`, color: '#005a36' }] : [], [s?.pickup.lat, s?.dropoff.lat])
  const truck = useMemo(() => s?.position ? [{ id: 'truck', name: 'Your delivery', ...s.vehicle, ...s.position, status: 'moving' as const }] : [], [s?.position?.lat, s?.position?.lon])
  if (!s) return error ? <div className="grid h-full place-items-center p-6 text-center"><p>We could not find this shipment. Ask the sender for a new link.</p></div> : <Loading />
  const headline = s.status === 'delivered' ? 'Delivered' : s.status === 'cancelled' ? 'This shipment was cancelled' : s.status === 'planned' ? 'Waiting to be collected' : s.estimate ? `Arriving around ${time(s.estimate.eta)}` : 'On the way'
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between gap-4 bg-sign px-4 py-3 text-white"><Logo name={session.app.name} /><span className="text-right font-semibold">{s.carrier}</span></header>
      <div className="grid gap-1 bg-white px-4 py-5 md:px-8">
        <h1 className="flex flex-wrap items-center gap-3 text-3xl font-extrabold">{headline}{s.simulated && <Simulated />}</h1>
        <p className="text-lg">{s.pickup.name} to {s.dropoff.name}</p>
        <p className="text-muted">Shipment {s.reference}{s.cargo ? `. ${s.cargo}` : ''}</p>
        {s.estimate && <p className="text-muted">About {s.estimate.km} km to go. The time is a rough estimate.{s.position && ` Position from ${ago(s.position.at)}.`}</p>}
        {s.status === 'delivered' && <p className="text-muted">{dateTime(s.deliveredAt)}{s.receivedBy ? `, received by ${s.receivedBy}` : ''}</p>}
        {s.status === 'planned' && s.dueAt && <p className="text-muted">Planned delivery {dateTime(s.dueAt)}</p>}
      </div>
      <div className="min-h-64 flex-1"><FleetMap label="Shipment route" pins={pins} vehicles={truck} fitKey={s.status} /></div>
    </div>
  )
}
