import { Check, ChevronRight, CircleHelp, LoaderCircle, MessageSquare, Search } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ago, api, ApiError, useApi, type Device, type Setup, type Vehicle } from '../api'
import { DevicePicture, KINDS, kindOf, LabelPicture, Wiring, type Kind } from '../devices'
import { SharePanel } from '../share'
import { Button, Copy, Field, LinkButton, Loading, Page, Problem, Simulated } from '../ui'

type Model = [name: string, protocol: string, port: number, open: boolean]
type Connection = { device: Device; setup: Setup; engineUp: boolean }

const PHONE: Model = ['Phone', 'osmand', 5055, true]
const ORDER: Kind[] = ['wired', 'inputs', 'obd', 'battery', 'phone']

export default function Connect() {
  const { id } = useParams()
  return id ? <Finish key={id} id={id} /> : <Start />
}

function Steps({ at, phone }: { at: number; phone?: boolean }) {
  return <ol className="mb-6 flex flex-wrap gap-x-6 gap-y-2" aria-label="Progress">{['Pick the device', phone ? 'Choose the vehicle' : 'Enter its number', phone ? 'Share its location' : 'Fit it and switch it on'].map((t, i) => (
    <li key={t} aria-current={i === at ? 'step' : undefined} className={`flex items-center gap-2 ${i === at ? 'font-bold' : 'text-muted'}`}><span className={`grid size-6 place-items-center rounded-full pt-[0.1em] text-sm font-bold ${i < at ? 'bg-moving text-white' : i === at ? 'bg-sign text-white' : 'bg-line text-ink'}`}>{i < at ? <Check size={14} /> : i + 1}</span>{t}</li>
  ))}</ol>
}

function Start() {
  const [params] = useSearchParams()
  const { data: models, error } = useApi<Model[]>('tracker-models')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<Kind>('wired')
  const [model, setModel] = useState<Model | null>(null)
  const [helping, setHelping] = useState(false)
  const [known, setKnown] = useState('')
  const found = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length || !models) return []
    return models.filter((m) => words.every((w) => m[0].toLowerCase().includes(w))).slice(0, 40)
  }, [models, query])
  const examples = KINDS[kind].examples.map((n) => models?.find((m) => m[0] === n)).filter((m) => !!m)

  if (model) return <Page title="Connect a device"><Steps at={1} phone={model[1] === 'osmand'} /><Details model={model} identifier={known} vehicleId={params.get('vehicle')} onBack={() => setModel(null)} /></Page>
  if (helping) return <Page title="Find my device"><Detect onBack={() => setHelping(false)} onFound={(m, id) => { setKnown(id); setModel(m); setHelping(false) }} /></Page>
  return (
    <Page title="Connect a device">
      <Steps at={0} />
      <Problem>{error}</Problem>
      <div className="max-w-4xl">
        <div className="relative"><Search size={18} className="pointer-events-none absolute left-3 top-3 text-muted" /><input aria-label="Search device models" className="input !pl-10" placeholder="Type the brand or model, for example FMC920" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        {query.trim() ? (
          <ul className="card mt-3 max-h-[480px] overflow-y-auto">
            {found.map((m) => <li key={m[0] + m[1]} className="border-b border-line last:border-0"><ModelRow m={m} onPick={setModel} /></li>)}
            {!found.length && models && <li className="grid justify-items-start gap-3 p-4"><p>No model matches “{query}”. Many trackers are copies sold under another name.</p><Button tone="plain" onClick={() => setHelping(true)}>Find it by its number</Button></li>}
          </ul>
        ) : <>
          <h2 className="mb-3 mt-6 text-lg font-bold">Or pick what it looks like</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">{ORDER.map((k) => (
            <button key={k} aria-pressed={kind === k && k !== 'phone'} onClick={() => k === 'phone' ? setModel(PHONE) : setKind(k)} className={`card flex flex-col p-2.5 text-left hover:border-sign ${kind === k ? '!border-sign ring-2 ring-sign' : ''}`}>
              <DevicePicture kind={k} className="w-full" /><strong className="mt-2 block leading-tight">{KINDS[k].name}</strong><span className="mt-1 text-sm leading-snug text-muted">{KINDS[k].about}</span>
            </button>
          ))}</div>
          <h2 className="mb-2 mt-6 text-lg font-bold">Common models: {KINDS[kind].name.toLowerCase()}</h2>
          <ul className="card divide-y divide-line">{examples.map((m) => <li key={m[0]}><ModelRow m={m} onPick={setModel} /></li>)}</ul>
          <p className="mt-2 text-sm text-muted">These are examples. Search above for {models ? models.length.toLocaleString('en') : 'more than 2,000'} supported models. The drawings show the type, so yours can look a little different.</p>
          <button onClick={() => setHelping(true)} className="card mt-6 flex w-full items-center gap-4 p-4 text-left hover:border-sign"><CircleHelp size={26} className="shrink-0 text-sign" /><span><strong className="block">I don’t know the model</strong><span className="text-muted">Give us the number on the sticker. We listen for it and tell you what it is.</span></span></button>
        </>}
      </div>
    </Page>
  )
}

