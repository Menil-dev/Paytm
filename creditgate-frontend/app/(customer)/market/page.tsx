'use client'

import { CustomerShell } from '@/components/customer/shell'
import { BorrowerMarket } from '@/components/customer/borrower-market'
import { FunderMarket } from '@/components/customer/funder-market'
import { useCustomerAuth } from '@/lib/customer-auth'

/** each side sees only the other side: lenders see borrower requests, borrowers see lenders ready to lend */
function Body() {
  const { customer } = useCustomerAuth()
  return customer?.applicant_type === 'INVESTOR' ? <FunderMarket /> : <BorrowerMarket />
}

export default function MarketPage() { return <CustomerShell width={1180}><Body /></CustomerShell> }
