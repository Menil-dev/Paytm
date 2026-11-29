'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { CustomerShell } from '@/components/customer/shell'
import { Notice, inr } from '@/components/customer/kit'
import { FactorCard, StatusPill } from '@/components/customer/status'
import { MarketCard } from '@/components/customer/market-card'
import { CustomerApiError, getApplication, type ApplicationDetail } from '@/lib/customer-api'

function Body() {
  const { id } = useParams<{ id: string }>()
  const [data, setData] = useState<ApplicationDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const d = await getApplication(id)
        if (cancelled) return
        setData(d)
        if (d.status === 'IN_PROGRESS') setTimeout(load, 1500)
      } catch (e) {
        if (!cancelled) setError(e instanceof CustomerApiError ? e.message : 'Could not load this application.')
      }
    }
    load()
    return () => { cancelled = true }
  }, [id])

  if (error) return <Notice>{error}</Notice>
  if (!data) return <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>

  return (
    <>
      <div className="page-heading">
        <div><h1>Your application</h1><p>{inr(data.requested_amount)} over {data.tenure_months} months · {new Date(data.submitted_at).toLocaleDateString('en-IN')}</p></div>
        <StatusPill status={data.status} />
      </div>

      <article className="panel bento-navy" style={{ padding: 24 }}>
        {data.status === 'IN_PROGRESS' && <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 16 }}><RefreshCw className="spin" size={16} /> {data.message}</div>}
        {data.status !== 'IN_PROGRESS' && <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6 }}>{data.message}</p>}

        {data.offer && (
          <div style={{ display: 'flex', gap: 34, flexWrap: 'wrap', marginTop: 20, paddingTop: 18, borderTop: '1px solid #2a2a2c' }}>
            <div><div style={{ fontSize: 14, color: '#9a9a9c' }}>Loan amount</div><strong style={{ fontSize: 26 }}>{inr(data.offer.amount)}</strong></div>
            <div><div style={{ fontSize: 14, color: '#9a9a9c' }}>Interest rate</div><strong style={{ fontSize: 26 }}>{data.offer.interest_rate}% <span style={{ fontSize: 14, fontWeight: 400 }}>per year</span></strong></div>
            <div><div style={{ fontSize: 14, color: '#9a9a9c' }}>Repay over</div><strong style={{ fontSize: 26 }}>{data.offer.tenure_months} months</strong></div>
            <div><div style={{ fontSize: 14, color: '#9a9a9c' }}>Monthly EMI</div><strong style={{ fontSize: 26, color: '#2cc4e9' }}>{inr(data.offer.emi)}</strong></div>
          </div>
        )}
      </article>

      {data.status === 'APPROVED' && data.offer && <MarketCard applicationId={data.id} />}

      {data.concerns.length > 0 && (
        <>
          <h2 style={{ margin: '24px 0 12px', fontSize: 17 }}>What affected this decision</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>{data.concerns.map((f) => <FactorCard key={f.key} title={f.title} status={f.status} text={f.text} tip={f.tip} />)}</div>
        </>
      )}

      {data.next_steps.length > 0 && data.status !== 'APPROVED' && data.status !== 'IN_PROGRESS' && (
        <article className="panel bento-navy" style={{ padding: 20, marginTop: 14 }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 17 }}>What you can do</h2>
          <ol style={{ margin: 0, paddingLeft: 20, listStyle: 'decimal', fontSize: 16, lineHeight: 1.8, color: '#c8c8ca' }}>{data.next_steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </article>
      )}

      <div style={{ marginTop: 20 }}><Link href="/account" className="ghost-button" style={{ textDecoration: 'none', display: 'inline-flex' }}>Back to my dashboard</Link></div>
    </>
  )
}

export default function ApplicationPage() {
  return <CustomerShell><Body /></CustomerShell>
}
