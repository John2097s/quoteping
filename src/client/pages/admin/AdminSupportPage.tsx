import { useState } from 'react'
import { api, errorMessage } from '../../api'
import { formatDateTime } from '../../format'
import { useAsync, useDocumentTitle } from '../../hooks'
import { buildQuery } from '../../router'
import {
  Badge,
  Banner,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PageHeader,
  Skeleton,
  useToast,
} from '../../ui'
import {
  SUPPORT_CATEGORIES,
  type SupportCategory,
  type SupportMessage,
} from '../../../shared/types'
import {
  Pagination,
  UpdatingIndicator,
  readOffset,
  useQueryParams,
  type AdminPageProps,
} from './shared'

const PAGE_SIZE = 25

type SupportTab = 'all' | 'open' | 'resolved'

type SupportResponse = {
  messages: SupportMessage[]
  total: number
  openCount: number
  limit: number
  offset: number
}

function categoryLabel(category: SupportCategory): string {
  return SUPPORT_CATEGORIES.find((item) => item.id === category)?.label ?? category
}

const EMPTY_COPY: Record<SupportTab, { title: string; text: string }> = {
  all: {
    title: 'The support inbox is empty',
    text: 'Messages sent through the contact form appear here for the support team.',
  },
  open: {
    title: 'No open messages',
    text: 'Every support message has been resolved.',
  },
  resolved: {
    title: 'No resolved messages yet',
    text: 'Resolved messages stay here so the team can reopen them if needed.',
  },
}

function TicketSkeletons() {
  return (
    <div className="adm-tickets" role="status" aria-live="polite">
      <span className="sr-only">Loading support messages…</span>
      {Array.from({ length: 3 }).map((_, index) => (
        <div className="card adm-ticket" key={index} aria-hidden="true">
          <div className="card-head">
            <Skeleton width={220} height={16} />
            <Skeleton width={64} height={20} radius={999} />
          </div>
          <Skeleton width="55%" height={11} />
          <div className="mt-16">
            <Skeleton width="100%" height={72} radius={12} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function AdminSupportPage(_props: AdminPageProps) {
  useDocumentTitle('Support inbox — Admin')
  const toast = useToast()
  const { query, setParams } = useQueryParams()
  const statusParam = query.get('status')
  const tab: SupportTab = statusParam === 'open' ? 'open' : statusParam === 'resolved' ? 'resolved' : 'all'
  const offset = readOffset(query)

  const path = `/api/admin/support${buildQuery({
    status: tab === 'all' ? undefined : tab,
    limit: PAGE_SIZE,
    offset: offset || undefined,
  })}`
  const { data, setData, loading, error, reload } = useAsync<SupportResponse>(
    (signal) => api<SupportResponse>(path, { signal }),
    [path],
  )

  const [busyId, setBusyId] = useState<string | null>(null)

  async function changeStatus(message: SupportMessage, next: 'open' | 'resolved') {
    setBusyId(message.id)
    try {
      await api(`/api/admin/support/${encodeURIComponent(message.id)}`, {
        method: 'PATCH',
        body: { status: next },
      })
      setData((previous) => {
        if (!previous) return previous
        const now = Date.now()
        const leavesTab = (tab === 'open' && next === 'resolved') || (tab === 'resolved' && next === 'open')
        return {
          ...previous,
          messages: leavesTab
            ? previous.messages.filter((item) => item.id !== message.id)
            : previous.messages.map((item) =>
                item.id === message.id
                  ? { ...item, status: next, resolvedAt: next === 'resolved' ? now : null }
                  : item,
              ),
          total: leavesTab ? Math.max(0, previous.total - 1) : previous.total,
          openCount: Math.max(0, previous.openCount + (next === 'resolved' ? -1 : 1)),
        }
      })
      toast.success(next === 'resolved' ? 'Message marked as resolved.' : 'Message reopened.')
      reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const openCount = data ? data.openCount : null
  const resolvedCount = data
    ? tab === 'all'
      ? Math.max(0, data.total - data.openCount)
      : tab === 'resolved'
        ? data.total
        : null
    : null

  const tabs: { id: SupportTab; label: string; count: number | null }[] = [
    { id: 'all', label: 'All', count: null },
    { id: 'open', label: 'Open', count: openCount },
    { id: 'resolved', label: 'Resolved', count: resolvedCount },
  ]

  return (
    <div className="adm-stack">
      <PageHeader
        title="Support inbox"
        subtitle="Messages sent through the QuotePing contact form. Nothing is sent to users from here."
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

      <div className="row-between">
        <div className="tabs" role="tablist" aria-label="Filter support messages">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`adm-support-tab-${item.id}`}
              className="tab"
              aria-selected={tab === item.id}
              aria-controls="adm-support-panel"
              onClick={() => setParams({ status: item.id === 'all' ? null : item.id })}
            >
              {item.label}
              {item.count !== null ? <span className="tab-count">{item.count}</span> : null}
            </button>
          ))}
        </div>
        <UpdatingIndicator show={loading && Boolean(data)} />
      </div>

      {data && error ? (
        <Banner
          tone="error"
          title="Could not refresh the support inbox"
          action={
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(error)}
        </Banner>
      ) : null}

      {!data && loading ? <TicketSkeletons /> : null}

      {!data && error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : null}

      {data ? (
        <>
          <p className="adm-list-count" role="status">
            {data.total.toLocaleString('en-US')} {data.total === 1 ? 'message' : 'messages'}
            {tab === 'all' ? '' : ` · ${tab}`}
            {tab === 'all' && data.openCount > 0 ? ` · ${data.openCount} open` : ''}
          </p>

          <div
            className="adm-tickets"
            id="adm-support-panel"
            role="tabpanel"
            aria-labelledby={`adm-support-tab-${tab}`}
          >
            {data.messages.length === 0 ? (
              <EmptyState icon="inbox" title={EMPTY_COPY[tab].title}>
                {EMPTY_COPY[tab].text}
              </EmptyState>
            ) : (
              data.messages.map((message) => {
                const isOpen = message.status === 'open'
                const busy = busyId === message.id
                return (
                  <article className="card adm-ticket" key={message.id} aria-label={`Message: ${message.subject}`}>
                    <div className="adm-ticket-head">
                      <h2 className="adm-ticket-subject">{message.subject}</h2>
                      <Badge tone={isOpen ? 'amber' : 'green'}>{isOpen ? 'Open' : 'Resolved'}</Badge>
                    </div>
                    <div className="adm-ticket-meta">
                      <span className="adm-ticket-from">{message.name}</span>
                      <span aria-hidden="true">·</span>
                      <a href={`mailto:${message.email}`} className="link">
                        {message.email}
                      </a>
                      <span aria-hidden="true">·</span>
                      <Badge tone="slate">{categoryLabel(message.category)}</Badge>
                      <span>Received {formatDateTime(message.createdAt)}</span>
                      {message.resolvedAt ? (
                        <span>Resolved {formatDateTime(message.resolvedAt)}</span>
                      ) : null}
                    </div>
                    <p className="adm-ticket-message">{message.message}</p>
                    <div className="adm-ticket-foot">
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={isOpen ? 'check' : 'refresh'}
                        loading={busy}
                        disabled={busyId !== null && !busy}
                        onClick={() => void changeStatus(message, isOpen ? 'resolved' : 'open')}
                      >
                        {isOpen ? 'Mark resolved' : 'Reopen'}
                      </Button>
                    </div>
                  </article>
                )
              })
            )}
          </div>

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
