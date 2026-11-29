'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { CustomerShell } from '@/components/customer/shell'
import { Notice, inr } from '@/components/customer/kit'
import { FactorCard, StatusPill, TONE } from '@/components/customer/status'
import { CustomerApiError, getDashboard, type Dashboard } from '@/lib/customer-api'
import { InsuranceReports } from '@/components/customer/insurance-reports'
import { useCustomerAuth } from '@/lib/customer-auth'

function Body() {
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { customer } = useCustomerAuth()

  const load = () => getDashboard().then(setData).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load your dashboard.'))
  useEffect(() => { load() }, [])

  if (error) return <Notice>{error}</Notice>
  if (!data) return <div className="footer-note"><span><span className="live-dot" /> Loading your score…</span></div>

  const tone = TONE[data.band.tone].color
  const pos = data.score === null ? 0 : Math.min(100, Math.max(0, ((data.score - 300) / 600) * 100))
  const firstName = (customer?.full_name ?? '').split(' ')[0]

  return (
    <>
      <div className="page-heading">
        <div><h1>Hi {firstName}</h1><p>Here is where your credit stands today.</p></div>
        <div className="heading-actions"><Link className="primary-button" href="/account/apply" style={{ textDecoration: 'none' }}>Apply for a loan <ArrowRight /></Link></div>
      </div>

      <article className="panel bento-navy" style={{ padding: 26, display: 'grid', gridTemplateColumns: 'minmax(220px, 300px) 1fr', gap: 32 }}>
        <div>
          <div style={{ fontSize: 15, color: '#9a9a9c' }}>Your credit score</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, margin: '6px 0 14px' }}>
            <strong style={{ fontSize: 64, letterSpacing: '-.04em', color: tone, lineHeight: 1 }}>{data.score ?? '—'}</strong>
            <span style={{ fontSize: 17, fontWeight: 700, color: tone }}>{data.band.label}</span>
          </div>
          <div style={{ position: 'relative', height: 8, borderRadius: 4, background: 'linear-gradient(90deg,#cf4a3c,#d9772b 35%,#d4a22c 55%,#5aa845 75%,#2f9e6f)' }}>
            <i style={{ position: 'absolute', top: -4, width: 4, height: 16, background: '#fff', borderRadius: 2, left: `${pos}%` }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--ink-secondary)', marginTop: 5 }}><span>300</span><span>900</span></div>
        </div>
        <div>
          <div style={{ fontSize: 15, color: '#9a9a9c', marginBottom: 8 }}>In plain words</div>
          <p style={{ margin: '0 0 10px', fontSize: 18, lineHeight: 1.5 }}>{data.headline}</p>
          <p style={{ margin: 0, fontSize: 16, color: '#9a9a9c' }}>{data.band.blurb}</p>
        </div>
      </article>

      <InsuranceReports reports={data.reports ?? []} onChange={load} />

      {data.suggestions.length > 0 ? (
        <article className="panel bento-navy" style={{ padding: 20, marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>How to improve your score</h2>
            <Link href="/account/simulate" style={{ color: '#2cc4e9', fontSize: 15, textDecoration: 'none' }}>Try changes in the simulator →</Link>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            {data.suggestions.slice(0, 3).map((s) => (
              <div key={s.title} style={{ padding: 14, borderRadius: 12, background: 'var(--surface-2)' }}>
                <div style={{ fontSize: 20, fontWeight: 700, color: '#2f9e6f' }}>+{s.estimated_gain} points <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--ink-secondary)' }}>estimate</span></div>
                <div style={{ fontSize: 15, fontWeight: 600, margin: '4px 0' }}>{s.title}</div>
                <div style={{ fontSize: 14, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>{s.how}</div>
              </div>
            ))}
          </div>
        </article>
      ) : data.next_steps.length > 0 && (
        <article className="panel bento-navy" style={{ padding: 20, marginTop: 14 }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 18 }}>How to improve your score</h2>
          <ol style={{ margin: 0, paddingLeft: 20, listStyle: 'decimal', fontSize: 16, lineHeight: 1.8, color: '#c8c8ca' }}>{data.next_steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </article>
      )}

      <h2 style={{ margin: '26px 0 12px', fontSize: 17 }}>What makes up your score</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
        {data.factors.map((f) => <FactorCard key={f.key} title={f.title} status={f.status} text={f.text} tip={f.tip} />)}
      </div>

      <h2 style={{ margin: '26px 0 12px', fontSize: 17 }}>Your loan applications</h2>
      {data.applications.length === 0 ? (
        <div className="panel bento-navy" style={{ padding: 22, fontSize: 16, color: '#9a9a9c' }}>
          You have not applied for a loan yet. <Link href="/account/apply" style={{ color: '#2cc4e9' }}>Start an application</Link>
        </div>
      ) : (
        <div className="panel bento-navy" style={{ overflow: 'hidden' }}>
          {data.applications.map((a) => (
            <Link key={a.id} href={`/account/applications/${a.id}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, padding: '14px 20px', borderTop: '1px solid #2a2a2c', color: 'inherit', textDecoration: 'none' }}>
              <div>
                <strong style={{ fontSize: 16 }}>{inr(a.requested_amount)}</strong>
                <div style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 3 }}>{a.tenure_months} months · {new Date(a.submitted_at).toLocaleDateString('en-IN')}</div>
              </div>
              <StatusPill status={a.status} />
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

export default function AccountPage() {
  return <CustomerShell><Body /></CustomerShell>
}
