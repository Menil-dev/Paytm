'use client'

import { Fragment, useCallback, useEffect, useState } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { InsurerShell, StateChip } from '@/components/insurer/shell'
import { Notice, inputStyle } from '@/components/customer/kit'
import { Empty, StatTile, inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { insurerPayments, recordPayment, reportMissed, type InsurerPayment } from '@/lib/insurance-api'

const FILTERS: [string, string][] = [['', 'Needs attention'], ['OVERDUE', 'Overdue'], ['DUE', 'Due'], ['PAID', 'Paid'], ['REPORTED', 'Reported'], ['UPCOMING', 'Upcoming']]

function Body() {
  const [state, setState] = useState('')
  const [data, setData] = useState<{ payments: InsurerPayment[]; counts: Record<string, number> } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const load = useCallback(() => insurerPayments(state || undefined).then(setData).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load payments.')), [state])
  useEffect(() => { load() }, [load])

  async function report(p: InsurerPayment) {
    setBusy(true); setError(null); setDone(null)
    try { const r = await reportMissed(p.id, note || undefined); setDone(`Reported. ${p.customer}'s credit score is lowered by about ${Math.abs(r.points)} points, and they can dispute it.`); setConfirm(null); setNote(''); await load() }
    catch (e) { setError(e instanceof CustomerApiError ? e.message : 'Could not report this premium.') } finally { setBusy(false) }
  }
  async function received(p: InsurerPayment) { try { await recordPayment(p.id); await load() } catch (e) { setError(e instanceof CustomerApiError ? e.message : 'Could not record this payment.') } }

  const c = data?.counts ?? {}
  const rows = data?.payments ?? []
  const attention = state === '' ? rows.filter((p) => ['OVERDUE', 'DUE', 'REPORTED'].includes(p.state)) : rows

  return (
    <>
      <div className="page-heading"><div><h1>Premium payments</h1><p>Track what customers have paid. A premium counts as missed once it is unpaid past its grace period, and only then can it be reported.</p></div></div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 16 }}>
        <StatTile label="Overdue" value={c.OVERDUE ?? 0} accent={(c.OVERDUE ?? 0) > 0 ? '#ee7468' : undefined} sub="can be reported" />
        <StatTile label="Due now" value={c.DUE ?? 0} sub="inside the grace period" />
        <StatTile label="Paid" value={c.PAID ?? 0} accent="#2f9e6f" />
        <StatTile label="Reported" value={c.REPORTED ?? 0} />
      </div>
      <div role="tablist" aria-label="Payment state" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {FILTERS.map(([v, l]) => <button key={v} role="tab" aria-selected={state === v} type="button" onClick={() => { setState(v); setData(null) }} style={{ border: '1px solid var(--border-soft)', cursor: 'pointer', padding: '8px 14px', borderRadius: 20, fontSize: 14, fontWeight: 600, background: state === v ? 'var(--accent-blue)' : 'transparent', color: state === v ? '#0a0a0b' : 'var(--ink-secondary)' }}>{l}{v && c[v] ? ` (${c[v]})` : ''}</button>)}
      </div>
      {error && <div style={{ marginBottom: 12 }}><Notice>{error}</Notice></div>}
      {done && <div style={{ marginBottom: 12 }}><Notice tone="info">{done}</Notice></div>}
      {!data && !error && <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>}
      {data && attention.length === 0 && <Empty title="Nothing here">No premiums in this view.</Empty>}
      {attention.length > 0 && (
        <div className="panel bento-navy" style={{ overflow: 'hidden' }}>
          <div className="table-wrap"><table>
            <thead><tr><th>Customer</th><th>Plan</th><th>Premium</th><th>Due</th><th>Amount</th><th>Status</th><th></th></tr></thead>
            <tbody>{attention.map((p) => (
              <Fragment key={p.id}>
                <tr style={{ cursor: 'default' }}>
                  <td><strong>{p.customer}</strong></td><td>{p.plan}</td><td>{p.number} of {p.of}</td><td>{new Date(p.due_date).toLocaleDateString('en-IN')}</td><td className="amount">{inr(p.amount)}</td>
                  <td><StateChip state={p.state} />{p.paid_on && <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-secondary)' }}>paid {new Date(p.paid_on).toLocaleDateString('en-IN')}</span>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {(p.state === 'OVERDUE' || p.state === 'DUE') && <button type="button" className="ghost-button" onClick={() => received(p)}>Record payment</button>}{' '}
                    {p.can_report && <button type="button" className="ghost-button" style={{ color: '#ee7468', borderColor: '#ee7468' }} onClick={() => { setConfirm(p.id); setNote('') }}>Report missed</button>}
                  </td>
                </tr>
                {confirm === p.id && (
                  <tr style={{ cursor: 'default' }}><td colSpan={7} style={{ whiteSpace: 'normal', background: 'rgba(238,116,104,.08)' }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}><AlertTriangle size={20} style={{ flex: 'none', marginTop: 2, color: '#ee7468' }} />
                      <div style={{ flex: 1, minWidth: 260 }}>
                        <strong>Report this premium as missed?</strong>
                        <p style={{ margin: '6px 0 10px', fontSize: 14, lineHeight: 1.55 }}>This tells CreditGate that {p.customer} did not pay premium {p.number} of {p.of} ({inr(p.amount)}, due {new Date(p.due_date).toLocaleDateString('en-IN')}). It <strong>lowers their credit score by about 35 points</strong>, fading over a year. They can see your report and dispute it. Only report it if the premium is genuinely unpaid.</p>
                        <input aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note (the customer can see it)" style={{ ...inputStyle, marginBottom: 10 }} />
                        <div style={{ display: 'flex', gap: 10 }}><button type="button" className="primary-button" disabled={busy} onClick={() => report(p)} style={{ background: '#ee7468', borderColor: '#ee7468' }}>{busy && <RefreshCw className="spin" />} Yes, report it</button><button type="button" className="ghost-button" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button></div>
                      </div>
                    </div></td></tr>
                )}
              </Fragment>
            ))}</tbody>
          </table></div>
        </div>
      )}
    </>
  )
}

export default function InsurerPayments() { return <InsurerShell width={1180}><Body /></InsurerShell> }
