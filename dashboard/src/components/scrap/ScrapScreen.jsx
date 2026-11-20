import { useState } from 'react'
import { scrap } from '../../api/scrap'
import { LoadingState, EmptyState } from '../shell/States'
import {
  Panel, Feedback, LoadError, StatusChip, canWrite, fmtDate, fmtQty, formValues,
  useScrap, useSubmit, LOAD_STATUSES,
} from './shared'

/**
 * Scrap operations: loads, weigh tickets, load status and traceability, plus the
 * materials catalogue every other scrap screen refers to.
 */
export default function ScrapScreen({ t, lang, user, devices = [] }) {
  const [tab, setTab] = useState('loads')
  return (
    <div className="pad scrap">
      <div className="ws-head">
        <h2 className="ws-title">{t('navScrap')}</h2>
        <a className="btn tiny ghost" href={scrap.loadsCsvUrl()} download>{t('scrapCsv')}</a>
      </div>
      <nav className="subtabs" aria-label={t('navScrap')}>
        {[
          ['loads', t('scrapLoads')],
          ['materials', t('scrapMaterials')],
          ['audit', t('scrapAudit')],
        ].map(([key, label]) => (
          <button key={key} className={tab === key ? 'on' : ''} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'loads' && <Loads t={t} lang={lang} user={user} devices={devices} />}
      {tab === 'materials' && <Materials t={t} user={user} />}
      {tab === 'audit' && <Audit t={t} lang={lang} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Loads
// ---------------------------------------------------------------------------

function Loads({ t, lang, user, devices }) {
  const [status, setStatus] = useState('')
  const [openId, setOpenId] = useState(null)
  const loads = useScrap(() => scrap.loads.list({ status, limit: 200 }), [status])
  const materials = useScrap(() => scrap.materials.list(), [])
  const save = useSubmit(t)
  const rows = loads.data?.loads || []
  const mats = materials.data?.materials || []
  const writable = canWrite(user)

  const create = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const body = formValues(form)
    const res = await save.submit((key) => scrap.loads.create(body, key), t('scrapLoadCreated'))
    if (res) {
      form.reset()
      setOpenId(res.load_id)
      loads.reload()
    }
  }

  return (
    <div className="sections">
      {writable && (
        <Panel icon="scrap" title={t('scrapNewLoad')} sub={t('scrapNewLoadWhy')}>
          <form className="field row wrap" onSubmit={create}>
            <select name="truck_ref" aria-label={t('scrapTruck')} defaultValue="">
              <option value="">{t('scrapTruck')}…</option>
              {devices.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
            </select>
            <select name="material_code" aria-label={t('scrapMaterial')} defaultValue="">
              <option value="">{t('scrapMaterial')}…</option>
              {mats.map((m) => <option key={m.code} value={m.code}>{m.code} · {m.name}</option>)}
            </select>
            <input type="text" name="supplier_ref" placeholder={t('scrapSupplier')} aria-label={t('scrapSupplier')} />
            <input type="text" name="customer_ref" placeholder={t('scrapCustomer')} aria-label={t('scrapCustomer')} />
            <input type="text" name="origin" placeholder={t('scrapOrigin')} aria-label={t('scrapOrigin')} />
            <input type="text" name="destination" placeholder={t('scrapDestination')} aria-label={t('scrapDestination')} />
            <input type="text" name="driver_ref" placeholder={t('scrapDriver')} aria-label={t('scrapDriver')} />
            <button className="btn primary" disabled={save.busy}>{save.busy ? t('scrapSaving') : t('scrapCreateLoad')}</button>
          </form>
          <Feedback err={save.err} ok={save.ok} />
        </Panel>
      )}

      <Panel
        icon="scrap"
        title={t('scrapLoads')}
        end={(
          <div className="row">
            <select aria-label={t('scrapStatusFilter')} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t('scrapAllStatuses')}</option>
              {LOAD_STATUSES.map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
            </select>
            <span className="count">{rows.length}</span>
          </div>
        )}
      >
        <LoadError t={t} err={loads.err} onRetry={loads.reload} />
        {loads.loading && !loads.data ? (
          <LoadingState t={t} />
        ) : rows.length === 0 ? (
          <EmptyState title={t('scrapNoLoads')} body={writable ? t('scrapNoLoadsHint') : null} />
        ) : (
          <div className="tbl-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th>{t('scrapLoadId')}</th>
                  <th>{t('scrapTruck')}</th>
                  <th>{t('scrapMaterial')}</th>
                  <th>{t('status')}</th>
                  <th>{t('scrapCreated')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.load_id} className={openId === r.load_id ? 'on' : ''}>
                    <td className="mono">{r.load_id}</td>
                    <td>{r.truck_ref || '—'}</td>
                    <td className="mono">{r.material_code || '—'}</td>
                    <td><StatusChip t={t} value={r.status} /></td>
                    <td className="small">{fmtDate(r.created_at, lang)}</td>
                    <td>
                      <button className="btn tiny" onClick={() => setOpenId(r.load_id)}>{t('scrapOpen')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {openId && (
        <LoadDetail
          key={openId}
          t={t}
          lang={lang}
          loadId={openId}
          writable={writable}
          onClose={() => setOpenId(null)}
          onChanged={loads.reload}
        />
      )}
    </div>
  )
}

function LoadDetail({ t, lang, loadId, writable, onClose, onChanged }) {
  const trace = useScrap(() => scrap.trace(loadId), [loadId])
  const weigh = useSubmit(t)
  const statusSave = useSubmit(t)
  const [reweigh, setReweigh] = useState(false)
  const load = trace.data?.load
  const tickets = trace.data?.weigh_tickets || []
  const movements = trace.data?.movements || trace.data?.stock_movements || []
  const orders = trace.data?.orders || []
  const active = tickets.find((x) => x.active)

  const submitWeigh = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const v = formValues(form)
    const body = {
      load_id: loadId,
      gross: Number(v.gross),
      tare: Number(v.tare),
      unit: v.unit || 'kg',
      ticket_number: v.ticket_number,
      scale_ref: v.scale_ref,
    }
    if (reweigh) {
      body.allow_reweigh = true
      body.supersede_reason = v.supersede_reason
    }
    const res = await weigh.submit((key) => scrap.weigh.create(body, key), t('scrapWeighed'))
    if (res) {
      form.reset()
      setReweigh(false)
      trace.reload()
      onChanged()
    }
  }

  const changeStatus = async (e) => {
    const next = e.target.value
    if (!next || next === load?.status) return
    const res = await statusSave.submit(() => scrap.loads.setStatus(loadId, next), t('scrapStatusSaved'))
    if (res !== null) {
      trace.reload()
      onChanged()
    }
  }

  return (
    <Panel
      icon="history"
      title={`${t('scrapLoad')} · ${loadId}`}
      end={<button className="btn tiny ghost" onClick={onClose}>{t('tachoClose')}</button>}
    >
      <LoadError t={t} err={trace.err} onRetry={trace.reload} />
      {!trace.data && !trace.err && <LoadingState t={t} />}
      {load && (
        <>
          <dl className="kv">
            <div><dt>{t('status')}</dt><dd><StatusChip t={t} value={load.status} /></dd></div>
            <div><dt>{t('scrapTruck')}</dt><dd>{load.truck_ref || '—'}</dd></div>
            <div><dt>{t('scrapDriver')}</dt><dd>{load.driver_ref || '—'}</dd></div>
            <div><dt>{t('scrapMaterial')}</dt><dd className="mono">{load.material_code || '—'}</dd></div>
            <div><dt>{t('scrapSupplier')}</dt><dd>{load.supplier_ref || '—'}</dd></div>
            <div><dt>{t('scrapCustomer')}</dt><dd>{load.customer_ref || '—'}</dd></div>
            <div><dt>{t('scrapRoute')}</dt><dd>{[load.origin, load.destination].filter(Boolean).join(' → ') || '—'}</dd></div>
            <div><dt>{t('scrapNet')}</dt><dd className="num">{active ? fmtQty(active.net, active.unit, lang) : '—'}</dd></div>
          </dl>

          {writable && (
            <div className="field row">
              <select aria-label={t('scrapSetStatus')} value={load.status} onChange={changeStatus} disabled={statusSave.busy}>
                {[...new Set([load.status, ...LOAD_STATUSES])].map((s) => <option key={s} value={s}>{t(`st_${s}`)}</option>)}
              </select>
              <span className="small muted">{t('scrapSetStatus')}</span>
            </div>
          )}
          <Feedback err={statusSave.err} ok={statusSave.ok} />
        </>
      )}

      <h3 className="sub-title">{t('scrapTickets')}</h3>
      {tickets.length === 0 ? (
        <p className="muted small">{t('scrapNoTickets')}</p>
      ) : (
        <div className="tbl-wrap">
          <table className="grid">
            <thead>
              <tr>
                <th>#</th>
                <th className="num">{t('scrapGross')}</th>
                <th className="num">{t('scrapTare')}</th>
                <th className="num">{t('scrapNet')}</th>
                <th>{t('scrapTicketNo')}</th>
                <th>{t('scrapOperator')}</th>
                <th>{t('scrapWeighedAt')}</th>
                <th>{t('status')}</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((w) => (
                <tr key={w.id}>
                  <td className="mono">{w.id}</td>
                  <td className="num">{fmtQty(w.gross, w.unit, lang)}</td>
                  <td className="num">{fmtQty(w.tare, w.unit, lang)}</td>
                  <td className="num"><b>{fmtQty(w.net, w.unit, lang)}</b></td>
                  <td className="mono">{w.ticket_number || '—'}</td>
                  <td className="small">{w.operator || '—'}</td>
                  <td className="small">{fmtDate(w.weighed_at, lang)}</td>
                  <td>
                    {w.active
                      ? <span className="sev sev-ok">{t('scrapActive')}</span>
                      : <span className="sev sev-muted" title={w.supersede_reason || ''}>{t('scrapSuperseded')}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {writable && load && (
        <form className="field row wrap" onSubmit={submitWeigh}>
          <input type="number" name="gross" step="0.01" min="0" required placeholder={t('scrapGross')} aria-label={t('scrapGross')} />
          <input type="number" name="tare" step="0.01" min="0" required placeholder={t('scrapTare')} aria-label={t('scrapTare')} />
          <select name="unit" aria-label={t('scrapUnit')} defaultValue="kg">
            <option value="kg">kg</option>
            <option value="t">t</option>
          </select>
          <input type="text" name="ticket_number" placeholder={t('scrapTicketNo')} aria-label={t('scrapTicketNo')} />
          <input type="text" name="scale_ref" placeholder={t('scrapScale')} aria-label={t('scrapScale')} />
          {active && (
            <label className="small">
              <input type="checkbox" checked={reweigh} onChange={(e) => setReweigh(e.target.checked)} /> {t('scrapReweigh')}
            </label>
          )}
          {reweigh && (
            <input type="text" name="supersede_reason" required maxLength={500} placeholder={t('scrapReweighReason')} aria-label={t('scrapReweighReason')} />
          )}
          <button className="btn primary" disabled={weigh.busy || (active && !reweigh)}>
            {weigh.busy ? t('scrapSaving') : t('scrapWeigh')}
          </button>
        </form>
      )}
      {writable && active && !reweigh && <p className="small muted">{t('scrapAlreadyWeighed')}</p>}
      <Feedback err={weigh.err} ok={weigh.ok} />

      <h3 className="sub-title">{t('scrapTrace')}</h3>
      {movements.length === 0 && orders.length === 0 ? (
        <p className="muted small">{t('scrapNoTrace')}</p>
      ) : (
        <ul className="rows compact">
          {movements.map((m) => (
            <li key={`m${m.id}`}>
              <span className="tag">{t(`mv_${m.movement_type}`)}</span>
              <span className="mono">{m.material_code} @ {m.warehouse_code}</span>
              <span className="num">{fmtQty(m.quantity, m.unit, lang)}</span>
              <span className="small muted">{fmtDate(m.created_at, lang)}</span>
            </li>
          ))}
          {orders.map((o) => (
            <li key={`o${o.order_number}`}>
              <span className="tag">{t('salesOrder')}</span>
              <span className="mono">{o.order_number}</span>
              <StatusChip t={t} value={o.status} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

function Materials({ t, user }) {
  const list = useScrap(() => scrap.materials.list(), [])
  const save = useSubmit(t)
  const rows = list.data?.materials || []

  const create = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const res = await save.submit(() => scrap.materials.create(formValues(form)), t('scrapMaterialCreated'))
    if (res) { form.reset(); list.reload() }
  }

  return (
    <div className="sections">
      {canWrite(user) && (
        <Panel icon="scrap" title={t('scrapNewMaterial')}>
          <form className="field row wrap" onSubmit={create}>
            <input type="text" name="code" required maxLength={64} placeholder={t('scrapCode')} aria-label={t('scrapCode')} />
            <input type="text" name="name" required maxLength={120} placeholder={t('scrapName')} aria-label={t('scrapName')} />
            <input type="text" name="category" required maxLength={64} placeholder={t('scrapCategory')} aria-label={t('scrapCategory')} />
            <select name="unit" aria-label={t('scrapUnit')} defaultValue="kg">
              <option value="kg">kg</option>
              <option value="t">t</option>
              <option value="pcs">pcs</option>
            </select>
            <button className="btn primary" disabled={save.busy}>{t('scrapAdd')}</button>
          </form>
          <Feedback err={save.err} ok={save.ok} />
        </Panel>
      )}
      <Panel icon="scrap" title={t('scrapMaterials')} end={<span className="count">{rows.length}</span>}>
        <LoadError t={t} err={list.err} onRetry={list.reload} />
        {list.loading && !list.data ? <LoadingState t={t} /> : rows.length === 0 ? (
          <EmptyState title={t('scrapNoMaterials')} />
        ) : (
          <div className="tbl-wrap">
            <table className="grid">
              <thead><tr><th>{t('scrapCode')}</th><th>{t('scrapName')}</th><th>{t('scrapCategory')}</th><th>{t('scrapUnit')}</th></tr></thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.code}><td className="mono">{m.code}</td><td>{m.name}</td><td>{m.category}</td><td>{m.unit}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

function Audit({ t, lang }) {
  const list = useScrap(() => scrap.audit({ limit: 200 }), [])
  const rows = list.data?.entries || []
  return (
    <div className="sections">
      <Panel icon="history" title={t('scrapAudit')} sub={t('scrapAuditWhy')} end={<span className="count">{rows.length}</span>}>
        <LoadError t={t} err={list.err} onRetry={list.reload} />
        {list.loading && !list.data ? <LoadingState t={t} /> : rows.length === 0 ? (
          <EmptyState title={t('scrapNoAudit')} />
        ) : (
          <div className="tbl-wrap">
            <table className="grid">
              <thead><tr><th>{t('scrapWhen')}</th><th>{t('scrapWho')}</th><th>{t('scrapAction')}</th><th>{t('scrapTarget')}</th></tr></thead>
              <tbody>
                {rows.map((a, i) => (
                  <tr key={a.id ?? i}>
                    <td className="small">{fmtDate(a.created_at || a.at, lang)}</td>
                    <td className="small">{a.actor || '—'}{a.actor_role ? ` · ${a.actor_role}` : ''}</td>
                    <td className="mono">{a.action || '—'}</td>
                    <td className="mono small">{[a.subject_type, a.subject_id].filter(Boolean).join(" ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}

/**
 * Overview tiles: real counts from the scrap API, or a dash when it cannot be
 * read. Never a zero that was not returned by the server.
 */
export function ScrapTiles({ t }) {
  const loads = useScrap(() => scrap.loads.list({ limit: 500 }), [])
  const orders = useScrap(() => scrap.orders.list({ limit: 500 }), [])
  const materials = useScrap(() => scrap.materials.list(), [])
  const all = loads.data?.loads
  const open = all ? all.filter((l) => !['closed', 'delivered', 'cancelled'].includes(l.status)).length : null
  const openOrders = orders.data?.orders
    ? orders.data.orders.filter((o) => !['delivered', 'invoiced', 'cancelled'].includes(o.status)).length
    : null
  const tiles = [
    ['scrapOpenLoads', open],
    ['scrapOpenOrders', openOrders],
    ['scrapMaterials', materials.data ? materials.data.count ?? materials.data.materials?.length : null],
  ]
  return (
    <div className="ov-kpis">
      {tiles.map(([k, v]) => (
        <div className="ov-kpi" key={k}>
          <span className="ov-kpi__label">{t(k)}</span>
          {v === null || v === undefined
            ? <span className="ov-kpi__na">—</span>
            : <b className="ov-kpi__value">{v}</b>}
        </div>
      ))}
    </div>
  )
}
