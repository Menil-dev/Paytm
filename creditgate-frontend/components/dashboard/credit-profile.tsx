'use client'

import { useEffect, useState } from 'react'
import { ApiError, getCreditProfile } from '@/lib/api'
import type { ApplicantPreview, RuleTraceEntry } from '@/lib/types'
import { ErrorNotice } from './primitives'

const inr = (n: unknown) => (typeof n === 'number' ? `₹${Math.round(n).toLocaleString('en-IN')}` : '—')

function bureauBand(score: number): { label: string; color: string } {
  if (score >= 750) return { label: 'Excellent', color: '#2f9e6f' }
  if (score >= 700) return { label: 'Good', color: '#5aa845' }
  if (score >= 650) return { label: 'Fair', color: '#d4a22c' }
  if (score >= 600) return { label: 'Weak', color: '#d9772b' }
  return { label: 'Poor', color: '#ee7468' }
}

/** friendly names for the engineered feature keys the model returns */
function prettyFeature(f: string): string {
  return f.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

const OP: Record<string, string> = { LT: 'is below', LTE: 'is at most', GT: 'is above', GTE: 'is at least', EQ: 'equals', NEQ: 'is not', IN: 'is one of', NOT_IN: 'is not one of', IS_NULL: 'is missing', IS_NOT_NULL: 'is present' }
const num = (v: unknown) => (typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString('en-IN') : String(Number(v.toFixed(2)))) : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v))
const field = (f: string) => f.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

/** one plain sentence per fired rule, e.g. "Bureau score is 538, below the limit of 600 -> hard reject" */
function firedSentence(r: RuleTraceEntry): string {
  const limit = Object.values(r.threshold ?? {}).map((v) => num(v)).join(' / ')
  const verdict = r.outcome === 'HARD_REJECT' ? 'hard reject' : `needs ${r.severity ?? 'manual'} review`
  return `${field(r.field)} is ${num(r.actual_value)}, which ${OP[r.operator] ?? r.operator} ${limit} \u2192 ${verdict}`
}