function ModelRow({ m, onPick }: { m: Model; onPick: (m: Model) => void }) {
  return (
    <button onClick={() => onPick(m)} disabled={!m[3]} className="flex w-full items-center gap-4 px-3 py-2.5 text-left hover:bg-sign-tint disabled:opacity-60 disabled:hover:bg-transparent">
      <DevicePicture kind={kindOf(m[0], m[1])} model={m[0]} className="w-16 shrink-0" /><span className="min-w-0 grow"><strong className="block">{m[0]}</strong>{!m[3] && <span className="text-sm text-muted">Supported, but its port {m[2]} is still closed on this server. Ask whoever runs it to open it.</span>}</span>{m[3] && <ChevronRight size={18} className="shrink-0 text-muted" />}
    </button>
  )
}

/** Ports to try when nobody knows the model, most common first. */
const TRY: [protocol: string, who: string][] = [['gt06', 'Concox, Jimi and most unbranded 4G boxes'], ['h02', 'SinoTrack and cheap wired trackers'], ['jt808', 'Chinese truck trackers and dashcams'], ['teltonika', 'Teltonika'], ['gps103', 'Coban'], ['gl200', 'Queclink']]
function Detect({ onBack, onFound }: { onBack: () => void; onFound: (m: Model, id: string) => void }) {
  const [text, setText] = useState('')
  const [id, setId] = useState('')
  const { data: models } = useApi<Model[]>('tracker-models')
  const { data, error } = useApi<{ found: { protocol: string; port: number } | null; registered: number | null; host: string | null }>(id ? `tracker-find?id=${encodeURIComponent(id)}` : null, 4000)
  const rows = TRY.flatMap(([p, who]) => { const m = models?.find((x) => x[1] === p && x[3]); return m ? [[who, m[2]] as const] : [] })
  return (
    <div className="grid max-w-2xl gap-5">
      <button onClick={onBack} className="justify-self-start font-semibold text-sign underline underline-offset-2">Back to the list</button>
      <form className="card p-4" onSubmit={(e) => { e.preventDefault(); setId(text.trim()) }}>
        <Field label="Number on the sticker" help="Usually 15 digits, called IMEI. Sometimes a shorter ID."><span className="flex gap-2"><input className="input font-mono" required pattern="[A-Za-z0-9_\-]{4,40}" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /><Button type="submit">Listen for it</Button></span></Field><LabelPicture />
      </form>
      <Problem>{error}</Problem>
      {id && data && (data.registered ? <Note title="Already registered"><Link className="font-semibold underline underline-offset-2" to={`/devices/${data.registered}`}>Open this tracker</Link></Note>
        : data.found ? <div className="rounded-xl bg-sign-tint p-4" role="status"><strong className="block text-lg">Found it</strong><p className="mb-3 mt-1">It speaks {data.found.protocol.toUpperCase()} and has reached us on port {data.found.port}.</p><Button onClick={() => onFound([`Tracker (${data.found!.protocol.toUpperCase()})`, data.found!.protocol, data.found!.port, true], id)}>Connect it</Button></div>
        : <>
          <div className="card p-4"><h2 className="mb-1 text-lg font-bold">Point the tracker here</h2><p className="mb-3">In its app or manual, set the server to <strong className="font-mono">{data.host ?? 'your server'}</strong>. Try these ports from top to bottom and wait two minutes each time.</p>
            <ol className="divide-y divide-line">{rows.map(([who, port]) => <li key={port} className="flex justify-between gap-4 py-2"><span>{who}</span><strong className="font-mono">{port}</strong></li>)}</ol></div>
          <p className="flex items-center gap-3" role="status"><LoaderCircle size={18} className="animate-spin text-sign" />Listening for {id}. This page changes by itself when it calls.</p>
        </>)}
    </div>
  )
}

