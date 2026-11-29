import { apiCall, type SessionResponse } from '@/lib/customer-api'

export type Tone = 'good' | 'watch' | 'risk'
export interface FraudScreen { status: 'CLEAR' | 'FLAGGED' | 'NOT_SCREENED' | 'NOT_APPLICABLE'; message: string; evidence?: string[] }
export interface Listing {
  id: string; application_id: string; kind: 'MSME' | 'INDIVIDUAL'; alias: string; purpose: string | null
  amount: number; funded_amount: number; funded_pct: number; remaining: number
  interest_rate: number; tenure_months: number; risk_grade: string; grade_blurb: string; score: number | null
  points: { tone: Tone; text: string }[]; fraud_screen: FraudScreen
  status: 'OPEN' | 'FUNDED'; created_at: string; total_interest_if_repaid: number
  my_pledged?: number; funders?: number; is_owner?: boolean; borrower_name?: string | null
  wallet?: Wallet | null
}
export interface Wallet { starting_balance: number; pledged: number; available: number; simulated: boolean }
export interface PortfolioItem { pledge_id: string; listing_id: string; alias: string; kind: string; risk_grade: string; amount: number; interest_rate: number; tenure_months: number; interest_if_repaid: number; listing_status: string; funded_pct: number; pledged_at: string }
export interface Portfolio { wallet: Wallet; pledges: PortfolioItem[]; interest_if_all_repaid: number; by_grade: Record<string, number> }
export interface MarketOverview {
  totals: { listings: number; open: number; funded: number; amount_listed: number; amount_pledged: number; screened_out: number }
  listings: Listing[]
  screened_out: { application_id: string; borrower_name: string; amount: number | null; risk_grade: string | null; reason: string; evidence: string[] }[]
  note: string
}

export const investorSignup = (body: { mobile: string; password: string; full_name: string; pan: string; funder_type: string; accept_risk: boolean }) =>
  apiCall<SessionResponse>('/market/investor-signup', { method: 'POST', body, auth: false })
export const getListings = (params: { kind?: string; grade?: string; include_funded?: boolean } = {}) => {
  const q = new URLSearchParams(); if (params.kind) q.set('kind', params.kind); if (params.grade) q.set('grade', params.grade); if (params.include_funded) q.set('include_funded', 'true')
  return apiCall<{ listings: Listing[]; wallet: Wallet | null }>(`/market/listings${q.toString() ? `?${q}` : ''}`)
}
export const getListing = (id: string) => apiCall<Listing>(`/market/listings/${id}`)
export const pledge = (id: string, amount: number) => apiCall<{ listing: Listing; wallet: Wallet }>(`/market/listings/${id}/pledge`, { method: 'POST', body: { amount } })
export const getPortfolio = () => apiCall<Portfolio>('/market/portfolio')
export const listMyLoan = (application_id: string) => apiCall<Listing>('/market/listings', { method: 'POST', body: { application_id } })
export const getMyListings = () => apiCall<{ listings: Listing[] }>('/market/mine')
