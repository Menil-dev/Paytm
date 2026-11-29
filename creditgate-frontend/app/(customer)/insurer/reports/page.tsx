'use client'

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { InsurerShell, StateChip } from '@/components/insurer/shell'
import { Notice, inputStyle } from '@/components/customer/kit'
import { Empty, inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { insurerReports, resolveReport, type InsurerReport } from '@/lib/insurance-api'

function Row({ r, onDone }: { r: InsurerReport; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function act(a: 'UPHOLD' | 'WITHDRAW') {
    setBusy(a); setError(null)
    try { await resolveReport(r.id, a, note); onDone() } catch (e) { setError(e instanceof CustomerApiError ? e.message : 'Could not resolve this.') } finally { setBusy(null) }
  }
  return (
    <article className="panel bento-navy" style={{ padding: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div><strong style={{ fontSize: 17 }}>{r.customer}</strong><div style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>{r.plan} · premium {r.installment} ({inr(r.amount)}, due {new Date(r.due_date).toLocaleDateString('en-IN')}) · reported {new Date(r.reported_on).toLocaleDateString('en-IN')}</div></div>
        <div style={{ textAlign: 'right' }}><StateChip state={r.status} /><div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 4 }}>{r.status === 'ACTIVE' ? `costing the customer ${Math.abs(r.points_now)} points now` : r.status === 'DISPUTED' ? 'not counting while disputed' : 'no longer counts'}</div></div>
      </div>
      {r.note && <p style={{ margin: '10px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>Your note: {r.note}</p>}
      {r.dispute_reason && <p style={{ margin: '10px 0 0', fontSize: 14 }}><strong>Customer&apos;s dispute:</strong> {r.dispute_reason}</p>}
      {r.resolution_note && <p style={{ margin: '10px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>Resolution: {r.resolution_note}</p>}
      {r.status === 'DISPUTED' && (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          {error && <Notice>{error}</Notice>}
          <input aria-label="Resolution note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you found (required, the customer can see it)" style={inputStyle} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="primary-button" type="button" disabled={!!busy || note.length < 3} onClick={() => act('WITHDRAW')}>{busy === 'WITHDRAW' && <RefreshCw className="spin" />} Withdraw the report (customer was right)</button>
            <button className="ghost-button" type="button" disabled={!!busy || note.length < 3} onClick={() => act('UPHOLD')}>Uphold the report</button>
          </div>
        </div>
      )}
    </article>
  )
}

function Body() {
  const [rows, setRows] = useState<InsurerReport[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => insurerReports().then((r) => setRows(r.reports)).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load reports.')), [])
  useEffect(() => { load() }, [load])
  const disputed = rows?.filter((r) => r.status === 'DISPUTED') ?? []
  return (
    <>
      <div className="page-heading"><div><h1>Credit reports</h1><p>Missed premiums you reported to CreditGate. Each lowers the customer&apos;s score, and the customer can dispute it. A disputed report stops counting until you resolve it.</p></div></div>
      {error && <Notice>{error}</Notice>}
      {disputed.length > 0 && <div style={{ marginBottom: 14 }}><Notice tone="info">{disputed.length} report{disputed.length === 1 ? ' is' : 's are'} disputed and waiting for you.</Notice></div>}
      {!rows && !error && <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>}
      {rows && rows.length === 0 && <Empty title="No reports yet">When you report a missed premium from the Payments page, it is listed here.</Empty>}
      <div style={{ display: 'grid', gap: 12 }}>{[...disputed, ...(rows ?? []).filter((r) => r.status !== 'DISPUTED')].map((r) => <Row key={r.id} r={r} onDone={load} />)}</div>
    </>
  )
}

export default function InsurerReports() { return <InsurerShell width={1000}><Body /></InsurerShell> }
