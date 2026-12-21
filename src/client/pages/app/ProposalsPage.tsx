import { useEffect, useState } from 'react'
import { Link, buildQuery } from '../../router'
import { api, errorMessage } from '../../api'
import { useAsync, useDebounced, useDocumentTitle } from '../../hooks'
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  PageHeader,
  useToast,
} from '../../ui'
import { formatDate, formatMoney, timeAgo } from '../../format'
import {
  PROPOSAL_STATUSES,
  PROPOSAL_STATUS_LABELS,
  type ClientListResponse,
  type ProposalListResponse,
  type ProposalStatus,
  type ProposalSummary,
} from '../../../shared/types'
import { Pagination, StatusBadge, TableSkeleton } from './shared'

type SortKey = 'updated' | 'created' | 'amount' | 'expiration' | 'followup' | 'title'

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'created', label: 'Newest created' },
  { value: 'amount', label: 'Highest amount' },
  { value: 'expiration', label: 'Expiration date' },
  { value: 'followup', label: 'Follow-up date' },
  { value: 'title', label: 'Title (A–Z)' },
]

const PAGE_SIZE = 10

export function ProposalsPage() {
  useDocumentTitle('Proposals')
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<ProposalStatus | ''>('')
  const [clientId, setClientId] = useState('')
  const [sort, setSort] = useState<SortKey>('updated')
  const [dir, setDir] = useState<'asc' | 'desc'>('desc')
  const [offset, setOffset] = useState(0)
  const debouncedSearch = useDebounced(search.trim(), 300)
  const [deleting, setDeleting] = useState<ProposalSummary | null>(null)
  const [busyDelete, setBusyDelete] = useState(false)

  const clients = useAsync<ClientListResponse>(
    (signal) => api<ClientListResponse>('/api/clients?limit=100&sort=name&dir=asc', { signal }),
    [],
  )

  useEffect(() => {
    setOffset(0)
  }, [debouncedSearch, status, clientId, sort, dir])

  const { data, loading, error, reload } = useAsync<ProposalListResponse>(
    (signal) =>
      api<ProposalListResponse>(
        `/api/proposals${buildQuery({
          search: debouncedSearch || undefined,
          status: status || undefined,
          clientId: clientId || undefined,
          sort,
          dir,
          limit: PAGE_SIZE,
          offset: offset || undefined,
        })}`,
        { signal },
      ),
    [debouncedSearch, status, clientId, sort, dir, offset],
  )

  const limit = data?.usage.proposalLimit ?? null
  const used = data?.usage.proposals ?? 0
  const atLimit = limit !== null && used >= limit
  const countAll = data
    ? PROPOSAL_STATUSES.reduce((sum, key) => sum + data.statusCounts[key], 0)
    : 0
  const hasFilters = Boolean(debouncedSearch || status || clientId)

  async function confirmDelete() {
    if (!deleting || busyDelete) return
    setBusyDelete(true)
    try {
      await api(`/api/proposals/${deleting.id}`, { method: 'DELETE' })
      toast.success('Proposal deleted.')
      setDeleting(null)
      const remaining = (data?.total ?? 1) - 1
      if (offset > 0 && offset >= remaining) setOffset(Math.max(0, offset - PAGE_SIZE))
      else reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyDelete(false)
    }
  }

  function clearFilters() {
    setSearch('')
    setStatus('')
    setClientId('')
  }

  return (
    <div className="stack">
      <PageHeader
        title="Proposals"
        subtitle={
          limit === null
            ? 'Every proposal in this workspace. Unlimited on your plan.'
            : `${used} of ${limit} proposals used on the Free plan.`
        }
      >
        {atLimit ? (
          <span className="btn btn-primary btn-disabled" aria-disabled="true" title="Free plan proposal limit reached">
            <Icon name="plus" size={16} />
            <span>New proposal</span>
          </span>
        ) : (
          <Link to="/app/proposals/new" className="btn btn-primary">
            <Icon name="plus" size={16} />
            <span>New proposal</span>
          </Link>
        )}
      </PageHeader>

      {atLimit ? (
        <Banner
          tone="warning"
          title={`You have reached the Free plan limit of ${limit} proposals.`}
          action={
            <Link to="/app/billing" className="btn btn-primary btn-sm">
              Upgrade to Pro
            </Link>
          }
        >
          You can still edit and update your existing proposals. Upgrade to Pro for unlimited
          proposals and automated reminders.
        </Banner>
      ) : null}

      <div className="filter-bar">
        <div className="status-tabs" role="group" aria-label="Filter by status">
          <button
            type="button"
            className={`status-tab${status === '' ? ' is-active' : ''}`}
            aria-pressed={status === ''}
            onClick={() => setStatus('')}
          >
            All
            <span className="status-tab-count">{countAll}</span>
          </button>
          {PROPOSAL_STATUSES.map((key) => (
            <button
              key={key}
              type="button"
              className={`status-tab${status === key ? ' is-active' : ''}`}
              aria-pressed={status === key}
              onClick={() => setStatus(key)}
            >
              {PROPOSAL_STATUS_LABELS[key]}
              <span className="status-tab-count">{data?.statusCounts[key] ?? 0}</span>
            </button>
          ))}
        </div>

        <div className="toolbar">
          <div className="toolbar-search">
            <Icon name="search" size={16} />
            <input
              className="input toolbar-search-input"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search proposals by title, client or notes"
              aria-label="Search proposals"
              maxLength={100}
            />
          </div>
          <div className="toolbar-controls">
            <label className="toolbar-select">
              <span className="sr-only">Filter by client</span>
              <select
                className="select"
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
              >
                <option value="">All clients</option>
                {(clients.data?.clients ?? []).map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="toolbar-select">
              <span className="sr-only">Sort proposals</span>
              <select
                className="select"
                value={sort}
                onChange={(event) => {
                  const next = event.target.value as SortKey
                  setSort(next)
                  setDir(next === 'title' ? 'asc' : next === 'updated' || next === 'created' ? 'desc' : 'desc')
                }}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              aria-label={dir === 'asc' ? 'Sort ascending. Switch to descending' : 'Sort descending. Switch to ascending'}
              title={dir === 'asc' ? 'Ascending' : 'Descending'}
              onClick={() => setDir((value) => (value === 'asc' ? 'desc' : 'asc'))}
            >
              <Icon name="trending" size={16} />
              <span className="sr-only">{dir === 'asc' ? 'Ascending' : 'Descending'}</span>
            </button>
          </div>
        </div>
      </div>

      {loading && !data ? (
        <TableSkeleton rows={7} cols={6} />
      ) : error && !data ? (
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      ) : data && data.proposals.length === 0 ? (
        hasFilters ? (
          <EmptyState
            icon="search"
            title="No proposals match these filters"
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          >
            Try a different search, status or client.
          </EmptyState>
        ) : (
          <EmptyState
            icon="file"
            title="No proposals yet"
            action={
              atLimit ? (
                <Link to="/app/billing" className="btn btn-primary btn-sm">
                  See plans
                </Link>
              ) : (
                <Link to="/app/proposals/new" className="btn btn-primary btn-sm">
                  Create your first proposal
                </Link>
              )
            }
          >
            Create a proposal, set a follow-up date, and QuotePing will show you what needs attention
            each day.
          </EmptyState>
        )
      ) : data ? (
        <>
          <div className={`table-wrap${loading ? ' is-updating' : ''}`} aria-busy={loading}>
            <table className="data-table">
              <caption className="sr-only">Proposals in this workspace</caption>
              <thead>
                <tr>
                  <th scope="col">Proposal</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">
                    Amount
                  </th>
                  <th scope="col">Follow-up</th>
                  <th scope="col">Updated</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.proposals.map((proposal) => {
                  const followUpOverdue =
                    proposal.followUpDate !== null &&
                    proposal.followUpDate < Date.now() &&
                    (proposal.status === 'draft' || proposal.status === 'sent' || proposal.status === 'viewed')
                  return (
                    <tr key={proposal.id}>
                      <td>
                        <Link to={`/app/proposals/${proposal.id}`} className="cell-main cell-link">
                          {proposal.title}
                        </Link>
                        <span className="cell-sub">
                          {proposal.clientId && proposal.clientName ? (
                            proposal.clientName
                          ) : (
                            <span className="faint">Unassigned client</span>
                          )}
                          {proposal.expirationDate
                            ? ` · expires ${formatDate(proposal.expirationDate)}`
                            : ''}
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={proposal.status} />
                      </td>
                      <td className="num nowrap">
                        {formatMoney(proposal.amountCents, proposal.currency)}
                      </td>
                      <td className="nowrap">
                        {proposal.followUpDate ? (
                          <span className={followUpOverdue ? 'text-amber' : undefined}>
                            {formatDate(proposal.followUpDate)}
                            {followUpOverdue ? (
                              <span className="cell-sub text-amber">Needs follow-up</span>
                            ) : null}
                          </span>
                        ) : (
                          <span className="faint">Not set</span>
                        )}
                      </td>
                      <td className="nowrap">
                        <span title={formatDate(proposal.updatedAt)}>
                          {timeAgo(proposal.updatedAt)}
                        </span>
                      </td>
                      <td>
                        <div className="row-actions">
                          <Link
                            to={`/app/proposals/${proposal.id}`}
                            className="btn btn-ghost btn-sm"
                            aria-label={`View ${proposal.title}`}
                          >
                            View
                          </Link>
                          <Link
                            to={`/app/proposals/${proposal.id}/edit`}
                            className="icon-btn"
                            aria-label={`Edit ${proposal.title}`}
                            title="Edit proposal"
                          >
                            <Icon name="edit" size={15} />
                          </Link>
                          <button
                            type="button"
                            className="icon-btn icon-btn-danger"
                            aria-label={`Delete ${proposal.title}`}
                            title="Delete proposal"
                            onClick={() => setDeleting(proposal)}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination offset={offset} limit={PAGE_SIZE} total={data.total} onChange={setOffset} />
        </>
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this proposal?"
        confirmLabel="Delete proposal"
        busy={busyDelete}
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
        message={
          deleting ? (
            <>
              <strong>{deleting.title}</strong> and its follow-up reminders and activity timeline
              will be removed. This cannot be undone.
            </>
          ) : null
        }
      />
    </div>
  )
}