/** The last digit of a 15-digit IMEI is a checksum, which catches most typing mistakes. */
function imeiLooksWrong(v: string) {
  if (!/^\d{15}$/.test(v)) return false
  const sum = [...v].reduce((s, c, i) => { let n = Number(c); if (i % 2) { n *= 2; if (n > 9) n -= 9 } return s + n }, 0)
  return sum % 10 !== 0
}

function Details({ model, identifier, vehicleId, onBack }: { model: Model; identifier: string; vehicleId: string | null; onBack: () => void }) {
  const phone = model[1] === 'osmand'
  const go = useNavigate()
  const { data: vehicles } = useApi<Vehicle[]>('vehicles')
  const [values, setValues] = useState({ identifier: phone ? 'phone-' + [...crypto.getRandomValues(new Uint32Array(2))].map((n) => n.toString(36)).join('') : identifier, vehicle: vehicleId ?? '', newVehicle: '', apn: '', sim: '' })
  const [error, setError] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof values) => (e: { target: { value: string } }) => setValues({ ...values, [k]: e.target.value })
  const creating = values.vehicle === 'new' || (vehicles?.length === 0 && !values.vehicle)
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try {
      let vehicle_id: number | null = Number(values.vehicle) || null
      if (creating) {
        vehicle_id = (await api<Vehicle>('vehicles', 'POST', { name: values.newVehicle, type: 'truck' })).id
        // If the next call fails, a second try must not add the vehicle again.
        setValues((v) => ({ ...v, vehicle: String(vehicle_id) }))
      }
      const made = await api<Connection>('devices', 'POST', { model: model[0], protocol: model[1], identifier: values.identifier.trim(), vehicle_id, apn: values.apn.trim() || null, sim_number: values.sim.trim() || null })
      go(`/devices/${made.device.id}`, { replace: true })
    } catch (e) { setError(e as ApiError); setBusy(false) }
  }
  const known = error?.fields.identifier || error?.fields.apn || error?.fields.sim_number
  return (
    <form onSubmit={send} className="grid max-w-xl gap-5">
      <div className="card flex items-center gap-4 p-3"><DevicePicture kind={kindOf(model[0], model[1])} model={model[0]} className="w-24 shrink-0" /><p className="grow"><strong className="block text-lg leading-tight">{model[0]}</strong><span className="text-sm text-muted">{KINDS[kindOf(model[0], model[1])].name}</span></p><Button tone="quiet" small onClick={onBack}>Change</Button></div>
      {error && !known && <Problem>{error.message}</Problem>}
      {!phone && <Field label="Tracker ID or IMEI" error={error?.fields.identifier?.[0]}
        help={imeiLooksWrong(values.identifier.trim()) ? 'This does not look like a valid IMEI. Check the digits once more, then continue if they match the label.' : 'Usually the 15-digit IMEI on the label. Some brands print a shorter ID, then use that one.'}>
        <input className="input font-mono" required value={values.identifier} onChange={set('identifier')} autoComplete="off" />{!values.identifier && <LabelPicture />}
      </Field>}
      {vehicles && (vehicles.length > 0 && <Field label="Vehicle">
        <select className="input" required value={values.vehicle} onChange={set('vehicle')}><option value="">Choose…</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}{v.device ? ` (replaces ${v.device.model})` : ''}</option>)}<option value="new">Add a new vehicle…</option></select>
      </Field>)}
      {creating && <Field label="Name for the new vehicle"><input className="input" required placeholder="Truck 07" value={values.newVehicle} onChange={set('newVehicle')} /></Field>}
      {!phone && <fieldset className="grid gap-4 rounded-xl border border-line bg-white p-4"><legend className="px-1 font-bold">SIM card in the device</legend>
        <ApnField value={values.apn} onChange={(apn) => setValues({ ...values, apn })} error={error?.fields.apn?.[0]} />
        <Field label="Phone number of this SIM" error={error?.fields.sim_number?.[0]} help="Lets you send the settings by SMS in the next step. You can leave it empty."><input className="input" type="tel" placeholder="+39 333 000 0000" value={values.sim} onChange={set('sim')} autoComplete="off" /></Field>
      </fieldset>}
      <div><Button type="submit" disabled={busy}>{busy ? 'Registering…' : 'Continue'}</Button></div>
    </form>
  )
}

