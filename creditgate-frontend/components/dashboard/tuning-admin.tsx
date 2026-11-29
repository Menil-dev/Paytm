'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import {
  ApiError, tuningEditWeight, tuningGetRecalibration, tuningGetWeights, tuningHistory, tuningPreview, tuningSetOffset,
  type TuningHistoryEntry, type TuningPreview, type TuningRecalGrade, type TuningWeight,
} from '@/lib/api'
import { ErrorNotice } from './primitives'

type Pipeline = 'INDIVIDUAL' | 'MSME'
const GRADES = ['A', 'B', 'C', 'D', 'E']

const FIELD_LABEL: Record<string, string> = {
  bureau_score: 'Bureau credit score', credit_utilization: 'Credit card utilisation', emi_to_inflow_ratio: 'EMI-to-inflow ratio',
  income_trend_itr: 'Income trend (ITR)', obligation_discrepancy: 'Declared vs actual obligations', asset_coverage_ratio: 'Asset coverage',
}
const label = (src: string) => FIELD_LABEL[src] ?? src.replace(/_/g, ' ')

const inputStyle: React.CSSProperties = { padding: '8px 10px', borderRadius: 8, border: '1px solid #2a3947', background: '#0d151d', color: '#e8eef4', fontSize: 15, width: 100 }

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="tablist" style={{ display: 'inline-flex', background: 'var(--surface-2)', borderRadius: 10, padding: 3, gap: 2 }}>
      {options.map(([v, l]) => (
        <button key={v} role="tab" aria-selected={value === v} type="button" onClick={() => onChange(v)}
          style={{ border: 0, cursor: 'pointer', padding: '7px 14px', borderRadius: 8, fontSize: 14, fontWeight: 600,
            background: value === v ? 'var(--accent-blue)' : 'transparent', color: value === v ? '#0a0a0b' : 'var(--ink-secondary)' }}>
          {l}
        </button>
      ))}
    </div>
  )
}

