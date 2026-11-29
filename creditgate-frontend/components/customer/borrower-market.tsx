'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, RefreshCw, X } from 'lucide-react'
import { Notice } from './kit'
import { CardSkeletons, DemoBanner, Empty, GRADE_COLOR, GradeBadge, KIND_LABEL, Progress, Seg, StatTile, emi, inr } from './market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { acceptOffer, getOffers, type Offer, type OffersForBorrower } from '@/lib/market-api'

/** what a BORROWER sees: lenders who are ready to lend, their rate and terms, and which ones fit their own loan */
export function BorrowerMarket() {
  const [data, setData] = useState<OffersForBorrower | null>(null)
  const [sort, setSort] = useState<'rate' | 'amount' | 'newest'>('rate')
  const [onlyFit, setOnlyFit] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const load = useCallback(() => getOffers(sort).then(setData).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load lenders.')), [sort])
  useEffect(() => { load() }, [load])

  async function take(o: Offer) {
    if (!data?.my_loan) return
    setBusy(true); setError(null); setDone(null)
    try {
      const r = await acceptOffer(o.id, data.my_loan.application_id)
      setDone(`You took ${o.alias}'s offer: ${inr(r.funded)} at ${r.interest_rate}%.${r.listing.status === 'FUNDED' ? ' Your loan is now fully funded.' : ` ${r.listing.funded_pct}% of your loan is funded.`}`)
      setConfirming(null); await load()
    } catch (e) { setError(e instanceof CustomerApiError ? e.message : 'Could not take this offer.') }
    finally { setBusy(false) }
  }

  const loan = data?.my_loan ?? null
  const shown = data?.offers.filter((o) => !onlyFit || o.match?.ok) ?? []
  const fitCount = data?.offers.filter((o) => o.match?.ok).length ?? 0

  return (
    <>
      <div className="page-heading"><div><h1>Lenders ready to lend</h1><p>People and firms with money to lend, and the interest rate each one asks. Lenders never see your name, and you never see theirs.</p></div></div>
      <DemoBanner />

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
        <StatTile label="Lenders ready" value={data ? data.offers.length : '…'} sub="with money available now" />
        <StatTile label="Lowest rate" value={data?.lowest_rate != null ? `${data.lowest_rate}%` : '—'} sub="per year" accent="#2f9e6f" />
        <StatTile label="Ready to lend" value={data ? inr(data.total_available) : '…'} sub="across all offers" />
        <StatTile label="Fit your loan" value={loan ? fitCount : '—'} sub={loan ? 'offers you can take now' : 'needs an approved loan'} accent="#2cc4e9" />
      </div>

      {loan ? (
        <section className="panel bento-navy" style={{ padding: 18, marginBottom: 18, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <GradeBadge grade={loan.risk_grade} size={52} />
          <div style={{ flex: 1, minWidth: 240 }}>
            <strong style={{ fontSize: 17 }}>Your approved loan: {inr(loan.amount)} over {loan.tenure_months} months</strong>
            <div style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 2 }}>{loan.kind === 'MSME' ? 'Business loan' : 'Personal loan'} · risk grade {loan.risk_grade} · a lender that fits this is marked below</div>
            {loan.listed && <div style={{ marginTop: 8, maxWidth: 420 }}><div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginBottom: 4 }}>{inr(loan.amount - loan.remaining)} of {inr(loan.amount)} funded</div><Progress pct={Math.round(((loan.amount - loan.remaining) / loan.amount) * 100)} /></div>}
          </div>
        </section>
      ) : (
        <div style={{ marginBottom: 18 }}><Notice tone="info">You don&apos;t have an approved loan yet, so you can look at lenders but not take an offer. <Link href="/account/apply" style={{ color: '#2cc4e9' }}>Apply for a loan</Link>, and once it&apos;s approved the lenders that fit it are marked here.</Notice></div>
      )}

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <Seg label="Sort offers" value={sort} onChange={setSort} options={[['rate', 'Lowest rate'], ['amount', 'Most to lend'], ['newest', 'Newest']]} />
        {loan && <label style={{ fontSize: 15, display: 'inline-flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={onlyFit} onChange={(e) => setOnlyFit(e.target.checked)} /> Only lenders that fit my loan</label>}
      </div>

      {error && <div style={{ marginBottom: 14 }}><Notice>{error}</Notice></div>}
      {done && <div style={{ marginBottom: 14 }}><Notice tone="info">{done}</Notice></div>}
      {!data && !error && <CardSkeletons />}
      {data && shown.length === 0 && <Empty title="No lenders match yet">{onlyFit ? 'None of the current offers fit your loan. Turn off the filter to see them all.' : 'No lender has an open offer right now. Check back soon.'}</Empty>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 14 }}>
        {shown.map((o) => {
          const fits = o.match?.ok === true
          const monthly = fits && loan && o.match?.would_fund ? emi(o.match.would_fund, o.interest_rate, loan.tenure_months) : 0
          return (
            <article key={o.id} className="panel bento-navy" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12, borderColor: fits ? '#2f9e6f' : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div><strong style={{ fontSize: 16 }}>{o.alias}</strong><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{KIND_LABEL[o.borrower_kind]}</div></div>
                <div style={{ textAlign: 'right' }}><div style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-.03em', lineHeight: 1, color: '#2cc4e9' }}>{o.interest_rate}%</div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>per year</div></div>
              </div>
              <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap' }}>
                <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Ready to lend</div><strong style={{ fontSize: 18 }}>{inr(o.remaining)}</strong></div>
                <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Terms</div><strong style={{ fontSize: 18 }}>{o.min_tenure_months} to {o.max_tenure_months} mo</strong></div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: 'var(--ink-secondary)' }}>Lends to grades
                {['A', 'B', 'C', 'D', 'E'].map((g) => <span key={g} style={{ width: 24, height: 24, borderRadius: 6, display: 'inline-grid', placeItems: 'center', fontWeight: 700, color: o.accepts.includes(g) ? GRADE_COLOR[g] : 'var(--ink-secondary)', border: `1px solid ${o.accepts.includes(g) ? GRADE_COLOR[g] : 'var(--border-soft)'}`, opacity: o.accepts.includes(g) ? 1 : 0.8 }}>{g}</span>)}
              </div>
              <div style={{ marginTop: 'auto' }}>
                {loan && fits && confirming !== o.id && (
                  <>
                    <div style={{ fontSize: 14, color: '#2f9e6f', display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}><Check size={16} /> Fits your loan: would fund {inr(o.match!.would_fund!)}</div>
                    <button type="button" className="primary-button" onClick={() => { setConfirming(o.id); setError(null) }} style={{ width: '100%', justifyContent: 'center' }}>Take this offer</button>
                  </>
                )}
                {loan && fits && confirming === o.id && (
                  <div style={{ border: '1px solid var(--accent-blue)', borderRadius: 12, padding: 12, background: 'rgba(44,196,233,.06)' }}>
                    <div style={{ fontSize: 14, lineHeight: 1.5, marginBottom: 10 }}>Confirm: borrow <strong>{inr(o.match!.would_fund!)}</strong> at <strong>{o.interest_rate}%</strong> for {loan.tenure_months} months. That is about <strong>{inr(monthly)}</strong> a month for this part of your loan.</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="primary-button" onClick={() => take(o)} disabled={busy} style={{ flex: 1, justifyContent: 'center' }}>{busy && <RefreshCw className="spin" />} Confirm</button>
                      <button type="button" className="ghost-button" onClick={() => setConfirming(null)} disabled={busy}>Cancel</button>
                    </div>
                  </div>
                )}
                {loan && !fits && <div style={{ fontSize: 14, color: 'var(--ink-secondary)', display: 'flex', gap: 6, alignItems: 'flex-start', lineHeight: 1.45 }}><X size={16} style={{ flex: 'none', marginTop: 2 }} /> {o.match?.reason}</div>}
                {!loan && <div style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>Get an approved loan to take this offer.</div>}
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}
