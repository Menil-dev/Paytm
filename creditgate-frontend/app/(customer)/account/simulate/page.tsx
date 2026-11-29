'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw, Sparkles } from 'lucide-react'
import { CustomerShell } from '@/components/customer/shell'
import { Notice, inr } from '@/components/customer/kit'
import { TONE } from '@/components/customer/status'
import { CustomerApiError, getScenarios, getSimulatorSetup, runEvents, runSimulation, type Lever, type ScenarioSetup, type SimulationResult, type SimulatorSetup } from '@/lib/customer-api'

const fmt = (l: Lever, v: number) => (l.unit === '₹' ? inr(v) : l.unit === '%' ? `${v}%` : `${v}${l.unit === 'months' ? (v === 1 ? ' month' : ' months') : ''}`)

function Gauge({ actual, simulated }: { actual: number | null; simulated: number | null }) {
  const pos = (v: number | null) => (v === null ? 0 : Math.min(100, Math.max(0, ((v - 300) / 600) * 100)))
  return (
    <div style={{ position: 'relative', height: 10, borderRadius: 5, background: 'linear-gradient(90deg,#cf4a3c,#d9772b 35%,#d4a22c 55%,#5aa845 75%,#2f9e6f)', margin: '18px 0 6px' }}>
      <i title="Your real score" style={{ position: 'absolute', top: -5, width: 4, height: 20, background: '#fff', borderRadius: 2, left: `${pos(actual)}%`, transform: 'translateX(-50%)' }} />
      <i title="Simulated score" style={{ position: 'absolute', top: -7, width: 14, height: 24, border: '2px dashed #2cc4e9', borderRadius: 4, background: 'rgba(10,10,11,.55)', left: `${pos(simulated)}%`, transform: 'translateX(-50%)', transition: 'left .4s cubic-bezier(.22,1,.36,1)' }} />
    </div>
  )
}