function Distribution({ p }: { p: TuningPreview }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Risk grade</th>{GRADES.map((g) => <th key={g}>{g}</th>)}</tr></thead>
        <tbody>
          {(['before', 'after'] as const).map((k) => (
            <tr key={k}><td className="muted-cell">{k === 'before' ? 'Now' : 'With your changes'}</td>
              {GRADES.map((g) => {
                const changed = p.before[g] !== p.after[g]
                return <td key={g} style={{ fontWeight: changed && k === 'after' ? 700 : 400, color: changed && k === 'after' ? 'var(--accent-blue)' : undefined }}>{p[k][g] ?? 0}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function describe(e: TuningHistoryEntry): string {
  const b = e.before as Record<string, unknown> | null, a = e.after as Record<string, unknown> | null
  if (e.entity_type === 'recalibration_offset' && a) {
    return `${e.entity_id.replace(':', ' · grade ')}: offset ${b ? Number(b.offset_value).toFixed(3) : 'new'} → ${Number(a.offset_value).toFixed(3)}${a.reason ? ` (${a.reason})` : ''}`
  }
  if (a) {
    const parts: string[] = []
    for (const k of ['weight', 'base_limit', 'reference_range']) if (b && b[k] !== a[k]) parts.push(`${k.replace('_', ' ')} ${b[k]} → ${a[k]}`)
    return `${e.entity_id}: ${parts.join(', ') || `created at weight ${a.weight}`}`
  }
  return e.entity_id
}

export function TuningAdmin() {
  const [section, setSection] = useState<'weights' | 'recal'>('weights')
  const [pipeline, setPipeline] = useState<Pipeline>('INDIVIDUAL')
  const [weights, setWeights] = useState<TuningWeight[]>([])
  const [limits, setLimits] = useState({ min: -5, max: 5 })
  const [recal, setRecal] = useState<Record<string, TuningRecalGrade[]>>({})
  const [offsetLimit, setOffsetLimit] = useState(0.3)
  const [history, setHistory] = useState<TuningHistoryEntry[]>([])
  const [wDraft, setWDraft] = useState<Record<string, { weight?: string; base_limit?: string; reference_range?: string }>>({})
  const [oDraft, setODraft] = useState<Record<string, string>>({}) // key `${pipeline}:${grade}`
  const [reason, setReason] = useState('')
  const [preview, setPreview] = useState<TuningPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [w, r, h] = await Promise.all([tuningGetWeights(), tuningGetRecalibration(), tuningHistory()])
      setWeights(w.weights); setLimits(w.limits); setRecal(r.pipelines); setOffsetLimit(r.limit); setHistory(h); setError(null)
    } catch (e) { setError(e instanceof ApiError ? e.detail : 'Could not load tuning data.') }
  }, [])
  useEffect(() => { load() }, [load])

  // drafts that actually differ from what is saved
  const changedWeights = useMemo(() => {
    const out: Record<string, { weight?: number; base_limit?: number; reference_range?: number }> = {}
    for (const w of weights) {
      const d = wDraft[w.field_code]; if (!d) continue
      const c: { weight?: number; base_limit?: number; reference_range?: number } = {}
      for (const k of ['weight', 'base_limit', 'reference_range'] as const) {
        const raw = d[k]; if (raw === undefined || raw === '' || Number.isNaN(Number(raw))) continue
        if (Number(raw) !== w[k]) c[k] = Number(raw)
      }
      if (Object.keys(c).length) out[w.field_code] = c
    }
    return out
  }, [weights, wDraft])

  const changedOffsets = useMemo(() => {
    const out: { pipeline: Pipeline; grade: string; value: number }[] = []
    for (const [key, raw] of Object.entries(oDraft)) {
      if (raw === '' || Number.isNaN(Number(raw))) continue
      const [pl, grade] = key.split(':') as [Pipeline, string]
      const current = recal[pl]?.find((g) => g.risk_grade === grade)?.offset ?? 0
      if (Number(raw) !== current) out.push({ pipeline: pl, grade, value: Number(raw) })
    }
    return out
  }, [oDraft, recal])

  const offsetsForApi = () => {
    const o: Record<string, Record<string, number>> = {}
    for (const c of changedOffsets) (o[c.pipeline] ??= {})[c.grade] = c.value
    return o
  }
  const nothingChanged = Object.keys(changedWeights).length === 0 && changedOffsets.length === 0
  const outOfRange = changedOffsets.some((c) => Math.abs(c.value) > offsetLimit) || Object.values(changedWeights).some((c) => c.weight !== undefined && (c.weight < limits.min || c.weight > limits.max))

  async function runPreview() {
    setBusy(true); setError(null); setDone(null)
    try { setPreview(await tuningPreview({ weights: changedWeights, offsets: offsetsForApi() })) }
    catch (e) { setError(e instanceof ApiError ? e.detail : 'Preview failed.') }
    finally { setBusy(false) }
  }

  async function apply() {
    if (changedOffsets.length && reason.trim().length < 5) { setError('Please give a reason (at least 5 characters) for the recalibration change. It is saved in the audit log.'); return }
    setBusy(true); setError(null)
    try {
      for (const [code, c] of Object.entries(changedWeights)) await tuningEditWeight(code, c)
      for (const c of changedOffsets) await tuningSetOffset({ pipeline: c.pipeline, risk_grade: c.grade, offset_value: c.value, reason: reason.trim() })
      setWDraft({}); setODraft({}); setReason(''); setPreview(null)
      setDone('Saved. New decisions and re-runs will use these settings. Existing decisions keep their saved result until re-run.')
      await load()
    } catch (e) { setError(e instanceof ApiError ? e.detail : 'Could not save.') }
    finally { setBusy(false) }
  }

  const shownWeights = weights.filter((w) => w.pipeline === pipeline)
  const grades = recal[pipeline] ?? []

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Model tuning</h1>
          <p>Adjust how the risk model behaves without retraining it. Admin only. Every change is versioned and audit-logged.</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
        <Seg value={section} onChange={(v) => { setSection(v); setPreview(null) }} options={[['weights', 'Scoring weights'], ['recal', 'Recalibration']]} />
        <Seg value={pipeline} onChange={(v) => { setPipeline(v); setPreview(null) }} options={[['INDIVIDUAL', 'Personal pipeline'], ['MSME', 'MSME pipeline']]} />
      </div>

      {error && <div style={{ marginBottom: 14 }}><ErrorNotice message={error} /></div>}
      {done && <div className="exception-banner" style={{ marginBottom: 14 }}><div><strong>{done}</strong></div></div>}

      {section === 'weights' && (
        <section className="panel bento-cream" style={{ padding: 22 }}>
          <h2 style={{ margin: '0 0 6px', fontSize: 20 }}>Scoring weights</h2>
          <p style={{ margin: '0 0 16px', color: 'var(--ink-secondary)', fontSize: 15, lineHeight: 1.55 }}>
            Each field below measures how far an applicant is from a safe limit, scaled to between -1 and +1. Multiplying by its weight and adding them up gives one risk signal that feeds the model.
            A higher weight makes that field matter more. Weights between {limits.min} and {limits.max} are accepted.
          </p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Field</th><th>Risk rises when</th><th>Safe limit</th><th>Full-effect range</th><th>Weight</th><th>Version</th></tr></thead>
              <tbody>
                {shownWeights.map((w) => {
                  const d = wDraft[w.field_code] ?? {}
                  const changed = !!changedWeights[w.field_code]
                  const set = (k: 'weight' | 'base_limit' | 'reference_range', v: string) => setWDraft((p) => ({ ...p, [w.field_code]: { ...p[w.field_code], [k]: v } }))
                  return (
                    <tr key={w.field_code} style={{ background: changed ? 'rgba(44,196,233,.08)' : undefined, cursor: 'default' }}>
                      <td><strong>{label(w.source_field)}</strong><span style={{ display: 'block', fontSize: 12, color: 'var(--ink-secondary)' }}>{w.field_code}</span></td>
                      <td>{w.direction === 'HIGHER_IS_RISK' ? 'value is higher' : 'value is lower'}</td>
                      <td><input aria-label={`${w.field_code} safe limit`} type="number" step="any" style={inputStyle} value={d.base_limit ?? w.base_limit} onChange={(e) => set('base_limit', e.target.value)} /></td>
                      <td><input aria-label={`${w.field_code} range`} type="number" step="any" min={0} style={inputStyle} value={d.reference_range ?? w.reference_range} onChange={(e) => set('reference_range', e.target.value)} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                          <input aria-label={`${w.field_code} weight slider`} type="range" min={limits.min} max={limits.max} step={0.1} value={Number(d.weight ?? w.weight)} onChange={(e) => set('weight', e.target.value)} style={{ width: 120 }} />
                          <input aria-label={`${w.field_code} weight`} type="number" step={0.1} style={{ ...inputStyle, width: 80 }} value={d.weight ?? w.weight} onChange={(e) => set('weight', e.target.value)} />
                        </div>
                      </td>
                      <td className="muted-cell">v{w.version}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {section === 'recal' && (
        <section className="panel bento-cream" style={{ padding: 22 }}>
          <h2 style={{ margin: '0 0 6px', fontSize: 20 }}>Recalibration offsets</h2>
          <p style={{ margin: '0 0 16px', color: 'var(--ink-secondary)', fontSize: 15, lineHeight: 1.55 }}>
            An offset is added to the model&apos;s risk probability for applicants in that grade before the final grade is set. Use it when the model&apos;s risk levels have drifted from reality,
            for example +0.05 makes everyone in the grade look 5 percentage points riskier, which can move them into a worse grade. Allowed range: ±{offsetLimit}. Set it back to 0 to undo.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            {grades.map((g) => {
              const key = `${pipeline}:${g.risk_grade}`
              const val = oDraft[key] ?? String(g.offset)
              const changed = changedOffsets.some((c) => c.pipeline === pipeline && c.grade === g.risk_grade)
              return (
                <div key={key} style={{ padding: 14, borderRadius: 12, border: `1px solid ${changed ? 'var(--accent-blue)' : 'var(--border-soft)'}`, background: 'var(--surface-2)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <strong style={{ fontSize: 26 }}>{g.risk_grade}</strong>
                    <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>risk {g.band_low.toFixed(2)}–{g.band_high.toFixed(2)}</span>
                  </div>
                  <label style={{ display: 'block', marginTop: 10, fontSize: 13, color: 'var(--ink-secondary)' }}>Offset
                    <input aria-label={`Grade ${g.risk_grade} offset`} type="number" step={0.01} min={-offsetLimit} max={offsetLimit} value={val}
                      onChange={(e) => setODraft((p) => ({ ...p, [key]: e.target.value }))} style={{ ...inputStyle, width: '100%', marginTop: 4 }} />
                  </label>
                </div>
              )
            })}
          </div>
          <label style={{ display: 'block', marginTop: 16, fontSize: 14, color: 'var(--ink-secondary)' }}>Reason for the change (saved in the audit log)
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Q4 incomes fell; observed defaults above predicted" style={{ ...inputStyle, width: '100%', marginTop: 6 }} />
          </label>
        </section>
      )}

      <div style={{ display: 'flex', gap: 10, margin: '16px 0', flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="ghost-button" type="button" onClick={runPreview} disabled={busy || nothingChanged || outOfRange}>{busy && <RefreshCw className="spin" />} Preview impact</button>
        <button className="primary-button" type="button" onClick={apply} disabled={busy || nothingChanged || outOfRange}>Apply changes</button>
        <span style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>
          {nothingChanged ? 'No unsaved changes.' : `${Object.keys(changedWeights).length} weight change(s), ${changedOffsets.length} offset change(s) pending.`}
          {outOfRange && ' A value is outside the allowed range.'}
        </span>
      </div>

      {preview && (
        <section className="panel bento-cream" style={{ padding: 22, marginBottom: 14 }}>
          <h2 style={{ margin: '0 0 6px', fontSize: 20 }}>Impact preview</h2>
          <p style={{ margin: '0 0 12px', color: 'var(--ink-secondary)', fontSize: 15 }}>
            Across the {preview.total} applications on record, {preview.moved.length === 0 ? 'none would change risk grade.' : `${preview.moved.length} would change risk grade.`} {preview.note}
          </p>
          <Distribution p={preview} />
          {preview.moved.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table>
                <thead><tr><th>Applicant</th><th>Grade</th><th>Risk probability</th></tr></thead>
                <tbody>{preview.moved.map((m) => (
                  <tr key={m.application_id} style={{ cursor: 'default' }}><td>{m.name}</td><td>{m.from} → <strong>{m.to}</strong></td><td>{(m.probability_before * 100).toFixed(1)}% → {(m.probability_after * 100).toFixed(1)}%</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="panel bento-cream" style={{ padding: 22 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 20 }}>Change history</h2>
        {history.length === 0 ? <p style={{ color: 'var(--ink-secondary)', fontSize: 15, margin: 0 }}>No changes yet.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>When</th><th>Who</th><th>Change</th></tr></thead>
              <tbody>{history.map((h, i) => (
                <tr key={i} style={{ cursor: 'default' }}>
                  <td className="muted-cell">{new Date(h.timestamp).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td className="muted-cell">{h.actor}</td>
                  <td style={{ whiteSpace: 'normal' }}>{describe(h)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
