'use client'

import { useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCustomerAuth } from '@/lib/customer-auth'

const NAV = [['/insurer', 'Overview'], ['/insurer/requests', 'Requests'], ['/insurer/plans', 'Plans'], ['/insurer/payments', 'Payments'], ['/insurer/reports', 'Credit reports']] as const

/** header and guard for insurer accounts */
export function InsurerShell({ children, width = 1180 }: { children: ReactNode; width?: number }) {
  const { customer, ready, logout } = useCustomerAuth()
  const router = useRouter()
  const path = usePathname()
  useEffect(() => {
    if (!ready) return
    if (!customer) router.replace('/login')
    else if (customer.applicant_type !== 'INSURER') router.replace(customer.applicant_type === 'INVESTOR' ? '/market' : '/account')
  }, [ready, customer, router])
  const ok = ready && customer?.applicant_type === 'INSURER'

  return (
    <div className="app-shell" style={{ display: 'block' }}>
      <header className="topbar" style={{ padding: '0 40px', gap: 20 }}>
        <Link href="/insurer" style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'inherit', textDecoration: 'none' }}>
          <span className="brand-mark">C</span><strong style={{ fontSize: 15 }}>CreditGate <span style={{ fontWeight: 400, opacity: 0.7 }}>for insurers</span></strong>
        </Link>
        <nav aria-label="Insurer" style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} style={{ color: 'inherit', textDecoration: 'none', fontSize: 14, opacity: path === href ? 1 : 0.65, fontWeight: path === href ? 700 : 500 }}>{label}</Link>
          ))}
          {customer && <span style={{ fontSize: 13, opacity: 0.6 }}>{customer.full_name}</span>}
          <button className="ghost-button" type="button" onClick={() => { logout(); router.replace('/login') }}>Log out</button>
        </nav>
      </header>
      <main className="main-content" style={{ minHeight: 'calc(100vh - 68px)' }}>
        <div className="page-wrap" style={{ maxWidth: width }}>
          {!ok ? <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div> : children}
        </div>
      </main>
    </div>
  )
}

export const stateStyle: Record<string, { color: string; label: string }> = {
  PAID: { color: '#2f9e6f', label: 'Paid' }, UPCOMING: { color: '#8b8b8d', label: 'Upcoming' }, DUE: { color: '#d4a22c', label: 'Due' },
  OVERDUE: { color: '#ee7468', label: 'Overdue' }, REPORTED: { color: '#ee7468', label: 'Reported' },
  REQUESTED: { color: '#d4a22c', label: 'Awaiting decision' }, ACTIVE: { color: '#2f9e6f', label: 'Active' }, DECLINED: { color: '#8b8b8d', label: 'Declined' },
  WITHDRAWN: { color: '#8b8b8d', label: 'Withdrawn' }, ENDED: { color: '#8b8b8d', label: 'Ended' }, DISPUTED: { color: '#d4a22c', label: 'Disputed' },
}
export function StateChip({ state }: { state: string }) {
  const s = stateStyle[state] ?? { color: '#8b8b8d', label: state }
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px', borderRadius: 20, fontSize: 13, fontWeight: 600, background: `${s.color}22`, color: s.color, whiteSpace: 'nowrap' }}><i style={{ width: 7, height: 7, borderRadius: '50%', background: s.color }} />{s.label}</span>
}
