import { useEffect, useState } from 'react'
import { getApplicantNames } from '@/lib/api'

/** Resolves applicant_id -> full name for tables that only hold ids. Falls back to the id until (or unless) a name resolves. */
export function useApplicantNames(ids: string[]): (id: string) => string {
  const [names, setNames] = useState<Record<string, string>>({})
  const key = Array.from(new Set(ids)).sort().join(',')

  useEffect(() => {
    const missing = key.split(',').filter((id) => id && !(id in names))
    if (missing.length === 0) return
    let cancelled = false
    getApplicantNames(missing)
      .then((res) => { if (!cancelled) setNames((prev) => ({ ...prev, ...res })) })
      .catch(() => {})
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (id: string) => names[id] ?? id
}