/** Usual access points for normal SIM cards. A business or IoT contract can use its own. */
const APNS: [string, string][] = [['1NCE', 'iot.1nce.net'], ['TIM', 'ibox.tim.it'], ['Vodafone', 'mobile.vodafone.it'], ['WINDTRE', 'internet.it'], ['iliad', 'iliad'], ['ho.', 'web.ho-mobile.it']]
function ApnField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <div>
      <p className="mb-1 font-semibold">Mobile operator</p>
      <div className="mb-3 flex flex-wrap gap-2">{APNS.map(([name, apn]) => <button key={apn} type="button" aria-pressed={value === apn} onClick={() => onChange(apn)} className={`h-9 rounded-lg border px-3 text-sm font-semibold ${value === apn ? 'border-sign bg-sign text-white' : 'border-[#b9c6bf] bg-white hover:bg-ground'}`}>{name}</button>)}</div>
      <Field label="APN" error={error} help="Filled in by the buttons above. If your contract names another APN, use that one."><input className="input font-mono" value={value} onChange={(e) => onChange(e.target.value)} placeholder="iot.1nce.net" autoComplete="off" /></Field>
    </div>
  )
}

function Finish({ id }: { id: string }) {
  const { data, error, reload } = useApi<Connection>(`devices/${id}/connection`, 3000)
  const [sim, setSim] = useState<{ apn: string; number: string } | null>(null)
  const [problem, setProblem] = useState('')
  const [testing, setTesting] = useState(false)
  if (!data) return <Page title="Connect a device">{error ? <Problem>{error}</Problem> : <Loading />}</Page>
  const { device: d, setup: s, engineUp } = data
  const kind = kindOf(d.model, d.protocol), phone = kind === 'phone'
  const heard = !!d.last_seen_at, located = !!d.fixed_at
  const editing = sim ?? (d.apn || !s.steps.length ? null : { apn: '', number: d.sim_number ?? '' })
  const saveSim = async () => { try { await api(`devices/${id}`, 'PUT', { vehicle_id: d.vehicle_id, sim_number: editing!.number.trim() || null, apn: editing!.apn.trim() || null }); setSim(null); setProblem(''); reload() } catch (e) { setProblem((e as Error).message) } }
  const test = async () => { setTesting(true); setProblem(''); try { await api(`devices/${id}/test`, 'POST'); await reload() } catch (e) { setProblem((e as Error).message) } setTesting(false) }

  return (
    <Page title={located ? 'Device connected' : phone ? 'Share the phone’s location' : 'Fit it and switch it on'}>
      <Steps at={located ? 3 : 2} phone={phone} />
      <div className="mb-5 flex items-center gap-4"><DevicePicture kind={kind} model={d.model} className="w-24 shrink-0" /><p><strong className="block text-lg leading-tight">{d.model} {d.is_simulated && <Simulated />}</strong>{!phone && <span className="font-mono text-sm">{d.identifier}</span>}{d.vehicle && <span className="block text-sm text-muted">On {d.vehicle.name}</span>}</p></div>
      <Problem>{problem || error}</Problem>
      <div className="grid gap-6 lg:grid-cols-[1fr_330px]">
        <section className={`grid min-w-0 content-start gap-4 lg:order-1 ${phone ? 'order-1' : 'order-2'}`}>
          {!s.open && <Note title={`Port ${s.port} is closed on this server`}>The device cannot reach us yet. Ask whoever runs the server to open it.</Note>}
          {phone && !s.phone_share!.url.startsWith('https') && <Note title="Only this computer can share right now">Phones share their location only with a secure address. Use TraceTruck on its server for that.</Note>}
          {s.reach === 'hidden' && !phone && <Note title="Only this computer can connect right now">A tracker with a SIM card needs a server on the internet. Until then the messages below show YOUR_SERVER.</Note>}
          {s.reach === 'lan' && !phone && <Note title="This address works on your Wi-Fi only">A tracker on a mobile network cannot reach {s.host}. It needs a server on the internet.</Note>}
          {phone ? <PhoneSteps s={s} d={d} /> : <>
            <Part n={1} title="Put the SIM card in"><p>Turn off the SIM’s PIN first: put it in a phone, open the SIM settings and switch the PIN off. Then insert it while the device has no power.</p></Part>
            <Part n={2} title={kind === 'obd' ? 'Plug it in' : kind === 'battery' ? 'Switch it on and place it' : 'Connect the wires'}><Fitting kind={kind} model={d.model} /></Part>
            <Part n={3} title="Tell it where to send">
              {editing ? <div className="grid gap-4">
                <ApnField value={editing.apn} onChange={(apn) => setSim({ ...editing, apn })} />
                <Field label="Phone number of this SIM" help="For the SMS buttons. Optional."><input className="input" type="tel" value={editing.number} onChange={(e) => setSim({ ...editing, number: e.target.value })} placeholder="+39 333 000 0000" /></Field>
                <div className="flex gap-2"><Button onClick={saveSim}>Save SIM details</Button>{d.apn && <Button tone="quiet" onClick={() => setSim(null)}>Cancel</Button>}</div>
              </div> : s.steps.length > 0 && <p className="mb-4 flex flex-wrap items-center gap-x-3 text-sm"><span>APN <strong className="font-mono">{d.apn}</strong></span>{d.sim_number && <span>SIM number <strong>{d.sim_number}</strong></span>}<button className="font-semibold text-sign underline underline-offset-2" onClick={() => setSim({ apn: d.apn ?? '', number: d.sim_number ?? '' })}>Change</button></p>}
              {s.steps.length > 0 && !!d.apn && !sim && <>
                <p className="mb-3">{s.intro}</p>
                <ol className="grid gap-3">{s.steps.map((step, i) => <Sms key={i} title={`${s.steps.length > 1 ? `SMS ${i + 1}: ` : ''}${step.label}`} text={step.text} number={d.sim_number} />)}</ol>
                {s.alternative && <p className="mt-3">{s.alternative}</p>}
                <p className="mt-3 text-sm text-muted">From <a className="underline underline-offset-2" href={s.source!} target="_blank" rel="noreferrer">published instructions</a>, not yet tried on a real {d.model} here. If it does not answer, check its own manual.</p>
              </>}
              {!s.steps.length && <p className="mb-3">Enter these three values in the setup app or SMS commands from the device’s manual.</p>}
              <dl className="mt-4 divide-y divide-line rounded-lg border border-line">{([['Server', s.host ?? 'Your server address'], ['Port', String(s.port)], ['Connection', 'TCP']] as const).map(([k, v]) => <div key={k} className="flex items-center justify-between gap-4 px-4 py-2"><dt className="text-muted">{k}</dt><dd className="flex items-center gap-3 font-mono font-semibold">{v}{k !== 'Connection' && <Copy text={v} />}</dd></div>)}</dl>
            </Part>
          </>}
        </section>
        <aside className={`card h-fit p-5 lg:sticky lg:top-5 lg:order-2 ${phone ? 'order-2' : 'order-1'}`} aria-live="polite">
          <h2 className="mb-4 text-lg font-bold">Live check</h2>
          <ol className="grid gap-4">
            <Step done={engineUp} title={engineUp ? 'Server is ready' : 'Server is not answering'} text={engineUp ? (phone ? 'Waiting for phones' : `Listening on port ${s.port}`) : 'The GPS engine is down. Tell whoever runs the server.'} />
            <Step done={heard} title={heard ? 'Device reached us' : 'Waiting for the device'} text={heard ? `Last heard ${ago(d.last_seen_at)}` : phone ? 'This updates by itself.' : 'This updates by itself. It can take a few minutes.'} />
            <Step done={located} title={located ? 'Position received' : 'Waiting for a position'} text={located ? `${ago(d.fixed_at)}` : 'Put it where it can see the sky.'} />
          </ol>
          {located && <LinkButton to={d.vehicle ? `/live?vehicle=${d.vehicle.id}` : '/live'} className="mt-5 w-full">See it on the map</LinkButton>}
          {s.can_test && (!located || d.is_simulated) && (
            <div className="mt-5 border-t border-line pt-4"><p className="mb-3 text-sm">No hardware at hand? Send a few simulated messages in this device’s own format. They show up near Milan, marked as simulated.</p><Button tone="plain" small disabled={testing} onClick={test}>{testing ? 'Sending…' : 'Send a test signal'}</Button></div>
          )}
          {!heard && <details className="mt-5 border-t border-line pt-4"><summary className="font-semibold">Nothing arriving?</summary><ul className="mt-2 grid list-disc gap-1.5 pl-5 text-sm">{phone ? <><li>Keep TraceTruck open on the phone’s screen.</li><li>Allow location for this site in the phone’s settings.</li><li>Go outside or near a window.</li></> : <><li>Check that the SIM has data credit and no PIN.</li><li>Compare the number above with the sticker.</li><li>Many devices sleep until the vehicle has power. Turn on the ignition.</li><li>Send the SMS once more and wait for its answer.</li></>}</ul></details>}
        </aside>
      </div>
      <p className="mt-6"><Link to="/devices" className="font-semibold text-sign underline underline-offset-2">All devices</Link></p>
    </Page>
  )
}

