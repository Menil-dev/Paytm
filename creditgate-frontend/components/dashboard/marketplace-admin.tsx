'use client'

import { useEffect, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { ApiError, getMarketOverview } from '@/lib/api'
import type { MarketOverview } from '@/lib/market-api'
import { ErrorNotice } from './primitives'

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

export function MarketplaceAdmin() {
  const [d, setD] = useState<MarketOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const load = () => getMarketOverview().then(setD).catch((e) => setError(e instanceof ApiError ? e.detail : 'Could not load the marketplace.'))
    load(); const t = setInterval(load, 10000); return () => clearInterval(t)
  }, [])
  if (error) return <ErrorNotice message={error} />
  if (!d) return <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>
  const t = d.totals

  return (
    <>
      <div className="page-heading"><div><h1>Credit marketplace</h1><p>Approved loans offered to funders, and the loans the circular-trading screen kept off. {d.note}</p></div></div>

      <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 14 }}>
        {[['Borrower requests', `${t.listings}`, `${t.open} open · ${t.funded} funded`], ['Lender offers', `${d.offers.open}`, d.offers.lowest_rate != null ? `${inr(d.offers.available)} ready · from ${d.offers.lowest_rate}%` : 'none open'], ['Pledged by funders', inr(t.amount_pledged), t.amount_listed ? `${Math.round((t.amount_pledged / t.amount_listed) * 100)}% of ${inr(t.amount_listed)} listed` : ''], ['Kept off by the fraud screen', `${t.screened_out}`, 'approved but refused']].map(([k, v, sub]) => (
          <div className="metric-card" key={k} style={{ minHeight: 0 }}><div className="metric-head"><span>{k}</span></div><strong style={{ fontSize: 26 }}>{v}</strong>{sub && <div style={{ fontSize: 13, marginTop: 4 }}>{sub}</div>}</div>
        ))}
      </div>

      {d.screened_out.length > 0 && (
        <section className="panel bento-cream" style={{ padding: 20, marginBottom: 14 }}>
          <h2 style={{ margin: '0 0 4px', fontSize: 20, display: 'flex', alignItems: 'center', gap: 8 }}><ShieldAlert size={20} /> Approved, but kept off the marketplace</h2>
          <p style={{ margin: '0 0 12px', fontSize: 15, color: 'var(--ink-secondary)' }}>These borrowers passed the rules and the risk model, then failed the circular-trading screen. A good score on paper is not enough to ask funders for money.</p>
          <div className="table-wrap"><table>
            <thead><tr><th>Borrower</th><th>Grade</th><th>Approved amount</th><th>Why it was refused</th></tr></thead>
            <tbody>{d.screened_out.map((s) => (
              <tr key={s.application_id} style={{ cursor: 'default' }}>
                <td><strong>{s.borrower_name}</strong></td><td>{s.risk_grade ?? '—'}</td><td>{s.amount ? inr(s.amount) : '—'}</td>
                <td style={{ whiteSpace: 'normal', maxWidth: 520 }}>{s.reason}</td>
              </tr>))}</tbody>
          </table></div>
        </section>
      )}

      <section className="panel bento-cream" style={{ padding: 20 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 20 }}>Listings</h2>
        {d.listings.length === 0 ? <p style={{ margin: 0, fontSize: 15, color: 'var(--ink-secondary)' }}>No loans are listed yet.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Borrower</th><th>Type</th><th>Grade</th><th>Amount</th><th>Rate</th><th>Term</th><th>Funded</th><th>Screen</th><th>Status</th></tr></thead>
            <tbody>{d.listings.map((l) => (
              <tr key={l.id} style={{ cursor: 'default' }}>
                <td><strong>{l.borrower_name ?? '—'}</strong><span style={{ display: 'block', fontSize: 12, color: 'var(--ink-secondary)' }}>shown to funders as {l.alias}</span></td>
                <td>{l.kind === 'MSME' ? 'Business' : 'Individual'}</td><td>{l.risk_grade}</td><td className="amount">{inr(l.amount)}</td>
                <td>{l.interest_rate}%</td><td>{l.tenure_months} mo</td>
                <td>{l.funded_pct}% <span style={{ color: 'var(--ink-secondary)', fontSize: 13 }}>({inr(l.funded_amount)})</span></td>
                <td>{l.kind === 'MSME' ? ({ CLEAR: 'Clear', NOT_SCREENED: 'Not run', FLAGGED: 'Flagged', NOT_APPLICABLE: '—' } as const)[l.fraud_screen.status] : '—'}</td>
                <td>{l.status === 'FUNDED' ? 'Funded' : 'Open'}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </section>
    </>
  )
}
