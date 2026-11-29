'use client'

import type { ReactNode } from 'react'
import type { Listing, Tone } from '@/lib/market-api'

export const TONE_COLOR: Record<Tone, string> = { good: '#2f9e6f', watch: '#d4a22c', risk: '#ee7468' }
export const GRADE_COLOR: Record<string, string> = { A: '#2f9e6f', B: '#5aa845', C: '#d4a22c', D: '#d9772b', E: '#ee7468' }
export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

export function DemoBanner() {
  return (
    <div role="note" style={{ padding: '10px 14px', borderRadius: 10, fontSize: 14, lineHeight: 1.5, background: 'rgba(212,162,44,.10)', border: '1px solid #6b5a2a', color: '#e8d9a8', marginBottom: 18 }}>
      <strong>Demo marketplace.</strong> Wallets and pledges are simulated, so no real money moves. Peer-to-peer lending in India is regulated (RBI NBFC-P2P rules), and a real launch would need to operate inside that framework.
    </div>
  )
}

export function GradeBadge({ grade, size = 44 }: { grade: string; size?: number }) {
  const c = GRADE_COLOR[grade] ?? '#8b8b8d'
  return <span aria-label={`Risk grade ${grade}`} style={{ width: size, height: size, borderRadius: 12, display: 'inline-grid', placeItems: 'center', fontSize: size * 0.5, fontWeight: 800, color: c, background: `${c}22`, border: `1px solid ${c}` }}>{grade}</span>
}

export function ScreenChip({ listing }: { listing: Listing }) {
  const s = listing.fraud_screen
  if (listing.kind !== 'MSME') return null
  const map = { CLEAR: ['#2f9e6f', 'Circular-trading screen: clear'], NOT_SCREENED: ['#d4a22c', 'Circular-trading screen: not run'], FLAGGED: ['#ee7468', 'Flagged'], NOT_APPLICABLE: ['#8b8b8d', ''] } as const
  const [color, label] = map[s.status]
  return <span style={{ fontSize: 13, fontWeight: 600, color, display: 'inline-flex', alignItems: 'center', gap: 6 }}><i style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />{label}</span>
}

export function Progress({ pct, label }: { pct: number; label?: string }) {
  return (
    <div>
      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? 'Funded'} style={{ height: 8, borderRadius: 4, background: 'var(--surface-2)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: pct >= 100 ? '#2f9e6f' : '#2cc4e9', transition: 'width .4s ease' }} />
      </div>
    </div>
  )
}

export function Points({ points, limit }: { points: Listing['points']; limit?: number }) {
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
      {(limit ? points.slice(0, limit) : points).map((p, i) => (
        <li key={i} style={{ display: 'flex', gap: 8, fontSize: 14, lineHeight: 1.45 }}>
          <i aria-hidden="true" style={{ width: 9, height: 9, borderRadius: '50%', background: TONE_COLOR[p.tone], marginTop: 6, flex: 'none' }} />
          <span><span className="sr-only" style={{ position: 'absolute', left: -9999 }}>{p.tone === 'good' ? 'Strength: ' : p.tone === 'watch' ? 'Watch: ' : 'Risk: '}</span>{p.text}</span>
        </li>
      ))}
    </ul>
  )
}


/** monthly payment for a loan (used to show a borrower what taking an offer costs each month) */
export function emi(principal: number, annualRatePct: number, months: number): number {
  const r = annualRatePct / 12 / 100
  return r === 0 ? principal / months : (principal * r * (1 + r) ** months) / ((1 + r) ** months - 1)
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} style={{ display: 'inline-flex', background: 'var(--surface-2)', borderRadius: 10, padding: 3, gap: 2 }}>
      {options.map(([v, l]) => (
        <button key={v} role="tab" aria-selected={value === v} type="button" onClick={() => onChange(v)}
          style={{ border: 0, cursor: 'pointer', padding: '8px 16px', borderRadius: 8, fontSize: 15, fontWeight: 600, background: value === v ? 'var(--accent-blue)' : 'transparent', color: value === v ? '#0a0a0b' : 'var(--ink-secondary)' }}>{l}</button>
      ))}
    </div>
  )
}

export function StatTile({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent?: string }) {
  return (
    <div className="panel bento-navy" style={{ padding: '16px 18px', minWidth: 190, flex: '1 1 190px' }}>
      <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{label}</div>
      <strong style={{ fontSize: 26, letterSpacing: '-.02em', color: accent }}>{value}</strong>
      {sub && <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

export function CardSkeletons({ n = 4 }: { n?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: 14 }}>
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="panel bento-navy" style={{ padding: 18, height: 230, opacity: 0.5, animation: 'mk-pulse 1.4s ease-in-out infinite' }} />
      ))}
      <style>{'@keyframes mk-pulse { 0%,100% { opacity:.35 } 50% { opacity:.6 } } @media (prefers-reduced-motion: reduce) { [aria-busy=true] > div { animation: none !important } }'}</style>
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="panel bento-navy" style={{ padding: '34px 22px', textAlign: 'center' }}>
      <strong style={{ fontSize: 17, display: 'block', marginBottom: 6 }}>{title}</strong>
      <div style={{ fontSize: 15, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>{children}</div>
    </div>
  )
}

export const KIND_LABEL: Record<string, string> = { ANY: 'Businesses and individuals', MSME: 'Businesses only', INDIVIDUAL: 'Individuals only' }
