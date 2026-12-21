import { useCallback, type ReactNode } from 'react'
import { useLocation, useRouter } from '../../router'
import { Badge, Button, Icon, Skeleton } from '../../ui'
import {
  formatDateTime,
  subscriptionStatusLabel,
  subscriptionStatusTone,
  type Tone,
} from '../../format'
import { PLANS, type BillingInterval, type PlanId } from '../../../shared/plans'
import type {
  AdminAuditRow,
  PaymentRecord,
  Role,
  SubscriptionStatus,
  UserStatus,
} from '../../../shared/types'

export type AdminPageProps = { params: Record<string, string> }

/* ----------------------------- URL state ------------------------------- */

export function readEnumParam<T extends string>(
  query: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T | '' {
  const value = query.get(key)
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : ''
}

export function readOffset(query: URLSearchParams): number {
  const parsed = Number(query.get('offset') ?? '0')
  if (!Number.isFinite(parsed) || parsed <= 0) return 0
  return Math.trunc(parsed)
}

export function readSearch(query: URLSearchParams): string {
  return (query.get('search') ?? '').trim().slice(0, 100)
}

/**
 * Filters, search and paging live in the URL query string so a refresh or a
 * shared link keeps the same view. Updating any key other than "offset"
 * resets paging to the first page.
 */
export function useQueryParams() {
  const { path, query } = useLocation()
  const { navigate } = useRouter()
  const queryString = query.toString()

  const setParams = useCallback(
    (
      changes: Record<string, string | number | null | undefined>,
      options?: { replace?: boolean },
    ) => {
      const next = new URLSearchParams(queryString)
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === undefined || value === '') next.delete(key)
        else next.set(key, String(value))
      }
      if (!Object.prototype.hasOwnProperty.call(changes, 'offset')) next.delete('offset')
      const search = next.toString()
      navigate(`${path}${search ? `?${search}` : ''}`, { replace: options?.replace })
    },
    [navigate, path, queryString],
  )

  return { query, setParams }
}

/* ---------------------------- Small pieces ----------------------------- */

export function Pagination({
  total,
  limit,
  offset,
  onOffset,
  busy = false,
}: {
  total: number
  limit: number
  offset: number
  onOffset: (offset: number) => void
  busy?: boolean
}) {
  if (total <= 0) return null
  const from = offset >= total ? 0 : offset + 1
  const to = Math.min(total, offset + limit)
  const hasPrevious = offset > 0
  const hasNext = offset + limit < total
  return (
    <nav className="adm-pagination" aria-label="Pagination">
      <p className="adm-pagination-info" aria-live="polite">
        {from === 0 ? `0 of ${total}` : `Showing ${from}–${to} of ${total}`}
      </p>
      <div className="row">
        <Button
          variant="secondary"
          size="sm"
          icon="chevronLeft"
          disabled={!hasPrevious || busy}
          onClick={() => onOffset(Math.max(0, offset - limit))}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!hasNext || busy}
          onClick={() => onOffset(offset + limit)}
        >
          Next
          <Icon name="chevronRight" size={14} />
        </Button>
      </div>
    </nav>
  )
}

export function UpdatingIndicator({ show }: { show: boolean }) {
  if (!show) return null
  return (
    <span className="adm-updating" role="status">
      <span className="spinner" style={{ width: 12, height: 12 }} aria-hidden="true" />
      Updating…
    </span>
  )
}

export function TableSkeleton({
  columns,
  rows = 6,
}: {
  columns: number
  rows?: number
}) {
  return (
    <div className="table-wrap" role="status" aria-live="polite">
      <span className="sr-only">Loading table data…</span>
      <table className="data-table adm-table" aria-hidden="true">
        <thead>
          <tr>
            {Array.from({ length: columns }).map((_, index) => (
              <th key={index}>
                <Skeleton width={index === 0 ? 92 : 64} height={10} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, rowIndex) => (
            <tr key={rowIndex}>
              {Array.from({ length: columns }).map((__, columnIndex) => (
                <td key={columnIndex}>
                  <Skeleton width={columnIndex === 0 ? '72%' : '56%'} height={12} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function KvRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="adm-kv-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/* ------------------------------ Badges --------------------------------- */

export function PlanBadge({ plan }: { plan: PlanId }) {
  const tone: Tone = plan === 'business' ? 'violet' : plan === 'pro' ? 'blue' : 'slate'
  return <Badge tone={tone}>{PLANS[plan].name}</Badge>
}

export function UserStatusBadge({ status }: { status: UserStatus }) {
  return <Badge tone={status === 'active' ? 'green' : 'red'}>{status === 'active' ? 'Active' : 'Suspended'}</Badge>
}

export function RoleBadge({ role }: { role: Role }) {
  return (
    <Badge tone={role === 'admin' ? 'violet' : 'slate'}>
      {role === 'admin' ? (
        <>
          <Icon name="shield" size={12} /> Admin
        </>
      ) : (
        'User'
      )}
    </Badge>
  )
}

export function SubscriptionBadge({ status }: { status: SubscriptionStatus }) {
  return <Badge tone={subscriptionStatusTone(status)}>{subscriptionStatusLabel(status)}</Badge>
}

export function intervalLabel(interval: BillingInterval | null | undefined): string {
  if (interval === 'month') return 'Monthly'
  if (interval === 'year') return 'Yearly'
  return '—'
}

export function paymentTypeLabel(type: PaymentRecord['type']): { label: string; tone: Tone } {
  switch (type) {
    case 'payment_succeeded':
      return { label: 'Payment succeeded', tone: 'green' }
    case 'payment_failed':
      return { label: 'Payment failed', tone: 'red' }
    case 'refund':
      return { label: 'Refund', tone: 'amber' }
    case 'subscription_change':
      return { label: 'Subscription change', tone: 'slate' }
    default:
      return { label: type, tone: 'slate' }
  }
}

/* ----------------------------- Audit table ----------------------------- */

const AUDIT_ACTION_LABELS: Record<string, string> = {
  'user.suspended': 'Suspended user',
  'user.reactivated': 'Reactivated user',
  'support.updated': 'Updated support message',
}

export function AdminAuditTable({
  logs,
  caption,
  emptyText = 'No admin actions have been recorded yet.',
}: {
  logs: AdminAuditRow[]
  caption: string
  emptyText?: string
}) {
  if (!logs.length) return <p className="adm-empty-inline">{emptyText}</p>
  return (
    <div className="table-wrap">
      <table className="data-table adm-table-wide">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">When</th>
            <th scope="col">Admin</th>
            <th scope="col">Action</th>
            <th scope="col">Target</th>
            <th scope="col">Details</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((log) => {
            const readable = AUDIT_ACTION_LABELS[log.action]
            return (
              <tr key={log.id}>
                <td className="nowrap">{formatDateTime(log.createdAt)}</td>
                <td>
                  <span className="cell-main">{log.adminName || 'Admin'}</span>
                  {log.adminEmail ? <span className="cell-sub">{log.adminEmail}</span> : null}
                </td>
                <td>
                  <span className={readable ? 'adm-action-label' : 'adm-action'} title={log.action}>
                    {readable ?? log.action}
                  </span>
                </td>
                <td>
                  <span className="cell-main">{log.targetType}</span>
                  {log.targetId ? <span className="cell-sub mono adm-mono-id">{log.targetId}</span> : null}
                </td>
                <td className="overflow-wrap">{log.details || <span className="faint">—</span>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
