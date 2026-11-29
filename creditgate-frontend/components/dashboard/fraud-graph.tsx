'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, ShieldAlert } from 'lucide-react'
import { ApiError, getFraudGraph } from '@/lib/api'
import type { FraudGraph, FraudNode } from '@/lib/types'
import { ErrorNotice } from './primitives'
import { FraudGraph3D, type FlyTo } from './fraud-graph-3d'

const ROLE = {
  NORMAL: { fill: '#5b8fa5', label: 'Normal firm' },
  RING_MEMBER: { fill: '#ee7468', label: 'Circular-trading ring member' },
  SHELL_HUB: { fill: '#f0b24a', label: 'Shell hub (money passes through)' },
  HUB_SPOKE: { fill: '#e0884a', label: 'Pays and is paid by the hub' },
} as const
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`
const short = (g: string) => `${g.slice(0, 2)}···${g.slice(-4)}`

export function FraudGraphView() {
  const [data, setData] = useState<FraudGraph | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [onlySuspicious, setOnlySuspicious] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)   // gstin
  const [ringIdx, setRingIdx] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [flyTo, setFlyTo] = useState<FlyTo | null>(null)

  useEffect(() => { getFraudGraph().then(setData).catch((e) => setError(e instanceof ApiError ? e.detail : 'Could not load the transaction graph.')) }, [])

  if (error) return <ErrorNotice message={error} />
  if (!data) return <div className="footer-note"><span><span className="live-dot" /> Analysing the transaction network…</span></div>

  const byId = Object.fromEntries(data.nodes.map((n) => [n.gstin, n]))
  const sel = selected ? byId[selected] : null
  const v = data.validation
  const q = query.trim().toLowerCase()
  const matches = q ? data.nodes.filter((n) => `${n.name ?? ''} ${n.gstin} ${n.sector ?? ''}`.toLowerCase().includes(q)) : []
  const matchSet = new Set(matches.map((m) => m.gstin))

  function pickFirm(gstin: string) { setSelected(gstin); setQuery(''); setFlyTo({ id: gstin, nonce: Date.now() }) }

  return (
    <section className="panel bento-cream" style={{ padding: 22, marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: 20, display: 'flex', alignItems: 'center', gap: 8 }}><ShieldAlert size={20} /> Fraud network</h2>
          <p style={{ margin: 0, fontSize: 15, color: 'var(--ink-secondary)', maxWidth: 720, lineHeight: 1.5 }}>
            Who paid whom over UPI in the last {data.window_days} days. A genuine business pays and is paid by many different parties. Two patterns stand out:
            money going round in a circle between a few firms, and one account that everything passes through.
          </p>
        </div>
        <div role="group" aria-label="Which firms to show" style={{ display: 'inline-flex', background: 'var(--surface-2)', borderRadius: 10, padding: 3, gap: 2 }}>
          {([[false, 'All firms'], [true, 'Suspicious only']] as const).map(([val, label]) => (
            <button key={label} type="button" aria-pressed={onlySuspicious === val} onClick={() => setOnlySuspicious(val)}
              style={{ border: 0, cursor: 'pointer', padding: '7px 14px', borderRadius: 8, fontSize: 14, fontWeight: 600, background: onlySuspicious === val ? 'var(--accent-blue)' : 'transparent', color: onlySuspicious === val ? '#0a0a0b' : 'var(--ink-secondary)' }}>{label}</button>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', margin: '16px 0', fontSize: 15 }}>
        {[['Firms', data.stats.firms], ['Payments', data.stats.payments], ['Rings found', data.stats.rings_found], ['Shell hubs found', data.stats.hubs_found]].map(([l, n]) => (
          <div key={l as string}><div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{l}</div><strong style={{ fontSize: 24, color: (l as string).includes('found') && Number(n) > 0 ? '#ee7468' : undefined }}>{n}</strong></div>
        ))}
        {v && (
          <div style={{ marginLeft: 'auto', maxWidth: 420, fontSize: 13, lineHeight: 1.5, color: 'var(--ink-secondary)', border: '1px dashed var(--border-soft)', borderRadius: 10, padding: '8px 12px' }}>
            <strong style={{ color: 'var(--ink-primary)' }}>Detector check:</strong> found {v.ring_members_found} of {v.planted_ring_members} planted ring members and {v.hubs_found} of {v.planted_hubs} planted hub, with {v.false_flags} false flag{v.false_flags === 1 ? '' : 's'}. {v.note}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <div style={{ position: 'relative', flex: '1 1 320px', maxWidth: 480 }}>
          <Search size={16} aria-hidden="true" style={{ position: 'absolute', left: 12, top: 12, opacity: 0.7 }} />
          <input aria-label="Search firms in the network" role="combobox" aria-expanded={matches.length > 0} value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && matches[0]) pickFirm(matches[0].gstin); if (e.key === 'Escape') setQuery('') }}
            placeholder="Search a firm by name, GSTIN or sector…"
            style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: 10, border: '1px solid #2a3947', background: '#0d151d', color: '#e8eef4', fontSize: 15 }} />
          {q && (
            <div role="listbox" style={{ position: 'absolute', zIndex: 5, top: '110%', left: 0, right: 0, background: '#161616', border: '1px solid var(--border-soft)', borderRadius: 10, boxShadow: '0 14px 30px -12px rgba(0,0,0,.8)', maxHeight: 280, overflowY: 'auto' }}>
              {matches.length === 0 && <div style={{ padding: '10px 14px', fontSize: 14, color: 'var(--ink-secondary)' }}>No firm matches &quot;{query}&quot;.</div>}
              {matches.slice(0, 8).map((m) => (
                <button key={m.gstin} role="option" aria-selected={false} type="button" onClick={() => pickFirm(m.gstin)}
                  style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%', boxSizing: 'border-box', padding: '9px 14px', borderTop: '1px solid var(--border-soft)' }}>
                  <span style={{ fontSize: 15 }}>{m.name ?? m.gstin}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-secondary)' }}>{m.gstin} · {ROLE[m.role].label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div style={{ background: '#0a0a0b', border: '1px solid var(--border-soft)', borderRadius: 14, overflow: 'hidden' }}>
        <FraudGraph3D nodes={data.nodes} edges={data.edges} rings={data.rings} onlySuspicious={onlySuspicious}
          selected={selected} ringIdx={ringIdx} matches={q ? matchSet : null} flyTo={flyTo} onSelect={setSelected} />
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', padding: '10px 14px', borderTop: '1px solid var(--border-soft)', fontSize: 13, color: 'var(--ink-secondary)' }}>
            {(Object.keys(ROLE) as (keyof typeof ROLE)[]).map((k) => (
              <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i style={{ width: 11, height: 11, borderRadius: '50%', background: ROLE[k].fill, display: 'inline-block' }} />{ROLE[k].label}</span>
            ))}
            <span>Arrows point from payer to receiver.</span>
          </div>

      </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 18, alignItems: 'start' }}>
          {sel && (
            <div style={{ border: '1px solid var(--accent-blue)', borderRadius: 12, padding: 14, background: 'rgba(44,196,233,.06)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ fontSize: 16 }}>{sel.name ?? sel.gstin}</strong>
                <button type="button" className="text-button" onClick={() => setSelected(null)}>Close</button>
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-secondary)', margin: '2px 0 8px' }}>{sel.gstin} · {ROLE[sel.role].label}</div>
              <div style={{ fontSize: 14, lineHeight: 1.7 }}>
                Sector: {sel.sector ?? '—'}<br />
                Declared yearly turnover: {sel.turnover_annual ? inr(sel.turnover_annual) : '—'}<br />
                Paid out: {inr(sel.outflow)} · Received: {inr(sel.inflow)}<br />
                Trades with {sel.partners} other firm{sel.partners === 1 ? '' : 's'}
              </div>
            </div>
          )}

          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Circular-trading rings ({data.rings.length})</h3>
            {data.rings.length === 0 && <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>None found.</p>}
            {data.rings.map((r, i) => (
              <button key={i} type="button" aria-pressed={ringIdx === i} onClick={() => setRingIdx(ringIdx === i ? null : i)}
                style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%', boxSizing: 'border-box', border: `1px solid ${ringIdx === i ? '#ee7468' : 'var(--border-soft)'}`, borderRadius: 12, padding: 12, marginBottom: 8, background: 'var(--surface-2)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 15 }}>{r.members.length} firms in a loop</strong>
                  <span style={{ fontSize: 14, fontWeight: 700, color: '#ee7468' }}>{Math.round(r.confidence * 100)}% confidence</span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--ink-secondary)', margin: '4px 0' }}>{r.members.map((m) => (byId[m]?.name ?? m).replace(/’s .* business$/, '')).join(' → ')} → back</div>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.6, color: 'var(--ink-secondary)' }}>{r.evidence.map((e) => <li key={e}>{e}</li>)}</ul>
                <div style={{ fontSize: 13, marginTop: 6, color: 'var(--accent-blue)' }}>{ringIdx === i ? 'Showing on the graph. Click to clear.' : 'Click to show on the graph'}</div>
              </button>
            ))}
          </div>

          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Shell hubs ({data.hubs.length})</h3>
            {data.hubs.length === 0 && <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>None found.</p>}
            {data.hubs.map((h) => (
              <button key={h.gstin} type="button" onClick={() => setSelected(h.gstin)}
                style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%', boxSizing: 'border-box', border: '1px solid var(--border-soft)', borderRadius: 12, padding: 12, marginBottom: 8, background: 'var(--surface-2)' }}>
                <strong style={{ fontSize: 15 }}>{byId[h.gstin]?.name ?? h.gstin}</strong>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.6, color: 'var(--ink-secondary)' }}>{h.evidence.map((e) => <li key={e}>{e}</li>)}</ul>
              </button>
            ))}
          </div>
        </div>
      <p style={{ margin: '14px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>
        Demo data: a synthetic UPI network with one ring and one hub planted in it. A flag is a reason for a person to look, not a verdict.
      </p>
    </section>
  )
}
