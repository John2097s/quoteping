import { useEffect, useState, type FormEvent } from 'react'
import { Link, buildQuery, useLocation, useRouter } from '../../router'
import { api, errorMessage, isApiError } from '../../api'
import { copyText, useAsync, useDebounced, useDocumentTitle } from '../../hooks'
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  Modal,
  PageHeader,
  useToast,
} from '../../ui'
import { formatDate, formatMoney, timeAgo } from '../../format'
import type { Client, ClientDetail, ClientListResponse } from '../../../shared/types'
import { BackLink, DetailSkeleton, Pagination, StatusBadge, TableSkeleton } from './shared'

export function ClientFormModal({
  open,
  client,
  onClose,
  onSaved,
}: {
  open: boolean
  client: Client | null
  onClose: () => void
  onSaved: (client: Client) => void
}) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [company, setCompany] = useState('')
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (!open) return
    setName(client?.name ?? '')
    setEmail(client?.email ?? '')
    setCompany(client?.company ?? '')
    setPhone(client?.phone ?? '')
    setNotes(client?.notes ?? '')
    setError(null)
    setSaving(false)
  }, [open, client])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    if (name.trim().length < 1) {
      setError(new Error('Enter the client name.'))
      return
    }
    setSaving(true)
    setError(null)
    const body = {
      name: name.trim(),
      email: email.trim() || null,
      company: company.trim() || null,
      phone: phone.trim() || null,
      notes: notes.trim() || null,
    }
    try {
      const result = client
        ? await api<{ client: Client }>(`/api/clients/${client.id}`, { method: 'PATCH', body })
        : await api<{ client: Client }>('/api/clients', { method: 'POST', body })
      toast.success(client ? 'Client updated.' : 'Client added.')
      onSaved(result.client)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const planLimitHit = isApiError(error) && error.code === 'plan_limit'

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose()
      }}
      title={client ? 'Edit client' : 'Add client'}
      description={
        client
          ? 'Update the contact details for this client.'
          : 'Add the person or company you want to send proposals to.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="client-form" loading={saving}>
            {client ? 'Save changes' : 'Add client'}
          </Button>
        </>
      }
    >
      <form id="client-form" className="form-grid" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-span">
            <Banner
              tone={planLimitHit ? 'warning' : 'error'}
              title={planLimitHit ? 'Plan limit reached' : 'Could not save the client'}
              action={
                planLimitHit ? (
                  <Link to="/app/billing" className="btn btn-primary btn-sm">
                    See plans
                  </Link>
                ) : undefined
              }
            >
              {errorMessage(error)}
            </Banner>
          </div>
        ) : null}
        <div className="field form-span">
          <label className="field-label" htmlFor="client-name">
            Client name <span className="req" aria-hidden="true">*</span>
          </label>
          <input
            id="client-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            required
            autoComplete="off"
            data-autofocus
            placeholder="e.g. Jordan Blake"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="client-email">
            Email
          </label>
          <input
            id="client-email"
            className="input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={200}
            autoComplete="off"
            placeholder="jordan@company.com"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="client-company">
            Company
          </label>
          <input
            id="client-company"
            className="input"
            value={company}
            onChange={(event) => setCompany(event.target.value)}
            maxLength={120}
            autoComplete="off"
            placeholder="Northwind Studio"
          />
        </div>
        <div className="field form-span">
          <label className="field-label" htmlFor="client-phone">
            Phone
          </label>
          <input
            id="client-phone"
            className="input"
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            maxLength={40}
            autoComplete="off"
            placeholder="+1 555 0100"
          />
        </div>
        <div className="field form-span">
          <label className="field-label" htmlFor="client-notes">
            Notes
          </label>
          <textarea
            id="client-notes"
            className="textarea"
            rows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
            placeholder="How you met, what they need, best time to call…"
          />
          <span className="field-hint">Only your workspace can see these notes.</span>
        </div>
      </form>
    </Modal>
  )
}

