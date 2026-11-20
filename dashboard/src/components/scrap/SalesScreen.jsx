import { useState } from 'react'
import { scrap } from '../../api/scrap'
import { LoadingState, EmptyState } from '../shell/States'
import {
  Panel, Feedback, LoadError, StatusChip, canWrite, fmtDate, fmtMoney, fmtQty, formValues,
  useScrap, useSubmit, ORDER_STATUSES,
} from './shared'

/**
 * Sales and deliveries: customers, orders with their lines, and the delivery
 * record for each order. A delivery is confirmed once; the server refuses a
 * second confirmation and keeps the first.
 */
export default function SalesScreen({ t, lang, user }) {
  const [tab, setTab] = useState('orders')
  return (
    <div className="pad scrap">
      <div className="ws-head"><h2 className="ws-title">{t('sales')}</h2></div>
      <nav className="subtabs" aria-label={t('sales')}>
        {[['orders', t('salesOrders')], ['customers', t('salesCustomers')]].map(([key, label]) => (
          <button key={key} className={tab === key ? 'on' : ''} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'orders' && <Orders t={t} lang={lang} user={user} />}
      {tab === 'customers' && <Customers t={t} user={user} />}
    </div>
  )
}

function Orders({ t, lang, user }) {
  const [status, setStatus] = useState('')
  const [openNo, setOpenNo] = useState(null)
  const list = useScrap(() => scrap.orders.list({ status, limit: 200 }), [status])
  const customers = useScrap(() => scrap.customers.list(), [])
  const materials = useScrap(() => scrap.materials.list(), [])
  const loads = useScrap(() => scrap.loads.list({ limit: 200 }), [])
  const rows = list.data?.orders || []
  const custs = customers.data?.customers || []
  const writable = canWrite(user)

  return (
    <div className="sections">
      {writable && (
        <NewOrder
          t={t}
          custs={custs}
          mats={materials.data?.materials || []}
          loads={loads.data?.loads || []}
          onCreated={(no) => { setOpenNo(no); list.reload() }}
        />
      )}
      <Panel
        icon="sales"
        title={t('salesOrders')}
        end={(
          <div className="row">
            <select aria-label={t('scrapStatusFilter')} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t('scrapAllStatuses')}</option>
              {ORDER_STATUSES.map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
            </select>
            <span className="count">{rows.length}</span>
          </div>
        )}
      >
        <LoadError t={t} err={list.err} onRetry={list.reload} />
        {list.loading && !list.data ? <LoadingState t={t} /> : rows.length === 0 ? (
          <EmptyState title={t('salesNoOrders')} />
        ) : (
          <div className="tbl-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th>{t('salesOrder')}</th><th>{t('scrapCustomer')}</th><th>{t('scrapLoad')}</th>
                  <th className="num">{t('salesTotal')}</th><th>{t('status')}</th><th>{t('scrapCreated')}</th><th />
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.order_number} className={openNo === o.order_number ? 'on' : ''}>
                    <td className="mono">{o.order_number}</td>
                    <td>{custs.find((c) => c.code === o.customer_code)?.name || o.customer_code || '—'}</td>
                    <td className="mono">{o.load_id || '—'}</td>
                    <td className="num">{fmtMoney(o.total_amount, o.currency, lang)}</td>
                    <td><StatusChip t={t} value={o.status} /></td>
                    <td className="small">{fmtDate(o.created_at, lang)}</td>
                    <td><button className="btn tiny" onClick={() => setOpenNo(o.order_number)}>{t('scrapOpen')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {openNo && (
        <OrderDetail
          key={openNo}
          t={t}
          lang={lang}
          orderNo={openNo}
          writable={writable}
          onClose={() => setOpenNo(null)}
          onChanged={list.reload}
        />
      )}
    </div>
  )
}

const blankLine = () => ({ material_code: '', quantity: '', price_per_unit: '' })

function NewOrder({ t, custs, mats, loads, onCreated }) {
  const save = useSubmit(t)
  const [lines, setLines] = useState([blankLine()])
  const setLine = (i, k, v) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)))

  const submit = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const v = formValues(form)
    const items = lines
      .filter((l) => l.material_code && l.quantity !== '')
      .map((l) => ({
        material_code: l.material_code,
        quantity: Number(l.quantity),
        unit: mats.find((m) => m.code === l.material_code)?.unit || 'kg',
        price_per_unit: Number(l.price_per_unit || 0),
      }))
    const body = { customer_code: v.customer_code, load_id: v.load_id, currency: 'EUR', items }
    const res = await save.submit((key) => scrap.orders.create(body, key), t('salesOrderCreated'))
    if (res) { form.reset(); setLines([blankLine()]); onCreated(res.order_number) }
  }

  return (
    <Panel icon="sales" title={t('salesNewOrder')}>
      <form onSubmit={submit}>
        <div className="field row wrap">
          <select name="customer_code" aria-label={t('scrapCustomer')} defaultValue="">
            <option value="">{t('scrapCustomer')}…</option>
            {custs.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
          </select>
          <select name="load_id" aria-label={t('scrapLoad')} defaultValue="">
            <option value="">{t('salesNoLoad')}</option>
            {loads.map((l) => <option key={l.load_id} value={l.load_id}>{l.load_id}{l.truck_ref ? ` · ${l.truck_ref}` : ''}</option>)}
          </select>
        </div>
        {lines.map((l, i) => (
          <div className="field row wrap" key={i}>
            <select aria-label={t('scrapMaterial')} value={l.material_code} required={i === 0} onChange={(e) => setLine(i, 'material_code', e.target.value)}>
              <option value="">{t('scrapMaterial')}…</option>
              {mats.map((m) => <option key={m.code} value={m.code}>{m.code} · {m.name}</option>)}
            </select>
            <input type="number" step="0.01" min="0.01" required={i === 0} placeholder={t('invQty')} aria-label={t('invQty')}
              value={l.quantity} onChange={(e) => setLine(i, 'quantity', e.target.value)} />
            <input type="number" step="0.0001" min="0" placeholder={t('salesPrice')} aria-label={t('salesPrice')}
              value={l.price_per_unit} onChange={(e) => setLine(i, 'price_per_unit', e.target.value)} />
            {lines.length > 1 && (
              <button type="button" className="btn tiny ghost" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                {t('salesRemoveLine')}
              </button>
            )}
          </div>
        ))}
        <div className="field row">
          <button type="button" className="btn tiny ghost" onClick={() => setLines((ls) => [...ls, blankLine()])}>{t('salesAddLine')}</button>
          <button className="btn primary" disabled={save.busy || mats.length === 0}>{save.busy ? t('scrapSaving') : t('salesCreateOrder')}</button>
        </div>
        {mats.length === 0 && <p className="small muted">{t('salesNeedMaterials')}</p>}
      </form>
      <Feedback err={save.err} ok={save.ok} />
    </Panel>
  )
}

function OrderDetail({ t, lang, orderNo, writable, onClose, onChanged }) {
  const order = useScrap(() => scrap.orders.get(orderNo), [orderNo])
  const deliver = useSubmit(t)
  const confirm = useSubmit(t)
  const statusSave = useSubmit(t)
  const o = order.data
  const items = o?.items || []
  const deliveries = o?.deliveries || []

  const addDelivery = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const v = formValues(form)
    const res = await deliver.submit(
      (key) => scrap.deliveries.create({ order_number: orderNo, load_id: o?.load_id || undefined, notes: v.notes }, key),
      t('salesDeliveryCreated')
    )
    if (res) { form.reset(); order.reload() }
  }

  const confirmDelivery = async (e, id) => {
    e.preventDefault()
    const v = formValues(e.currentTarget)
    const res = await confirm.submit(() => scrap.deliveries.confirm(id, { delivered_by: v.delivered_by, notes: v.notes }), t('salesDeliveryConfirmed'))
    if (res) { order.reload(); onChanged() }
  }

  const changeStatus = async (e) => {
    const next = e.target.value
    if (!next || next === o?.status) return
    const res = await statusSave.submit(() => scrap.orders.setStatus(orderNo, next), t('scrapStatusSaved'))
    if (res !== null) { order.reload(); onChanged() }
  }

  return (
    <Panel icon="history" title={`${t('salesOrder')} · ${orderNo}`} end={<button className="btn tiny ghost" onClick={onClose}>{t('tachoClose')}</button>}>
      <LoadError t={t} err={order.err} onRetry={order.reload} />
      {!o && !order.err && <LoadingState t={t} />}
      {o && (
        <>
          <dl className="kv">
            <div><dt>{t('status')}</dt><dd><StatusChip t={t} value={o.status} /></dd></div>
            <div><dt>{t('scrapCustomer')}</dt><dd>{o.customer_code || '—'}</dd></div>
            <div><dt>{t('scrapLoad')}</dt><dd className="mono">{o.load_id || '—'}</dd></div>
            <div><dt>{t('salesTotal')}</dt><dd className="num">{fmtMoney(o.total_amount, o.currency, lang)}</dd></div>
          </dl>
          {writable && (
            <div className="field row">
              <select aria-label={t('scrapSetStatus')} value={o.status} onChange={changeStatus} disabled={statusSave.busy}>
                {[...new Set([o.status, ...ORDER_STATUSES])].map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
              </select>
              <span className="small muted">{t('scrapSetStatus')}</span>
            </div>
          )}
          <Feedback err={statusSave.err} ok={statusSave.ok} />

          <h3 className="sub-title">{t('salesLines')}</h3>
          <div className="tbl-wrap">
            <table className="grid">
              <thead><tr><th>{t('scrapMaterial')}</th><th className="num">{t('invQty')}</th><th className="num">{t('salesPrice')}</th><th className="num">{t('salesLineTotal')}</th></tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i}>
                    <td className="mono">{it.material_code}</td>
                    <td className="num">{fmtQty(it.quantity, it.unit, lang)}</td>
                    <td className="num">{fmtMoney(it.price_per_unit, o.currency, lang)}</td>
                    <td className="num">{fmtMoney(it.line_total, o.currency, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="sub-title">{t('salesDeliveries')}</h3>
          {deliveries.length === 0 ? <p className="muted small">{t('salesNoDeliveries')}</p> : (
            <ul className="rows compact">
              {deliveries.map((d) => (
                <li key={d.id}>
                  <span className="mono">#{d.id}</span>
                  <StatusChip t={t} value={d.status} />
                  {d.delivered_at
                    ? <span className="small">{fmtDate(d.delivered_at, lang)} · {d.delivered_by}</span>
                    : writable && (
                      <form className="row" onSubmit={(e) => confirmDelivery(e, d.id)}>
                        <input type="text" name="delivered_by" required maxLength={120} placeholder={t('salesDeliveredBy')} aria-label={t('salesDeliveredBy')} />
                        <input type="text" name="notes" placeholder={t('salesNotes')} aria-label={t('salesNotes')} />
                        <button className="btn tiny" disabled={confirm.busy}>{t('salesConfirm')}</button>
                      </form>
                    )}
                  {d.notes && <span className="small muted">{d.notes}</span>}
                </li>
              ))}
            </ul>
          )}
          <Feedback err={confirm.err} ok={confirm.ok} />
          {writable && (
            <form className="field row wrap" onSubmit={addDelivery}>
              <input type="text" name="notes" placeholder={t('salesNotes')} aria-label={t('salesNotes')} />
              <button className="btn" disabled={deliver.busy}>{t('salesNewDelivery')}</button>
            </form>
          )}
          <Feedback err={deliver.err} ok={deliver.ok} />
        </>
      )}
    </Panel>
  )
}

function Customers({ t, user }) {
  const list = useScrap(() => scrap.customers.list(), [])
  const save = useSubmit(t)
  const rows = list.data?.customers || []
  const create = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const res = await save.submit(() => scrap.customers.create(formValues(form)), t('salesCustomerCreated'))
    if (res) { form.reset(); list.reload() }
  }
  return (
    <div className="sections">
      {canWrite(user) && (
        <Panel icon="sales" title={t('salesNewCustomer')}>
          <form className="field row wrap" onSubmit={create}>
            <input type="text" name="code" required maxLength={64} placeholder={t('scrapCode')} aria-label={t('scrapCode')} />
            <input type="text" name="name" required maxLength={120} placeholder={t('scrapName')} aria-label={t('scrapName')} />
            <input type="email" name="email" placeholder={t('email')} aria-label={t('email')} />
            <input type="tel" name="phone" placeholder={t('salesPhone')} aria-label={t('salesPhone')} />
            <button className="btn primary" disabled={save.busy}>{t('scrapAdd')}</button>
          </form>
          <Feedback err={save.err} ok={save.ok} />
        </Panel>
      )}
      <Panel icon="sales" title={t('salesCustomers')} end={<span className="count">{rows.length}</span>}>
        <LoadError t={t} err={list.err} onRetry={list.reload} />
        {list.loading && !list.data ? <LoadingState t={t} /> : rows.length === 0 ? (
          <EmptyState title={t('salesNoCustomers')} />
        ) : (
          <div className="tbl-wrap">
            <table className="grid">
              <thead><tr><th>{t('scrapCode')}</th><th>{t('scrapName')}</th><th>{t('email')}</th><th>{t('salesPhone')}</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.code}><td className="mono">{c.code}</td><td>{c.name}</td><td>{c.email || '—'}</td><td>{c.phone || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}
