'use client'

import { useEffect, useRef, useState } from 'react'
import { useRole } from '@/lib/role-context'
import { NAV_ITEMS, type NavKey } from './sidebar'

/** shown even when the notch is collapsed; everything else appears on hover / focus / touch */
const ESSENTIAL: NavKey[] = ['applications', 'personal', 'msme', 'exceptions']

/**
 * Notch-style top navigation: a small pill at the top centre with the essential
 * tabs (icons; the active one also shows its name). Hovering, focusing (keyboard)
 * or tapping (touch) grows it to show every tab with its label.
 */
export function NotchNav({
  active, setActive, exceptionCount,
}: {
  active: NavKey
  setActive: (k: NavKey) => void
  exceptionCount: number | null
}) {
  const { role } = useRole()
  const items = NAV_ITEMS.filter((i) => i.key !== 'tuning' || role === 'admin') // tuning is admin-only
  const [open, setOpen] = useState(false) // touch-driven expansion; mouse + keyboard use :hover / :focus-within in CSS
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  return (
    <nav
      ref={ref}
      className={`nav-notch ${open ? 'open' : ''}`}
      aria-label="Workspace"
      onPointerDown={(e) => { if (e.pointerType === 'touch') setOpen(true) }}
      onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); (document.activeElement as HTMLElement | null)?.blur() } }}
    >
      {items.map(({ key, label, icon: Icon }) => {
        const essential = ESSENTIAL.includes(key)
        const isActive = active === key
        return (
          <button
            key={key}
            type="button"
            className={`notch-item ${essential ? '' : 'notch-extra'} ${isActive ? 'active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            aria-label={label}
            title={label}
            onClick={() => { setActive(key); setOpen(false) }}
          >
            <Icon aria-hidden="true" />
            <span className="notch-label">{label}</span>
            {key === 'exceptions' && exceptionCount !== null && exceptionCount > 0 && <b className="notch-badge">{exceptionCount}</b>}
          </button>
        )
      })}
    </nav>
  )
}