export function CreditProfile({ applicationId, applicantId, rules, requestedAmount }: { applicationId: string; applicantId: string; rules?: RuleTraceEntry[] | null; requestedAmount?: number | null }) {
  const [data, setData] = useState<ApplicantPreview | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setData(null)
    setError(null)
    getCreditProfile(applicationId)
      .then((d) => { if (!cancelled) setData(d) })
      .catch((e) => { if (!cancelled) setError(e instanceof ApiError ? e.detail : 'Could not load the credit profile.') })
    return () => { cancelled = true }
  }, [applicationId])

  if (error) return <ErrorNotice message={error} />
  if (!data) return <div className="footer-note"><span><span className="live-dot" /> Loading credit profile…</span></div>

  const m = data.master_profile
  const b = data.bureau_data
  const score = typeof b?.bureau_score === 'number' ? (b.bureau_score as number) : null
  const band = score !== null ? bureauBand(score) : null
  const maxAbs = Math.max(0.0001, ...data.shap_top_contributions.map((c) => Math.abs(c.shap_value)))

  return (
    <article className="panel bento-cream" style={{ marginTop: 14 }}>
      <div className="panel-header">
        <div>
          <h2>Credit profile &amp; reasoning</h2>
          <p>{String(m.full_name ?? applicantId)} · {String(m.applicant_type ?? '')} · age {String(m.age ?? '—')} · {String(m.state_name ?? '')}</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 300px) 1fr', gap: 28, padding: '4px 22px 20px' }}>
        <div>
          <div style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>Bureau credit score</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '6px 0 10px' }}>
            <strong style={{ fontSize: 48, letterSpacing: '-.04em', color: band?.color }}>{score ?? '—'}</strong>
            {band && <span style={{ fontSize: 15, color: band.color, fontWeight: 600 }}>{band.label}</span>}
          </div>
          {score !== null && (
            <div style={{ position: 'relative', height: 6, borderRadius: 4, background: 'linear-gradient(90deg,#cf4a3c,#d9772b 35%,#d4a22c 55%,#5aa845 75%,#2f9e6f)' }}>
              <i style={{ position: 'absolute', top: -3, width: 3, height: 12, background: '#fff', borderRadius: 2, left: `${Math.min(100, Math.max(0, ((score - 300) / 600) * 100))}%` }} />
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--ink-secondary)', marginTop: 4 }}><span>300</span><span>900</span></div>

          <div className="decision-stats" style={{ marginTop: 18, gap: 18 }}>
            <div><span>Model risk</span><strong>{data.model_risk_score !== null ? `${(data.model_risk_score * 100).toFixed(1)}%` : '—'}</strong></div>
            <div><span>Risk grade</span><strong>{data.risk_grade ?? '—'}</strong></div>
          </div>
          <div className="decision-stats" style={{ marginTop: 14, gap: 18, paddingTop: 14 }}>
            <div><span>Monthly income</span><strong>{inr(m.declared_income_monthly)}</strong></div>
            <div><span>Requested</span><strong>{inr(requestedAmount ?? m.requested_loan_amount)}</strong></div>
          </div>
          {b && (
            <div className="decision-stats" style={{ marginTop: 14, gap: 18, paddingTop: 14 }}>
              <div><span>Active loans</span><strong>{String(b.active_loan_count ?? '—')}</strong></div>
              <div><span>Max DPD</span><strong>{String(b.max_dpd ?? '—')}</strong></div>
              <div><span>Card utilisation</span><strong>{typeof b.credit_card_utilization === 'number' ? `${Math.round((b.credit_card_utilization as number) * 100)}%` : '—'}</strong></div>
            </div>
          )}
        </div>

        <div>
          <div style={{ fontSize: 14, color: 'var(--ink-secondary)', marginBottom: 6 }}>Why this decision</div>
          {data.plain_english_explanation && <p style={{ margin: '0 0 14px', fontSize: 16, lineHeight: 1.55 }}>{data.plain_english_explanation}</p>}
          {(() => {
            const fired = (rules ?? []).filter((r) => r.condition_met === true)
            if (fired.length === 0) {
              return <p style={{ margin: '0 0 14px', fontSize: 15, color: 'var(--ink-secondary)' }}>No rule fired, so nothing blocked this application.</p>
            }
            return (
              <ul style={{ margin: '0 0 16px', paddingLeft: 18, fontSize: 15, lineHeight: 1.7 }}>
                {fired.map((r) => <li key={r.rule_code}>{firedSentence(r)}</li>)}
              </ul>
            )
          })()}
          {data.model_risk_score === null && (
            <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--ink-secondary)' }}>
              The ML model was not scored for this applicant because a hard-reject rule fired first (rules decide, ML only informs).
            </p>
          )}

          {data.shap_top_contributions.length > 0 && (
            <>
              <div style={{ fontSize: 14, color: 'var(--ink-secondary)', marginBottom: 8 }}>
                What drove the model score <span style={{ opacity: .7 }}>(red raises risk, green lowers it)</span>
              </div>
              {data.shap_top_contributions.map((c) => (
                <div key={c.feature} style={{ display: 'grid', gridTemplateColumns: '190px 1fr 70px', alignItems: 'center', gap: 10, fontSize: 14, padding: '3px 0' }}>
                  <span>{prettyFeature(c.feature)}</span>
                  <div style={{ position: 'relative', height: 8, background: 'var(--border-soft)', borderRadius: 4 }}>
                    <div style={{
                      position: 'absolute', top: 0, bottom: 0, borderRadius: 4,
                      width: `${(Math.abs(c.shap_value) / maxAbs) * 50}%`,
                      ...(c.shap_value >= 0 ? { left: '50%', background: '#cf4a3c' } : { right: '50%', background: '#2f9e6f' }),
                    }} />
                  </div>
                  <span style={{ textAlign: 'right', color: 'var(--ink-secondary)' }}>{c.value !== null ? Number(c.value.toFixed(2)) : '—'}</span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </article>
  )
}
