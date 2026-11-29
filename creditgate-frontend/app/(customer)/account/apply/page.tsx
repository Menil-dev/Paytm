'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { CustomerShell } from '@/components/customer/shell'
import { Field, Grid2, Notice, inputStyle, inr } from '@/components/customer/kit'
import { CustomerApiError, applyForLoan } from '@/lib/customer-api'
import { useCustomerAuth } from '@/lib/customer-auth'

const PURPOSES: [string, string][] = [
  ['PERSONAL', 'Personal needs'], ['HOME_IMPROVEMENT', 'Home improvement'], ['EDUCATION', 'Education'],
  ['MEDICAL', 'Medical expenses'], ['VEHICLE', 'Vehicle'], ['BUSINESS', 'Business use'], ['OTHER', 'Something else'],
]
const MAX = { SALARIED: 2_000_000, SELF_EMPLOYED: 2_000_000, MSME: 10_000_000 }

function Body() {
  const { customer } = useCustomerAuth()
  const router = useRouter()
  const [purpose, setPurpose] = useState(customer?.applicant_type === 'MSME' ? 'BUSINESS' : 'PERSONAL')
  const [amount, setAmount] = useState('500000')
  const [tenure, setTenure] = useState('36')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const t = customer?.applicant_type
  const cap = MAX[t && t !== 'INVESTOR' && t !== 'INSURER' ? t : 'SALARIED']
  const amt = Number(amount)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!(amt >= 10_000)) { setError('The minimum loan amount is ₹10,000.'); return }
    if (amt > cap) { setError(`The most we can consider online is ${inr(cap)}.`); return }
    setBusy(true); setError(null)
    try {
      const res = await applyForLoan({ purpose, amount: amt, tenure_months: Number(tenure) })
      router.push(`/account/applications/${res.id}`)
    } catch (err) {
      setError(err instanceof CustomerApiError ? err.message : 'Could not submit your application.')
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-heading"><div><h1>Apply for a loan</h1><p>Tell us how much you need. We already have your details, so this takes a moment.</p></div></div>
      <form onSubmit={submit} className="panel bento-navy" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 620 }}>
        {error && <Notice>{error}</Notice>}
        <Field label="What is the loan for?">
          <select value={purpose} onChange={(e) => setPurpose(e.target.value)} style={inputStyle}>{PURPOSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>
        <Grid2>
          <Field label="How much do you need? (₹)" hint={`Between ₹10,000 and ${inr(cap)}.`}>
            <input type="number" min={10000} max={cap} step={1000} value={amount} onChange={(e) => setAmount(e.target.value)} style={inputStyle} />
          </Field>
          <Field label="Repay over">
            <select value={tenure} onChange={(e) => setTenure(e.target.value)} style={inputStyle}>
              {[12, 24, 36, 48, 60, 72, 84].map((m) => <option key={m} value={m}>{m} months ({m / 12} {m === 12 ? 'year' : 'years'})</option>)}
            </select>
          </Field>
        </Grid2>
        <button className="primary-button" type="submit" disabled={busy} style={{ justifyContent: 'center' }}>{busy && <RefreshCw className="spin" />} Submit application</button>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>We use your credit score and the details you gave when you signed up. Applying does not change your credit score.</p>
      </form>
    </>
  )
}

export default function ApplyPage() {
  return <CustomerShell><Body /></CustomerShell>
}
