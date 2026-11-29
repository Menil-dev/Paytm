'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { type NavKey } from '@/components/dashboard/sidebar'
import { NotchNav } from '@/components/dashboard/notch-nav'
import { Header } from '@/components/dashboard/header'
import { ApplicationDetail } from '@/components/dashboard/application-detail'
import { ApplicationsTab } from '@/components/dashboard/applications-tab'
import { MarketplaceAdmin } from '@/components/dashboard/marketplace-admin'
import { FraudGraphView } from '@/components/dashboard/fraud-graph'
import { ApplicationsTable } from '@/components/dashboard/applications-table'
import { TuningAdmin } from '@/components/dashboard/tuning-admin'
import { RulesAdmin } from '@/components/dashboard/rules-admin'
import { ExceptionsQueue } from '@/components/dashboard/exceptions-queue'
import { AuditTrail } from '@/components/dashboard/audit-trail'
import { EmptyState } from '@/components/dashboard/primitives'
import { useRole } from '@/lib/role-context'
import { useSelectedApplication, SelectedApplicationProvider } from '@/lib/selected-application-context'
import { TrackedApplicationsProvider } from '@/lib/tracked-applications-context'
import { FileSearch } from 'lucide-react'

function DashboardInner() {
  const [active, setActive] = useState<NavKey>('applications')
  const [exceptionCount, setExceptionCount] = useState<number | null>(null)
  const { role, ready } = useRole()
  const { selectedApplicationId, selectApplication } = useSelectedApplication()
  const [detailOpen, setDetailOpen] = useState(false) // an application is open full-page on top of a list tab
  const router = useRouter()

  // No role selected (e.g. deep-linked to /dashboard, or role was cleared) -- send back to the role-select modal.
  useEffect(() => {
    if (ready && !role) router.replace('/')
  }, [ready, role, router])

  // leaving the admin role while on the admin-only tab sends you back to Applications
  useEffect(() => { if (ready && role !== 'admin' && active === 'tuning') setActive('applications') }, [ready, role, active])

  function handleSelectApplication(id: string) {
    selectApplication(id)
    setDetailOpen(true)
  }

  // switching tabs closes any open application and returns to that tab's list
  function handleNavigate(navigateTo: NavKey) {
    setDetailOpen(false)
    setActive(navigateTo)
  }

  const showDetail = detailOpen && selectedApplicationId && ['applications', 'personal', 'msme'].includes(active)

  if (!ready || !role) {
    return (
      <div className="app-shell">
        <main className="main-content">
          <div className="page-wrap">
            <div className="footer-note"><span><span className="live-dot" /> Loading workspace…</span></div>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <NotchNav active={active} setActive={handleNavigate} exceptionCount={exceptionCount} />
      <main className="main-content">
        <Header active={active} />
        <div className="page-wrap">
          {showDetail && <ApplicationDetail applicationId={selectedApplicationId!} onBack={() => setDetailOpen(false)} />}
          {!showDetail && active === 'applications' && <ApplicationsTab onSelect={handleSelectApplication} />}
          {!showDetail && active === 'personal' && (
            <>
              <div className="page-heading"><div><h1>Personal</h1><p>Salaried and self-employed applicants, scored on the individual rule set.</p></div></div>
              <ApplicationsTable segment="personal" title="Personal applications" onSelect={handleSelectApplication} />
            </>
          )}
          {!showDetail && active === 'msme' && (
            <>
              <div className="page-heading"><div><h1>MSME</h1><p>Business applicants, scored on the MSME rule set (GST, turnover and business vintage).</p></div></div>
              <FraudGraphView />
              <ApplicationsTable segment="msme" title="MSME applications" onSelect={handleSelectApplication} />
            </>
          )}
          {active === 'market' && <MarketplaceAdmin />}
          {active === 'rules' && <RulesAdmin />}
          {active === 'tuning' && (
            role === 'admin' ? <TuningAdmin /> : (
              <EmptyState title="Admin only" description="Scoring weights and recalibration can only be changed by the Admin role. Switch role from the top right if you are an administrator." icon={<FileSearch />} />
            )
          )}
          {active === 'exceptions' && <ExceptionsQueue onCountChange={setExceptionCount} />}
          {active === 'audit' && (
            selectedApplicationId ? (
              <>
                <div className="page-heading">
                  <div>
                    <h1>Audit trail</h1>
                    <p>A complete, immutable record for the currently selected application.</p>
                  </div>
                </div>
                <AuditTrail applicationId={selectedApplicationId} />
              </>
            ) : (
              <>
                <div className="page-heading">
                  <div>
                    <h1>Audit trail</h1>
                  </div>
                </div>
                <EmptyState
                  title="No application selected"
                  description="Pick an application from the Applications tab first -- the audit trail is scoped per application."
                  icon={<FileSearch />}
                />
              </>
            )
          )}
        </div>
      </main>
    </div>
  )
}

export default function DashboardPage() {
  return (
    <TrackedApplicationsProvider>
      <SelectedApplicationProvider>
        <DashboardInner />
      </SelectedApplicationProvider>
    </TrackedApplicationsProvider>
  )
}
