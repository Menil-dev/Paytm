'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { PublicShell } from '@/components/customer/shell'
import { Field, Notice, inputStyle } from '@/components/customer/kit'
import { CustomerApiError, login } from '@/lib/customer-api'
import { useCustomerAuth } from '@/lib/customer-auth'

export default function LoginPage() {
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { startSession, customer, ready } = useCustomerAuth()
  const router = useRouter()

  useEffect(() => { if (ready && customer) router.replace(customer.applicant_type === 'INVESTOR' ? '/market' : customer.applicant_type === 'INSURER' ? '/insurer' : '/account') }, [ready, customer, router])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const session = await login(mobile.trim(), password)
      startSession(session)
      router.replace(session.customer.applicant_type === 'INVESTOR' ? '/market' : session.customer.applicant_type === 'INSURER' ? '/insurer' : '/account')
    } catch (err) {
      setError(err instanceof CustomerApiError ? err.message : 'Could not log in.')
    } finally { setBusy(false) }
  }

  return (
    <PublicShell>
      <div className="page-heading"><div><h1>Welcome back</h1><p>Log in with your mobile number to see your credit score and loans.</p></div></div>
      <form onSubmit={submit} className="panel bento-navy" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error && <Notice>{error}</Notice>}
        <Field label="Mobile number">
          <input value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" placeholder="10-digit mobile number" autoComplete="username" style={inputStyle} />
        </Field>
        <Field label="Password">
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" style={inputStyle} />
        </Field>
        <button className="primary-button" type="submit" disabled={busy || mobile.length !== 10 || !password} style={{ justifyContent: 'center' }}>
          {busy && <RefreshCw className="spin" />} Log in
        </button>
        <p style={{ fontSize: 15, margin: 0, color: '#9a9a9c', textAlign: 'center' }}>
          New here? <Link href="/signup" style={{ color: '#2cc4e9' }}>Create a borrower account</Link> <Link href="/invest" style={{ color: '#2cc4e9' }}>join as a funder</Link> or <Link href="/insurer/join" style={{ color: '#2cc4e9' }}>register as an insurer</Link>
        </p>
      </form>
    </PublicShell>
  )
}
