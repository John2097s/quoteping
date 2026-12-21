import type { ReactNode } from 'react'
import {
  PROPOSAL_STATUS_LABELS,
  type ProposalStatus,
} from '../../../shared/types'
import { proposalStatusTone } from '../../format'
import { Link } from '../../router'
import { Badge, Icon } from '../../ui'

export type AppPageProps = { params: Record<string, string> }

export function StatusBadge({ status }: { status: ProposalStatus }) {
  return <Badge tone={proposalStatusTone(status)}>{PROPOSAL_STATUS_LABELS[status]}</Badge>
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="back-link">
      <Icon name="arrowLeft" size={15} />
      <span>{children}</span>
    </Link>
  )
}

export function Pagination({
  offset,
  limit,
  total,
  onChange,
}: {
  offset: number
  limit: number
  total: number
  onChange: (nextOffset: number) => void
}) {
  if (total <= limit) return null
  const page = Math.floor(offset / limit) + 1
  const pages = Math.max(1, Math.ceil(total / limit))
  return (
    <nav className="pager" aria-label="Pagination">
      <span className="pager-info">
        Showing {offset + 1}–{Math.min(total, offset + limit)} of {total}
      </span>
      <div className="pager-buttons">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
        >
          <Icon name="chevronLeft" size={14} />
          <span>Previous</span>
        </button>
        <span className="pager-page">
          Page {page} of {pages}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={offset + limit >= total}
          onClick={() => onChange(offset + limit)}
        >
          <span>Next</span>
          <Icon name="chevronRight" size={14} />
        </button>
      </div>
    </nav>
  )
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="list-skeleton" aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="list-skeleton-row">
          <span className="skeleton" style={{ width: 38, height: 38, borderRadius: 11 }} />
          <div className="skeleton-lines grow">
            <span className="skeleton" style={{ width: '46%', height: 13 }} />
            <span className="skeleton" style={{ width: '72%', height: 11 }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="table-wrap" aria-hidden="true">
      <div className="table-skeleton">
        {Array.from({ length: rows }).map((_, rowIndex) => (
          <div key={rowIndex} className="table-skeleton-row" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((__, colIndex) => (
              <span
                key={colIndex}
                className="skeleton"
                style={{ height: 13, width: colIndex === 0 ? '72%' : '56%' }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export function DetailSkeleton() {
  return (
    <div className="stack" aria-hidden="true">
      <span className="skeleton" style={{ width: 120, height: 13 }} />
      <span className="skeleton" style={{ width: '48%', height: 30 }} />
      <div className="grid-2">
        <div className="card card-pad skeleton-lines">
          <span className="skeleton" style={{ width: '40%', height: 15 }} />
          <span className="skeleton" style={{ width: '90%', height: 12 }} />
          <span className="skeleton" style={{ width: '75%', height: 12 }} />
          <span className="skeleton" style={{ width: '85%', height: 12 }} />
        </div>
        <div className="card card-pad skeleton-lines">
          <span className="skeleton" style={{ width: '40%', height: 15 }} />
          <span className="skeleton" style={{ width: '85%', height: 12 }} />
          <span className="skeleton" style={{ width: '70%', height: 12 }} />
          <span className="skeleton" style={{ width: '60%', height: 12 }} />
        </div>
      </div>
    </div>
  )
}
