import { resolveApiBase } from '@/lib/api'

const TOKEN_KEY = 'creditgate.customerToken'

export class CustomerApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status; this.name = 'CustomerApiError' }
}

export const tokenStore = {
  get: () => (typeof window === 'undefined' ? null : window.localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => window.localStorage.setItem(TOKEN_KEY, t),
  clear: () => window.localStorage.removeItem(TOKEN_KEY),
}

/** turns FastAPI's 422 list ("Value error, PAN must look like ...") into one readable sentence */
function readableDetail(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail
      .map((d: { loc?: unknown[]; msg?: string }) => {
        const field = Array.isArray(d.loc) ? String(d.loc[d.loc.length - 1] ?? '').replace(/_/g, ' ') : ''
        const msg = (d.msg ?? '').replace(/^Value error, /, '')
        return field && !msg.toLowerCase().includes(field.toLowerCase()) ? `${field}: ${msg}` : msg
      })
      .filter(Boolean)
      .join('. ')
  }
  return fallback
}

export async function apiCall<T>(path: string, options: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const token = tokenStore.get()
  if (options.auth !== false && token) headers.Authorization = `Bearer ${token}`
  let res: Response
  try {
    res = await fetch(`${resolveApiBase()}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new CustomerApiError(0, 'We could not reach the server. Please check your connection and try again.')
  }
  if (!res.ok) {
    let detail: unknown = null
    try { detail = (await res.json())?.detail } catch { /* not JSON */ }
    throw new CustomerApiError(res.status, readableDetail(detail, 'Something went wrong. Please try again.'))
  }
  return res.json() as Promise<T>
}

export const customerFetch = <T,>(path: string, options: { method?: string; body?: unknown; auth?: boolean } = {}) => apiCall<T>(`/customer${path}`, options)

// ---- types -----------------------------------------------------------------
export interface CustomerPublic { id: string; full_name: string; mobile: string; applicant_type: 'SALARIED' | 'SELF_EMPLOYED' | 'MSME' | 'INVESTOR' | 'INSURER' }
export interface SessionResponse { token: string; customer: CustomerPublic }
export type FactorStatus = 'good' | 'fair' | 'poor'
export interface Factor { key: string; title: string; status: FactorStatus; text: string; tip: string }
export interface Offer { amount: number; max_eligible: number; interest_rate: number; tenure_months: number; emi: number }
export type AppStatus = 'IN_PROGRESS' | 'APPROVED' | 'UNDER_REVIEW' | 'NOT_APPROVED' | 'ERROR'
export interface ApplicationSummary {
  id: string; submitted_at: string; requested_amount: number; tenure_months: number; purpose: string | null
  status: AppStatus; offer: Offer | null
}
export interface Suggestion { title: string; how: string; estimated_gain: number; preset: Record<string, number> }
export interface Lever { id: string; label: string; unit: string; min: number; max: number; step: number; current: number; help: string }
export interface SimulatorSetup { actual_score: number | null; band: { label: string; tone: FactorStatus; blurb: string }; levers: Lever[]; suggestions: Suggestion[] }
export interface EventParam { id: string; label: string; unit: string; min: number; max: number; step: number; default: number }
export interface ScenarioEvent { id: string; title: string; description: string; kind: 'positive' | 'negative' | 'neutral'; params: EventParam[] }
export interface ScenarioSetup { mode: string; events: ScenarioEvent[] }
export interface SimulationResult {
  what_changed: string[]
  per_event?: { id: string; title: string; kind: string; points: number }[]
  actual_score: number | null; simulated_score: number | null; delta: number
  breakdown: { key: string; title: string; points: number }[]
  band_actual: { label: string; tone: FactorStatus }; band_simulated: { label: string; tone: FactorStatus }
  disclaimer: string
}
export interface InsuranceReport { id: string; insurer: string; plan: string | null; amount: number | null; due_date: string | null; reported_on: string; status: 'ACTIVE' | 'DISPUTED' | 'WITHDRAWN'; points_at_report: number; points_now: number; note: string | null; dispute_reason: string | null; resolution_note: string | null }
export interface Dashboard {
  reports: InsuranceReport[]
  score_before_reports: number | null
  suggestions: Suggestion[]
  customer: CustomerPublic
  score: number | null
  band: { label: string; tone: FactorStatus; blurb: string }
  headline: string
  factors: Factor[]
  next_steps: string[]
  applications: ApplicationSummary[]
}
export interface ApplicationDetail extends ApplicationSummary {
  message: string; score: number | null; concerns: Factor[]; positives: Factor[]; next_steps: string[]
}

export const login = (mobile: string, password: string) =>
  customerFetch<SessionResponse>('/login', { method: 'POST', body: { mobile, password }, auth: false })
export const signup = (body: unknown) => customerFetch<SessionResponse>('/signup', { method: 'POST', body, auth: false })
export const getDashboard = () => customerFetch<Dashboard>('/dashboard')
export const applyForLoan = (body: { purpose: string; amount: number; tenure_months: number }) =>
  customerFetch<{ id: string; status: string }>('/applications', { method: 'POST', body })
export const getApplication = (id: string) => customerFetch<ApplicationDetail>(`/applications/${id}`)

export const getSimulatorSetup = () => customerFetch<SimulatorSetup>('/simulator')
export const runSimulation = (levers: Record<string, number>) =>
  customerFetch<SimulationResult>('/simulate', { method: 'POST', body: { levers } })

export const getScenarios = () => customerFetch<ScenarioSetup>('/scenarios')
export const runEvents = (events: { id: string; params: Record<string, number> }[]) =>
  customerFetch<SimulationResult>('/simulate-events', { method: 'POST', body: { events } })
