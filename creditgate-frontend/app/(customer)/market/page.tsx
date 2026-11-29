'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CustomerShell } from '@/components/customer/shell'
import { Notice } from '@/components/customer/kit'
import { DemoBanner, GradeBadge, Points, Progress, ScreenChip, inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { useCustomerAuth } from '@/lib/customer-auth'
import { getListings, type Listing, type Wallet } from '@/lib/market-api'

function Body() {
  const { customer } = useCustomerAuth()
  const [kind, setKind] = useState<'' | 'MSME' | 'INDIVIDUAL'>('')
  const [grade, setGrade] = useState('')
  const [data, setData] = useState<{ listings: Listing[]; wallet: Wallet | null } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setData(null)
    getListings({ kind: kind || undefined, grade: grade || undefined, include_funded: true })
      .then(setData).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load the marketplace.'))
  }, [kind, grade])

  const seg = (v: typeof kind, l: string) => (
    <button key={l} role="tab" aria-selected={kind === v} type="button" onClick={() => setKind(v)}
      style={{ border: 0, cursor: 'pointer', padding: '8px 16px', borderRadius: 8, fontSize: 15, fontWeight: 600, background: kind === v ? 'var(--accent-blue)' : 'transparent', color: kind === v ? '#0a0a0b' : 'var(--ink-secondary)' }}>{l}</button>
  )
  const isFunder = customer?.applicant_type === 'INVESTOR'

  return (
    <>
      <div className="page-heading">
        <div><h1>Credit marketplace</h1><p>Vetted loans from MSMEs and individuals. Each has a risk grade, the reasons behind it, and a circular-trading check for businesses.</p></div>
        {isFunder && data?.wallet && (
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Demo wallet available</div>
            <strong style={{ fontSize: 24 }}>{inr(data.wallet.available)}</strong>
          </div>
        )}
      </div>
      <DemoBanner />
      {!isFunder && <Notice tone="info">You are signed in as a borrower, so you can browse but not fund. <Link href="/invest" style={{ color: '#2cc4e9' }}>Create a funder account</Link> to take part.</Notice>}

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '18px 0', alignItems: 'center' }}>
        <div role="tablist" style={{ display: 'inline-flex', background: 'var(--surface-2)', borderRadius: 10, padding: 3, gap: 2 }}>
          {seg('', 'All loans')}{seg('MSME', 'Businesses')}{seg('INDIVIDUAL', 'Individuals')}
        </div>
        <label style={{ fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ink-secondary)' }}>Risk grade
          <select value={grade} onChange={(e) => setGrade(e.target.value)} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #2a3947', background: '#0d151d', color: '#e8eef4', fontSize: 15 }}>
            <option value="">Any</option>{['A', 'B', 'C', 'D', 'E'].map((g) => <option key={g}>{g}</option>)}
          </select>
        </label>
      </div>

      {error && <Notice>{error}</Notice>}
      {!data && !error && <div className="footer-note"><span><span className="live-dot" /> Loading loans…</span></div>}
      {data && data.listings.length === 0 && <div className="panel bento-navy" style={{ padding: 22, fontSize: 15, color: 'var(--ink-secondary)' }}>No loans match this filter yet.</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: 14 }}>
        {data?.listings.map((l) => (
          <Link key={l.id} href={`/market/${l.id}`} className="panel bento-navy" style={{ padding: 18, color: 'inherit', textDecoration: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <GradeBadge grade={l.risk_grade} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ fontSize: 16, lineHeight: 1.3, display: 'block' }}>{l.alias}</strong>
                <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{l.kind === 'MSME' ? 'Business loan' : 'Personal loan'} · {l.grade_blurb}</span>
              </div>
              {l.status === 'FUNDED' && <span style={{ fontSize: 12, fontWeight: 700, color: '#2f9e6f', border: '1px solid #2f9e6f', borderRadius: 20, padding: '2px 10px' }}>Funded</span>}
            </div>
            <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap' }}>
              <div><div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Amount</div><strong style={{ fontSize: 18 }}>{inr(l.amount)}</strong></div>
              <div><div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Interest</div><strong style={{ fontSize: 18 }}>{l.interest_rate}%</strong></div>
              <div><div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Term</div><strong style={{ fontSize: 18 }}>{l.tenure_months} mo</strong></div>
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--ink-secondary)', marginBottom: 4 }}><span>{l.funded_pct}% funded</span><span>{inr(l.remaining)} to go</span></div>
              <Progress pct={l.funded_pct} />
            </div>
            <Points points={l.points} limit={3} />
            <div style={{ marginTop: 'auto' }}><ScreenChip listing={l} /></div>
          </Link>
        ))}
      </div>
    </>
  )
}

export default function MarketPage() { return <CustomerShell width={1180}><Body /></CustomerShell> }
