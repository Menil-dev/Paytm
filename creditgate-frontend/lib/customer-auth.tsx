'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { CustomerApiError, customerFetch, tokenStore, type CustomerPublic, type SessionResponse } from '@/lib/customer-api'

interface Ctx {
  customer: CustomerPublic | null
  ready: boolean
  startSession: (s: SessionResponse) => void
  logout: () => void
}
const CustomerAuthContext = createContext<Ctx | undefined>(undefined)

export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const [customer, setCustomer] = useState<CustomerPublic | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!tokenStore.get()) { setReady(true); return }
    customerFetch<CustomerPublic>('/me')
      .then(setCustomer)
      .catch((e) => { if (e instanceof CustomerApiError && e.status === 401) tokenStore.clear() })
      .finally(() => setReady(true))
  }, [])

  return (
    <CustomerAuthContext.Provider
      value={{
        customer, ready,
        startSession: (s) => { tokenStore.set(s.token); setCustomer(s.customer) },
        logout: () => { tokenStore.clear(); setCustomer(null) },
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  )
}

export function useCustomerAuth(): Ctx {
  const ctx = useContext(CustomerAuthContext)
  if (!ctx) throw new Error('useCustomerAuth must be used within CustomerAuthProvider')
  return ctx
}
