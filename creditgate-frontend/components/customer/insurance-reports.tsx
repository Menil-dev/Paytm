'use client'

import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Notice, inputStyle } from './kit'
import { StateChip } from '@/components/insurer/shell'
import { CustomerApiError, type InsuranceReport } from '@/lib/customer-api'
import { disputeReport } from '@/lib/insurance-api'

/** on the borrower's dashboard: what insurers have reported about them, what it costs the score, and a way to dispute it */
export function InsuranceReports({ reports, onChange }: { reports: InsuranceReport[]; onChange: () => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (reports.length === 0) return null

  async function send(id: string) {
    setBusy(true); setError(null)
    try { await disputeReport(id, reason); setOpen(null); setReason(''); onChange() } catch (e) { setError(e instanceof CustomerApiError ? e.message : 'Could not send your dispute.') } finally { setBusy(false) }
  }

  return (
    <section id="reports" className="panel bento-navy" style={{ padding: 20, marginTop: 14 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>Reported by insurers</h2>
      <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>When you miss an insurance premium, the insurer can report it, and that lowers your score. The effect fades over a year. If a report is wrong, dispute it: it stops counting until the insurer looks at it.</p>
      {error && <div style={{ marginBottom: 10 }}><Notice>{error}</Notice></div>}
      <div style={{ display: 'grid', gap: 10 }}>
        {reports.map((r) => (
          <div key={r.id} style={{ padding: 14, borderRadius: 12, background: 'var(--surface-2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div><strong style={{ fontSize: 15 }}>Missed premium: {r.plan ?? 'insurance plan'}</strong><div style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>{r.insurer} reported it on {new Date(r.reported_on).toLocaleDateString('en-IN')}{r.amount ? ` · ₹${Math.round(r.amount).toLocaleString('en-IN')} due ${r.due_date ? new Date(r.due_date).toLocaleDateString('en-IN') : ''}` : ''}</div></div>
              <div style={{ textAlign: 'right' }}><StateChip state={r.status} /><div style={{ fontSize: 14, marginTop: 4, color: r.status === 'ACTIVE' ? '#ee7468' : 'var(--ink-secondary)', fontWeight: 600 }}>{r.status === 'ACTIVE' ? `${r.points_now} points now` : r.status === 'DISPUTED' ? 'not counting while disputed' : 'no effect'}</div></div>
            </div>
            {r.note && <div style={{ fontSize: 14, marginTop: 8 }}>Insurer&apos;s note: {r.note}</div>}
            {r.dispute_reason && <div style={{ fontSize: 14, marginTop: 8, color: 'var(--ink-secondary)' }}>Your dispute: {r.dispute_reason}</div>}
            {r.resolution_note && <div style={{ fontSize: 14, marginTop: 8, color: 'var(--ink-secondary)' }}>Insurer&apos;s answer: {r.resolution_note}</div>}
            {r.status === 'ACTIVE' && open !== r.id && <div style={{ marginTop: 10 }}><button type="button" className="ghost-button" onClick={() => { setOpen(r.id); setError(null) }}>This is wrong, dispute it</button></div>}
            {open === r.id && (
              <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
                <input aria-label="Why is this wrong?" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this wrong? For example: I paid on the 28th by bank transfer" style={inputStyle} />
                <div style={{ display: 'flex', gap: 10 }}><button type="button" className="primary-button" disabled={busy || reason.length < 5} onClick={() => send(r.id)}>{busy && <RefreshCw className="spin" />} Send dispute</button><button type="button" className="ghost-button" onClick={() => setOpen(null)}>Cancel</button></div>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
