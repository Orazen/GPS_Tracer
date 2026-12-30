import { Activity, Bell, Boxes, CalendarClock, ChartColumn, CircleDot, Ellipsis, FileText, Gauge, Handshake, IdCard, KeyRound, LayoutDashboard, LogOut, MapPinned, Package, Radio, ReceiptEuro, Route as RouteIcon, Scale, Settings, ShieldCheck, Truck, Wallet, Wrench } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { api, useApi, type LiveVehicle, type Session } from './api'
import { Form, Loading, Modal, SessionContext } from './ui'
import { InstallButton, OfflineBar } from './install'
import { SharingPill } from './share'
import SignIn from './pages/SignIn'

const Overview = lazy(() => import('./pages/Overview'))
const My = lazy(() => import('./pages/My'))
const Loads = lazy(() => import('./pages/Loads'))
const LoadDetail = lazy(() => import('./pages/LoadDetail'))
const Stock = lazy(() => import('./pages/Stock'))
const Sales = lazy(() => import('./pages/Sales'))
const Documents = lazy(() => import('./pages/Documents'))
const Tacho = lazy(() => import('./pages/Tacho'))
const Partners = lazy(() => import('./pages/Records').then((m) => ({ default: m.Partners })))
const Appointments = lazy(() => import('./pages/Records').then((m) => ({ default: m.Appointments })))
const Costs = lazy(() => import('./pages/Records').then((m) => ({ default: m.Costs })))
const Live = lazy(() => import('./pages/Live'))
const Telematics = lazy(() => import('./pages/Telematics'))
const Vehicles = lazy(() => import('./pages/Vehicles'))
const Trips = lazy(() => import('./pages/Trips'))
const Shipments = lazy(() => import('./pages/Shipments'))
const Track = lazy(() => import('./pages/Track'))
const Alerts = lazy(() => import('./pages/Alerts'))
const Drivers = lazy(() => import('./pages/Drivers'))
const Maintenance = lazy(() => import('./pages/Maintenance'))
const Zones = lazy(() => import('./pages/Zones'))
const Reports = lazy(() => import('./pages/Reports'))
const Devices = lazy(() => import('./pages/Devices'))
const Connect = lazy(() => import('./pages/Connect'))
const Account = lazy(() => import('./pages/Account'))
const Platform = lazy(() => import('./pages/Platform'))
const Phone = lazy(() => import('./share'))

export type LiveData = { vehicles: LiveVehicle[]; unread: number; now: string }

type Item = [to: string, label: string, icon: typeof Bell]
const menu = (user: NonNullable<Session['user']>): [string, Item[]][] => {
  const money = user.role === 'owner' || user.role === 'manager'
  const only = (show: boolean, ...items: Item[]) => show ? items : []
  return [
    ['', [['/', 'Overview', LayoutDashboard], ['/live', 'Live tracking', MapPinned], ['/telematics', 'Telematics', Activity], ['/trips', 'Trips & routes', RouteIcon], ['/zones', 'Geofences', CircleDot], ['/alerts', 'Alerts', Bell]]],
    ['Fleet', [['/vehicles', 'Vehicles', Truck], ['/devices', 'GPS devices', Radio], ['/drivers', 'Drivers', IdCard], ...only(user.role !== 'viewer', ['/tachograph', 'Tachograph', Gauge]), ['/maintenance', 'Maintenance', Wrench], ['/documents', 'Documents', FileText], ...only(money, ['/costs', 'Costs', Wallet])]],
    ['Cargo and yard', [['/shipments', 'Shipments', Package], ['/appointments', 'Appointments', CalendarClock], ['/loads', 'Loads', Scale], ['/stock', 'Inventory', Boxes], ['/sales', 'Sales', ReceiptEuro], ['/partners', 'Partners', Handshake]]],
    ['Business', [['/reports', 'Reports', ChartColumn], ...only(user.role === 'owner', ['/account', 'Settings', Settings]), ...only(user.platformAdmin, ['/platform', 'Platform', ShieldCheck])]],
  ]
}
/** The four that stay in reach on a phone. */
const THUMB: Item[] = [['/', 'Overview', LayoutDashboard], ['/live', 'Live', MapPinned], ['/loads', 'Loads', Scale], ['/alerts', 'Alerts', Bell]]

