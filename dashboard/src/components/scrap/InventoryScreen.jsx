import { useMemo, useState } from 'react'
import { scrap } from '../../api/scrap'
import { LoadingState, EmptyState } from '../shell/States'
import {
  Panel, Feedback, LoadError, canWrite, fmtDate, fmtQty, formValues, useScrap, useSubmit, MOVEMENT_TYPES,
} from './shared'

/**
 * Inventory: stock per material and warehouse, the append-only movement ledger,
 * and the warehouses themselves. Balances are read from the server's own balance
 * endpoint, never summed in the browser from a truncated movement list.
 */
export default function InventoryScreen({ t, lang, user }) {
  const materials = useScrap(() => scrap.materials.list(), [])
  const warehouses = useScrap(() => scrap.warehouses.list(), [])
  const mats = materials.data?.materials || []
  const whs = warehouses.data?.warehouses || []
  const [tick, setTick] = useState(0)
  const writable = canWrite(user)

  return (
    <div className="pad scrap">
      <div className="ws-head"><h2 className="ws-title">{t('inventory')}</h2></div>
      <LoadError t={t} err={materials.err || warehouses.err} onRetry={() => { materials.reload(); warehouses.reload() }} />
      <div className="sections">
        <Balances t={t} lang={lang} mats={mats} whs={whs} tick={tick} />
        {writable && mats.length > 0 && whs.length > 0 && (
          <MovementForm t={t} mats={mats} whs={whs} onDone={() => setTick((n) => n + 1)} />
        )}
        <Movements t={t} lang={lang} mats={mats} whs={whs} tick={tick} />
        <Warehouses t={t} writable={writable} list={warehouses} />
      </div>
    </div>
  )
}

