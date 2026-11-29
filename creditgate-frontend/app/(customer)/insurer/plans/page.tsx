'use client'

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { InsurerShell, StateChip } from '@/components/insurer/shell'
import { Field, Grid2, Notice, inputStyle } from '@/components/customer/kit'
import { Empty, inr } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { archivePlan, createPlan, insurerPlans, type Plan } from '@/lib/insurance-api'

const BLANK = { name: '', category: 'HEALTH', description: '', monthly_premium: '1000', cover_amount: '500000', term_months: '12', min_age: '21', max_age: '60', eligible: 'ANY', min_score: '', grace_days: '7' }

function Body() {
  const [data, setData] = useState<{ categories: Record<string, string>; plans: Plan[] } | null>(null)
  const [f, setF] = useState(BLANK)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const load = useCallback(() => insurerPlans().then(setData).catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load plans.')), [])
  useEffect(() => { load() }, [load])
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setDone(null)
    try {
      await createPlan({ name: f.name, category: f.category, description: f.description, monthly_premium: Number(f.monthly_premium), cover_amount: Number(f.cover_amount), term_months: Number(f.term_months),
        min_age: Number(f.min_age), max_age: Number(f.max_age), eligible: f.eligible, min_score: f.min_score ? Number(f.min_score) : null, grace_days: Number(f.grace_days) })
      setDone('Plan published. Customers can now see it and reach out.'); setF(BLANK); await load()
    } catch (err) { setError(err instanceof CustomerApiError ? err.message : 'Could not publish the plan.') } finally { setBusy(false) }
  }

  return (
    <>
      <div className="page-heading"><div><h1>Your plans</h1><p>Plans you publish appear in the customer marketplace for insurance. Customers see the premium, cover, term and who it is for.</p></div></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(0, 1.2fr)', gap: 20, alignItems: 'start' }}>
        <form onSubmit={submit} className="panel bento-navy" style={{ padding: 20, display: 'grid', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>New plan</h2>
          {error && <Notice>{error}</Notice>}{done && <Notice tone="info">{done}</Notice>}
          <Field label="Plan name"><input value={f.name} onChange={(e) => set('name', e.target.value)} style={inputStyle} /></Field>
          <Field label="Type of cover"><select value={f.category} onChange={(e) => set('category', e.target.value)} style={inputStyle}>{Object.entries(data?.categories ?? { HEALTH: 'Health' }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="What it covers, in plain words"><textarea value={f.description} onChange={(e) => set('description', e.target.value)} rows={3} style={{ ...inputStyle, resize: 'vertical' }} /></Field>
          <Grid2>
            <Field label="Premium per month (₹)"><input type="number" min={1} value={f.monthly_premium} onChange={(e) => set('monthly_premium', e.target.value)} style={inputStyle} /></Field>
            <Field label="Cover amount (₹)"><input type="number" min={1} value={f.cover_amount} onChange={(e) => set('cover_amount', e.target.value)} style={inputStyle} /></Field>
            <Field label="Term (months)"><input type="number" min={3} max={60} value={f.term_months} onChange={(e) => set('term_months', e.target.value)} style={inputStyle} /></Field>
            <Field label="Grace period (days)" hint="A premium counts as missed this many days after its due date."><input type="number" min={0} max={30} value={f.grace_days} onChange={(e) => set('grace_days', e.target.value)} style={inputStyle} /></Field>
            <Field label="Youngest age"><input type="number" min={18} value={f.min_age} onChange={(e) => set('min_age', e.target.value)} style={inputStyle} /></Field>
            <Field label="Oldest age"><input type="number" min={18} value={f.max_age} onChange={(e) => set('max_age', e.target.value)} style={inputStyle} /></Field>
          </Grid2>
          <Field label="Who can apply"><select value={f.eligible} onChange={(e) => set('eligible', e.target.value)} style={inputStyle}><option value="ANY">Individuals and businesses</option><option value="INDIVIDUAL">Individuals only</option><option value="MSME">Business owners only</option></select></Field>
          <Field label="Minimum credit score (optional)"><input type="number" min={300} max={900} value={f.min_score} onChange={(e) => set('min_score', e.target.value)} style={inputStyle} /></Field>
          <button className="primary-button" type="submit" disabled={busy || f.name.length < 3} style={{ justifyContent: 'center' }}>{busy && <RefreshCw className="spin" />} Publish plan</button>
        </form>

        <section style={{ display: 'grid', gap: 12 }}>
          {!data ? <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div> : data.plans.length === 0 ? <Empty title="No plans yet">Publish your first plan on the left.</Empty> : data.plans.map((p) => (
            <div key={p.id} className="panel bento-navy" style={{ padding: 16, opacity: p.status === 'ARCHIVED' ? 0.6 : 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}><strong style={{ fontSize: 17 }}>{p.name}</strong><StateChip state={p.status === 'ACTIVE' ? 'ACTIVE' : 'ENDED'} /></div>
              <div style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '4px 0 10px' }}>{p.category_label} · ages {p.min_age} to {p.max_age} · {p.eligible === 'ANY' ? 'everyone' : p.eligible === 'MSME' ? 'businesses' : 'individuals'}{p.min_score ? ` · score ${p.min_score}+` : ''} · grace {p.grace_days} days</div>
              <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Premium</div><strong style={{ fontSize: 20, color: '#2cc4e9' }}>{inr(p.monthly_premium)}<span style={{ fontSize: 13, fontWeight: 400 }}> /month</span></strong></div>
                <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Cover</div><strong style={{ fontSize: 20 }}>{inr(p.cover_amount)}</strong></div>
                <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Term</div><strong style={{ fontSize: 20 }}>{p.term_months} mo</strong></div>
                <div><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Customers</div><strong style={{ fontSize: 20 }}>{p.customers ?? 0}</strong></div>
              </div>
              {p.status === 'ACTIVE' && <div style={{ marginTop: 10 }}><button type="button" className="ghost-button" onClick={() => archivePlan(p.id).then(load)}>Stop offering this plan</button></div>}
            </div>
          ))}
        </section>
      </div>
    </>
  )
}

export default function InsurerPlans() { return <InsurerShell width={1180}><Body /></InsurerShell> }