const Part = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => <section className="card p-4 md:p-5"><h2 className="mb-3 flex items-center gap-3 text-lg font-bold"><span className="grid size-7 place-items-center rounded-full bg-sign pt-[0.1em] text-sm text-white">{n}</span>{title}</h2>{children}</section>

/** From the makers' first-start guides: Teltonika wiki for FMC920, FMC130, FMC003 and TAT100, and the SinoTrack ST-901 manual. */
function Fitting({ kind, model }: { kind: Kind; model: string }) {
  const list = 'grid list-disc gap-1.5 pl-5'
  if (kind === 'obd') return <ul className={list}><li>Switch the ignition off.</li><li>Find the OBD socket, usually under the dashboard on the driver’s side. The vehicle’s manual shows where.</li><li>Push the device in until it sits firmly. It must not touch the driver’s legs or the pedals.</li><li>Switch the ignition on.</li></ul>
  if (kind === 'battery') return <ul className={list}><li>Switch the device on.</li><li>Put it where it can see the sky, for example on top of a trailer frame. Metal above it blocks the signal.</li><li>Battery devices sleep to save power. Some report only every few hours, so the first message can take a while.</li></ul>
  if (kind === 'camera') return <ul className={list}><li>Fix it behind the windscreen, outside the driver’s view.</li><li>Connect its power cable as its manual shows.</li><li>Only the position is shown here. Video stays in the maker’s own app.</li></ul>
  const line = /sinotrack/i.test(model) ? 'Orange: ignition' : /FMC920|FMB920|FMC130/i.test(model) ? 'DIN 1: ignition' : 'ACC: ignition'
  return <>
    <Wiring ignition={line} />
    <ul className={`mt-4 ${list}`}>
      <li>Let a vehicle electrician do this if you are not used to it. Switch the ignition off first.</li>
      <li>Use a 3 A fuse on the red wire, close to the battery or fuse box.</li>
      <li>The ignition wire has 12 or 24 V only while the key is on. It tells trips and parking apart.{/sinotrack/i.test(model) && ' This tracker also works without it.'}</li>
      <li>Hide it under the dashboard with its label side up and no metal above it.</li>
      <li>Wire colours differ between makers. The drawing in your device’s manual always wins.</li>
    </ul>
    {/sinotrack|coban/i.test(model) && <p className="mt-3 rounded-lg bg-warn-tint px-3 py-2">Leave the yellow relay wire unconnected. It can stop the engine, and TraceTruck does not use it.</p>}
  </>
}

