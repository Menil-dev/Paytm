'use client'

import { ArrowLeft } from 'lucide-react'
import { DecisionPanel } from './decision-panel'
import { AuditTrail } from './audit-trail'

/** one application in full: decision, credit profile + reasoning, rule trace, audit trail */
export function ApplicationDetail({ applicationId, onBack }: { applicationId: string; onBack: () => void }) {
  return (
    <>
      <div className="page-heading">
        <div>
          <button className="text-button" type="button" onClick={onBack} style={{ marginBottom: 10, fontSize: 15 }}>
            <ArrowLeft /> Back to the list
          </button>
          <h1>Application</h1>
          <p>Application {applicationId.slice(0, 8)}…</p>
        </div>
      </div>
      <DecisionPanel applicationId={applicationId} />
      <section style={{ marginTop: 14 }}>
        <AuditTrail applicationId={applicationId} />
      </section>
    </>
  )
}
