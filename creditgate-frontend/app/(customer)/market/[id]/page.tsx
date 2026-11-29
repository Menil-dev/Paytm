'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { CustomerShell } from '@/components/customer/shell'
import { Notice, inputStyle } from '@/components/customer/kit'
import { DemoBanner, GRADE_COLOR, GradeBadge, Points, Progress, ScreenChip, inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { useCustomerAuth } from '@/lib/customer-auth'
import { getListing, pledge, type Listing } from '@/lib/market-api'

function Body() {
  const { id } = useParams<{ id: string }>()
  const { customer } = useCustomerAuth()
  const [l, setL] = useState<Listing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const load = () => getListing(id).then(setL).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load this loan.'))
  useEffect(() => { load() }, [id])  // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !l) return <Notice>{error}</Notice>
  if (!l) return <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>

  const isFunder = customer?.applicant_type === 'INVESTOR'
  const amt = Number(amount) || 0
  const estInterest = l.amount ? (amt / l.amount) * l.total_interest_if_repaid : 0
  const minPledge = Math.min(5000, l.remaining)
  const presets = Array.from(new Set([25000, 50000, 100000, l.remaining].filter((p) => p >= minPledge && p <= l.remaining)))

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setDone(null)
    try {
      const r = await pledge(id, amt)
      setL({ ...l!, ...r.listing, wallet: r.wallet, my_pledged: (l!.my_pledged ?? 0) + amt })
      setDone(`You pledged ${inr(amt)}. This is a demo, so no money moved.`); setAmount('')
      load()
    } catch (err) { setError(err instanceof CustomerApiError ? err.message : 'Could not place the pledge.') }
    finally { setBusy(false) }
  }

  return (
    <>
      <Link href="/market" style={{ color: '#2cc4e9', fontSize: 15, textDecoration: 'none' }}>← All loans</Link>
      <div className="page-heading" style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <GradeBadge grade={l.risk_grade} size={56} />
          <div><h1 style={{ margin: 0 }}>{l.alias}</h1><p style={{ margin: '4px 0 0' }}>{l.kind === 'MSME' ? 'Business loan' : 'Personal loan'}{l.purpose ? ` · ${l.purpose.toLowerCase().replace(/_/g, ' ')}` : ''} · <span style={{ color: GRADE_COLOR[l.risk_grade] }}>{l.grade_blurb}</span></p></div>
        </div>
      </div>
      <DemoBanner />

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(300px, 1fr)', gap: 20, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 14 }}>
          <section className="panel bento-navy" style={{ padding: 20 }}>
            <div style={{ display: 'flex', gap: 30, flexWrap: 'wrap' }}>
              {[['Amount', inr(l.amount)], ['Interest', `${l.interest_rate}% a year`], ['Term', `${l.tenure_months} months`], ['Credit score', l.score ? String(l.score) : '—']].map(([k, v]) => (
                <div key={k}><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{k}</div><strong style={{ fontSize: 22 }}>{v}</strong></div>
              ))}
            </div>
          </section>

          <section className="panel bento-navy" style={{ padding: 20 }}>
            <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>Why this grade</h2>
            <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--ink-secondary)' }}>Plain-language reasons from the same decision our lender reviewers saw. The borrower&apos;s identity is not shown.</p>
            <Points points={l.points} />
          </section>

          {l.kind === 'MSME' && (
            <section className="panel bento-navy" style={{ padding: 20 }}>
              <h2 style={{ margin: '0 0 8px', fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}><ShieldCheck size={20} /> Circular-trading check</h2>
              <div style={{ marginBottom: 6 }}><ScreenChip listing={l} /></div>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>{l.fraud_screen.message}</p>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>Businesses in a detected circular-trading ring, or acting as a shell hub, are refused a listing.</p>
            </section>
          )}
        </div>

        <aside className="panel bento-navy" style={{ padding: 20, position: 'sticky', top: 84 }} aria-live="polite">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 6 }}><strong>{l.funded_pct}% funded</strong><span style={{ color: 'var(--ink-secondary)' }}>{inr(l.funded_amount)} of {inr(l.amount)}</span></div>
          <Progress pct={l.funded_pct} />
          <div style={{ fontSize: 13, color: 'var(--ink-secondary)', margin: '8px 0 14px' }}>{l.funders ?? 0} funder{l.funders === 1 ? '' : 's'} so far{l.my_pledged ? ` · you have pledged ${inr(l.my_pledged)}` : ''}</div>

          {l.status === 'FUNDED' ? <Notice tone="info">This loan is fully funded.</Notice>
            : l.is_owner ? <Notice tone="info">This is your own loan listing.</Notice>
            : !isFunder ? <Notice tone="info">Only funder accounts can fund loans. <Link href="/invest" style={{ color: '#2cc4e9' }}>Create one</Link>.</Notice>
            : (
              <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
                {l.wallet && <div style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>Demo wallet: <strong style={{ color: 'var(--ink-primary)' }}>{inr(l.wallet.available)}</strong> available</div>}
                <label style={{ fontSize: 14 }}>Amount to fund (₹)
                  <input type="number" min={minPledge} max={l.remaining} step={500} value={amount} onChange={(e) => setAmount(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
                </label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {presets.map((p) => <button key={p} type="button" className="ghost-button" onClick={() => setAmount(String(Math.round(p)))}>{p === l.remaining ? 'Fund the rest' : inr(p)}</button>)}
                </div>
                {amt > 0 && <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>If repaid in full, your share earns about <strong style={{ color: 'var(--ink-primary)' }}>{inr(estInterest)}</strong> in interest over {l.tenure_months} months.</div>}
                {error && <Notice>{error}</Notice>}
                {done && <Notice tone="info">{done}</Notice>}
                <button className="primary-button" type="submit" disabled={busy || amt < minPledge} style={{ justifyContent: 'center' }}>{busy && <RefreshCw className="spin" />} Fund this loan</button>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>Lending carries risk. The borrower can miss payments and you can lose money. A grade is an estimate, not a guarantee.</p>
              </form>
            )}
        </aside>
      </div>
    </>
  )
}

export default function ListingPage() { return <CustomerShell width={1100}><Body /></CustomerShell> }
