'use client'

import { useEffect, useState } from 'react'
import { Check, GitBranch, Layers, RefreshCw, X } from 'lucide-react'
import { ApiError, listRules, patchRule } from '@/lib/api'
import type { ApplicantPipeline, RuleResponse } from '@/lib/types'
import { useRole } from '@/lib/role-context'
import { Pill, ErrorNotice } from './primitives'

/**
 * Rule.value is always a dict, e.g. {"threshold": 700} or {"threshold": true},
 * never a raw scalar (src/db/models.py: "numeric/string/list, operator-dependent").
 * The seeded rules in this project consistently use a single "threshold" key,
 * so the editor exposes that key specifically rather than a generic JSON blob --
 * simpler for the live-demo threshold-edit flow, and if a rule's value dict ever
 * uses a different key shape, raw JSON is still there as the escape hatch below.
 */
function extractThresholdValue(value: Record<string, unknown>): string {
  if ('threshold' in value) return JSON.stringify(value.threshold)
  return JSON.stringify(value)
}

function buildValuePatch(original: Record<string, unknown>, rawInput: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawInput)
  } catch {
    parsed = rawInput // not valid JSON -- treat as a raw string threshold
  }
  if ('threshold' in original) return { ...original, threshold: parsed }
  return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : { threshold: parsed }
}

type ThresholdKind = 'boolean' | 'number' | 'string' | 'raw'

function thresholdKind(value: Record<string, unknown>): ThresholdKind {
  if (!('threshold' in value)) return 'raw'
  const t = value.threshold
  if (typeof t === 'boolean') return 'boolean'
  if (typeof t === 'number') return 'number'
  if (typeof t === 'string') return 'string'
  return 'raw'
}

/** Fixed choices for string-valued thresholds (matches the bands in src/features/engine.py). */
const STRING_OPTIONS: Record<string, string[]> = {
  cash_flow_volatility_band: ['low', 'moderate', 'high'],
}

/** Slider bounds per field. Unknown numeric fields fall back to a range derived from the current value. */
const NUMERIC_RANGES: Record<string, { min: number; max: number; step: number }> = {
  credit_utilization: { min: 0, max: 1, step: 0.01 },
  emi_to_inflow_ratio: { min: 0, max: 1, step: 0.01 },
  income_trend_itr: { min: -1, max: 1, step: 0.01 },
  bureau_score: { min: 300, max: 900, step: 1 },
  business_vintage_months: { min: 0, max: 120, step: 1 },
  requested_loan_amount: { min: 0, max: 20_000_000, step: 50_000 },
}

function rangeFor(field: string, current: number) {
  const known = NUMERIC_RANGES[field]
  if (known) return known
  if (current >= 0 && current <= 1) return { min: 0, max: 1, step: 0.01 }
  const magnitude = Math.max(Math.abs(current), 1)
  const step = magnitude >= 1000 ? Math.pow(10, Math.floor(Math.log10(magnitude)) - 2) : 1
  return { min: 0, max: Math.ceil(magnitude * 3), step }
}

function isValidNumber(text: string): boolean {
  return text.trim() !== '' && Number.isFinite(Number(text))
}

function canSave(rule: RuleResponse, text: string): boolean {
  return thresholdKind(rule.value) === 'number' ? isValidNumber(text) : true
}

// Explicit colors: the dashboard's inherited text color is light, and native dropdown lists open on a white background (white-on-white otherwise).
const CONTROL_STYLE = { padding: '7px 10px', borderRadius: 7, border: '1px solid #b7b4b1', fontSize: 14, color: '#171314', backgroundColor: '#ffffff', colorScheme: 'light' } as const
const OPTION_STYLE = { color: '#171314', backgroundColor: '#ffffff' } as const

/** Picks the right control for a rule's threshold: dropdown for true/false and fixed choices, text box + slider for numbers. */
function ThresholdEditor({ rule, value, onChange }: { rule: RuleResponse; value: string; onChange: (v: string) => void }) {
  const kind = thresholdKind(rule.value)

  if (kind === 'boolean') {
    return (
      <select value={value === 'true' ? 'true' : 'false'} onChange={(e) => onChange(e.target.value)} style={{ ...CONTROL_STYLE, width: 120 }} aria-label="Threshold value" autoFocus>
        <option value="true" style={OPTION_STYLE}>True</option>
        <option value="false" style={OPTION_STYLE}>False</option>
      </select>
    )
  }

  if (kind === 'string' && STRING_OPTIONS[rule.field]) {
    const options = STRING_OPTIONS[rule.field]
    const all = options.includes(value) ? options : [value, ...options]
    return (
      <select value={value} onChange={(e) => onChange(e.target.value)} style={{ ...CONTROL_STYLE, width: 140 }} aria-label="Threshold value" autoFocus>
        {all.map((o) => <option key={o} value={o} style={OPTION_STYLE}>{o}</option>)}
      </select>
    )
  }

  if (kind === 'number') {
    const valid = isValidNumber(value)
    const num = Number(value)
    const range = rangeFor(rule.field, valid ? num : Number(rule.value.threshold))
    const decimals = range.step < 1 ? (String(range.step).split('.')[1]?.length ?? 0) : 0
    const sliderValue = valid ? Math.min(Math.max(num, range.min), range.max) : range.min
    return (
      <>
        <input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Threshold value"
          aria-invalid={!valid}
          style={{ ...CONTROL_STYLE, width: 110, borderColor: valid ? '#b7b4b1' : '#c0392b' }}
          autoFocus
        />
        <input
          type="range"
          min={range.min}
          max={range.max}
          step={range.step}
          value={sliderValue}
          onChange={(e) => onChange(String(Number(Number(e.target.value).toFixed(decimals))))}
          aria-label="Adjust threshold"
          style={{ width: 180, accentColor: '#1a6fd1' }}
        />
        <span style={{ fontSize: 13, color: 'var(--ink-secondary)', whiteSpace: 'nowrap' }}>
          {range.min.toLocaleString('en-IN')} to {range.max.toLocaleString('en-IN')}
        </span>
      </>
    )
  }

  return <input value={value} onChange={(e) => onChange(e.target.value)} aria-label="Threshold value" style={{ ...CONTROL_STYLE, width: 160 }} autoFocus />
}

