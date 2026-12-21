import { api, errorMessage } from '../../api'
import { useAsync, useDocumentTitle } from '../../hooks'
import { buildQuery } from '../../router'
import { Banner, Button, EmptyState, ErrorState, Icon, PageHeader } from '../../ui'
import type { AdminAuditRow } from '../../../shared/types'
import {
  AdminAuditTable,
  Pagination,
  TableSkeleton,
  UpdatingIndicator,
  readOffset,
  useQueryParams,
  type AdminPageProps,
} from './shared'

const PAGE_SIZE = 50

type AuditResponse = {
  logs: AdminAuditRow[]
  total: number
  limit: number
  offset: number
}

export function AdminAuditLogsPage(_props: AdminPageProps) {
  useDocumentTitle('Audit logs — Admin')
  const { query, setParams } = useQueryParams()
  const offset = readOffset(query)

  const path = `/api/admin/audit-logs${buildQuery({
    limit: PAGE_SIZE,
    offset: offset || undefined,
  })}`
  const { data, loading, error, reload } = useAsync<AuditResponse>(
    (signal) => api<AuditResponse>(path, { signal }),
    [path],
  )

  return (
    <div className="adm-stack">
      <PageHeader
        title="Audit logs"
        subtitle="Every privileged admin action is recorded with the acting admin, target and time."
      >
        <UpdatingIndicator show={loading && Boolean(data)} />
        <Button
          variant="secondary"
          icon="refresh"
          loading={loading && Boolean(data)}
          onClick={reload}
        >
          Refresh
        </Button>
      </PageHeader>

      {data && error ? (
        <Banner
          tone="error"
          title="Could not refresh the audit logs"
          action={
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(error)}
        </Banner>
      ) : null}

      {!data && loading ? <TableSkeleton columns={5} rows={10} /> : null}

      {!data && error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : null}

      {data ? (
        <>
          {data.logs.length === 0 ? (
            <EmptyState
              icon="shield"
              title={data.total === 0 ? 'No admin actions yet' : 'No actions on this page'}
            >
              {data.total === 0
                ? 'Privileged actions such as suspending an account or updating a support message are logged here automatically.'
                : 'Use the paging controls below to return to the first page.'}
            </EmptyState>
          ) : (
            <>
              <p className="adm-list-count" role="status">
                <Icon name="shield" size={13} /> {data.total.toLocaleString('en-US')} recorded{' '}
                {data.total === 1 ? 'action' : 'actions'}
              </p>

              <section className="card card-pad" aria-label="Admin audit log">
                <AdminAuditTable logs={data.logs} caption="Admin audit logs" />
              </section>
            </>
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
