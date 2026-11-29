'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { InsurerShell, StateChip } from '@/components/insurer/shell'
import { Notice } from '@/components/customer/kit'
import { Empty, StatTile, inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { insurerOverview, insurerRequests, type InsurerRequest, type Tiles } from '@/lib/insurance-api'

function Body() {
  const [data, setData] = useState<{ company: string; tiles: Tiles } | null>(null)
  const [reqs, setReqs] = useState<InsurerRequest[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    insurerOverview().then(setData).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load your dashboard.'))
    insurerRequests('REQUESTED').then((r) => setReqs(r.requests)).catch(() => setReqs([]))
  }, [])
  if (error) return <Notice>{error}</Notice>
  const t = data?.tiles

  return (
    <>
      <div className="page-heading"><div><h1>{data?.company ?? 'Your dashboard'}</h1><p>Requests from customers, your plans, premium payments, and reports to CreditGate.</p></div></div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
        <StatTile label="Awaiting your decision" value={t ? t.pending_requests : '…'} sub="new customer requests" accent={t && t.pending_requests ? '#d4a22c' : undefined} />
        <StatTile label="Active policies" value={t ? t.active_policies : '…'} sub={t ? `${t.plans} plans on offer` : undefined} />
        <StatTile label="Premiums collected" value={t ? inr(t.premiums_collected) : '…'} accent="#2f9e6f" />
        <StatTile label="Overdue premiums" value={t ? t.overdue_count : '…'} sub={t ? inr(t.overdue_amount) : undefined} accent={t && t.overdue_count ? '#ee7468' : undefined} />
        <StatTile label="Disputes to resolve" value={t ? t.open_disputes : '…'} sub="from customers" accent={t && t.open_disputes ? '#d4a22c' : undefined} />
      </div>

      <section className="panel bento-navy" style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Incoming requests</h2><Link href="/insurer/requests" style={{ color: '#2cc4e9', fontSize: 15 }}>See all →</Link>
        </div>
        {reqs === null ? <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div> : reqs.length === 0
          ? <Empty title="No requests waiting">When a customer reaches out about one of your plans, with their consent, it appears here.</Empty>
          : reqs.slice(0, 5).map((r) => (
            <Link key={r.id} href="/insurer/requests" style={{ display: 'flex', justifyContent: 'space-between', gap: 14, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--border-soft)', color: 'inherit', textDecoration: 'none', flexWrap: 'wrap' }}>
              <div><strong style={{ fontSize: 16 }}>{String(r.customer.full_name ?? 'Customer')}</strong><div style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>{r.plan} · {inr(r.premium)} a month · received {new Date(r.received_at).toLocaleDateString('en-IN')}</div></div>
              <StateChip state={r.status} />
            </Link>
          ))}
      </section>
    </>
  )
}

export default function InsurerHome() { return <InsurerShell><Body /></InsurerShell> }
