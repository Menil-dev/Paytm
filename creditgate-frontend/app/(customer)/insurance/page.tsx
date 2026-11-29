'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { CustomerShell } from '@/components/customer/shell'
import { Notice } from '@/components/customer/kit'
import { CardSkeletons, Empty, inr } from '@/components/customer/market-bits'
import { StateChip } from '@/components/insurer/shell'
import { CustomerApiError } from '@/lib/customer-api'
import { browsePlans, type Plan } from '@/lib/insurance-api'

function Body() {
  const [data, setData] = useState<{ categories: Record<string, string>; plans: Plan[] } | null>(null)
  const [cat, setCat] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { browsePlans().then(setData).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load plans.')) }, [])
  const shown = useMemo(() => (data?.plans ?? []).filter((p) => !cat || p.category === cat), [data, cat])
  const insurers = useMemo(() => Array.from(new Set((data?.plans ?? []).map((p) => p.insurer))), [data])

  return (
    <>
      <div className="page-heading"><div><h1>Insurance</h1><p>Plans from insurers on CreditGate. When you reach out, you will see exactly what is shared and agree to it first. Nothing is sent until you do.</p></div>
        <div className="heading-actions"><Link href="/insurance/mine" className="ghost-button" style={{ textDecoration: 'none' }}>My requests and policies</Link></div></div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }} role="tablist" aria-label="Type of cover">
        {[['', 'All'], ...Object.entries(data?.categories ?? {})].map(([k, l]) => <button key={k} role="tab" aria-selected={cat === k} type="button" onClick={() => setCat(k)} style={{ border: '1px solid var(--border-soft)', cursor: 'pointer', padding: '8px 16px', borderRadius: 20, fontSize: 15, fontWeight: 600, background: cat === k ? 'var(--accent-blue)' : 'transparent', color: cat === k ? '#0a0a0b' : 'var(--ink-secondary)' }}>{l}</button>)}
      </div>
      {data && <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--ink-secondary)' }}>{shown.length} plan{shown.length === 1 ? '' : 's'} from {insurers.length} insurer{insurers.length === 1 ? '' : 's'}</p>}

      {error && <Notice>{error}</Notice>}
      {!data && !error && <CardSkeletons />}
      {data && shown.length === 0 && <Empty title="No plans in this category">Try another type of cover.</Empty>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: 14 }}>
        {shown.map((p) => (
          <Link key={p.id} href={`/insurance/${p.id}`} className="panel bento-navy" style={{ padding: 18, color: 'inherit', textDecoration: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
              <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{p.insurer} · {p.category_label}</div><strong style={{ fontSize: 17, lineHeight: 1.3 }}>{p.name}</strong></div>
              {p.my_status && <StateChip state={p.my_status} />}
            </div>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>{p.description}</p>
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
              <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Premium</div><strong style={{ fontSize: 24, color: '#2cc4e9', letterSpacing: '-.02em' }}>{inr(p.monthly_premium)}<span style={{ fontSize: 13, fontWeight: 400 }}> /month</span></strong></div>
              <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Cover</div><strong style={{ fontSize: 20 }}>{inr(p.cover_amount)}</strong></div>
              <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Term</div><strong style={{ fontSize: 20 }}>{p.term_months} mo</strong></div>
            </div>
            <div style={{ marginTop: 'auto', fontSize: 14, color: p.eligibility?.ok ? '#2f9e6f' : 'var(--ink-secondary)' }}>{p.eligibility?.ok ? 'You are eligible' : p.eligibility?.reason}</div>
          </Link>
        ))}
      </div>
    </>
  )
}

export default function InsurancePage() { return <CustomerShell width={1180}><Body /></CustomerShell> }
