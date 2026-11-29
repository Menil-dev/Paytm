'use client'

import type { CSSProperties, ReactNode } from 'react'

export const inputStyle: CSSProperties = {
  padding: '10px 12px', borderRadius: 8, border: '1px solid #2a3947', background: '#0d151d', color: '#e8eef4', fontSize: 16, width: '100%',
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label style={{ fontSize: 14, color: '#9a9a9c', display: 'flex', flexDirection: 'column', gap: 6 }}>
      {label}
      {children}
      {hint && <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{hint}</span>}
    </label>
  )
}

export function Grid2({ children }: { children: ReactNode }) {
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 14 }}>{children}</div>
}

export function Choice({ selected, onClick, title, desc }: { selected: boolean; onClick: () => void; title: string; desc?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        textAlign: 'left', padding: '12px 14px', borderRadius: 10, fontSize: 15, cursor: 'pointer',
        border: `1px solid ${selected ? '#2cc4e9' : '#2a3947'}`,
        background: selected ? 'rgba(44,196,233,0.12)' : '#0d151d', color: '#e8eef4',
      }}
    >
      <strong>{title}</strong>
      {desc && <div style={{ opacity: 0.8, fontSize: 14, marginTop: 3 }}>{desc}</div>}
    </button>
  )
}

export function Notice({ tone = 'error', children }: { tone?: 'error' | 'info'; children: ReactNode }) {
  const c = tone === 'error' ? { bg: 'rgba(207,74,60,.12)', bd: '#7a2f27', fg: '#f1b3ac' } : { bg: 'rgba(44,196,233,.10)', bd: '#235c6b', fg: '#a8dcea' }
  return <div style={{ padding: '10px 14px', borderRadius: 8, fontSize: 15, background: c.bg, border: `1px solid ${c.bd}`, color: c.fg }}>{children}</div>
}

export const inr = (n: number | null | undefined) => (typeof n === 'number' ? `₹${Math.round(n).toLocaleString('en-IN')}` : '—')
