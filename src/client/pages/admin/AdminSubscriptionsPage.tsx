import { api, errorMessage } from '../../api'
import { formatDate, formatDateTime, formatMoney } from '../../format'
import { useAsync, useDocumentTitle } from '../../hooks'
import { buildQuery } from '../../router'
import { Badge, Banner, Button, EmptyState, ErrorState, Icon, PageHeader } from '../../ui'
import type { AdminSubscriptionRow, SubscriptionStatus } from '../../../shared/types'
import {
  Pagination,
  PlanBadge,
  SubscriptionBadge,
  TableSkeleton,
  UpdatingIndicator,
  intervalLabel,
  readEnumParam,
  readOffset,
  useQueryParams,
  type AdminPageProps,
} from './shared'

const PAGE_SIZE = 25
const STATUS_VALUES: readonly SubscriptionStatus[] = [
  'active',
  'trialing',
  'past_due',
  'canceled',
  'incomplete',
  'unpaid',
  'paused',
  'incomplete_expired',
]
const PLAN_VALUES = ['pro', 'business'] as const

const STATUS_OPTIONS: { value: SubscriptionStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'trialing', label: 'Trialing' },
  { value: 'past_due', label: 'Past due' },
  { value: 'canceled', label: 'Canceled' },
  { value: 'incomplete', label: 'Incomplete' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'paused', label: 'Paused' },
  { value: 'incomplete_expired', label: 'Incomplete expired' },
]

type SubscriptionsResponse = {
  subscriptions: AdminSubscriptionRow[]
  total: number
  limit: number
  offset: number
}

export function AdminSubscriptionsPage(_props: AdminPageProps) {
  useDocumentTitle('Subscriptions — Admin')
  const { query, setParams } = useQueryParams()
  const status = readEnumParam(query, 'status', STATUS_VALUES)
  const plan = readEnumParam(query, 'plan', PLAN_VALUES)
  const offset = readOffset(query)

  const path = `/api/admin/subscriptions${buildQuery({
    status: status || undefined,
    plan: plan || undefined,
    limit: PAGE_SIZE,
    offset: offset || undefined,
  })}`
  const { data, loading, error, reload } = useAsync<SubscriptionsResponse>(
    (signal) => api<SubscriptionsResponse>(path, { signal }),
    [path],
  )

  const hasFilters = Boolean(status || plan)

  function clearFilters() {
    setParams({ status: null, plan: null })
  }

  return (
    <div className="adm-stack">
      <PageHeader
        title="Subscriptions"
        subtitle="Every Stripe subscription record linked to a QuotePing workspace. This view is read-only."
      >
        <Button
          variant="secondary"
          icon="refresh"
          loading={loading && Boolean(data)}
          onClick={reload}
        >
          Refresh
        </Button>
      </PageHeader>

      <p className="adm-note adm-note-top">
        <Icon name="shield" size={14} />
        Subscription state comes from verified Stripe webhooks. Nothing on this page can be edited by
        hand, and no plan changes happen without Stripe.
      </p>

      <div className="adm-toolbar" role="group" aria-label="Filter subscriptions">
        <div className="field">
          <label className="field-label" htmlFor="adm-sub-status">
            Status
          </label>
          <select
            id="adm-sub-status"
            className="select"
            value={status}
            onChange={(event) => setParams({ status: event.target.value || null })}
          >
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="adm-sub-plan">
            Plan
          </label>
          <select
            id="adm-sub-plan"
            className="select"
            value={plan}
            onChange={(event) => setParams({ plan: event.target.value || null })}
          >
            <option value="">All plans</option>
            <option value="pro">Pro</option>
            <option value="business">Business</option>
          </select>
        </div>
        <div className="adm-toolbar-actions">
          {hasFilters ? (
            <Button variant="ghost" size="sm" icon="x" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
          <UpdatingIndicator show={loading && Boolean(data)} />
        </div>
      </div>

      {data && error ? (
        <Banner
          tone="error"
          title="Could not refresh subscriptions"
          action={
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(error)}
        </Banner>
      ) : null}

      {!data && loading ? <TableSkeleton columns={8} rows={7} /> : null}

      {!data && error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : null}

      {data ? (
        <>
          <p className="adm-list-count" role="status">
            {data.total.toLocaleString('en-US')} subscription{data.total === 1 ? '' : 's'}
            {hasFilters ? ' match the current filters' : ''}
          </p>

          {data.subscriptions.length === 0 ? (
            <EmptyState
              icon="card"
              title={hasFilters ? 'No subscriptions match these filters' : 'No subscriptions yet'}
              action={
                hasFilters ? (
                  <Button variant="secondary" icon="x" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            >
              {hasFilters
                ? 'Try a different status or plan filter.'
                : 'Subscriptions appear here after a Stripe checkout completes and the verified webhook creates the record.'}
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="data-table adm-table adm-table-wide">
                <caption className="sr-only">Stripe subscription records</caption>
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Interval</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="cell-right">Amount</th>
                    <th scope="col">Current period end</th>
                    <th scope="col">Cancels at period end</th>
                    <th scope="col">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {data.subscriptions.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <span className="cell-main">{row.userName || 'Unnamed user'}</span>
                        <span className="cell-sub">{row.userEmail || 'No email on file'}</span>
                      </td>
                      <td>
                        <PlanBadge plan={row.plan} />
                      </td>
                      <td>{intervalLabel(row.interval)}</td>
                      <td>
                        <SubscriptionBadge status={row.status} />
                      </td>
                      <td className="cell-right num nowrap">
                        {formatMoney(row.amountCents, (row.currency || 'usd').toUpperCase())}
                      </td>
                      <td className="nowrap">
                        {row.currentPeriodEnd ? formatDate(row.currentPeriodEnd) : <span className="faint">—</span>}
                      </td>
                      <td>
                        {row.cancelAtPeriodEnd ? (
                          <Badge tone="amber">Yes</Badge>
                        ) : (
                          <span className="faint">No</span>
                        )}
                      </td>
                      <td className="nowrap">{formatDateTime(row.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            total={data.total}
            limit={data.limit || PAGE_SIZE}
            offset={offset}
            busy={loading}
            onOffset={(next) => setParams({ offset: next || null })}
          />
        </>
      ) : null}
    </div>
  )
}