/** A message for the SIM inside the tracker: send from this phone, or scan the code with a phone. */
function Sms({ title, text, number }: { title: string; text: string; number: string | null }) {
  const link = number ? `sms:${number.replace(/[^+\d]/g, '')}?&body=${encodeURIComponent(text)}` : null
  return (
    <li className="rounded-lg border border-line p-3.5">
      <strong className="mb-2 block">{title}</strong>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 grow basis-60"><pre className="whitespace-pre-wrap break-all rounded-lg bg-ground px-3 py-2.5 font-mono text-sm">{text}</pre>
          <div className="mt-2.5 flex flex-wrap gap-2">{link && <a href={link} className="inline-flex h-9 items-center gap-2 rounded-lg bg-sign px-3 pt-[0.12em] text-sm font-semibold text-white hover:bg-sign-deep md:hidden"><MessageSquare size={15} />Open in Messages</a>}<Copy text={text} label="Copy text" /></div>
          {!link && <p className="mt-2 text-sm text-muted">Add the SIM’s phone number above to send this with one tap.</p>}</div>
        {link && <figure className="hidden shrink-0 text-center md:block"><div className="rounded-lg border border-line bg-white p-2"><QRCodeSVG value={link} size={112} /></div><figcaption className="mt-1 text-xs text-muted">Scan to send<br />from your phone</figcaption></figure>}
      </div>
    </li>
  )
}

