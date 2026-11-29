'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { CustomerShell } from '@/components/customer/shell'
import { Notice } from '@/components/customer/kit'
import { Empty, inr } from '@/components/customer/market-bits'
import { StateChip } from '@/components/insurer/shell'
import { CustomerApiError } from '@/lib/customer-api'
import { myPolicies, payPremium, withdrawRequest, type MyPolicy } from '@/lib/insurance-api'

const LABEL: Record<string, string> = { full_name: 'Name', mobile: 'Mobile', email: 'Email', age: 'Age', location: 'City and state', occupation: 'Occupation', income_band: 'Monthly income', score_band: 'Score band' }

function Policy({ p, reload, setErr }: { p: MyPolicy; reload: () => void; setErr: (s: string | null) => void }) {
  const [showShared, setShowShared] = useState(false)
  async function run(fn: () => Promise<unknown>) { setErr(null); try { await fn(); reload() } catch (e) { setErr(e instanceof CustomerApiError ? e.message : 'Something went wrong.') } }
  const redacted = (p.shared_data as Record<string, unknown>).redacted === true
  return (
    <article className="panel bento-navy" style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div><strong style={{ fontSize: 18 }}>{p.plan.name}</strong><div style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>{p.insurer} · {inr(p.plan.monthly_premium)} a month · cover {inr(p.plan.cover_amount)} · {p.plan.term_months} months</div></div>
        <StateChip state={p.status} />
      </div>
      {p.insurer_note && <p style={{ margin: '10px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>Note from {p.insurer}: {p.insurer_note}</p>}
      {p.status === 'REQUESTED' && <div style={{ marginTop: 12 }}><p style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--ink-secondary)' }}>Waiting for {p.insurer} to decide. You can withdraw now, and your details are removed from their dashboard.</p><button type="button" className="ghost-button" onClick={() => run(() => withdrawRequest(p.id))}>Withdraw my request</button></div>}
      {p.status === 'DECLINED' && <p style={{ margin: '10px 0 0', fontSize: 14, color: 'var(--ink-secondary)' }}>This request was declined, and your details were removed from {p.insurer}&apos;s dashboard.</p>}

      {p.status === 'ACTIVE' && (
        <div className="table-wrap" style={{ marginTop: 14 }}><table>
          <thead><tr><th>Premium</th><th>Due</th><th>Amount</th><th>Status</th><th></th></tr></thead>
          <tbody>{p.installments.slice(0, 12).map((i) => (
            <tr key={i.id} style={{ cursor: 'default' }}>
              <td>{i.number} of {p.plan.term_months}</td><td>{new Date(i.due_date).toLocaleDateString('en-IN')}</td><td className="amount">{inr(i.amount)}</td>
              <td><StateChip state={i.state} />{i.paid_on && <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-secondary)' }}>paid {new Date(i.paid_on).toLocaleDateString('en-IN')}</span>}</td>
              <td>{!i.paid_on && (i.state === 'DUE' || i.state === 'OVERDUE' || i.state === 'REPORTED') && <button type="button" className="primary-button" onClick={() => run(() => payPremium(i.id))}>Pay now (demo)</button>}
                {i.state === 'REPORTED' && <Link href="/account#reports" style={{ color: '#2cc4e9', fontSize: 14, marginLeft: 10 }}>See the report</Link>}</td>
            </tr>))}</tbody>
        </table></div>
      )}
      {p.status === 'ACTIVE' && p.installments.length > 12 && <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>Showing the first 12 of {p.installments.length} premiums.</p>}

      <div style={{ marginTop: 14 }}>
        <button type="button" className="text-button" onClick={() => setShowShared((v) => !v)} aria-expanded={showShared}>{showShared ? 'Hide' : 'Show'} what was shared and when you agreed</button>
        {showShared && (
          <div style={{ marginTop: 10, padding: 12, borderRadius: 10, background: 'var(--surface-2)', fontSize: 14, lineHeight: 1.7 }}>
            <div>You agreed on <strong>{new Date(p.consent.agreed_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</strong> to share your details with {p.insurer} and to let them report a missed premium to CreditGate.</div>
            {redacted ? <div style={{ color: 'var(--ink-secondary)' }}>Your details have since been removed from {p.insurer}&apos;s dashboard.</div>
              : <div style={{ marginTop: 6 }}>{Object.entries(p.shared_data).map(([k, v]) => <div key={k}><span style={{ color: 'var(--ink-secondary)' }}>{LABEL[k] ?? k}:</span> {String(v)}</div>)}</div>}
          </div>
        )}
      </div>
    </article>
  )
}

function Body() {
  const [rows, setRows] = useState<MyPolicy[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => myPolicies().then((r) => setRows(r.policies)).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load your policies.')), [])
  useEffect(() => { load() }, [load])
  return (
    <>
      <div className="page-heading"><div><h1>My insurance</h1><p>Your requests and policies, your premiums, and exactly what you agreed to share.</p></div><div className="heading-actions"><Link href="/insurance" className="primary-button" style={{ textDecoration: 'none' }}>Browse plans</Link></div></div>
      {error && <div style={{ marginBottom: 12 }}><Notice>{error}</Notice></div>}
      {!rows && !error && <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>}
      {rows && rows.length === 0 && <Empty title="Nothing yet"><Link href="/insurance" style={{ color: '#2cc4e9' }}>Browse insurance plans</Link> and reach out to an insurer. You will see what is shared and agree to it first.</Empty>}
      <div style={{ display: 'grid', gap: 14 }}>{rows?.map((p) => <Policy key={p.id} p={p} reload={load} setErr={setError} />)}</div>
    </>
  )
}

export default function MyInsurance() { return <CustomerShell width={1100}><Body /></CustomerShell> }
