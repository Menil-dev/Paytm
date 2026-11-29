'use client'

import type { AppStatus, FactorStatus } from '@/lib/customer-api'

export const TONE: Record<FactorStatus, { color: string; label: string }> = {
  good: { color: '#2f9e6f', label: 'Helping you' },
  fair: { color: '#d4a22c', label: 'Could be better' },
  poor: { color: '#ee7468', label: 'Holding you back' },
}

export const STATUS_LABEL: Record<AppStatus, { text: string; color: string }> = {
  IN_PROGRESS: { text: 'Checking…', color: 'var(--ink-secondary)' },
  APPROVED: { text: 'Approved', color: '#2f9e6f' },
  UNDER_REVIEW: { text: 'Under review', color: '#d4a22c' },
  NOT_APPROVED: { text: 'Not approved', color: '#ee7468' },
  ERROR: { text: 'Something went wrong', color: '#ee7468' },
}

export function StatusPill({ status }: { status: AppStatus }) {
  const s = STATUS_LABEL[status]
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 20, fontSize: 14, fontWeight: 600, background: `${s.color}22`, color: s.color }}>
      <i style={{ width: 6, height: 6, borderRadius: '50%', background: s.color }} />{s.text}
    </span>
  )
}

export function FactorCard({ title, status, text, tip }: { title: string; status: FactorStatus; text: string; tip: string }) {
  const t = TONE[status]
  return (
    <div className="panel bento-navy" style={{ padding: 16, borderLeft: `3px solid ${t.color}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <strong style={{ fontSize: 16 }}>{title}</strong>
        <span style={{ fontSize: 13, color: t.color, fontWeight: 600 }}>{t.label}</span>
      </div>
      <p style={{ margin: '8px 0 6px', fontSize: 15, lineHeight: 1.55, color: '#c8c8ca' }}>{text}</p>
      {status !== 'good' && <p style={{ margin: 0, fontSize: 15, color: '#9a9a9c' }}><strong style={{ color: '#2cc4e9' }}>What helps:</strong> {tip}</p>}
    </div>
  )
}