export function RulesAdmin() {
  const [pipeline, setPipeline] = useState<ApplicantPipeline>('INDIVIDUAL')
  const [rules, setRules] = useState<RuleResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editingCode, setEditingCode] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const { role } = useRole()

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const res = await listRules(pipeline)
      setRules(res)
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Could not load rules.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipeline])

  function startEdit(rule: RuleResponse) {
    setEditingCode(rule.rule_code)
    setEditValue(thresholdKind(rule.value) === 'string' ? String(rule.value.threshold) : extractThresholdValue(rule.value))
    setSaveError(null)
  }

  async function saveEdit(rule: RuleResponse) {
    setSaving(true)
    setSaveError(null)
    try {
      const updated = await patchRule(rule.rule_code, {
        edited_by: role ?? 'unknown',
        value: buildValuePatch(rule.value, editValue),
      })
      setRules((prev) => prev.map((r) => (r.rule_code === updated.rule_code ? updated : r)))
      setEditingCode(null)
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.detail : 'Could not save that edit.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Rule engine</h1>
          <p>Live, versioned thresholds. Editing here is what &quot;Re-run decision&quot; on the Decision panel reacts to.</p>
        </div>
        <div className="heading-actions">
          <div className="range-toggle">
            {(['INDIVIDUAL', 'MSME'] as ApplicantPipeline[]).map((p) => (
              <button key={p} className={pipeline === p ? 'selected' : ''} onClick={() => setPipeline(p)} type="button">
                {p}
              </button>
            ))}
          </div>
          <button className="ghost-button" onClick={load} type="button">
            <RefreshCw /> Refresh
          </button>
        </div>
      </div>

      {error && <ErrorNotice message={error} onRetry={load} />}

      {loading && !error ? (
        <div className="footer-note"><span><span className="live-dot" /> Loading rules…</span></div>
      ) : (
        <section className="panel rule-list bento-cream" style={{ width: '100%' }}>
          <div className="panel-header">
            <div>
              <h2>Active rules — {pipeline}</h2>
              <p>Sorted by priority. Compound conditions share a rule_group (implicitly AND&apos;d).</p>
            </div>
            <span className="icon-badge"><Layers /></span>
          </div>

          {rules.map((rule) => {
            const isEditing = editingCode === rule.rule_code
            return (
              <div className="rule-row" key={rule.id} style={{ alignItems: isEditing ? 'flex-start' : 'center' }}>
                <div className="rule-icon"><GitBranch /></div>
                <div style={{ flex: 1 }}>
                  <strong>{rule.rule_code}</strong>
                  <span>
                    {rule.field} {rule.operator} · v{rule.version} · {rule.outcome}
                    {rule.severity ? ` / ${rule.severity}` : ''} · priority {rule.priority} · group {rule.rule_group}
                  </span>
                  {isEditing ? (
                    <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <ThresholdEditor rule={rule} value={editValue} onChange={setEditValue} />
                      <button className="icon-button" onClick={() => saveEdit(rule)} disabled={saving || !canSave(rule, editValue)} type="button" aria-label="Save">
                        {saving ? <RefreshCw className="spin" /> : <Check />}
                      </button>
                      <button className="icon-button" onClick={() => setEditingCode(null)} disabled={saving} type="button" aria-label="Cancel">
                        <X />
                      </button>
                    </div>
                  ) : (
                    saveError && editingCode === null && null
                  )}
                </div>
                {!isEditing && (
                  <>
                    <Pill status={rule.outcome === 'HARD_REJECT' ? 'Exception' : 'Review'} label={JSON.stringify(rule.value)} />
                    <button className="ghost-button" onClick={() => startEdit(rule)} type="button" style={{ padding: '7px 10px' }}>
                      Edit
                    </button>
                  </>
                )}
              </div>
            )
          })}

          {saveError && (
            <div style={{ padding: '0 19px 16px' }}>
              <ErrorNotice message={saveError} />
            </div>
          )}

          {!loading && rules.length === 0 && !error && (
            <div style={{ padding: '20px 19px', fontSize: 14, color: 'var(--ink-secondary)' }}>No active rules for {pipeline}.</div>
          )}
        </section>
      )}
    </>
  )
}
