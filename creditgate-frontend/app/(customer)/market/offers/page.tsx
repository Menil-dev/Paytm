'use client'

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { CustomerShell } from '@/components/customer/shell'
import { Field, Grid2, Notice, inputStyle } from '@/components/customer/kit'
import { DemoBanner, Empty, GRADE_COLOR, KIND_LABEL, Progress, Seg, inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { createOffer, getMyOffers, withdrawOffer, type Offer, type Wallet } from '@/lib/market-api'

function Body() {
  const [data, setData] = useState<{ offers: Offer[]; wallet: Wallet } | null>(null)
  const [f, setF] = useState({ amount: '200000', rate: '11', minT: '12', maxT: '36', kind: 'ANY', grade: 'C' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const load = useCallback(() => getMyOffers().then(setData).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load your offers.')), [])
  useEffect(() => { load() }, [load])
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setDone(null)
    try {
      await createOffer({ amount: Number(f.amount), interest_rate: Number(f.rate), min_tenure_months: Number(f.minT), max_tenure_months: Number(f.maxT), borrower_kind: f.kind, min_grade: f.grade })
      setDone('Your offer is live. Borrowers who fit it can now see it and take it.'); await load()
    } catch (err) { setError(err instanceof CustomerApiError ? err.message : 'Could not create the offer.') }
    finally { setBusy(false) }
  }
  async function withdraw(id: string) { try { await withdrawOffer(id); await load() } catch (e) { setError(e instanceof CustomerApiError ? e.message : 'Could not withdraw.') } }

  const grades = 'ABCDE'.slice(0, 'ABCDE'.indexOf(f.grade) + 1).split('')

  return (
    <>
      <div className="page-heading"><div><h1>My offers</h1><p>Say how much you are ready to lend, at what rate and to whom. Borrowers whose approved loan fits will see your offer, without your name.</p></div>
        {data && <div style={{ textAlign: 'right' }}><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Demo wallet available</div><strong style={{ fontSize: 24 }}>{inr(data.wallet.available)}</strong></div>}</div>
      <DemoBanner />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(0, 1.2fr)', gap: 20, alignItems: 'start' }}>
        <form onSubmit={submit} className="panel bento-navy" style={{ padding: 20, display: 'grid', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>New offer</h2>
          {error && <Notice>{error}</Notice>}
          {done && <Notice tone="info">{done}</Notice>}
          <Grid2>
            <Field label="Amount to lend (₹)"><input type="number" min={10000} step={5000} value={f.amount} onChange={(e) => set('amount', e.target.value)} style={inputStyle} /></Field>
            <Field label="Interest rate (% a year)"><input type="number" min={6} max={30} step={0.05} value={f.rate} onChange={(e) => set('rate', e.target.value)} style={inputStyle} /></Field>
            <Field label="Shortest term (months)"><input type="number" min={3} max={84} value={f.minT} onChange={(e) => set('minT', e.target.value)} style={inputStyle} /></Field>
            <Field label="Longest term (months)"><input type="number" min={3} max={84} value={f.maxT} onChange={(e) => set('maxT', e.target.value)} style={inputStyle} /></Field>
          </Grid2>
          <div><div style={{ fontSize: 13, color: '#9a9a9c', marginBottom: 6 }}>Lend to</div><Seg label="Borrower type" value={f.kind} onChange={(v) => set('kind', v)} options={[['ANY', 'Both'], ['MSME', 'Businesses'], ['INDIVIDUAL', 'Individuals']]} /></div>
          <Field label="Lowest risk grade I accept" hint="Grade A is the lowest risk. Accepting a lower grade means more borrowers can take your offer, with more risk to you.">
            <select value={f.grade} onChange={(e) => set('grade', e.target.value)} style={inputStyle}>{['A', 'B', 'C', 'D', 'E'].map((g) => <option key={g} value={g}>Grade {g} or better</option>)}</select>
          </Field>
          <div style={{ padding: 12, borderRadius: 10, background: 'var(--surface-2)', fontSize: 14, lineHeight: 1.6 }}>
            <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginBottom: 4 }}>Borrowers will see</div>
            <strong style={{ fontSize: 18, color: '#2cc4e9' }}>{f.rate || '—'}%</strong> for {f.minT} to {f.maxT} months · up to {inr(Number(f.amount) || 0)} · {KIND_LABEL[f.kind].toLowerCase()} · grades {grades.map((g) => <span key={g} style={{ color: GRADE_COLOR[g], fontWeight: 700 }}>{g} </span>)}
          </div>
          <button className="primary-button" type="submit" disabled={busy} style={{ justifyContent: 'center' }}>{busy && <RefreshCw className="spin" />} Publish offer</button>
        </form>

        <section style={{ display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Your offers</h2>
          {!data ? <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>
            : data.offers.length === 0 ? <Empty title="No offers yet">Publish one on the left. Your demo wallet stays set aside for it until a borrower takes it or you withdraw it.</Empty>
            : data.offers.map((o) => (
              <div key={o.id} className="panel bento-navy" style={{ padding: 16, opacity: o.status === 'WITHDRAWN' ? 0.6 : 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
                  <strong style={{ fontSize: 20, color: '#2cc4e9' }}>{o.interest_rate}%</strong>
                  <span style={{ fontSize: 13, fontWeight: 700, color: o.status === 'OPEN' ? '#2f9e6f' : 'var(--ink-secondary)' }}>{o.status === 'OPEN' ? 'Live' : o.status === 'FILLED' ? 'Fully lent' : 'Withdrawn'}</span>
                </div>
                <div style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '4px 0 10px' }}>{o.min_tenure_months} to {o.max_tenure_months} months · {KIND_LABEL[o.borrower_kind].toLowerCase()} · grade {o.min_grade} or better</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 4 }}><span>{inr(o.lent ?? 0)} lent of {inr(o.amount)}</span><span style={{ color: 'var(--ink-secondary)' }}>{o.borrowers_matched ?? 0} borrower{o.borrowers_matched === 1 ? '' : 's'}</span></div>
                <Progress pct={Math.round(((o.lent ?? 0) / o.amount) * 100)} label="Lent" />
                {o.status === 'OPEN' && <div style={{ marginTop: 10 }}><button type="button" className="ghost-button" onClick={() => withdraw(o.id)}>Withdraw the {inr(o.remaining)} left</button></div>}
              </div>
            ))}
        </section>
      </div>
    </>
  )
}

export default function OffersPage() { return <CustomerShell width={1100}><Body /></CustomerShell> }
