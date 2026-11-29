'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Search } from 'lucide-react'
import { Notice } from './kit'
import { CardSkeletons, DemoBanner, Empty, GRADE_COLOR, GradeBadge, Points, Progress, ScreenChip, Seg, StatTile, inr } from './market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { getListings, type Listing, type Wallet } from '@/lib/market-api'

type Sort = 'newest' | 'rate' | 'closest' | 'largest'

/** what a LENDER sees: borrower requests (under an alias), each with a grade, reasons and a rate */
export function FunderMarket() {
  const [data, setData] = useState<{ listings: Listing[]; wallet: Wallet | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<'' | 'MSME' | 'INDIVIDUAL'>('')
  const [grades, setGrades] = useState<string[]>([])
  const [sort, setSort] = useState<Sort>('newest')
  const [q, setQ] = useState('')

  useEffect(() => { getListings({ include_funded: true }).then(setData).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load loan requests.')) }, [])

  const open = useMemo(() => (data?.listings ?? []).filter((l) => l.status === 'OPEN'), [data])
  const shown = useMemo(() => {
    let rows = (data?.listings ?? []).filter((l) => (!kind || l.kind === kind) && (grades.length === 0 || grades.includes(l.risk_grade)) && (!q || `${l.alias} ${l.purpose ?? ''}`.toLowerCase().includes(q.toLowerCase())))
    const by: Record<Sort, (a: Listing, b: Listing) => number> = {
      newest: (a, b) => +new Date(b.created_at) - +new Date(a.created_at), rate: (a, b) => b.interest_rate - a.interest_rate,
      closest: (a, b) => b.funded_pct - a.funded_pct, largest: (a, b) => b.amount - a.amount,
    }
    rows = [...rows].sort(by[sort])
    return [...rows.filter((l) => l.status === 'OPEN'), ...rows.filter((l) => l.status !== 'OPEN')]  // funded ones sink to the end
  }, [data, kind, grades, sort, q])

  const toFund = open.reduce((a, l) => a + l.remaining, 0)
  const avgRate = open.length ? open.reduce((a, l) => a + l.interest_rate * l.remaining, 0) / Math.max(toFund, 1) : null
  const toggle = (g: string) => setGrades((p) => (p.includes(g) ? p.filter((x) => x !== g) : [...p, g]))

  return (
    <>
      <div className="page-heading"><div><h1>Borrower requests</h1><p>Vetted loans waiting for funding. Each shows a risk grade, the reasons behind it and a circular-trading check for businesses. Borrowers appear under an alias, never by name.</p></div></div>
      <DemoBanner />

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
        <StatTile label="Open requests" value={data ? open.length : '…'} sub={data ? `${open.filter((l) => l.kind === 'MSME').length} businesses · ${open.filter((l) => l.kind === 'INDIVIDUAL').length} individuals` : undefined} />
        <StatTile label="Waiting to be funded" value={data ? inr(toFund) : '…'} />
        <StatTile label="Average rate" value={avgRate != null ? `${avgRate.toFixed(1)}%` : '—'} sub="weighted by amount" accent="#2cc4e9" />
        <StatTile label="Your demo wallet" value={data?.wallet ? inr(data.wallet.available) : '—'} sub={data?.wallet ? `${inr(data.wallet.pledged)} pledged · ${inr(data.wallet.offered)} offered` : undefined} accent="#2f9e6f" />
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 340 }}>
          <Search size={16} aria-hidden="true" style={{ position: 'absolute', left: 12, top: 12, opacity: 0.7 }} />
          <input aria-label="Search loan requests" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by sector or state…" style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: 10, border: '1px solid #2a3947', background: '#0d151d', color: '#e8eef4', fontSize: 15 }} />
        </div>
        <Seg label="Borrower type" value={kind} onChange={setKind} options={[['', 'All'], ['MSME', 'Businesses'], ['INDIVIDUAL', 'Individuals']]} />
        <label style={{ fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ink-secondary)' }}>Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} style={{ padding: '9px 10px', borderRadius: 8, border: '1px solid #2a3947', background: '#0d151d', color: '#e8eef4', fontSize: 15 }}>
            <option value="newest">Newest</option><option value="rate">Highest rate</option><option value="closest">Closest to funded</option><option value="largest">Largest</option>
          </select>
        </label>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 18, fontSize: 14, color: 'var(--ink-secondary)' }}>Risk grade
        {['A', 'B', 'C', 'D', 'E'].map((g) => (
          <button key={g} type="button" aria-pressed={grades.includes(g)} onClick={() => toggle(g)}
            style={{ width: 34, height: 34, borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: 15, color: grades.includes(g) ? '#0a0a0b' : GRADE_COLOR[g], background: grades.includes(g) ? GRADE_COLOR[g] : 'transparent', border: `1px solid ${GRADE_COLOR[g]}` }}>{g}</button>
        ))}
        {grades.length > 0 && <button type="button" className="text-button" onClick={() => setGrades([])}>Clear</button>}
      </div>

      {error && <Notice>{error}</Notice>}
      {!data && !error && <CardSkeletons />}
      {data && shown.length === 0 && <Empty title="No requests match">Try removing a filter. <Link href="/market/offers" style={{ color: '#2cc4e9' }}>Or offer to lend</Link> and let borrowers come to you.</Empty>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 14 }}>
        {shown.map((l) => (
          <Link key={l.id} href={`/market/${l.id}`} className="panel bento-navy" style={{ padding: 18, color: 'inherit', textDecoration: 'none', display: 'flex', flexDirection: 'column', gap: 12, opacity: l.status === 'FUNDED' ? 0.7 : 1 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <GradeBadge grade={l.risk_grade} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ fontSize: 16, lineHeight: 1.3, display: 'block' }}>{l.alias}</strong>
                <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{l.kind === 'MSME' ? 'Business loan' : 'Personal loan'} · {l.grade_blurb}</span>
              </div>
              <div style={{ textAlign: 'right' }}>
                {l.status === 'FUNDED' ? <span style={{ fontSize: 13, fontWeight: 700, color: '#2f9e6f', border: '1px solid #2f9e6f', borderRadius: 20, padding: '2px 10px' }}>Funded</span>
                  : <><div style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-.03em', lineHeight: 1, color: '#2cc4e9' }}>{l.interest_rate}%</div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>per year</div></>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap' }}>
              <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Amount</div><strong style={{ fontSize: 18 }}>{inr(l.amount)}</strong></div>
              <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Term</div><strong style={{ fontSize: 18 }}>{l.tenure_months} mo</strong></div>
              <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Still needed</div><strong style={{ fontSize: 18 }}>{inr(l.remaining)}</strong></div>
            </div>
            <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginBottom: 4 }}>{l.funded_pct}% funded</div><Progress pct={l.funded_pct} /></div>
            <Points points={l.points} limit={3} />
            <div style={{ marginTop: 'auto' }}><ScreenChip listing={l} /></div>
          </Link>
        ))}
      </div>
    </>
  )
}