export function Logo({ name }: { name: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-lg border-2 border-white bg-sign px-2.5 pt-1.5 pb-1 text-lg font-extrabold leading-none text-white">
      <svg width="15" height="17" viewBox="0 0 16 19" aria-hidden className="-mt-0.5"><path d="M8 0l8 19-8-5-8 5z" fill="white" /></svg>{name}
    </span>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    try { const s = await api<Session>('session'); setSession(s); document.title = s.app.name; setError('') } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => {
    refresh()
    window.addEventListener('session-ended', refresh)
    return () => window.removeEventListener('session-ended', refresh)
  }, [refresh])

  if (!session) return <p className="grid h-full place-items-center p-6">{error || 'Loading…'}</p>
  return (
    <SessionContext value={{ session, refresh }}>
      <OfflineBar />
      <SharingPill />
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/track/:token" element={<Track />} />
          <Route path="/phone/:id/:key" element={<Phone />} />
          <Route path="*" element={session.user?.role === 'driver' ? <DriverHome session={session} refresh={refresh} /> : session.user ? <Workspace key={session.user.email} session={session} refresh={refresh} /> : <SignIn />} />
        </Routes>
      </Suspense>
    </SessionContext>
  )
}

function DriverHome({ session, refresh }: { session: Session; refresh: () => Promise<void> }) {
  return <My name={session.user!.name} company={session.user!.company.name} onSignOut={async () => { await api('logout', 'POST').catch(() => null); refresh() }} />
}

