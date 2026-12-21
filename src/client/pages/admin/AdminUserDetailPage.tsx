import { useState } from 'react'
import { api, errorMessage, isApiError } from '../../api'
import { formatDate, formatDateTime, formatMoney } from '../../format'
import { useAsync, useDocumentTitle } from '../../hooks'
import { Link } from '../../router'
import {
  Avatar,
  Badge,
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  PageHeader,
  Skeleton,
  useToast,
} from '../../ui'
import type { AdminUserDetail } from '../../../shared/types'
import {
  AdminAuditTable,
  KvRow,
  PlanBadge,
  RoleBadge,
  SubscriptionBadge,
  UserStatusBadge,
  intervalLabel,
  paymentTypeLabel,
  type AdminPageProps,
} from './shared'

function BackLink() {
  return (
    <Link to="/admin/users" className="adm-back">
      <Icon name="arrowLeft" size={15} />
      <span>Users</span>
    </Link>
  )
}

function DetailSkeleton() {
  return (
    <>
      <div className="adm-detail-grid" role="status" aria-live="polite">
        <span className="sr-only">Loading user details…</span>
        {Array.from({ length: 2 }).map((_, index) => (
          <div className="card card-pad skeleton-lines" key={index} aria-hidden="true">
            <Skeleton width={140} height={14} />
            {Array.from({ length: 6 }).map((__, row) => (
              <Skeleton key={row} width="100%" height={20} />
            ))}
          </div>
        ))}
      </div>
      <div className="card card-pad skeleton-lines" role="presentation" aria-hidden="true">
        <Skeleton width={180} height={14} />
        <Skeleton width="100%" height={110} />
      </div>
    </>
  )
}

