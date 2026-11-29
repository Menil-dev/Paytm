'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { PublicShell } from '@/components/customer/shell'
import { Field, Notice, inputStyle } from '@/components/customer/kit'
import { DemoBanner } from '@/components/customer/market-bits'
import { CustomerApiError } from '@/lib/customer-api'
import { useCustomerAuth } from '@/lib/customer-auth'
import { investorSignup } from '@/lib/market-api'

export default function InvestPage() {
  const [f, setF] = useState({ full_name: '', mobile: '', pan: '', password: '', funder_type: 'INDIVIDUAL', accept: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { startSession } = useCustomerAuth()
  const router = useRouter()
  const set = (k: keyof typeof f, v: string | boolean) => setF((p) => ({ ...p, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!f.accept) { setError('Please confirm you understand that lending carries risk.'); return }
    setBusy(true); setError(null)
    try {
      startSession(await investorSignup({ mobile: f.mobile, password: f.password, full_name: f.full_name, pan: f.pan, funder_type: f.funder_type, accept_risk: f.accept }))
      router.replace('/market')
    } catch (err) { setError(err instanceof CustomerApiError ? err.message : 'Could not create your account.') }
    finally { setBusy(false) }
  }

  return (
    <PublicShell width={560}>
      <div className="page-heading"><div><h1>Fund MSMEs and individuals</h1><p>Create a funder account to browse vetted loans. Every loan shows a risk grade and the reasons behind it.</p></div></div>
      <DemoBanner />
      <form onSubmit={submit} className="panel bento-navy" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error && <Notice>{error}</Notice>}
        <Field label="Full name"><input value={f.full_name} onChange={(e) => set('full_name', e.target.value)} style={inputStyle} /></Field>
        <Field label="Mobile number"><input value={f.mobile} onChange={(e) => set('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" style={inputStyle} autoComplete="username" /></Field>
        <Field label="PAN"><input value={f.pan} onChange={(e) => set('pan', e.target.value.toUpperCase().slice(0, 10))} placeholder="ABCDE1234F" style={inputStyle} /></Field>
        <Field label="I am funding as">
          <select value={f.funder_type} onChange={(e) => set('funder_type', e.target.value)} style={inputStyle}>
            <option value="INDIVIDUAL">An individual</option><option value="HNI">A high-net-worth individual</option><option value="FAMILY_OFFICE">A family office</option>
          </select>
        </Field>
        <Field label="Password" hint="At least 8 characters."><input type="password" value={f.password} onChange={(e) => set('password', e.target.value)} style={inputStyle} autoComplete="new-password" /></Field>
        <label style={{ display: 'flex', gap: 10, fontSize: 14, lineHeight: 1.5, alignItems: 'flex-start' }}>
          <input type="checkbox" checked={f.accept} onChange={(e) => set('accept', e.target.checked)} style={{ marginTop: 4 }} />
          <span>I understand that lending carries risk, borrowers can miss payments, and I can lose some or all of the money I fund.</span>
        </label>
        <button className="primary-button" type="submit" disabled={busy || !f.full_name || f.mobile.length !== 10 || f.pan.length !== 10 || f.password.length < 8} style={{ justifyContent: 'center' }}>
          {busy && <RefreshCw className="spin" />} Create funder account
        </button>
        <p style={{ margin: 0, fontSize: 14, textAlign: 'center', color: 'var(--ink-secondary)' }}>Already have an account? <Link href="/login" style={{ color: '#2cc4e9' }}>Log in</Link></p>
      </form>
    </PublicShell>
  )
}
