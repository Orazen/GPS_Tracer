import { Ban, Gauge, KeyRound, LogIn, LogOut, MoonStar, SquareParking, Timer, TriangleAlert, WifiOff } from 'lucide-react'
import { api, dateTime, useApi, type VehicleRef } from '../api'
import { Button, Empty, Loading, Page, Problem } from '../ui'

type Alert = { id: number; type: string; title: string; place: string | null; happened_at: string; read_at: string | null; vehicle: VehicleRef | null }
const ICON: Record<string, [typeof Gauge, string]> = { deviceOverspeed: [Gauge, 'text-stop'], geofenceEnter: [LogIn, 'text-stopped'], geofenceExit: [LogOut, 'text-stopped'], deviceOffline: [WifiOff, 'text-muted'], restricted: [Ban, 'text-stop'], afterHours: [MoonStar, 'text-stop'], idle: [Timer, 'text-idle'], ignitionOn: [KeyRound, 'text-moving'], ignitionOff: [KeyRound, 'text-muted'], deviceStopped: [SquareParking, 'text-stopped'] }

export default function Alerts({ onRead }: { onRead: () => void }) {
  const { data, error, reload } = useApi<Alert[]>('alerts', 10000)
  const read = async () => { await api('alerts/read', 'POST', {}).catch(() => null); reload(); onRead() }
  const unread = data?.some((a) => !a.read_at)
  return (
    <Page title="Alerts" action={unread && <Button tone="plain" onClick={read}>Mark all as read</Button>}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="Nothing to report"><p>Speeding, zone arrivals and departures, tracker alarms and lost connections appear here.</p></Empty>}
      {!!data?.length && <ul className="card">{data.map((a) => {
        const [Icon, color] = ICON[a.type] ?? [TriangleAlert, 'text-stop']
        return (
          <li key={a.id} className="grid grid-cols-[28px_1fr_auto] items-center gap-3 border-b border-line px-4 py-3 last:border-0">
            <Icon size={20} className={color} aria-hidden />
            <span><span className={a.read_at ? '' : 'font-bold'}>{a.vehicle?.name}: {a.title}</span>{a.place && <span className="block text-sm text-muted">{a.place}</span>}</span>
            <span className="text-right text-sm text-muted">{dateTime(a.happened_at)}{!a.read_at && <span className="block font-semibold text-sign">New</span>}</span>
          </li>
        )
      })}</ul>}
    </Page>
  )
}
