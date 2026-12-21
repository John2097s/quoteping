import { useEffect, useState, type FormEvent } from 'react'
import { api, errorMessage } from '../../api'
import { formatDate, formatDateTime } from '../../format'
import { useAsync, useDebounced, useDocumentTitle } from '../../hooks'
import { buildQuery, Link } from '../../router'
import { Banner, Button, EmptyState, ErrorState, Icon, PageHeader } from '../../ui'
import { PLANS, PLAN_ORDER, type PlanId } from '../../../shared/plans'
import type { AdminUserRow, Role, UserStatus } from '../../../shared/types'
import {
  Pagination,
  PlanBadge,
  TableSkeleton,
  UpdatingIndicator,
  UserStatusBadge,
  intervalLabel,
  readEnumParam,
  readOffset,
  readSearch,
  useQueryParams,
  type AdminPageProps,
} from './shared'

const PAGE_SIZE = 25
const PLAN_VALUES: readonly PlanId[] = ['free', 'pro', 'business']
const STATUS_VALUES: readonly UserStatus[] = ['active', 'suspended']
const ROLE_VALUES: readonly Role[] = ['user', 'admin']
const SORT_VALUES = ['created', 'last_seen', 'email'] as const

type UsersResponse = {
  users: AdminUserRow[]
  total: number
  limit: number
  offset: number
}

export function AdminUsersPage(_props: AdminPageProps) {
  useDocumentTitle('Users — Admin')
  const { query, setParams } = useQueryParams()
  const search = readSearch(query)
  const plan = readEnumParam(query, 'plan', PLAN_VALUES)
  const status = readEnumParam(query, 'status', STATUS_VALUES)
  const role = readEnumParam(query, 'role', ROLE_VALUES)
  const sort = readEnumParam(query, 'sort', SORT_VALUES) || 'created'
  const offset = readOffset(query)

  const [searchInput, setSearchInput] = useState(search)
  const debouncedSearch = useDebounced(searchInput, 300)

  // Keep the input in sync when the URL changes from elsewhere (back/forward,
  // Clear filters, or a link into a filtered view).
  useEffect(() => {
    setSearchInput(search)
  }, [search])

  useEffect(() => {
    const next = debouncedSearch.trim()
    if (next === search) return
    setParams({ search: next || null }, { replace: true })
  }, [debouncedSearch, search, setParams])

  const path = `/api/admin/users${buildQuery({
    search: search || undefined,
    plan: plan || undefined,
    status: status || undefined,
    role: role || undefined,
    sort: sort === 'created' ? undefined : sort,
    limit: PAGE_SIZE,
    offset: offset || undefined,
  })}`
  const { data, loading, error, reload } = useAsync<UsersResponse>(
    (signal) => api<UsersResponse>(path, { signal }),
    [path],
  )

  const hasFilters = Boolean(search || plan || status || role || sort !== 'created')

  function clearFilters() {
    setSearchInput('')
    setParams({ search: null, plan: null, status: null, role: null, sort: null })
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = searchInput.trim()
    if (next !== search) setParams({ search: next || null }, { replace: true })
  }

  return (
    <div className="adm-stack">
      <PageHeader
        title="Users"
        subtitle="Search accounts, review plans and open a user record for support actions."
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

      <form className="adm-toolbar" role="search" onSubmit={submitSearch}>
        <div className="field adm-search">
          <label className="field-label" htmlFor="adm-user-search">
            Search users
          </label>
          <div className="search-box">
            <Icon name="search" size={16} />
            <input
              id="adm-user-search"
              className="input"
              type="search"
              placeholder="Search by name, email or user ID"
              value={searchInput}
              maxLength={100}
              autoComplete="off"
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="adm-user-plan">
            Plan
          </label>
          <select
            id="adm-user-plan"
            className="select"
            value={plan}
            onChange={(event) => setParams({ plan: event.target.value || null })}
          >
            <option value="">All plans</option>
            {PLAN_ORDER.map((id) => (
              <option key={id} value={id}>
                {PLANS[id].name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="adm-user-status">
            Status
          </label>
          <select
            id="adm-user-status"
            className="select"
            value={status}
            onChange={(event) => setParams({ status: event.target.value || null })}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="adm-user-role">
            Role
          </label>
          <select
            id="adm-user-role"
            className="select"
            value={role}
            onChange={(event) => setParams({ role: event.target.value || null })}
          >
            <option value="">All roles</option>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="adm-user-sort">
            Sort by
          </label>
          <select
            id="adm-user-sort"
            className="select"
            value={sort}
            onChange={(event) =>
              setParams({ sort: event.target.value === 'created' ? null : event.target.value })
            }
          >
            <option value="created">Newest first</option>
            <option value="last_seen">Last seen</option>
            <option value="email">Email (A–Z)</option>
          </select>
        </div>
        <div className="adm-toolbar-actions">
          <button type="submit" className="sr-only">
            Apply search
          </button>
          {hasFilters ? (
            <Button variant="ghost" size="sm" icon="x" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
          <UpdatingIndicator show={loading && Boolean(data)} />
        </div>
      </form>

      {data && error ? (
        <Banner tone="error" title="Could not refresh the user list" action={<Button variant="secondary" size="sm" icon="refresh" onClick={reload}>Retry</Button>}>
          {errorMessage(error)}
        </Banner>
      ) : null}

      {!data && loading ? <TableSkeleton columns={8} rows={8} /> : null}

      {!data && error ? <ErrorState message={errorMessage(error)} onRetry={reload} /> : null}

      {data ? (
        <>
          <p className="adm-list-count" role="status">
            {data.total.toLocaleString('en-US')} {data.total === 1 ? 'user' : 'users'}
            {hasFilters ? ' match the current filters' : ''}
          </p>

          {data.users.length === 0 ? (
            <EmptyState
              icon="users"
              title={hasFilters ? 'No users match these filters' : 'No users yet'}
              action={
                hasFilters ? (
                  <Button variant="secondary" icon="x" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            >
              {hasFilters
                ? 'Try a different search term or reset the plan, status and role filters.'
                : 'Accounts appear here after their first sign-in.'}
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="data-table adm-table adm-table-users">
                <caption className="sr-only">Users matching the current filters</caption>
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="cell-right">Proposals</th>
                    <th scope="col" className="cell-right">Clients</th>
                    <th scope="col">Joined</th>
                    <th scope="col">Last seen</th>
                    <th scope="col" className="cell-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((user) => {
                    const displayName = user.name || 'Unnamed user'
                    return (
                      <tr key={user.id}>
                        <td>
                          <span className="cell-main">{displayName}</span>
                          <span className="cell-sub">{user.email || 'No email on file'}</span>
                        </td>
                        <td>
                          <PlanBadge plan={user.plan} />
                          {user.plan !== 'free' && user.interval ? (
                            <span className="cell-sub">{intervalLabel(user.interval)}</span>
                          ) : null}
                        </td>
                        <td>
                          <UserStatusBadge status={user.status} />
                        </td>
                        <td className="cell-right num">{user.proposals}</td>
                        <td className="cell-right num">{user.clients}</td>
                        <td className="nowrap">{formatDate(user.createdAt)}</td>
                        <td className="nowrap">{formatDateTime(user.lastSeenAt)}</td>
                        <td>
                          <div className="row-actions">
                            <Link
                              to={`/admin/users/${encodeURIComponent(user.id)}`}
                              className="btn btn-secondary btn-sm"
                              aria-label={`View details for ${displayName}`}
                            >
                              <Icon name="eye" size={14} />
                              <span>View</span>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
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
