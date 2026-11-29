'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { RefreshCw } from 'lucide-react'
import { Notice } from './kit'
import { Progress, inr } from './market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { getMyListings, listMyLoan, type Listing } from '@/lib/market-api'

/** on an approved application: offer the loan to funders on the marketplace, or show how funding is going */
export function MarketCard({ applicationId }: { applicationId: string }) {
  const [listing, setListing] = useState<Listing | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { getMyListings().then((r) => setListing(r.listings.find((x) => x.application_id === applicationId) ?? null)).catch(() => setListing(null)) }, [applicationId])
  if (listing === undefined) return null

  async function raise() {
    setBusy(true); setError(null)
    try { setListing(await listMyLoan(applicationId)) }
    catch (e) { setError(e instanceof CustomerApiError ? e.message : 'Could not list this loan.') }
    finally { setBusy(false) }
  }

  return (
    <article className="panel bento-navy" style={{ padding: 20, marginTop: 14 }}>
      <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>Raise this loan from funders</h2>
      {listing ? (
        <>
          <p style={{ margin: '0 0 10px', fontSize: 15, color: 'var(--ink-secondary)' }}>Your loan is on the marketplace. Funders see your risk grade and reasons, not your name.</p>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 6 }}><strong>{listing.funded_pct}% funded</strong><span style={{ color: 'var(--ink-secondary)' }}>{inr(listing.funded_amount)} of {inr(listing.amount)}</span></div>
          <Progress pct={listing.funded_pct} />
          <div style={{ marginTop: 12 }}><Link href="/market" className="ghost-button" style={{ textDecoration: 'none', display: 'inline-flex' }}>See lenders ready to lend</Link></div>
        </>
      ) : (
        <>
          <p style={{ margin: '0 0 12px', fontSize: 15, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>Instead of waiting for one lender, you can offer this approved loan to people on the marketplace. It is shown to lenders with your risk grade and the reasons behind it, without your name. You can also pick a lender directly on the Lenders page. Businesses first pass a circular-trading check. This is a demo, so no real money moves.</p>
          {error && <div style={{ marginBottom: 10 }}><Notice>{error}</Notice></div>}
          <button type="button" className="primary-button" onClick={raise} disabled={busy}>{busy && <RefreshCw className="spin" />} Raise from funders</button>
        </>
      )}
    </article>
  )
}
