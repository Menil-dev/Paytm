'use client'

import { useState } from 'react'
import { ExternalLink, Plus } from 'lucide-react'
import { ApplicationsTable } from './applications-table'
import { Intake } from './intake'

export function ApplicationsTab({ onSelect }: { onSelect: (applicationId: string) => void }) {
  const [mode, setMode] = useState<'list' | 'new'>('list')

  if (mode === 'new') {
    return <Intake onSubmitted={(id) => { setMode('list'); onSelect(id) }} />
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Applications</h1>
          <p>Everything submitted through this workspace and the customer portal.</p>
        </div>
        <div className="heading-actions">
          <a className="ghost-button" href="/login" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
            <ExternalLink /> Customer portal
          </a>
          <button className="primary-button" onClick={() => setMode('new')} type="button">
            <Plus /> Existing applicant
          </button>
        </div>
      </div>
      <ApplicationsTable title="All applications" subtitle="Staff-submitted and customer-portal applications, newest first." onSelect={onSelect} />
    </>
  )
}