type SortKey = 'updated' | 'name' | 'created'

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'name', label: 'Name' },
  { value: 'created', label: 'Newest first' },
]

const PAGE_SIZE = 10

export function ClientsPage() {
  useDocumentTitle('Clients')
  const { query } = useLocation()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<SortKey>('updated')
  const [dir, setDir] = useState<'asc' | 'desc'>('desc')
  const [offset, setOffset] = useState(0)
  const debouncedSearch = useDebounced(search.trim(), 300)
  const [formOpen, setFormOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<Client | null>(null)
  const [deletingClient, setDeletingClient] = useState<Client | null>(null)
  const [busyDelete, setBusyDelete] = useState(false)
  const [addLimitOpen, setAddLimitOpen] = useState(false)

  useEffect(() => {
    if (query.get('new') === '1') setFormOpen(true)
    // Only on first mount for the ?new=1 shortcut.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setOffset(0)
  }, [debouncedSearch, sort, dir])

  const { data, loading, error, reload } = useAsync<ClientListResponse>(
    (signal) =>
      api<ClientListResponse>(
        `/api/clients${buildQuery({
          search: debouncedSearch || undefined,
          sort,
          dir,
          limit: PAGE_SIZE,
          offset: offset || undefined,
        })}`,
        { signal },
      ),
    [debouncedSearch, sort, dir, offset],
  )

  const limit = data?.usage.clientLimit ?? null
  const used = data?.usage.clients ?? 0
  const atLimit = limit !== null && used >= limit

  function openAdd() {
    if (atLimit) {
      setAddLimitOpen(true)
      return
    }
    setEditingClient(null)
    setFormOpen(true)
  }

  function openEdit(client: Client) {
    setEditingClient(client)
    setFormOpen(true)
  }

  async function onSaved(client: Client) {
    setFormOpen(false)
    setEditingClient(null)
    if (!editingClient) {
      // Put a new client at the top of the current view.
      if (sort === 'name') setDir('asc')
      setOffset(0)
    }
    if (offset >= (data?.total ?? 0) && offset > 0 && !editingClient) {
      setOffset(0)
    } else {
      reload()
    }
    void client
  }

  async function confirmDelete() {
    if (!deletingClient || busyDelete) return
    setBusyDelete(true)
    try {
      const result = await api<{ ok: true; detachedProposals: number }>(
        `/api/clients/${deletingClient.id}`,
        { method: 'DELETE' },
      )
      toast.success(
        result.detachedProposals > 0
          ? `Client deleted. ${result.detachedProposals} linked proposal${result.detachedProposals === 1 ? ' was' : 's were'} kept as unassigned.`
          : 'Client deleted.',
      )
      setDeletingClient(null)
      const remaining = (data?.total ?? 1) - 1
      if (offset > 0 && offset >= remaining) setOffset(Math.max(0, offset - PAGE_SIZE))
      else reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyDelete(false)
    }
  }

  return (
    <div className="stack">
      <PageHeader
        title="Clients"
        subtitle={
          limit === null
            ? 'People and companies you send proposals to. Unlimited on your plan.'
            : `${used} of ${limit} clients used on the Free plan.`
        }
      >
        <Button
          variant="primary"
          icon="plus"
          onClick={openAdd}
          aria-disabled={atLimit}
          title={atLimit ? 'Free plan client limit reached' : undefined}
        >
          Add client
        </Button>
      </PageHeader>

      {atLimit ? (
        <Banner
          tone="warning"
          title={`You have reached the Free plan limit of ${limit} clients.`}
          action={
            <Link to="/app/billing" className="btn btn-primary btn-sm">
              Upgrade to Pro
            </Link>
          }
        >
          Your existing clients stay available. Upgrade to Pro for unlimited clients and proposals.
        </Banner>
      ) : null}

      <div className="toolbar">
        <div className="toolbar-search">
          <Icon name="search" size={16} />
          <input
            className="input toolbar-search-input"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, company or email"
            aria-label="Search clients"
            maxLength={100}
          />
        </div>
        <div className="toolbar-controls">
          <label className="toolbar-select">
            <span className="sr-only">Sort clients</span>
            <select
              className="select"
              value={sort}
              onChange={(event) => {
                const next = event.target.value as SortKey
                setSort(next)
                if (next === 'name' || next === 'created') setDir(next === 'name' ? 'asc' : 'desc')
                else setDir('desc')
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
            <Icon name={dir === 'asc' ? 'trending' : 'sliders'} size={16} />
            <span className="sr-only">{dir === 'asc' ? 'Ascending' : 'Descending'}</span>
          </button>
        </div>
      </div>

      {loading && !data ? (
        <TableSkeleton rows={6} cols={5} />
      ) : error && !data ? (
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      ) : data && data.clients.length === 0 ? (
        debouncedSearch ? (
          <EmptyState
            icon="search"
            title={`No clients match “${debouncedSearch}”`}
            action={
              <Button variant="secondary" onClick={() => setSearch('')}>
                Clear search
              </Button>
            }
          >
            Try a different name, company or email.
          </EmptyState>
        ) : (
          <EmptyState
            icon="users"
            title="No clients yet"
            action={
              <Button variant="primary" icon="plus" onClick={openAdd}>
                Add your first client
              </Button>
            }
          >
            Add the people and companies you write proposals for. You can link every proposal to a
            client and keep the whole history in one place.
          </EmptyState>
        )
      ) : data ? (
        <>
          <div className={`table-wrap${loading ? ' is-updating' : ''}`} aria-busy={loading}>
            <table className="data-table">
              <caption className="sr-only">Your clients</caption>
              <thead>
                <tr>
                  <th scope="col">Client</th>
                  <th scope="col">Contact</th>
                  <th scope="col" className="num">
                    Proposals
                  </th>
                  <th scope="col" className="num">
                    Pipeline value
                  </th>
                  <th scope="col">Updated</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.clients.map((client) => (
                  <tr key={client.id}>
                    <td>
                      <Link to={`/app/clients/${client.id}`} className="cell-main cell-link">
                        {client.name}
                      </Link>
                      {client.company ? <span className="cell-sub">{client.company}</span> : null}
                    </td>
                    <td>
                      {client.email ? (
                        <span className="cell-main cell-soft">{client.email}</span>
                      ) : (
                        <span className="faint">No email</span>
                      )}
                      {client.phone ? <span className="cell-sub">{client.phone}</span> : null}
                    </td>
                    <td className="num">{client.proposalCount}</td>
                    <td className="num nowrap">{formatMoney(client.proposalsValueCents)}</td>
                    <td className="nowrap">
                      <span title={formatDate(client.updatedAt)}>{timeAgo(client.updatedAt)}</span>
                    </td>
                    <td>
                      <div className="row-actions">
                        <Link
                          to={`/app/clients/${client.id}`}
                          className="btn btn-ghost btn-sm"
                          aria-label={`View ${client.name}`}
                        >
                          View
                        </Link>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Edit ${client.name}`}
                          title="Edit client"
                          onClick={() => openEdit(client)}
                        >
                          <Icon name="edit" size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-danger"
                          aria-label={`Delete ${client.name}`}
                          title="Delete client"
                          onClick={() => setDeletingClient(client)}
                        >
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination offset={offset} limit={PAGE_SIZE} total={data.total} onChange={setOffset} />
        </>
      ) : null}

      <ClientFormModal
        open={formOpen}
        client={editingClient}
        onClose={() => {
          setFormOpen(false)
          setEditingClient(null)
        }}
        onSaved={onSaved}
      />

      <ConfirmDialog
        open={deletingClient !== null}
        title="Delete this client?"
        confirmLabel="Delete client"
        busy={busyDelete}
        onCancel={() => setDeletingClient(null)}
        onConfirm={confirmDelete}
        message={
          deletingClient ? (
            <>
              <strong>{deletingClient.name}</strong> will be removed from your client list.
              {deletingClient.proposalCount > 0 ? (
                <>
                  {' '}
                  {deletingClient.proposalCount} linked proposal
                  {deletingClient.proposalCount === 1 ? '' : 's'} will be kept and shown as
                  “Unassigned client”, so you do not lose proposal history.
                </>
              ) : (
                ' This cannot be undone.'
              )}
            </>
          ) : null
        }
      />

      <Modal
        open={addLimitOpen}
        onClose={() => setAddLimitOpen(false)}
        title="Free plan client limit reached"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddLimitOpen(false)}>
              Not now
            </Button>
            <Link to="/app/billing" className="btn btn-primary">
              See plans
            </Link>
          </>
        }
      >
        <p className="confirm-message">
          The Free plan includes up to {limit} clients. Upgrade to Pro for unlimited clients,
          unlimited proposals and automated reminder scheduling.
        </p>
      </Modal>
    </div>
  )
}

export function ClientDetailPage({ params }: { params: Record<string, string> }) {
  useDocumentTitle('Client details')
  const toast = useToast()
  const clientId = params.id ?? ''
  const { navigate } = useRouter()
  const { data, loading, error, reload } = useAsync<ClientDetail>(
    (signal) => api(`/api/clients/${clientId}`, { signal }),
    [clientId],
  )
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [busyDelete, setBusyDelete] = useState(false)
  const [copied, setCopied] = useState(false)

  async function confirmDelete() {
    if (busyDelete) return
    setBusyDelete(true)
    try {
      const result = await api<{ ok: true; detachedProposals: number }>(`/api/clients/${clientId}`, {
        method: 'DELETE',
      })
      toast.success(
        result.detachedProposals > 0
          ? `Client deleted. ${result.detachedProposals} linked proposal${result.detachedProposals === 1 ? ' was' : 's were'} kept as unassigned.`
          : 'Client deleted.',
      )
      navigate('/app/clients', { replace: true })
    } catch (err) {
      toast.error(errorMessage(err))
      setBusyDelete(false)
      setDeleteOpen(false)
    }
  }

  async function copyEmail() {
    if (!data?.client.email) return
    const ok = await copyText(data.client.email)
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } else {
      toast.error('Could not copy the email address. Select it and copy it manually.')
    }
  }

  if (loading && !data) {
    return (
      <div className="stack">
        <BackLink to="/app/clients">Clients</BackLink>
        <div className="skeleton-lines">
          <span className="skeleton" style={{ width: 240, height: 28 }} />
          <span className="skeleton" style={{ width: 160, height: 12 }} />
        </div>
        <DetailSkeleton />
      </div>
    )
  }
  if (error && !data) {
    return (
      <div className="stack">
        <BackLink to="/app/clients">Clients</BackLink>
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      </div>
    )
  }
  if (!data) return null

  const { client, proposals } = data
  const openProposals = proposals.filter((p) => p.status === 'sent' || p.status === 'viewed').length

  return (
    <div className="stack">
      <BackLink to="/app/clients">Clients</BackLink>
      <PageHeader
        title={client.name}
        subtitle={
          <>
            {client.company ? `${client.company} · ` : ''}Client since {formatDate(client.createdAt)}
          </>
        }
      >
        <Link to={`/app/proposals/new?clientId=${client.id}`} className="btn btn-primary">
          <Icon name="plus" size={16} />
          <span>New proposal</span>
        </Link>
        <Button variant="secondary" icon="edit" onClick={() => setEditOpen(true)}>
          Edit
        </Button>
        <Button variant="danger-ghost" icon="trash" onClick={() => setDeleteOpen(true)}>
          Delete
        </Button>
      </PageHeader>

      <div className="detail-grid">
        <div className="stack">
          <section className="card card-pad" aria-labelledby="client-proposals-title">
            <div className="card-head">
              <div>
                <h2 id="client-proposals-title" className="card-title">
                  Proposals
                </h2>
                <p className="card-sub">
                  {proposals.length} total · {openProposals} open
                </p>
              </div>
              <Link
                to={`/app/proposals/new?clientId=${client.id}`}
                className="btn btn-secondary btn-sm"
              >
                <Icon name="plus" size={14} />
                <span>New proposal</span>
              </Link>
            </div>
            {proposals.length === 0 ? (
              <EmptyState
                icon="file"
                title="No proposals for this client yet"
                action={
                  <Link
                    to={`/app/proposals/new?clientId=${client.id}`}
                    className="btn btn-primary btn-sm"
                  >
                    Create a proposal
                  </Link>
                }
              >
                Create a proposal, then schedule a follow-up so it does not slip.
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <caption className="sr-only">Proposals for {client.name}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Proposal</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="num">
                        Amount
                      </th>
                      <th scope="col">Follow-up</th>
                    </tr>
                  </thead>
                  <tbody>
                    {proposals.map((proposal) => (
                      <tr key={proposal.id}>
                        <td>
                          <Link
                            to={`/app/proposals/${proposal.id}`}
                            className="cell-main cell-link"
                          >
                            {proposal.title}
                          </Link>
                          <span className="cell-sub">
                            Created {formatDate(proposal.createdAt)} · Expires{' '}
                            {formatDate(proposal.expirationDate, 'never')}
                          </span>
                        </td>
                        <td>
                          <StatusBadge status={proposal.status} />
                        </td>
                        <td className="num nowrap">
                          {formatMoney(proposal.amountCents, proposal.currency)}
                        </td>
                        <td className="nowrap">
                          {formatDate(proposal.followUpDate, 'Not set')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {client.notes ? (
            <section className="card card-pad" aria-labelledby="client-notes-title">
              <h2 id="client-notes-title" className="card-title">
                Notes
              </h2>
              <p className="prose-pre">{client.notes}</p>
            </section>
          ) : null}
        </div>

        <aside className="stack">
          <section className="card card-pad" aria-labelledby="client-contact-title">
            <h2 id="client-contact-title" className="card-title">
              Contact details
            </h2>
            <dl className="kv">
              <div className="kv-row">
                <dt>Email</dt>
                <dd>
                  {client.email ? (
                    <span className="row gap-6 wrap">
                      <a href={`mailto:${client.email}`} className="link">
                        {client.email}
                      </a>
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        aria-label="Copy email address"
                        title="Copy email"
                        onClick={() => void copyEmail()}
                      >
                        <Icon name={copied ? 'check' : 'copy'} size={14} />
                      </button>
                    </span>
                  ) : (
                    <span className="faint">Not provided</span>
                  )}
                </dd>
              </div>
              <div className="kv-row">
                <dt>Company</dt>
                <dd>{client.company || <span className="faint">Not provided</span>}</dd>
              </div>
              <div className="kv-row">
                <dt>Phone</dt>
                <dd>{client.phone || <span className="faint">Not provided</span>}</dd>
              </div>
              <div className="kv-row">
                <dt>Added</dt>
                <dd>{formatDate(client.createdAt)}</dd>
              </div>
              <div className="kv-row">
                <dt>Last updated</dt>
                <dd>{formatDate(client.updatedAt)}</dd>
              </div>
              <div className="kv-row">
                <dt>Pipeline value</dt>
                <dd>{formatMoney(client.proposalsValueCents)}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>

      <ClientFormModal
        open={editOpen}
        client={client}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false)
          reload()
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this client?"
        confirmLabel="Delete client"
        busy={busyDelete}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={confirmDelete}
        message={
          <>
            <strong>{client.name}</strong> will be removed from your client list.{' '}
            {proposals.length > 0
              ? `${proposals.length} linked proposal${proposals.length === 1 ? '' : 's'} will be kept and shown as “Unassigned client”, so you do not lose proposal history.`
              : ' This cannot be undone.'}
          </>
        }
      />
    </div>
  )
}
