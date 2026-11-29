'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { PublicShell } from '@/components/customer/shell'
import { Field, Notice, inputStyle } from '@/components/customer/kit'
import { CustomerApiError } from '@/lib/customer-api'
import { useCustomerAuth } from '@/lib/customer-auth'
import { insurerSignup } from '@/lib/insurance-api'

export default function InsurerJoin() {
  const [f, setF] = useState({ company_name: '', registration_number: '', contact_name: '', mobile: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { startSession } = useCustomerAuth()
  const router = useRouter()
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null)
    try { startSession(await insurerSignup(f)); router.replace('/insurer') }
    catch (err) { setError(err instanceof CustomerApiError ? err.message : 'Could not create your account.') }
    finally { setBusy(false) }
  }

  return (
    <PublicShell width={560}>
      <div className="page-heading"><div><h1>Offer cover on CreditGate</h1><p>List your insurance plans, receive requests from customers who agreed to share their details with you, and track their premiums.</p></div></div>
      <form onSubmit={submit} className="panel bento-navy" style={{ padding: 24, display: 'grid', gap: 16 }}>
        {error && <Notice>{error}</Notice>}
        <Field label="Company name"><input value={f.company_name} onChange={(e) => set('company_name', e.target.value)} style={inputStyle} /></Field>
        <Field label="IRDAI registration number" hint="Not verified in this demo. A real launch would check it with the regulator."><input value={f.registration_number} onChange={(e) => set('registration_number', e.target.value)} style={inputStyle} /></Field>
        <Field label="Contact person"><input value={f.contact_name} onChange={(e) => set('contact_name', e.target.value)} style={inputStyle} /></Field>
        <Field label="Mobile number"><input value={f.mobile} onChange={(e) => set('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" style={inputStyle} autoComplete="username" /></Field>
        <Field label="Password" hint="At least 8 characters."><input type="password" value={f.password} onChange={(e) => set('password', e.target.value)} style={inputStyle} autoComplete="new-password" /></Field>
        <button className="primary-button" type="submit" disabled={busy || f.company_name.length < 2 || f.registration_number.length < 6 || f.contact_name.length < 2 || f.mobile.length !== 10 || f.password.length < 8} style={{ justifyContent: 'center' }}>{busy && <RefreshCw className="spin" />} Create insurer account</button>
        <p style={{ margin: 0, fontSize: 14, textAlign: 'center', color: 'var(--ink-secondary)' }}>Already registered? <Link href="/login" style={{ color: '#2cc4e9' }}>Log in</Link></p>
      </form>
    </PublicShell>
  )
}
