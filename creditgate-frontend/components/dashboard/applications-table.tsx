'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, RefreshCw, Search } from 'lucide-react'
import { listAllApplications } from '@/lib/api'
import type { AllApplicationsResponse } from '@/lib/types'
import { Pill, ErrorNotice } from './primitives'

type Segment = 'personal' | 'msme' | undefined

const TYPE_LABEL: Record<string, string> = { SALARIED: 'Salaried', SELF_EMPLOYED: 'Self-employed', MSME: 'MSME', CORPORATE: 'Corporate' }

function outcomePill(effective: string | null, status: string) {
  if (effective === 'APPROVED') return <Pill status="Approved" label="Approved" />
  if (effective === 'REJECTED') return <Pill status="Rejected" label="Rejected" />
  if (effective === 'PENDING_EXCEPTION') return <Pill status="Review" label="Pending review" />
  if (effective === 'INSUFFICIENT_DATA') return <Pill status="Review" label="Insufficient data" />
  if (status === 'FAILED') return <Pill status="Failed" label="Failed" />
  return <Pill status="Processing" label="Processing" />
}

const inr = (n: number | null) => (n === null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`)

export function ApplicationsTable({
  segment, compact, title, subtitle, onSelect,
}: {
  segment?: Segment
  compact?: boolean
  title: string
  subtitle?: string
  onSelect: (applicationId: string) => void
}) {
  const [data, setData] = useState<AllApplicationsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)

  const load = useCallback(async (q: string, quiet = false) => {
    if (!quiet) setLoading(true)
    try {
      setData(await listAllApplications({ segment, search: q || undefined, limit: compact ? 5 : 200 }))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load applications.')
    } finally { setLoading(false) }
  }, [segment, compact])

  // debounced search + refetch when the segment changes
  useEffect(() => {
    const t = setTimeout(() => load(search), 250)
    return () => clearTimeout(t)
  }, [search, load])

  // pick up new customer-portal submissions without a manual refresh
  useEffect(() => {
    const t = setInterval(() => load(search, true), 10000)
    return () => clearInterval(t)
  }, [search, load])

  const c = data?.counts
  const rows = data?.applications ?? []

  return (
    <>
      {!compact && c && (
        <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 14 }}>
          {[
            ['Total', c.total], ['Approved', c.approved], ['Pending review', c.pending_review], ['Rejected', c.rejected],
          ].map(([label, n]) => (
            <div className="metric-card" key={label as string} style={{ minHeight: 0 }}>
              <div className="metric-head"><span>{label}</span></div>
              <strong style={{ fontSize: 31 }}>{n}</strong>
            </div>
          ))}
        </div>
      )}

      <div className="panel applications-panel bento-cream">
        <div className="panel-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {!compact && (
              <div style={{ position: 'relative' }}>
                <Search size={13} style={{ position: 'absolute', left: 10, top: 9, opacity: 0.8 }} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name or ID…"
                  style={{ padding: '7px 10px 7px 30px', borderRadius: 8, border: '1px solid #2a3947', background: '#0d151d', color: '#e8eef4', fontSize: 15, width: 220 }}
                />
              </div>
            )}
            <button className="text-button" onClick={() => load(search)} type="button" disabled={loading}>
              <RefreshCw className={loading ? 'spin' : ''} /> Refresh
            </button>
          </div>
        </div>

        {error && <div style={{ padding: '0 19px 14px' }}><ErrorNotice message={error} onRetry={() => load(search)} /></div>}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Applicant</th>
                <th>Type</th>
                <th>Requested</th>
                <th>Decision</th>
                <th>Risk grade</th>
                <th>Source</th>
                <th>Submitted</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.application_id} onClick={() => onSelect(a.application_id)}>
                  <td>
                    <div className="applicant-cell">
                      <div className="applicant-avatar">{(a.applicant_name ?? a.applicant_id).slice(0, 2).toUpperCase()}</div>
                      <div>
                        <strong>{a.applicant_name ?? a.applicant_id}</strong>
                        <span>{a.applicant_id}</span>
                      </div>
                    </div>
                  </td>
                  <td>{TYPE_LABEL[a.applicant_type] ?? a.applicant_type}</td>
                  <td className="amount">{inr(a.requested_loan_amount)}<span style={{ display: 'block', fontSize: 13, opacity: 0.8, fontWeight: 400 }}>{a.requested_tenure_months} months</span></td>
                  <td>{outcomePill(a.effective_outcome, a.status)}</td>
                  <td>{a.risk_grade ?? '—'}</td>
                  <td className="muted-cell">{a.source === 'CUSTOMER_PORTAL' ? 'Customer portal' : 'Staff'}</td>
                  <td className="muted-cell">{new Date(a.submitted_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td><span className="text-button">View <ArrowUpRight /></span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {data && rows.length === 0 && (
            <div style={{ padding: '24px 19px', fontSize: 14, color: 'var(--ink-secondary)' }}>
              {search ? 'No applications match that search.' : 'No applications here yet.'}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
