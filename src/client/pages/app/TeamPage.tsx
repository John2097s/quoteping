import { useState, type FormEvent } from 'react'
import { Link, useRouter } from '../../router'
import { api, errorMessage } from '../../api'
import { copyText, useAsync, useDocumentTitle } from '../../hooks'
import { useSession } from '../../session'
import {
  Avatar,
  Badge,
  Banner,
  Button,
  ConfirmDialog,
  ErrorState,
  Icon,
  PageHeader,
  useToast,
} from '../../ui'
import { formatDate } from '../../format'
import { PLANS } from '../../../shared/plans'
import type { InviteInfo, TeamData, TeamInvite, TeamMember } from '../../../shared/types'
import { ListSkeleton } from './shared'

type InviteCreated = { email: string; inviteUrl: string; emailSent: boolean }

function inviteTone(status: TeamInvite['status']): 'amber' | 'green' | 'slate' | 'red' {
  switch (status) {
    case 'pending':
      return 'amber'
    case 'accepted':
      return 'green'
    case 'revoked':
      return 'red'
    default:
      return 'slate'
  }
}

export function TeamPage() {
  useDocumentTitle('Team')
  const { session, refresh } = useSession()
  const { navigate } = useRouter()
  const toast = useToast()
  const { data, loading, error, reload } = useAsync<TeamData>(
    (signal) => api<TeamData>('/api/team', { signal }),
    [],
  )
  const [email, setEmail] = useState('')
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState<unknown>(null)
  const [created, setCreated] = useState<InviteCreated | null>(null)
  const [copied, setCopied] = useState(false)
  const [removing, setRemoving] = useState<TeamMember | null>(null)
  const [revoking, setRevoking] = useState<TeamInvite | null>(null)
  const [rowBusy, setRowBusy] = useState(false)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)

  const plan = data?.plan ?? session?.workspace?.plan ?? 'free'
  const planInfo = PLANS[plan]
  const isOwner = data?.isOwner ?? false

  async function createInvite(event: FormEvent) {
    event.preventDefault()
    if (inviting) return
    const trimmed = email.trim()
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setInviteError(new Error('Enter a valid email address for your teammate.'))
      return
    }
    setInviting(true)
    setInviteError(null)
    try {
      const result = await api<{ invite: TeamInvite; inviteUrl: string; emailSent: boolean }>(
        '/api/team/invites',
        { method: 'POST', body: { email: trimmed } },
      )
      setCreated({ email: trimmed, inviteUrl: result.inviteUrl, emailSent: result.emailSent })
      setEmail('')
      setCopied(false)
      toast.success('Invite created.')
      reload()
      void refresh()
    } catch (err) {
      setInviteError(err)
    } finally {
      setInviting(false)
    }
  }

  async function copyInviteLink() {
    if (!created) return
    const ok = await copyText(created.inviteUrl)
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } else {
      toast.error('Could not copy the link. Select it and copy it manually.')
    }
  }

  async function confirmRemove() {
    if (!removing || rowBusy) return
    setRowBusy(true)
    try {
      await api(`/api/team/members/${removing.userId}`, { method: 'DELETE' })
      toast.success(`${removing.name || removing.email || 'The member'} was removed from the workspace.`)
      setRemoving(null)
      reload()
      void refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setRowBusy(false)
    }
  }

  async function confirmRevoke() {
    if (!revoking || rowBusy) return
    setRowBusy(true)
    try {
      await api(`/api/team/invites/${revoking.id}`, { method: 'DELETE' })
      toast.success('Invite revoked. The seat is free again.')
      setRevoking(null)
      reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setRowBusy(false)
    }
  }

  async function confirmLeave() {
    if (leaving) return
    setLeaving(true)
    try {
      await api('/api/team/leave', { method: 'POST' })
      toast.success('You left the workspace. You are back in your personal workspace.')
      setLeaveOpen(false)
      await refresh()
      navigate('/app')
    } catch (err) {
      toast.error(errorMessage(err))
      setLeaving(false)
      setLeaveOpen(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="stack">
        <PageHeader title="Team" />
        <div className="card card-pad">
          <ListSkeleton rows={3} />
        </div>
      </div>
    )
  }
  if (error && !data) {
    return (
      <div className="stack">
        <PageHeader title="Team" />
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      </div>
    )
  }
  if (!data) return null

  if (!data.allowed) {
    return (
      <div className="stack">
        <PageHeader
          title="Team"
          subtitle="Share one workspace with your team and keep every client and proposal in sync."
        />
        <section className="card card-pad team-locked">
          <span className="team-locked-icon" aria-hidden="true">
            <Icon name="crown" size={26} />
          </span>
          <Badge tone="violet">Business feature</Badge>
          <h2>Team workspace is part of the Business plan</h2>
          <p>
            You are on {planInfo.name}. Upgrade to Business to invite up to 5 team members
            (including you) into this workspace. Everyone you invite sees the same clients,
            proposals, reminders and templates, and can work on them together.
          </p>
          <ul className="check-list team-locked-list">
            <li>
              <Icon name="check" size={15} />
              <span>Up to 5 team members including the owner</span>
            </li>
            <li>
              <Icon name="check" size={15} />
              <span>Shared workspace for clients, proposals, reminders and templates</span>
            </li>
            <li>
              <Icon name="check" size={15} />
              <span>Invite by email, remove members, and free seats when someone leaves</span>
            </li>
            <li>
              <Icon name="check" size={15} />
              <span>All Pro features: unlimited records, automated reminders, CSV export</span>
            </li>
          </ul>
          <div className="row wrap gap-8 center">
            {isOwner ? (
              <Link to="/app/billing" className="btn btn-primary btn-lg">
                Upgrade to Business
              </Link>
            ) : (
              <p className="muted">Ask the workspace owner to upgrade to Business.</p>
            )}
            <Link to="/pricing" className="btn btn-secondary btn-lg">
              Compare plans
            </Link>
          </div>
        </section>
      </div>
    )
  }

  const usedSeats = data.memberCount + data.pendingInvites
  const seatsFull = usedSeats >= data.maxMembers
  const inviteLimitHit = (() => {
    if (inviteError instanceof Error && 'code' in inviteError) {
      const code = (inviteError as { code?: string }).code
      return code === 'limit_reached' || code === 'already_member' || code === 'invite_exists'
    }
    return false
  })()

  return (
    <div className="stack">
      <PageHeader
        title="Team"
        subtitle={`People with access to “${data.workspaceName}”. Everyone in this workspace can view and edit its clients, proposals, reminders and templates.`}
      >
        <Badge tone="violet">Business</Badge>
      </PageHeader>

      <div className="team-grid">
        <div className="stack">
          <section className="card card-pad" aria-labelledby="team-members-title">
            <div className="card-head">
              <div>
                <h2 id="team-members-title" className="card-title">
                  Members
                </h2>
                <p className="card-sub" aria-live="polite">
                  {usedSeats} of {data.maxMembers} seats used ({data.memberCount} member
                  {data.memberCount === 1 ? '' : 's'} + {data.pendingInvites} pending invite
                  {data.pendingInvites === 1 ? '' : 's'}).
                </p>
              </div>
            </div>
            <ul className="member-list">
              {data.members.map((member) => (
                <li key={member.userId} className="member-row">
                  <Avatar name={member.name} email={member.email} size={38} />
                  <div className="member-text">
                    <span className="member-name">
                      {member.name || 'Team member'}{' '}
                      {member.isYou ? <Badge tone="slate">You</Badge> : null}
                    </span>
                    <span className="member-email">{member.email || 'No email on file'}</span>
                  </div>
                  <div className="member-side">
                    <Badge tone={member.role === 'owner' ? 'violet' : 'blue'}>
                      {member.role === 'owner' ? 'Owner' : 'Member'}
                    </Badge>
                    <span className="member-joined">Joined {formatDate(member.joinedAt)}</span>
                  </div>
                  {isOwner && member.role === 'member' ? (
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => setRemoving(member)}
                    >
                      Remove
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
            {isOwner ? (
              <p className="field-hint mt-12">
                As the owner you manage billing and seats. You cannot remove yourself or transfer
                ownership.
              </p>
            ) : (
              <p className="field-hint mt-12">
                Only the workspace owner can invite, remove members or manage billing.
              </p>
            )}
          </section>

          <section className="card card-pad" aria-labelledby="team-invites-title">
            <div className="card-head">
              <div>
                <h2 id="team-invites-title" className="card-title">
                  Invitations
                </h2>
                <p className="card-sub">
                  Invites expire after 7 days. A teammate can accept only when signed in with the
                  invited email address.
                </p>
              </div>
            </div>

            {inviteError ? (
              <div className="mb-12">
                <Banner
                  tone={inviteLimitHit ? 'warning' : 'error'}
                  title={inviteLimitHit ? 'Invite not created' : 'Could not create the invite'}
                >
                  {errorMessage(inviteError)}
                </Banner>
              </div>
            ) : null}

            {isOwner ? (
              seatsFull ? (
                <p className="info-note">
                  <Icon name="info" size={15} />
                  <span>
                    All {data.maxMembers} seats are in use. Remove a member or revoke a pending
                    invite to invite someone new.
                  </span>
                </p>
              ) : (
                <form className="invite-form" onSubmit={createInvite} noValidate>
                  <div className="field grow">
                    <label className="field-label" htmlFor="invite-email">
                      Teammate email
                    </label>
                    <input
                      id="invite-email"
                      className="input"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="teammate@company.com"
                      maxLength={254}
                      autoComplete="off"
                    />
                  </div>
                  <Button variant="primary" type="submit" icon="plus" loading={inviting}>
                    Create invite
                  </Button>
                </form>
              )
            ) : (
              <p className="muted">Only the workspace owner can invite people to this workspace.</p>
            )}

            {created ? (
              <div className="invite-created" role="status">
                <div className="invite-created-head">
                  <span className="invite-created-icon" aria-hidden="true">
                    <Icon name={created.emailSent ? 'check' : 'info'} size={17} />
                  </span>
                  <div>
                    <strong>
                      {created.emailSent
                        ? `Invite email accepted for ${created.email}`
                        : `Invite created for ${created.email}`}
                    </strong>
                    <p>
                      {created.emailSent
                        ? 'The email provider accepted the invitation message. You can also share the link directly.'
                        : 'Email delivery is not connected, so no email was sent. Copy this link and send it to your teammate yourself.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Dismiss invite link"
                    title="Dismiss"
                    onClick={() => setCreated(null)}
                  >
                    <Icon name="x" size={15} />
                  </button>
                </div>
                <div className="invite-link-row">
                  <input
                    className="input invite-link-input"
                    readOnly
                    value={created.inviteUrl}
                    aria-label="Invite link"
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <Button variant="secondary" icon={copied ? 'check' : 'copy'} onClick={() => void copyInviteLink()}>
                    {copied ? 'Copied' : 'Copy link'}
                  </Button>
                </div>
                <p className="field-hint">
                  Share this link only with {created.email}. It works once, only for that email
                  address, and expires in 7 days. QuotePing stores only a hash of the link, so copy
                  it now — you cannot see it again after you leave this page.
                </p>
              </div>
            ) : null}

            {data.invites.length === 0 ? (
              <p className="muted mt-12">No invitations have been created yet.</p>
            ) : (
              <div className="table-wrap mt-12">
                <table className="data-table">
                  <caption className="sr-only">Workspace invitations</caption>
                  <thead>
                    <tr>
                      <th scope="col">Email</th>
                      <th scope="col">Status</th>
                      <th scope="col">Expires</th>
                      <th scope="col">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.invites.map((invite) => (
                      <tr key={invite.id}>
                        <td>
                          <span className="cell-main cell-soft">{invite.email}</span>
                          <span className="cell-sub">Sent {formatDate(invite.createdAt)}</span>
                        </td>
                        <td>
                          <Badge tone={inviteTone(invite.status)}>
                            {invite.status.charAt(0).toUpperCase() + invite.status.slice(1)}
                          </Badge>
                        </td>
                        <td className="nowrap">
                          {invite.status === 'pending' ? formatDate(invite.expiresAt) : '—'}
                        </td>
                        <td>
                          {isOwner && invite.status === 'pending' ? (
                            <button
                              type="button"
                              className="btn btn-danger-ghost btn-sm"
                              onClick={() => setRevoking(invite)}
                            >
                              Revoke
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="stack">
          <section className="card card-pad" aria-labelledby="team-how-title">
            <h2 id="team-how-title" className="card-title">
              How shared workspaces work
            </h2>
            <ul className="check-list mt-12">
              <li>
                <Icon name="check" size={15} />
                <span>Every member of “{data.workspaceName}” sees the same clients, proposals, reminders and templates.</span>
              </li>
              <li>
                <Icon name="check" size={15} />
                <span>Activity records show who made each change.</span>
              </li>
              <li>
                <Icon name="check" size={15} />
                <span>Each person keeps their own Personal workspace too. You can return to it after leaving this one.</span>
              </li>
              <li>
                <Icon name="check" size={15} />
                <span>Team access needs an active Business plan. If the plan ends, members go back to their personal workspaces automatically.</span>
              </li>
            </ul>
          </section>

          {!data.isOwner ? (
            <section className="card card-pad" aria-labelledby="team-leave-title">
              <h2 id="team-leave-title" className="card-title">
                Leave this workspace
              </h2>
              <p className="card-sub">
                You will lose access to this team workspace and go back to your personal workspace.
                The owner can invite you again later.
              </p>
              <Button variant="danger-ghost" icon="logout" className="mt-12" onClick={() => setLeaveOpen(true)}>
                Leave workspace
              </Button>
            </section>
          ) : null}
        </aside>
      </div>

      <ConfirmDialog
        open={removing !== null}
        title="Remove this team member?"
        confirmLabel="Remove member"
        busy={rowBusy}
        onCancel={() => setRemoving(null)}
        onConfirm={confirmRemove}
        message={
          removing ? (
            <>
              <strong>{removing.name || removing.email}</strong> will lose access to “
              {data.workspaceName}” immediately and return to their personal workspace. The seat is
              free again.
            </>
          ) : null
        }
      />

      <ConfirmDialog
        open={revoking !== null}
        title="Revoke this invite?"
        confirmLabel="Revoke invite"
        busy={rowBusy}
        onCancel={() => setRevoking(null)}
        onConfirm={confirmRevoke}
        message={
          revoking ? (
            <>
              The invite link sent to <strong>{revoking.email}</strong> will stop working and the
              seat is free again.
            </>
          ) : null
        }
      />

      <ConfirmDialog
        open={leaveOpen}
        title="Leave this workspace?"
        confirmLabel="Leave workspace"
        busy={leaving}
        onCancel={() => setLeaveOpen(false)}
        onConfirm={() => void confirmLeave()}
        message={
          <>
            You will lose access to the shared clients, proposals and reminders in{' '}
            <strong>{data.workspaceName}</strong>. You can keep working in your personal workspace.
          </>
        }
      />
    </div>
  )
}

export type { InviteInfo }
