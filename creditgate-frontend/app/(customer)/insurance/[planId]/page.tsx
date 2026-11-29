'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { AlertTriangle, Check, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { CustomerShell } from '@/components/customer/shell'
import { Notice } from '@/components/customer/kit'
import { inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { getPlan, reachOut, type PlanDetail } from '@/lib/insurance-api'

function Body() {
  const { planId } = useParams<{ planId: string }>()
  const router = useRouter()
  const [d, setD] = useState<PlanDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [a1, setA1] = useState(false)
  const [a2, setA2] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { getPlan(planId).then(setD).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load this plan.')) }, [planId])
  if (error && !d) return <Notice>{error}</Notice>
  if (!d) return <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>
  const { plan, consent } = d

  async function send() {
    setBusy(true); setError(null)
    try { await reachOut({ plan_id: plan.id, agree_share: a1, agree_reporting: a2, consent_version: consent.version }); router.push('/insurance/mine') }
    catch (e) { setError(e instanceof CustomerApiError ? e.message : 'Could not send your request.'); setBusy(false) }
  }

  return (
    <>
      <Link href="/insurance" style={{ color: '#2cc4e9', fontSize: 15, textDecoration: 'none' }}>← All plans</Link>
      <div className="page-heading" style={{ marginTop: 10 }}><div><h1 style={{ margin: 0 }}>{plan.name}</h1><p style={{ margin: '4px 0 0' }}>{plan.insurer} · {plan.category_label}</p></div></div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.15fr)', gap: 20, alignItems: 'start' }}>
        <section className="panel bento-navy" style={{ padding: 20 }}>
          <p style={{ margin: '0 0 14px', fontSize: 15, lineHeight: 1.6 }}>{plan.description}</p>
          <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
            {[['Premium', `${inr(plan.monthly_premium)} a month`], ['Cover', inr(plan.cover_amount)], ['Term', `${plan.term_months} months`], ['Total premiums', inr(plan.total_premium)]].map(([k, v]) => <div key={k}><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{k}</div><strong style={{ fontSize: 20 }}>{v}</strong></div>)}
          </div>
          <p style={{ margin: '14px 0 0', fontSize: 14, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>For ages {plan.min_age} to {plan.max_age}{plan.min_score ? `, credit score ${plan.min_score} or more` : ''}. A premium counts as missed {plan.grace_days} day{plan.grace_days === 1 ? '' : 's'} after its due date.</p>
          {!d.eligibility.ok && <div style={{ marginTop: 14 }}><Notice>{d.eligibility.reason}</Notice></div>}
          {d.my_status && <div style={{ marginTop: 14 }}><Notice tone="info">You already have a {d.my_status === 'ACTIVE' ? 'policy' : 'pending request'} for this plan. <Link href="/insurance/mine" style={{ color: '#2cc4e9' }}>See it</Link>.</Notice></div>}
        </section>

        <section className="panel bento-navy" style={{ padding: 20, borderColor: 'var(--accent-blue)' }} aria-labelledby="consent-h">
          <h2 id="consent-h" style={{ margin: '0 0 6px', fontSize: 20, display: 'flex', gap: 8, alignItems: 'center' }}><ShieldCheck size={22} /> {consent.headline}</h2>
          <p style={{ margin: '0 0 14px', fontSize: 15, lineHeight: 1.55, color: 'var(--ink-secondary)' }}>{consent.purpose}</p>

          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>What will be sent to {plan.insurer}</div>
          <dl style={{ margin: 0, display: 'grid', gap: 6 }}>
            {d.will_share.map((s) => <div key={s.key} style={{ display: 'flex', gap: 10, fontSize: 15, padding: '6px 0', borderTop: '1px solid var(--border-soft)' }}><Check size={16} style={{ flex: 'none', marginTop: 3, color: '#2f9e6f' }} /><dt style={{ color: 'var(--ink-secondary)', minWidth: 190 }}>{s.label}</dt><dd style={{ margin: 0, fontWeight: 600 }}>{s.value}</dd></div>)}
          </dl>
          <div style={{ fontSize: 14, fontWeight: 600, margin: '14px 0 6px' }}>What will not be sent</div>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 4 }}>{d.will_not_share.map((x) => <li key={x} style={{ display: 'flex', gap: 10, fontSize: 14, color: 'var(--ink-secondary)' }}><X size={16} style={{ flex: 'none', marginTop: 2 }} />{x}</li>)}</ul>
          <p style={{ margin: '12px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>{consent.duration}</p>

          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginTop: 16, fontSize: 15, lineHeight: 1.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={a1} onChange={(e) => setA1(e.target.checked)} style={{ marginTop: 5, width: 18, height: 18 }} /><span><strong>Agreement 1 of 2.</strong> {consent.share_agreement}</span>
          </label>

          <div style={{ margin: '16px 0 0', padding: 14, borderRadius: 10, background: 'rgba(212,162,44,.10)', border: '1px solid #6b5a2a' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700, fontSize: 15, marginBottom: 6 }}><AlertTriangle size={18} style={{ color: '#d4a22c' }} /> {consent.reporting_headline}</div>
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 15, lineHeight: 1.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={a2} onChange={(e) => setA2(e.target.checked)} style={{ marginTop: 5, width: 18, height: 18 }} /><span><strong>Agreement 2 of 2.</strong> {consent.reporting_agreement}</span>
            </label>
          </div>

          <ul style={{ margin: '14px 0 0', paddingLeft: 18, listStyle: 'disc', fontSize: 14, lineHeight: 1.6, color: 'var(--ink-secondary)' }}>{consent.rights.map((r) => <li key={r}>{r}</li>)}</ul>

          {error && <div style={{ marginTop: 14 }}><Notice>{error}</Notice></div>}
          <button type="button" className="primary-button" disabled={!a1 || !a2 || busy || !d.eligibility.ok || !!d.my_status} onClick={send} style={{ width: '100%', justifyContent: 'center', marginTop: 16 }}>{busy && <RefreshCw className="spin" />} Send my request to {plan.insurer}</button>
          <p style={{ margin: '8px 0 0', fontSize: 13, textAlign: 'center', color: 'var(--ink-secondary)' }}>Nothing is sent until you tick both boxes and press this button.</p>
        </section>
      </div>
    </>
  )
}

export default function PlanPage() { return <CustomerShell width={1180}><Body /></CustomerShell> }
