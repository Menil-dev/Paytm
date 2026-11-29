'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CustomerShell } from '@/components/customer/shell'
import { Notice } from '@/components/customer/kit'
import { DemoBanner, GRADE_COLOR, GradeBadge, inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { getPortfolio, type Portfolio } from '@/lib/market-api'

function Body() {
  const [p, setP] = useState<Portfolio | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { getPortfolio().then(setP).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load your portfolio.')) }, [])
  if (error) return <Notice>{error}</Notice>
  if (!p) return <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>
  const total = Object.values(p.by_grade).reduce((a, b) => a + b, 0)

  return (
    <>
      <div className="page-heading"><div><h1>My portfolio</h1><p>What you have pledged, where it is spread, and what it could earn if every loan is repaid.</p></div></div>
      <DemoBanner />
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
        {[['Demo wallet available', inr(p.wallet.available)], ['Pledged', inr(p.wallet.pledged)], ['Interest if all repaid', inr(p.interest_if_all_repaid)]].map(([k, v]) => (
          <div key={k} className="panel bento-navy" style={{ padding: 18, minWidth: 220 }}><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{k}</div><strong style={{ fontSize: 26 }}>{v}</strong></div>
        ))}
      </div>

      {total > 0 && (
        <section className="panel bento-navy" style={{ padding: 20, marginBottom: 18 }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 18 }}>Spread by risk grade</h2>
          <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', background: 'var(--surface-2)' }} role="img" aria-label={Object.entries(p.by_grade).map(([g, a]) => `Grade ${g}: ${Math.round((a / total) * 100)}%`).join(', ')}>
            {Object.entries(p.by_grade).sort().map(([g, a]) => <div key={g} style={{ width: `${(a / total) * 100}%`, background: GRADE_COLOR[g] ?? '#8b8b8d' }} />)}
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 10, fontSize: 14 }}>
            {Object.entries(p.by_grade).sort().map(([g, a]) => <span key={g}><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: GRADE_COLOR[g], marginRight: 6 }} />Grade {g}: {inr(a)} ({Math.round((a / total) * 100)}%)</span>)}
          </div>
        </section>
      )}

      {p.pledges.length === 0 ? (
        <div className="panel bento-navy" style={{ padding: 22, fontSize: 15, color: 'var(--ink-secondary)' }}>You have not funded any loans yet. <Link href="/market" style={{ color: '#2cc4e9' }}>Browse the marketplace</Link></div>
      ) : (
        <div className="panel bento-navy" style={{ overflow: 'hidden' }}>
          {p.pledges.map((x) => (
            <Link key={x.pledge_id} href={`/market/${x.listing_id}`} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px', borderTop: '1px solid var(--border-soft)', color: 'inherit', textDecoration: 'none', flexWrap: 'wrap' }}>
              <GradeBadge grade={x.risk_grade} size={38} />
              <div style={{ flex: 1, minWidth: 200 }}><strong style={{ fontSize: 15 }}>{x.alias}</strong><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{x.interest_rate}% · {x.tenure_months} months · {x.funded_pct}% funded{x.listing_status === 'FUNDED' ? ' · fully funded' : ''}{x.via_offer ? ' · lent through your offer' : ''}</div></div>
              <div style={{ textAlign: 'right' }}><strong style={{ fontSize: 17 }}>{inr(x.amount)}</strong><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>earns about {inr(x.interest_if_repaid)}</div></div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

export default function PortfolioPage() { return <CustomerShell width={1000}><Body /></CustomerShell> }