/** This screen can be the phone itself, or the office computer that hands the phone its link. */
function PhoneSteps({ s, d }: { s: Setup; d: Device }) {
  const { url, key } = s.phone_share!
  const here = window.matchMedia('(pointer: coarse)').matches
  const panel = <SharePanel target={{ id: d.id, key, name: d.vehicle?.name ?? 'This phone' }} />
  const send = () => navigator.share({ title: 'TraceTruck', text: `Share your location for ${d.vehicle?.name ?? 'your trip'}`, url }).catch(() => null)
  const link = <div className="flex flex-wrap items-center gap-5">
    <div className="rounded-lg border border-line bg-white p-3"><QRCodeSVG value={url} size={164} /></div>
    <div className="min-w-56 flex-1"><ol className="grid list-decimal gap-1.5 pl-5"><li>Scan the code with the phone’s camera and open the link.</li><li>Press “Share this phone’s location”.</li><li>Allow location. The vehicle appears on the map.</li></ol>
      <p className="mt-3 text-sm text-muted">No app and no login needed. Give the link only to this driver.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2"><Copy text={url} label="Copy link" />{'share' in navigator && <Button tone="plain" small onClick={send}>Send link</Button>}</div></div>
  </div>
  return here
    ? <>{panel}<details className="card p-4"><summary className="font-semibold">Use another phone instead</summary><div className="mt-4">{link}</div></details></>
    : <><Part n={1} title="Open the link on the phone">{link}</Part><details className="card p-4"><summary className="font-semibold">Share this computer’s location instead</summary><div className="mt-4">{panel}</div></details></>
}

const Note = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="rounded-xl bg-warn-tint p-4"><strong className="block">{title}</strong><p className="mt-1">{children}</p></div>

function Step({ done, title, text }: { done: boolean; title: string; text: string }) {
  return <li className="grid grid-cols-[28px_1fr] gap-3"><span className={`grid size-7 place-items-center rounded-full ${done ? 'bg-moving text-white' : 'bg-ground text-muted'}`}>{done ? <Check size={16} /> : <LoaderCircle size={16} className="animate-spin" />}</span><span><strong className="block">{title}</strong><span className="text-sm text-muted">{text}</span></span></li>
}
