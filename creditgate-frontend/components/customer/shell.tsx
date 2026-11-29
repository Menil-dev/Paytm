'use client'

import { useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCustomerAuth } from '@/lib/customer-auth'

/** header + auth guard for the signed-in customer pages */
export function CustomerShell({ children, width = 980 }: { children: ReactNode; width?: number }) {
  const { customer, ready, logout } = useCustomerAuth()
  const router = useRouter()
  const path = usePathname()

  const isFunder = customer?.applicant_type === 'INVESTOR'
  const isInsurer = customer?.applicant_type === 'INSURER'
  useEffect(() => { if (ready && !customer) router.replace('/login') }, [ready, customer, router])
  // funder accounts have no credit profile, so their home is the marketplace
  useEffect(() => { if (isFunder && path.startsWith('/account')) router.replace('/market') }, [isFunder, path, router])
  useEffect(() => { if (isInsurer && !path.startsWith('/insurer')) router.replace('/insurer') }, [isInsurer, path, router])

  const link = (href: string, label: string) => (
    <Link href={href} style={{ color: 'inherit', textDecoration: 'none', fontSize: 15, opacity: path === href ? 1 : 0.65, fontWeight: path === href ? 700 : 500 }}>{label}</Link>
  )

  return (
    <div className="app-shell" style={{ display: 'block' }}>
      <header className="topbar" style={{ padding: '0 40px' }}>
        <Link href={isFunder ? '/market' : '/account'} style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit', textDecoration: 'none' }}>
          <span className="brand-mark">C</span><strong style={{ fontSize: 17 }}>CreditGate</strong>
        </Link>
        <nav style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          {isFunder ? (<>
            {link('/market', 'Loan requests')}
            {link('/market/offers', 'My offers')}
            {link('/market/portfolio', 'My portfolio')}
          </>) : (<>
            {link('/account', 'My credit score')}
            {link('/account/simulate', 'What if?')}
            {link('/account/apply', 'Apply for a loan')}
            {link('/market', 'Lenders')}
            {link('/insurance', 'Insurance')}
          </>)}
          {customer && <span style={{ fontSize: 15, opacity: 0.8 }}>{customer.full_name}</span>}
          <button className="ghost-button" type="button" onClick={() => { logout(); router.replace('/login') }}>Log out</button>
        </nav>
      </header>
      <main className="main-content" style={{ minHeight: 'calc(100vh - 68px)' }}>
        <div className="page-wrap" style={{ maxWidth: width }}>
          {!ready || !customer ? <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div> : children}
        </div>
      </main>
    </div>
  )
}

/** header for logged-out pages (login / sign up) */
export function PublicShell({ children, width = 520 }: { children: ReactNode; width?: number }) {
  return (
    <div className="app-shell" style={{ display: 'block' }}>
      <header className="topbar" style={{ padding: '0 40px' }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit', textDecoration: 'none' }}>
          <span className="brand-mark">C</span><strong style={{ fontSize: 17 }}>CreditGate</strong>
        </Link>
        <nav style={{ display: 'flex', gap: 18, fontSize: 15 }}>
          <Link href="/how-it-works" style={{ color: 'inherit', opacity: 0.7, textDecoration: 'none' }}>How it works</Link>
          <Link href="/" style={{ color: 'inherit', opacity: 0.7, textDecoration: 'none' }}>Staff sign-in</Link>
        </nav>
      </header>
      <main className="main-content" style={{ minHeight: 'calc(100vh - 68px)' }}>
        <div className="page-wrap" style={{ maxWidth: width }}>{children}</div>
      </main>
    </div>
  )
}