export function AdminUserDetailPage({ params }: AdminPageProps) {
  const id = params.id ?? ''
  useDocumentTitle('User details — Admin')
  const toast = useToast()
  const { data, setData, loading, error, reload } = useAsync<AdminUserDetail>(
    (signal) => api<AdminUserDetail>(`/api/admin/users/${encodeURIComponent(id)}`, { signal }),
    [id],
  )

  const [suspendOpen, setSuspendOpen] = useState(false)
  const [reactivateOpen, setReactivateOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [busy, setBusy] = useState(false)

  const displayName = data?.user.name || data?.user.email || 'this user'

  function closeSuspendDialog() {
    if (busy) return
    setSuspendOpen(false)
    setReason('')
    setReasonError('')
  }

  function closeReactivateDialog() {
    if (busy) return
    setReactivateOpen(false)
    setBusy(false)
  }

  async function submitSuspend() {
    const trimmed = reason.trim()
    if (trimmed.length < 3 || trimmed.length > 300) {
      setReasonError('Enter a reason between 3 and 300 characters.')
      return
    }
    setBusy(true)
    setReasonError('')
    try {
      await api(`/api/admin/users/${encodeURIComponent(id)}/suspend`, {
        method: 'POST',
        body: { reason: trimmed },
      })
      setData((previous) =>
        previous
          ? {
              ...previous,
              user: {
                ...previous.user,
                status: 'suspended',
                suspendedAt: Date.now(),
                suspendedReason: trimmed,
              },
            }
          : previous,
      )
      toast.success('Account suspended. The action was added to the audit log.')
      setSuspendOpen(false)
      setReason('')
      reload()
      return
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        setSuspendOpen(false)
        reload()
        return
      }
      setReasonError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitReactivate() {
    setBusy(true)
    try {
      await api(`/api/admin/users/${encodeURIComponent(id)}/reactivate`, {
        method: 'POST',
        body: {},
      })
      setData((previous) =>
        previous
          ? {
              ...previous,
              user: {
                ...previous.user,
                status: 'active',
                suspendedAt: null,
                suspendedReason: null,
              },
            }
          : previous,
      )
      toast.success('Account reactivated.')
      setReactivateOpen(false)
      reload()
      return
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        setReactivateOpen(false)
        reload()
        return
      }
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!data && loading) {
    return (
      <div className="adm-stack">
        <div>
          <BackLink />
          <PageHeader title="User details" subtitle="Loading account record…" />
        </div>
        <DetailSkeleton />
      </div>
    )
  }

  if (!data && error) {
    if (isApiError(error) && error.status === 404) {
      return (
        <div className="adm-stack">
          <BackLink />
          <EmptyState
            icon="user"
            title="User not found"
            action={
              <Link to="/admin/users" className="btn btn-secondary">
                <Icon name="arrowLeft" size={15} />
                <span>Back to users</span>
              </Link>
            }
          >
            This account does not exist, or the user ID is not valid.
          </EmptyState>
        </div>
      )
    }
    return (
      <div className="adm-stack">
        <BackLink />
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      </div>
    )
  }

  if (!data) return null

  const { user, subscription, payments, teamMembers, counts, recentAudit } = data
  const isAdminAccount = user.role === 'admin'
  const isSuspended = user.status === 'suspended'

  return (
    <div className="adm-stack">
      <div>
        <BackLink />
        <PageHeader
          title={user.name || 'Unnamed user'}
          subtitle={
            <>
              {user.email || 'No email on file'} · Joined {formatDate(user.createdAt)}
            </>
          }
        >
          {isSuspended ? (
            <Button variant="primary" icon="check" onClick={() => setReactivateOpen(true)}>
              Reactivate account
            </Button>
          ) : (
            <Button
              variant="danger-ghost"
              icon="lock"
              disabled={isAdminAccount}
              title={isAdminAccount ? 'Admin accounts cannot be suspended here.' : undefined}
              onClick={() => {
                setReason('')
                setReasonError('')
                setSuspendOpen(true)
              }}
            >
              Suspend account
            </Button>
          )}
        </PageHeader>
        <div className="adm-title-row">
          <PlanBadge plan={user.plan} />
          <RoleBadge role={user.role} />
          <UserStatusBadge status={user.status} />
          {subscription ? <SubscriptionBadge status={subscription.status} /> : null}
          {isAdminAccount ? (
            <span className="adm-action-hint">Admin accounts cannot be suspended here.</span>
          ) : null}
        </div>
      </div>

      {error ? (
        <Banner
          tone="error"
          title="Could not refresh this user"
          action={
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Retry
            </Button>
          }
        >
          {errorMessage(error)}
        </Banner>
      ) : null}

      {isSuspended ? (
        <Banner tone="warning" title="Account suspended">
          Suspended {user.suspendedAt ? formatDateTime(user.suspendedAt) : 'recently'} —{' '}
          {user.suspendedReason || 'No reason recorded.'} The user cannot use the app or its APIs until
          the account is reactivated.
        </Banner>
      ) : null}

      <div className="adm-detail-grid">
        <section className="card card-pad" aria-labelledby="adm-profile-title">
          <div className="card-head">
            <div>
              <h2 className="card-title" id="adm-profile-title">
                Profile
              </h2>
              <p className="card-sub">Account identity from sign-in and workspace ownership</p>
            </div>
            <Avatar name={user.name} email={user.email} src={user.picture} size={40} />
          </div>
          <dl className="adm-kv">
            <KvRow label="User ID">
              <span className="mono adm-mono-id">{user.id}</span>
            </KvRow>
            <KvRow label="Sign-in email">{user.email || <span className="faint">Not provided</span>}</KvRow>
            <KvRow label="Email verified">
              {user.emailVerified ? (
                <Badge tone="green">Verified by sign-in provider</Badge>
              ) : (
                <Badge tone="slate">Not confirmed</Badge>
              )}
            </KvRow>
            <KvRow label="Workspace">
              {user.workspaceName || <span className="faint">No workspace</span>}
              {user.workspaceId ? <span className="cell-sub mono adm-mono-id">{user.workspaceId}</span> : null}
            </KvRow>
            <KvRow label="Role">
              {isAdminAccount ? 'Admin' : 'User'}
              {isAdminAccount ? ' (assigned by the server-side allowlist or database)' : ''}
            </KvRow>
            <KvRow label="Joined">{formatDateTime(user.createdAt)}</KvRow>
            <KvRow label="Last seen">{formatDateTime(user.lastSeenAt)}</KvRow>
          </dl>
        </section>

        <section className="card card-pad" aria-labelledby="adm-subscription-title">
          <div className="card-head">
            <div>
              <h2 className="card-title" id="adm-subscription-title">
                Subscription
              </h2>
              <p className="card-sub">Latest subscription record for this workspace</p>
            </div>
          </div>
          {subscription ? (
            <>
              <dl className="adm-kv">
                <KvRow label="Plan">
                  <PlanBadge plan={subscription.plan} />
                </KvRow>
                <KvRow label="Status">
                  <SubscriptionBadge status={subscription.status} />
                </KvRow>
                <KvRow label="Billing interval">{intervalLabel(subscription.interval)}</KvRow>
                <KvRow label="Amount">
                  <span className="num">
                    {formatMoney(subscription.amountCents, subscription.currency.toUpperCase())} per{' '}
                    {subscription.interval === 'year' ? 'year' : 'month'}
                  </span>
                </KvRow>
                <KvRow label="Current period ends">
                  {subscription.currentPeriodEnd ? formatDate(subscription.currentPeriodEnd) : '—'}
                </KvRow>
                <KvRow label="Cancels at period end">{subscription.cancelAtPeriodEnd ? 'Yes' : 'No'}</KvRow>
                {subscription.canceledAt ? (
                  <KvRow label="Canceled at">{formatDateTime(subscription.canceledAt)}</KvRow>
                ) : null}
                <KvRow label="Last updated">{formatDateTime(subscription.updatedAt)}</KvRow>
              </dl>
              <p className="adm-note">
                <Icon name="shield" size={14} />
                Read-only. Subscription state is set only by verified Stripe webhooks.
              </p>
            </>
          ) : (
            <div className="adm-empty-block">
              <span className="empty-icon" aria-hidden="true">
                <Icon name="card" size={20} />
              </span>
              <div>
                <strong>No paid subscription</strong>
                <p>
                  This workspace is on the Free plan. Paid features unlock after a verified Stripe
                  checkout and webhook.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="adm-detail-grid">
        <div className="stack">
          <section className="card card-pad" aria-labelledby="adm-usage-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="adm-usage-title">
                  Workspace usage
                </h2>
                <p className="card-sub">Record counts only — customer content is not shown to admins</p>
              </div>
            </div>
            <div className="adm-stat-grid">
              {(
                [
                  ['Clients', counts.clients, 'users'],
                  ['Proposals', counts.proposals, 'file'],
                  ['Reminders', counts.reminders, 'clock'],
                  ['Templates', counts.templates, 'message'],
                  ['Notifications', counts.notifications, 'bell'],
                ] as const
              ).map(([label, value, icon]) => (
                <div className="adm-stat" key={label}>
                  <span className="adm-stat-label">
                    <Icon name={icon} size={13} />
                    {label}
                  </span>
                  <span className="adm-stat-value num">{value.toLocaleString('en-US')}</span>
                </div>
              ))}
            </div>
            <p className="adm-note">
              <Icon name="lock" size={14} />
              Client names, proposal contents and reminder notes stay private to the workspace and are
              never shown in the admin console.
            </p>
          </section>

          <section className="card card-pad" aria-labelledby="adm-team-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="adm-team-title">
                  Team members
                </h2>
                <p className="card-sub">People with access to this workspace</p>
              </div>
              <Badge tone="slate">{teamMembers.length}</Badge>
            </div>
            {teamMembers.length === 0 ? (
              <p className="adm-empty-inline">No team members are recorded for this workspace.</p>
            ) : (
              <ul className="adm-member-list">
                {teamMembers.map((member) => (
                  <li className="adm-member-row" key={member.id}>
                    <Avatar name={member.name} email={member.email} size={30} />
                    <div className="grow">
                      <span className="cell-main">{member.name || 'Unnamed member'}</span>
                      <span className="cell-sub">{member.email || 'No email on file'}</span>
                    </div>
                    <Badge tone={member.role === 'owner' ? 'violet' : 'slate'}>
                      {member.role === 'owner' ? 'Owner' : 'Member'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="card card-pad" aria-labelledby="adm-payments-title">
          <div className="card-head">
            <div>
              <h2 className="card-title" id="adm-payments-title">
                Billing events
              </h2>
              <p className="card-sub">Payment and refund events from verified Stripe webhooks</p>
            </div>
          </div>
          {payments.length === 0 ? (
            <p className="adm-empty-inline">
              No billing events recorded yet. Events appear here after verified Stripe webhooks.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table adm-table adm-table-payments">
                <caption className="sr-only">Billing events for this user</caption>
                <thead>
                  <tr>
                    <th scope="col">Occurred</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="cell-right">Amount</th>
                    <th scope="col">Status</th>
                    <th scope="col">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => {
                    const type = paymentTypeLabel(payment.type)
                    return (
                      <tr key={payment.id}>
                        <td className="nowrap">{formatDateTime(payment.occurredAt)}</td>
                        <td>
                          <Badge tone={type.tone}>{type.label}</Badge>
                        </td>
                        <td className="cell-right num nowrap">
                          {formatMoney(payment.amountCents, (payment.currency || 'usd').toUpperCase())}
                        </td>
                        <td>{payment.status}</td>
                        <td className="overflow-wrap">{payment.description}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="card card-pad" aria-labelledby="adm-user-audit-title">
        <div className="card-head">
          <div>
            <h2 className="card-title" id="adm-user-audit-title">
              Admin actions for this user
            </h2>
            <p className="card-sub">Privileged actions recorded against this account</p>
          </div>
        </div>
        <AdminAuditTable
          logs={recentAudit}
          caption="Admin actions for this user"
          emptyText="No admin actions have been recorded for this user."
        />
      </section>

      <ConfirmDialog
        open={suspendOpen}
        title="Suspend this account?"
        tone="danger"
        confirmLabel="Suspend account"
        busy={busy}
        onCancel={closeSuspendDialog}
        onConfirm={() => void submitSuspend()}
        message={
          <>
            <strong>{displayName}</strong> will be blocked from the QuotePing app immediately. Their data
            stays intact and no subscription is changed. The action and reason are written to the admin
            audit log.
          </>
        }
      >
        <div className="field adm-dialog-field">
          <label className="field-label" htmlFor="adm-suspend-reason">
            Reason for suspension
          </label>
          <textarea
            id="adm-suspend-reason"
            className="textarea"
            rows={3}
            maxLength={300}
            placeholder="Describe why this account is being suspended."
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              if (reasonError) setReasonError('')
            }}
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonError ? 'adm-suspend-error' : 'adm-suspend-hint'}
          />
          {reasonError ? (
            <p id="adm-suspend-error" className="adm-dialog-error" role="alert">
              {reasonError}
            </p>
          ) : (
            <p id="adm-suspend-hint" className="field-hint">
              3–300 characters. Recorded in the admin audit log.
            </p>
          )}
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={reactivateOpen}
        title="Reactivate this account?"
        tone="primary"
        confirmLabel="Reactivate account"
        busy={busy}
        onCancel={closeReactivateDialog}
        onConfirm={() => void submitReactivate()}
        message={
          <>
            <strong>{displayName}</strong> will be able to open QuotePing and use their workspace again.
            The action is written to the admin audit log.
          </>
        }
      />
    </div>
  )
}
