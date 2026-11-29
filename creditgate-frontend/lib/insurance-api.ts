import { apiCall, type SessionResponse } from '@/lib/customer-api'

export type InstState = 'PAID' | 'UPCOMING' | 'DUE' | 'OVERDUE' | 'REPORTED'
export interface Plan {
  id: string; insurer: string; name: string; category: string; category_label: string; description: string
  monthly_premium: number; cover_amount: number; term_months: number; min_age: number; max_age: number
  eligible: 'ANY' | 'MSME' | 'INDIVIDUAL'; min_score: number | null; grace_days: number; status: string; total_premium: number
  eligibility?: { ok: boolean; reason?: string }; my_status?: string | null; customers?: number
}
export interface SharedItem { key: string; label: string; value: string }
export interface Consent { version: string; headline: string; purpose: string; share_agreement: string; reporting_headline: string; reporting_agreement: string; duration: string; rights: string[] }
export interface PlanDetail { plan: Plan; eligibility: { ok: boolean; reason?: string }; my_status: string | null; will_share: SharedItem[]; will_not_share: string[]; consent: Consent }
export interface Installment { id: string; number: number; due_date: string; amount: number; state: InstState; paid_on: string | null; report_id: string | null }
export interface MyPolicy {
  id: string; status: 'REQUESTED' | 'ACTIVE' | 'DECLINED' | 'WITHDRAWN' | 'ENDED'; plan: Plan; insurer: string; created_at: string; decided_at: string | null
  insurer_note: string | null; start_date: string | null; shared_data: Record<string, string | boolean>
  consent: { agreed_at: string; version: string; shared_fields: string[] }; installments: Installment[]
}
export interface InsurerRequest {
  id: string; status: MyPolicy['status']; plan: string; premium: number; cover: number; term_months: number; received_at: string; decided_at: string | null; insurer_note: string | null
  customer: Record<string, string | boolean>; consent: { agreed_at: string; version: string; share_details: boolean; payment_reporting: boolean; shared_fields: string[] }
}
export interface InsurerPayment {
  id: string; policy_id: string; customer: string; plan: string; number: number; of: number; due_date: string; amount: number; state: InstState; paid_on: string | null
  grace_days: number; can_report: boolean; report: { id: string; status: string; reported_on: string } | null
}
export interface InsurerReport { id: string; customer: string; plan: string; installment: number; due_date: string; amount: number; reported_on: string; status: 'ACTIVE' | 'DISPUTED' | 'WITHDRAWN'; points_now: number; note: string | null; dispute_reason: string | null; resolution_note: string | null }
export interface Tiles { pending_requests: number; active_policies: number; plans: number; premiums_collected: number; overdue_count: number; overdue_amount: number; open_disputes: number }

export const insurerSignup = (body: { company_name: string; registration_number: string; contact_name: string; mobile: string; password: string }) =>
  apiCall<SessionResponse>('/insurance/insurer-signup', { method: 'POST', body, auth: false })

// customers
export const browsePlans = (category?: string) => apiCall<{ categories: Record<string, string>; plans: Plan[] }>(`/insurance/plans${category ? `?category=${category}` : ''}`)
export const getPlan = (id: string) => apiCall<PlanDetail>(`/insurance/plans/${id}`)
export const reachOut = (body: { plan_id: string; agree_share: boolean; agree_reporting: boolean; consent_version: string }) => apiCall<{ id: string; status: string }>('/insurance/requests', { method: 'POST', body })
export const myPolicies = () => apiCall<{ policies: MyPolicy[] }>('/insurance/mine')
export const withdrawRequest = (id: string) => apiCall<{ status: string }>(`/insurance/policies/${id}/withdraw`, { method: 'POST' })
export const payPremium = (id: string) => apiCall<{ ok: boolean }>(`/insurance/installments/${id}/pay`, { method: 'POST' })
export const disputeReport = (id: string, reason: string) => apiCall<{ status: string }>(`/insurance/reports/${id}/dispute`, { method: 'POST', body: { reason } })

// insurers
export const insurerOverview = () => apiCall<{ company: string; tiles: Tiles }>('/insurance/insurer/overview')
export const insurerPlans = () => apiCall<{ categories: Record<string, string>; plans: Plan[] }>('/insurance/insurer/plans')
export const createPlan = (body: Record<string, unknown>) => apiCall<Plan>('/insurance/insurer/plans', { method: 'POST', body })
export const archivePlan = (id: string) => apiCall<Plan>(`/insurance/insurer/plans/${id}/archive`, { method: 'POST' })
export const insurerRequests = (status?: string) => apiCall<{ requests: InsurerRequest[] }>(`/insurance/insurer/requests${status ? `?status=${status}` : ''}`)
export const decideRequest = (id: string, action: 'APPROVE' | 'DECLINE', note?: string) => apiCall<{ status: string }>(`/insurance/insurer/requests/${id}/decision`, { method: 'POST', body: { action, note } })
export const insurerPayments = (state?: string) => apiCall<{ payments: InsurerPayment[]; counts: Record<string, number> }>(`/insurance/insurer/payments${state ? `?state=${state}` : ''}`)
export const recordPayment = (id: string) => apiCall<{ ok: boolean }>(`/insurance/insurer/installments/${id}/record-payment`, { method: 'POST' })
export const reportMissed = (id: string, note?: string) => apiCall<{ report_id: string; points: number }>(`/insurance/insurer/installments/${id}/report-missed`, { method: 'POST', body: { note } })
export const insurerReports = () => apiCall<{ reports: InsurerReport[] }>('/insurance/insurer/reports')
export const resolveReport = (id: string, action: 'UPHOLD' | 'WITHDRAW', note: string) => apiCall<{ status: string }>(`/insurance/insurer/reports/${id}/resolve`, { method: 'POST', body: { action, note } })