function Balances({ t, lang, mats, whs, tick }) {
  const pairs = useMemo(
    () => mats.flatMap((m) => whs.map((w) => ({ m, w }))),
    [mats, whs]
  )
  const balances = useScrap(
    () => Promise.all(pairs.map(({ m, w }) =>
      scrap.stock.balance({ material_code: m.code, warehouse_code: w.code })
        .then((b) => ({ m, w, balance: b.balance }))
    )),
    [pairs, tick]
  )
  const rows = (balances.data || []).filter((r) => Number(r.balance) !== 0)

  return (
    <Panel icon="inventory" title={t('invStock')} sub={t('invStockWhy')} end={<span className="count">{rows.length}</span>}>
      <LoadError t={t} err={balances.err} onRetry={balances.reload} />
      {pairs.length === 0 ? (
        <EmptyState title={t('invNeedSetup')} body={t('invNeedSetupBody')} />
      ) : balances.loading && !balances.data ? (
        <LoadingState t={t} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('invNoStock')} />
      ) : (
        <div className="tbl-wrap">
          <table className="grid">
            <thead><tr><th>{t('scrapMaterial')}</th><th>{t('invWarehouse')}</th><th className="num">{t('invBalance')}</th></tr></thead>
            <tbody>
              {rows.map(({ m, w, balance }) => (
                <tr key={`${m.code}@${w.code}`}>
                  <td><span className="mono">{m.code}</span> · {m.name}</td>
                  <td><span className="mono">{w.code}</span> · {w.name}</td>
                  <td className="num"><b>{fmtQty(balance, m.unit, lang)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

function MovementForm({ t, mats, whs, onDone }) {
  const save = useSubmit(t)
  const [type, setType] = useState('receipt')

  const submit = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const v = formValues(form)
    const mat = mats.find((m) => m.code === v.material_code)
    const body = {
      material_code: v.material_code,
      warehouse_code: v.warehouse_code,
      movement_type: type,
      quantity: Number(v.quantity),
      unit: mat?.unit || 'kg',
      reference: v.reference,
      reason: v.reason,
    }
    const res = await save.submit((key) => scrap.stock.createMovement(body, key), t('invMovementSaved'))
    if (res) { form.reset(); setType('receipt'); onDone() }
  }

  return (
    <Panel icon="inventory" title={t('invNewMovement')} sub={t('invNewMovementWhy')}>
      <form className="field row wrap" onSubmit={submit}>
        <select aria-label={t('invType')} value={type} onChange={(e) => setType(e.target.value)}>
          {MOVEMENT_TYPES.map((m) => <option key={m} value={m}>{t(`mv_${m}`)}</option>)}
        </select>
        <select name="material_code" required aria-label={t('scrapMaterial')} defaultValue="">
          <option value="" disabled>{t('scrapMaterial')}…</option>
          {mats.map((m) => <option key={m.code} value={m.code}>{m.code} · {m.name}</option>)}
        </select>
        <select name="warehouse_code" required aria-label={t('invWarehouse')} defaultValue="">
          <option value="" disabled>{t('invWarehouse')}…</option>
          {whs.map((w) => <option key={w.code} value={w.code}>{w.code} · {w.name}</option>)}
        </select>
        <input
          type="number" name="quantity" step="0.01" required
          min={type === 'adjustment' ? undefined : '0.01'}
          placeholder={type === 'adjustment' ? t('invQtySigned') : t('invQty')}
          aria-label={t('invQty')}
        />
        <input type="text" name="reference" placeholder={t('invReference')} aria-label={t('invReference')} />
        <input
          type="text" name="reason" required={type === 'adjustment'} maxLength={500}
          placeholder={type === 'adjustment' ? t('invReasonRequired') : t('invReason')}
          aria-label={t('invReason')}
        />
        <button className="btn primary" disabled={save.busy}>{save.busy ? t('scrapSaving') : t('invPost')}</button>
      </form>
      <p className="small muted">{t('invAppendOnly')}</p>
      <Feedback err={save.err} ok={save.ok} />
    </Panel>
  )
}

function Movements({ t, lang, mats, whs, tick }) {
  const [material, setMaterial] = useState('')
  const [warehouse, setWarehouse] = useState('')
  const list = useScrap(
    () => scrap.stock.movements({ material_code: material, warehouse_code: warehouse, limit: 200 }),
    [material, warehouse, tick]
  )
  const rows = list.data?.movements || []
  return (
    <Panel
      icon="history"
      title={t('invMovements')}
      end={(
        <div className="row">
          <select aria-label={t('scrapMaterial')} value={material} onChange={(e) => setMaterial(e.target.value)}>
            <option value="">{t('invAllMaterials')}</option>
            {mats.map((m) => <option key={m.code} value={m.code}>{m.code}</option>)}
          </select>
          <select aria-label={t('invWarehouse')} value={warehouse} onChange={(e) => setWarehouse(e.target.value)}>
            <option value="">{t('invAllWarehouses')}</option>
            {whs.map((w) => <option key={w.code} value={w.code}>{w.code}</option>)}
          </select>
          <span className="count">{rows.length}</span>
        </div>
      )}
    >
      <LoadError t={t} err={list.err} onRetry={list.reload} />
      {list.loading && !list.data ? <LoadingState t={t} /> : rows.length === 0 ? (
        <EmptyState title={t('invNoMovements')} />
      ) : (
        <div className="tbl-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th>#</th><th>{t('scrapWhen')}</th><th>{t('invType')}</th><th>{t('scrapMaterial')}</th>
                <th>{t('invWarehouse')}</th><th className="num">{t('invQty')}</th><th>{t('invReference')}</th>
                <th>{t('invReason')}</th><th>{t('scrapWho')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="mono">{m.id}</td>
                  <td className="small">{fmtDate(m.created_at, lang)}</td>
                  <td><span className="tag">{t(`mv_${m.movement_type}`)}</span></td>
                  <td className="mono">{m.material_code}</td>
                  <td className="mono">{m.warehouse_code}</td>
                  <td className="num">{fmtQty(m.quantity, m.unit, lang)}</td>
                  <td className="mono small">{m.reference || '—'}</td>
                  <td className="small">{m.reason || '—'}</td>
                  <td className="small">{m.actor || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

function Warehouses({ t, writable, list }) {
  const save = useSubmit(t)
  const rows = list.data?.warehouses || []
  const create = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const res = await save.submit(() => scrap.warehouses.create(formValues(form)), t('invWarehouseCreated'))
    if (res) { form.reset(); list.reload() }
  }
  return (
    <Panel icon="inventory" title={t('invWarehouses')} end={<span className="count">{rows.length}</span>}>
      {writable && (
        <>
          <form className="field row wrap" onSubmit={create}>
            <input type="text" name="code" required maxLength={64} placeholder={t('scrapCode')} aria-label={t('scrapCode')} />
            <input type="text" name="name" required maxLength={120} placeholder={t('scrapName')} aria-label={t('scrapName')} />
            <input type="text" name="location" placeholder={t('invLocation')} aria-label={t('invLocation')} />
            <button className="btn primary" disabled={save.busy}>{t('scrapAdd')}</button>
          </form>
          <Feedback err={save.err} ok={save.ok} />
        </>
      )}
      {rows.length === 0 ? <p className="muted small">{t('invNoWarehouses')}</p> : (
        <div className="tbl-wrap">
          <table className="grid">
            <thead><tr><th>{t('scrapCode')}</th><th>{t('scrapName')}</th><th>{t('invLocation')}</th></tr></thead>
            <tbody>
              {rows.map((w) => (
                <tr key={w.code}><td className="mono">{w.code}</td><td>{w.name}</td><td>{w.location || '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}