function Body() {
  const [setup, setSetup] = useState<SimulatorSetup | null>(null)
  const [values, setValues] = useState<Record<string, number>>({})
  const [result, setResult] = useState<SimulationResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)
  const [mode, setMode] = useState<'events' | 'score'>('events')
  const [scenarios, setScenarios] = useState<ScenarioSetup | null>(null)
  const [picked, setPicked] = useState<{ id: string; params: Record<string, number> }[]>([])

  useEffect(() => { getScenarios().then(setScenarios).catch(() => {}) }, [])

  useEffect(() => {
    getSimulatorSetup()
      .then((s) => { setSetup(s); setValues(Object.fromEntries(s.levers.map((l) => [l.id, l.current]))) })
      .catch((e) => setError(e instanceof CustomerApiError ? e.message : 'Could not load the simulator.'))
  }, [])

  // only levers the person actually moved are sent
  const changes = useMemo(() => {
    const out: Record<string, number> = {}
    for (const l of setup?.levers ?? []) if (values[l.id] !== undefined && values[l.id] !== l.current) out[l.id] = values[l.id]
    return out
  }, [setup, values])
  const nChanges = mode === 'score' ? Object.keys(changes).length : picked.length

  const run = useCallback(async (c: Record<string, number>, ev: { id: string; params: Record<string, number> }[], m: 'events' | 'score') => {
    const mine = ++seq.current
    try {
      const r = m === 'events' ? await runEvents(ev) : await runSimulation(c)
      if (mine === seq.current) setResult(r)
    } catch (e) { if (mine === seq.current) setError(e instanceof CustomerApiError ? e.message : 'Simulation failed.') }
  }, [])

  useEffect(() => {
    if (!setup) return
    const t = setTimeout(() => run(changes, picked, mode), 220)
    return () => clearTimeout(t)
  }, [changes, picked, mode, setup, run])

  const toggleEvent = (id: string, defaults: Record<string, number>) =>
    setPicked((p) => (p.some((x) => x.id === id) ? p.filter((x) => x.id !== id) : [...p, { id, params: defaults }]))
  const setParam = (id: string, k: string, v: number) => setPicked((p) => p.map((x) => (x.id === id ? { ...x, params: { ...x.params, [k]: v } } : x)))
  const modeLabel = scenarios?.mode === 'business' ? 'Business changes' : scenarios?.mode === 'personal and work' ? 'Personal & work changes' : 'Personal changes'
  const reset = () => { setPicked([]); setValues(Object.fromEntries((setup?.levers ?? []).map((l) => [l.id, l.current]))) }
  const apply = (preset: Record<string, number>) => { setMode('score'); setValues((v) => ({ ...Object.fromEntries((setup?.levers ?? []).map((l) => [l.id, l.current])), ...preset })) }

  if (error && !setup) return <Notice>{error}</Notice>
  if (!setup) return <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>

  const actual = setup.actual_score
  const sim = result?.simulated_score ?? actual
  const delta = result?.delta ?? 0
  const simTone = TONE[(result?.band_simulated.tone ?? setup.band.tone)].color
  const actualTone = TONE[setup.band.tone].color

  const kindColor = { positive: '#2f9e6f', negative: '#ee7468', neutral: '#d4a22c' } as const
  const kindLabel = { positive: 'Usually helps', negative: 'Usually hurts', neutral: 'Depends' } as const

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>What if…?</h1>
          <p>Try changes and see roughly how your score would move. This is a simulation: your real score and any applications stay exactly as they are.</p>
        </div>
      </div>

      <div role="tablist" style={{ display: 'inline-flex', background: 'var(--surface-2)', borderRadius: 10, padding: 3, gap: 2, marginBottom: 20 }}>
        {([['events', modeLabel], ['score', 'How the score works']] as const).map(([v, l]) => (
          <button key={v} role="tab" aria-selected={mode === v} type="button" onClick={() => setMode(v)}
            style={{ border: 0, cursor: 'pointer', padding: '9px 18px', borderRadius: 8, fontSize: 15, fontWeight: 600,
              background: mode === v ? 'var(--accent-blue)' : 'transparent', color: mode === v ? '#0a0a0b' : 'var(--ink-secondary)' }}>{l}</button>
        ))}
      </div>

      {mode === 'score' && setup.suggestions.length > 0 && (
        <>
          <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>Best ways to improve your score</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12, marginBottom: 26 }}>
            {setup.suggestions.map((s) => (
              <div key={s.title} className="panel bento-navy" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ fontSize: 22, fontWeight: 700, color: '#2f9e6f' }}>+{s.estimated_gain} points <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--ink-secondary)' }}>(estimate)</span></span>
                <strong style={{ fontSize: 16 }}>{s.title}</strong>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>{s.how}</p>
                <button type="button" className="ghost-button" onClick={() => apply(s.preset)} style={{ marginTop: 'auto', justifyContent: 'center' }}><Sparkles /> Try this</button>
              </div>
            ))}
          </div>
        </>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.25fr) minmax(300px, 1fr)', gap: 22, alignItems: 'start' }}>
        {mode === 'events' ? (
          <section className="panel bento-navy" style={{ padding: 22 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>{scenarios?.mode === 'business' ? 'What might happen to your business?' : 'What might happen in your life?'}</h2>
              <button type="button" className="text-button" onClick={reset} disabled={picked.length === 0}><RotateCcw /> Reset</button>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 15, color: 'var(--ink-secondary)' }}>Pick one or more. They build on each other in the order you pick them.</p>
            {!scenarios && <div className="footer-note"><span><span className="live-dot" /> Loading…</span></div>}
            <div style={{ display: 'grid', gap: 10 }}>
              {scenarios?.events.map((e) => {
                const sel = picked.find((x) => x.id === e.id)
                const order = picked.findIndex((x) => x.id === e.id) + 1
                return (
                  <div key={e.id} style={{ borderRadius: 12, border: `1px solid ${sel ? '#2cc4e9' : 'var(--border-soft)'}`, background: sel ? 'rgba(44,196,233,.08)' : 'var(--surface-2)', padding: 14 }}>
                    <button type="button" aria-pressed={!!sel} onClick={() => toggleEvent(e.id, Object.fromEntries(e.params.map((p) => [p.id, p.default])))}
                      style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
                        <strong style={{ fontSize: 16 }}>{sel ? `${order}. ` : ''}{e.title}</strong>
                        <span style={{ fontSize: 12, fontWeight: 600, color: kindColor[e.kind], whiteSpace: 'nowrap' }}>{kindLabel[e.kind]}</span>
                      </div>
                      <div style={{ fontSize: 14, color: 'var(--ink-secondary)', marginTop: 4, lineHeight: 1.5 }}>{e.description}</div>
                    </button>
                    {sel && e.params.map((p) => {
                      const v = sel.params[p.id] ?? p.default
                      const shown = p.unit === '₹' ? inr(v) : p.unit === '%' ? `${v}%` : `${v}${p.unit ? ' ' + p.unit : ''}`
                      return (
                        <div key={p.id} style={{ marginTop: 12 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                            <label htmlFor={`${e.id}-${p.id}`}>{p.label}</label><strong style={{ color: 'var(--accent-blue)' }}>{shown}</strong>
                          </div>
                          <input id={`${e.id}-${p.id}`} type="range" min={p.min} max={p.max} step={p.step} value={v}
                            onChange={(ev) => setParam(e.id, p.id, Number(ev.target.value))} style={{ width: '100%', accentColor: '#2cc4e9', marginTop: 6 }} />
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </section>
        ) : (
        <section className="panel bento-navy" style={{ padding: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>Change something</h2>
            <button type="button" className="text-button" onClick={reset} disabled={nChanges === 0}><RotateCcw /> Reset</button>
          </div>
          {setup.levers.filter((l) => !(l as Lever & { hidden?: boolean }).hidden).map((l) => {
            const v = values[l.id] ?? l.current
            const changed = v !== l.current
            return (
              <div key={l.id} style={{ padding: '16px 0', borderTop: '1px solid var(--border-soft)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
                  <label htmlFor={`lv-${l.id}`} style={{ fontSize: 16, fontWeight: 600 }}>{l.label}</label>
                  <span style={{ fontSize: 16, fontWeight: 700, color: changed ? 'var(--accent-blue)' : 'inherit' }}>{fmt(l, v)}</span>
                </div>
                <input id={`lv-${l.id}`} type="range" min={l.min} max={l.max} step={l.step} value={v}
                  onChange={(e) => setValues((p) => ({ ...p, [l.id]: Number(e.target.value) }))}
                  style={{ width: '100%', marginTop: 10, accentColor: '#2cc4e9' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--ink-secondary)', marginTop: 2 }}>
                  <span>Now: {fmt(l, l.current)}</span>
                  {changed && <button type="button" className="text-button" style={{ fontSize: 13 }} onClick={() => setValues((p) => ({ ...p, [l.id]: l.current }))}>Undo</button>}
                </div>
                <p style={{ margin: '6px 0 0', fontSize: 14, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>{l.help}</p>
              </div>
            )
          })}
        </section>
        )}

        <aside className="panel bento-navy" style={{ padding: 22, position: 'sticky', top: 84 }} aria-live="polite">
          <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Your real score</div>
              <strong style={{ fontSize: 40, letterSpacing: '-.03em', color: actualTone }}>{actual ?? '—'}</strong>
              <div style={{ fontSize: 13, color: actualTone, fontWeight: 600 }}>{setup.band.label}</div>
            </div>
            <div style={{ padding: '10px 16px', border: '2px dashed #2cc4e9', borderRadius: 12, opacity: nChanges ? 1 : 0.6 }}>
              <div style={{ fontSize: 13, color: '#2cc4e9', fontWeight: 700, letterSpacing: '.04em' }}>SIMULATION</div>
              <strong style={{ fontSize: 40, letterSpacing: '-.03em', color: simTone }}>{sim ?? '—'}</strong>
              <div style={{ fontSize: 14, fontWeight: 700, color: delta > 0 ? '#2f9e6f' : delta < 0 ? '#ee7468' : 'var(--ink-secondary)' }}>
                {nChanges === 0 ? 'Nothing selected yet' : `${delta > 0 ? '+' : ''}${delta} points`}
              </div>
            </div>
          </div>
          <Gauge actual={actual} simulated={sim} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-secondary)' }}><span>300</span><span>900</span></div>

          {nChanges > 0 && result?.what_changed && result.what_changed.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>What would be different</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.7, color: 'var(--ink-secondary)' }}>{result.what_changed.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>
          )}

          {mode === 'events' && result?.per_event && result.per_event.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Event by event</div>
              {result.per_event.map((e) => (
                <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 15, padding: '6px 0', borderTop: '1px solid var(--border-soft)' }}>
                  <span>{e.title}</span>
                  {e.points === 0
                    ? <span style={{ color: 'var(--ink-secondary)', fontSize: 13, textAlign: 'right' }}>no direct change</span>
                    : <strong style={{ color: e.points > 0 ? '#2f9e6f' : '#ee7468' }}>{e.points > 0 ? '+' : ''}{e.points}</strong>}
                </div>
              ))}
              {result.per_event.some((e) => e.points === 0) && (
                <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                  &quot;No direct change&quot; means credit scores do not look at income directly, so this alone would not move your score while your loan payments stay manageable. It still matters when a lender checks what you can afford, and it can affect the events that follow.
                </p>
              )}
            </div>
          )}

          {mode === 'score' && result && result.breakdown.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Where the change comes from</div>
              {result.breakdown.map((b) => (
                <div key={b.key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, padding: '6px 0', borderTop: '1px solid var(--border-soft)' }}>
                  <span>{b.title}</span>
                  <strong style={{ color: b.points > 0 ? '#2f9e6f' : '#ee7468' }}>{b.points > 0 ? '+' : ''}{b.points}</strong>
                </div>
              ))}
            </div>
          )}
          <p style={{ margin: '16px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
            {result?.disclaimer ?? 'An estimate of direction and rough size, not a promise. Your real score and applications are not changed.'}
          </p>
          {error && <div style={{ marginTop: 10 }}><Notice>{error}</Notice></div>}
        </aside>
      </div>
    </>
  )
}

export default function SimulatePage() {
  return <CustomerShell width={1100}><Body /></CustomerShell>
}
