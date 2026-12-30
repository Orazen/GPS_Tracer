import { Activity, Camera, Check, MapPinned, Pencil, Radio, Route as RouteIcon, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, shrink, useApi, type Driver, type Vehicle } from '../api'
import { COLOURS, paint, VehicleArt, VehiclePicture } from '../art'
import { Button, LinkButton, Confirm, Empty, Form, Loading, Modal, Page, Plate, Problem, StatusLabel, useCanEdit, useSession } from '../ui'

const TYPES: [string, string][] = [['truck', 'Truck'], ['van', 'Van'], ['car', 'Car'], ['trailer', 'Trailer'], ['machine', 'Machine']]

export default function Vehicles() {
  const { data, error, reload } = useApi<Vehicle[]>('vehicles', 15000)
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Vehicle | null>(null)
  const canEdit = useCanEdit()
  const edit = canEdit ? data?.find((v) => v.id === Number(params.get('edit'))) : undefined
  const close = () => { setAdding(false); setParams({}, { replace: true }); reload() }
  const add = canEdit && <Button onClick={() => setAdding(true)}>Add vehicle</Button>
  return (
    <Page title="Vehicles" action={data?.length ? add : null}>
      <Problem>{error}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <Empty title="No vehicles yet"><p>Add the trucks and vans you want to follow.</p>{add}</Empty>}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data?.map((v) => (
          <li key={v.id} className="card pick flex flex-col overflow-hidden">
            <div className="relative">
              <Link to={`/live?vehicle=${v.id}`} aria-label={`${v.name}, driver and all details`}><VehiclePicture v={{ ...v, photo: v.photo_url }} moving={v.device?.status === 'moving'} className="h-40 !rounded-none" /></Link>
              {canEdit && <button onClick={() => setParams({ edit: String(v.id) })} aria-label={`Edit ${v.name}`} className="absolute right-2 top-2 grid size-10 place-items-center rounded-lg bg-white shadow hover:bg-sign-tint"><Pencil size={17} /></button>}
            </div>
            <div className="flex flex-1 flex-col gap-1 p-4">
              <div className="flex items-center justify-between gap-2"><h2 className="truncate text-lg font-bold">{v.name}</h2>{v.plate && <Plate>{v.plate}</Plate>}</div>
              <div className="flex justify-between gap-2"><span className="truncate text-muted">{v.make_model || TYPES.find((t) => t[0] === v.type)?.[1]}</span><StatusLabel status={v.device?.status ?? 'none'} /></div>
              <p className="mt-1 flex items-center gap-2 text-sm"><User size={15} className="shrink-0 text-sign" />{v.driver?.name ?? 'No driver'}</p>
              <p className="flex items-center gap-2 text-sm"><Radio size={15} className="shrink-0 text-sign" />{v.device ? v.device.model : canEdit ? <Link className="font-semibold text-sign underline underline-offset-2" to={`/devices/new?vehicle=${v.id}`}>Connect a device</Link> : 'No tracker'}</p>
              <div className="-mx-2 mt-auto flex gap-1 pt-3">
                <LinkButton to={`/live?vehicle=${v.id}`} tone="quiet" small><MapPinned size={16} />Details</LinkButton>
                <LinkButton to={`/telematics?vehicle=${v.id}`} tone="quiet" small><Activity size={16} />Telematics</LinkButton>
                <LinkButton to={`/trips?vehicle=${v.id}`} tone="quiet" small><RouteIcon size={16} />Trips</LinkButton>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {(adding || edit) && <VehicleForm key={edit?.id ?? 'new'} edit={edit} onClose={close} onRemove={(v) => { setRemoving(v); close() }} />}
      {removing && <Confirm title={`Remove ${removing.name}?`} text="Its photo, alerts and maintenance records are deleted for good. The tracker stays in your account and can go to another vehicle." action="Remove vehicle" onClose={() => setRemoving(null)} onConfirm={async () => { await api(`vehicles/${removing.id}`, 'DELETE'); reload() }} />}
    </Page>
  )
}

function VehicleForm({ edit, onClose, onRemove }: { edit?: Vehicle; onClose: () => void; onRemove: (v: Vehicle) => void }) {
  const drivers = useApi<Driver[]>('drivers')
  const { session } = useSession()
  const [type, setType] = useState(edit?.type ?? 'truck')
  const [colour, setColour] = useState(edit?.colour ?? paint())
  const [photo, setPhoto] = useState<{ blob?: Blob; url: string } | null>(edit?.photo_url ? { url: edit.photo_url } : null)
  const [problem, setProblem] = useState('')
  const saved = useRef(edit?.id)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => () => { if (photo?.blob) URL.revokeObjectURL(photo.url) }, [photo])
  const choose = async (file?: File) => {
    if (!file) return
    setProblem('')
    try { const blob = await shrink(file); setPhoto({ blob, url: URL.createObjectURL(blob) }) } catch (e) { setProblem((e as Error).message) }
    if (input.current) input.current.value = ''
  }
  const save = async (values: object) => {
    const body = { ...values, type, colour }
    // If only the photo fails, trying again must not add the vehicle twice.
    const v = await api<Vehicle>(saved.current ? `vehicles/${saved.current}` : 'vehicles', saved.current ? 'PUT' : 'POST', body)
    saved.current = v.id
    if (photo?.blob) { const form = new FormData(); form.append('photo', photo.blob, 'photo.jpg'); await api(`vehicles/${v.id}/photo`, 'POST', form) }
    else if (!photo && edit?.photo_url) await api(`vehicles/${v.id}/photo`, 'DELETE')
    onClose()
  }
  return (
    <Modal title={edit ? `Edit ${edit.name}` : 'Add vehicle'} onClose={onClose}>
      <Problem>{problem}</Problem>
      <div className="mb-5 grid gap-3" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]) }}>
        <VehiclePicture v={{ name: edit?.name ?? 'New vehicle', type, colour, photo: photo?.url }} className="h-44" />
        <div className="flex flex-wrap gap-2">
          <Button tone="plain" small onClick={() => input.current?.click()}><Camera size={16} />{photo ? 'Change photo' : 'Add a photo'}</Button>
          {photo && <Button tone="quiet" small onClick={() => setPhoto(null)}>Use the drawing</Button>}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Vehicle photo" className="sr-only" tabIndex={-1} onChange={(e) => choose(e.target.files?.[0])} />
        </div>
        <fieldset><legend className="mb-1 font-semibold">Type</legend>
          <div className="grid grid-cols-5 gap-1.5">{TYPES.map(([k, label]) => <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)} className={`tile rounded-lg border px-1 pb-1.5 pt-2 text-sm font-semibold ${type === k ? 'border-sign bg-sign-tint' : 'border-line hover:border-sign'}`}><VehicleArt type={k} colour={colour} className="mx-auto h-8" />{label}</button>)}</div>
        </fieldset>
        <fieldset><legend className="mb-1 font-semibold">Colour on the map</legend>
          <div className="flex flex-wrap items-center gap-2">
            {COLOURS.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={colour === c} onClick={() => setColour(c)} className="grid size-9 place-items-center rounded-full border border-ink/25 transition-transform hover:scale-110" style={{ background: c }}>{colour === c && <Check size={18} color={c === '#f4f6f5' || c === '#e8a317' ? '#13211a' : 'white'} />}</button>)}
            <label className="flex items-center gap-2 text-sm"><input type="color" value={colour} onChange={(e) => setColour(e.target.value)} className="h-9 w-11 cursor-pointer rounded border border-line bg-white p-0.5" />Other</label>
          </div>
        </fieldset>
      </div>
      <Form submit={edit ? 'Save changes' : 'Add vehicle'} initial={edit ? { ...edit, driver: null, device: null } as never : {}} onSubmit={save}
        fields={[
          { name: 'name', label: 'Name', required: true, placeholder: 'Truck 07' }, { name: 'plate', label: 'Plate' }, { name: 'make_model', label: 'Make and model' },
          { name: 'driver_id', label: 'Driver', options: (drivers.data ?? []).map((d) => [d.id, d.name]) },
          { name: 'speed_limit', label: 'Speed alert above (km/h)', type: 'number', help: `Leave empty to use the company limit, ${session.user!.company.speed_limit} km/h.` },
          { name: 'fuel_per_100km', label: 'Usual fuel use (litres per 100 km)', type: 'number', help: 'Used to estimate fuel in reports.' },
        ]}>
        {edit && <button type="button" className="justify-self-start font-semibold text-stop underline underline-offset-2" onClick={() => onRemove(edit)}>Remove this vehicle</button>}
      </Form>
    </Modal>
  )
}
