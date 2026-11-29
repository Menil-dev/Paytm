'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { InsurerShell, StateChip } from '@/components/insurer/shell'
import { Notice, inputStyle } from '@/components/customer/kit'
import { Empty, Seg, inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { decideRequest, insurerRequests, type InsurerRequest } from '@/lib/insurance-api'

const FIELDS: [string, string][] = [['full_name', 'Name'], ['mobile', 'Mobile'], ['email', 'Email'], ['age', 'Age'], ['location', 'City and state'], ['occupation', 'Occupation'], ['income_band', 'Monthly income'], ['score_band', 'CreditGate score band']]

function Card({ r, onDone }: { r: InsurerRequest; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const redacted = r.customer.redacted === true
  async function act(action: 'APPROVE' | 'DECLINE') {
    setBusy(action); setError(null)
    try { await decideRequest(r.id, action, note || undefined); onDone() } catch (e) { setError(e instanceof CustomerApiError ? e.message : 'Could not save your decision.') } finally { setBusy(null) }
  }
  return (
    <article className="panel bento-navy" style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div><strong style={{ fontSize: 18 }}>{redacted ? 'Customer details removed' : String(r.customer.full_name)}</strong>
          <div style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 2 }}>Asked about <strong style={{ color: 'var(--ink-primary)' }}>{r.plan}</strong> · {inr(r.premium)} a month · cover {inr(r.cover)} · {r.term_months} months</div></div>
        <StateChip state={r.status} />
      </div>

      {redacted ? <p style={{ margin: '12px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>This request was {String(r.customer.reason ?? 'closed')}, so the customer&apos;s details were removed from your dashboard.</p> : (
        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px 22px', margin: '14px 0 0' }}>
          {FIELDS.map(([k, label]) => <div key={k}><dt style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{label}</dt><dd style={{ margin: 0, fontSize: 15 }}>{String(r.customer[k] ?? '—')}</dd></div>)}
        </dl>
      )}

      <div style={{ margin: '14px 0 0', padding: 12, borderRadius: 10, background: 'var(--surface-2)', fontSize: 14, lineHeight: 1.6 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600 }}><ShieldCheck size={16} /> Customer consent, recorded {new Date(r.consent.agreed_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</div>
        {['Agreed to share the details above with you for this request', 'Agreed that you may report a missed premium to CreditGate, which lowers their credit score'].map((t) => (
          <div key={t} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', color: 'var(--ink-secondary)' }}><Check size={15} style={{ flex: 'none', marginTop: 4, color: '#2f9e6f' }} /><span>{t}</span></div>
        ))}
      </div>

      {r.status === 'REQUESTED' && (
        <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
          {error && <Notice>{error}</Notice>}
          <input aria-label="Note to the customer" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note to the customer" style={inputStyle} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="primary-button" type="button" disabled={!!busy} onClick={() => act('APPROVE')}>{busy === 'APPROVE' ? <RefreshCw className="spin" /> : <Check />} Approve and start the policy</button>
            <button className="ghost-button" type="button" disabled={!!busy} onClick={() => act('DECLINE')}>{busy === 'DECLINE' ? <RefreshCw className="spin" /> : <X />} Decline</button>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>Declining removes the customer&apos;s details from your dashboard.</p>
        </div>
      )}
      {r.insurer_note && r.status !== 'REQUESTED' && <p style={{ margin: '12px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>Your note: {r.insurer_note}</p>}
    </article>
  )
}

function Body() {
  const [status, setStatus] = useState<'' | 'REQUESTED' | 'ACTIVE' | 'DECLINED'>('REQUESTED')
  const [rows, setRows] = useState<InsurerRequest[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => { setRows(null); insurerRequests(status || undefined).then((r) => setRows(r.requests)).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load requests.')) }, [status])
  useEffect(() => { load() }, [load])
  return (
    <>
      <div className="page-heading"><div><h1>Requests from customers</h1><p>Each customer chose to reach out and agreed, in specific words, to share the details shown. You only see what they agreed to share.</p></div></div>
      <div style={{ marginBottom: 16 }}><Seg label="Status" value={status} onChange={setStatus} options={[['REQUESTED', 'Awaiting decision'], ['ACTIVE', 'Active'], ['DECLINED', 'Declined'], ['', 'All']]} /></div>
      {error && <Notice>{error}</Notice>}
      {rows === null && !error && <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>}
      {rows && rows.length === 0 && <Empty title="Nothing here">No requests in this view.</Empty>}
      <div style={{ display: 'grid', gap: 14 }}>{rows?.map((r) => <Card key={r.id} r={r} onDone={load} />)}</div>
    </>
  )
}

export default function InsurerRequests() { return <InsurerShell width={1000}><Body /></InsurerShell> }