function Workspace({ session, refresh }: { session: Session; refresh: () => Promise<void> }) {
  const user = session.user!
  const live = useApi<LiveData>('live', 4000)
  const [more, setMore] = useState(false)
  const [changing, setChanging] = useState(false)
  const location = useLocation()
  const go = useNavigate()
  useEffect(() => setMore(false), [location.pathname])
  const signOut = async () => { await api('logout', 'POST').catch(() => null); go('/'); refresh() }
  const groups = menu(user)
  const unread = live.data?.unread ?? 0
  const badge = (to: string) => to === '/alerts' && unread > 0 ? <span className="ml-auto rounded-full bg-stop px-2 text-xs font-bold leading-5 text-white">{unread > 99 ? '99+' : unread}</span> : null
  const item = 'nav-item flex items-center gap-3 rounded-lg px-3 font-semibold'

  return (
    <div className="flex h-full flex-col md:flex-row">
      <nav aria-label="Main" className="hidden w-56 shrink-0 flex-col gap-0.5 overflow-y-auto bg-sign p-3 text-white md:flex">
        <div className="mb-4 mt-1"><Logo name={session.app.name} /></div>
        {groups.map(([title, items]) => <div key={title} className="mb-2 grid gap-0.5">
          {title && <h2 className="px-3 pb-0.5 pt-1.5 text-sm text-white/80">{title}</h2>}
          {items.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `${item} h-9 ${isActive ? 'bg-white text-sign' : 'hover:bg-sign-deep'}`}><Icon size={18} className="-mt-0.5" />{label}{badge(to)}</NavLink>)}
        </div>)}
        <div className="mt-auto border-t border-white/25 pt-3">
          <p className="px-3 font-semibold">{user.company.name}</p><p className="px-3 pb-2 text-sm text-white/85">{user.name}</p>
          <InstallButton className={`${item} h-10 w-full hover:bg-sign-deep`} />
          {!user.company.is_demo && <button onClick={() => setChanging(true)} className={`${item} h-10 w-full hover:bg-sign-deep`}><KeyRound size={18} />Change password</button>}
          <button onClick={signOut} className={`${item} h-10 w-full hover:bg-sign-deep`}><LogOut size={18} />Sign out</button>
        </div>
      </nav>
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Overview live={live} />} />
            <Route path="/live" element={<Live live={live} />} />
            <Route path="/loads" element={<Loads />} />
            <Route path="/loads/:code" element={<LoadDetail />} />
            <Route path="/stock" element={<Stock />} />
            <Route path="/sales" element={<Sales />} />
            <Route path="/partners" element={<Partners />} />
            <Route path="/appointments" element={<Appointments />} />
            <Route path="/documents" element={<Documents />} />
            {user.role !== 'viewer' && <Route path="/tachograph" element={<Tacho />} />}
            {(user.role === 'owner' || user.role === 'manager') && <Route path="/costs" element={<Costs />} />}
            <Route path="/telematics" element={<Telematics live={live} />} />
            <Route path="/trips" element={<Trips />} />
            <Route path="/shipments" element={<Shipments />} />
            <Route path="/alerts" element={<Alerts onRead={live.reload} />} />
            <Route path="/vehicles" element={<Vehicles />} />
            <Route path="/devices" element={<Devices />} />
            <Route path="/devices/new" element={<Connect />} />
            <Route path="/devices/:id" element={<Connect />} />
            <Route path="/drivers" element={<Drivers />} />
            <Route path="/maintenance" element={<Maintenance />} />
            <Route path="/zones" element={<Zones />} />
            <Route path="/reports" element={<Reports />} />
            {user.role === 'owner' && <Route path="/account" element={<Account />} />}
            {user.platformAdmin && <Route path="/platform" element={<Platform />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
      {changing && <Modal title="Change password" onClose={() => setChanging(false)}><Form submit="Change password" onSubmit={async (v) => { await api('password', 'PUT', v); setChanging(false) }} fields={[{ name: 'current', label: 'Current password', type: 'password', required: true, autoComplete: 'current-password' }, { name: 'password', label: 'New password', type: 'password', required: true, help: 'At least 10 characters. Other computers and phones are signed out.', autoComplete: 'new-password' }]} /></Modal>}
      {more && (
        <div className="fixed inset-0 z-20 bg-ink/40 md:hidden" onClick={() => setMore(false)}>
          <div className="absolute inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-t-2xl bg-white p-3">
            {groups.map(([title, items]) => <div key={title} className="mb-1"><h2 className="px-3 pt-2 text-sm text-muted">{title || 'Tracking'}</h2><div className="grid grid-cols-2 gap-x-1">{items.filter(([to]) => !THUMB.some((t) => t[0] === to)).map(([to, label, Icon]) => <NavLink key={to} to={to} className={({ isActive }) => `${item} h-11 ${isActive ? 'bg-sign-tint text-sign' : ''}`}><Icon size={19} />{label}</NavLink>)}</div></div>)}
            <div onClick={(e) => e.stopPropagation()}><InstallButton size={19} className={`${item} h-12`} /></div>
            {!user.company.is_demo && <button onClick={() => { setMore(false); setChanging(true) }} className={`${item} h-12`}><KeyRound size={19} />Change password</button>}
            <button onClick={signOut} className={`${item} h-12`}><LogOut size={19} />Sign out</button>
          </div>
        </div>
      )}
      <nav aria-label="Main" className="z-30 grid h-[calc(4rem+env(safe-area-inset-bottom))] shrink-0 grid-cols-5 bg-sign pb-[env(safe-area-inset-bottom)] text-white md:hidden">
        {THUMB.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-item relative flex flex-col items-center justify-center gap-1 text-xs font-semibold ${isActive ? 'bg-sign-deep' : ''}`}><Icon size={20} />{label}{to === '/alerts' && unread > 0 && <span className="absolute right-[22%] top-2 size-2.5 rounded-full border-2 border-sign bg-white" />}</NavLink>
        ))}
        <button onClick={() => setMore(!more)} aria-expanded={more} className="flex flex-col items-center justify-center gap-1 text-xs font-semibold"><Ellipsis size={20} />More</button>
      </nav>
    </div>
  )
}
