import { useState } from 'react'
import { Link, useRouter } from '../../router'
import { api, errorMessage } from '../../api'
import { useAsync, useDocumentTitle } from '../../hooks'
import { signInHref, useSession } from '../../session'
import { Banner, Button, ErrorState, Icon, Skeleton, useToast, Wordmark } from '../../ui'
import { formatDate } from '../../format'
import type { InviteInfo } from '../../../shared/types'

export function InvitePage({ params }: { params: Record<string, string> }) {
  useDocumentTitle('Workspace invite')
  const token = params.token ?? ''
  const { session, loading: sessionLoading, refresh } = useSession()
  const { navigate } = useRouter()
  const toast = useToast()
  const signedIn = Boolean(session?.user)

  const { data, loading, error, reload } = useAsync<InviteInfo>(
    (signal) => api<InviteInfo>(`/api/team/invites/${token}`, { signal }),
    [token],
  )
  const [accepting, setAccepting] = useState(false)
  const [acceptError, setAcceptError] = useState<unknown>(null)

  async function accept() {
    if (accepting) return
    setAccepting(true)
    setAcceptError(null)
    try {
      const result = await api<{ ok: true; workspaceId: string; workspaceName: string }>(
        `/api/team/invites/${token}/accept`,
        { method: 'POST' },
      )
      await refresh()
      toast.success(`You joined ${result.workspaceName}.`)
      navigate('/app')
    } catch (err) {
      setAcceptError(err)
      setAccepting(false)
    }
  }

  return (
    <section className="invite-page" aria-labelledby="invite-title">
      <div className="container invite-container">
        <div className="invite-card card card-pad">
          <div className="invite-brand">
            <Wordmark />
          </div>

          {sessionLoading ? (
            <div className="skeleton-lines" aria-hidden="true">
              <Skeleton width="55%" height={24} />
              <Skeleton width="90%" height={13} />
              <Skeleton width="70%" height={13} />
              <Skeleton width="100%" height={40} />
            </div>
          ) : !session ? (
            <>
              <h1 id="invite-title" className="invite-title">
                Workspace invitation
              </h1>
              <p className="invite-lead">
                Sign in to view and accept this invitation to join a team workspace on QuotePing.
              </p>
              <div className="invite-actions">
                <Link to="/app" className="btn btn-secondary btn-block">
                  Go to sign in
                </Link>
              </div>
            </>
          ) : !session.user ? (
            <>
              <span className="invite-icon" aria-hidden="true">
                <Icon name="mail" size={24} />
              </span>
              <h1 id="invite-title" className="invite-title">
                You have been invited to a workspace
              </h1>
              <p className="invite-lead">
                {session.mode === 'freebuff'
                  ? 'Sign in with the email address that received the invite. QuotePing checks the email on your sign-in before it adds you to the workspace.'
                  : 'Sign-in is available on the deployed site through Freebuff. This local preview cannot open real invite links.'}
              </p>
              {session.mode === 'freebuff' ? (
                <div className="invite-actions">
                  <a href={signInHref(`/invite/${token}`)} className="btn btn-primary btn-lg btn-block">
                    Sign in to continue
                  </a>
                  <p className="field-hint center-text">
                    New to QuotePing? Signing in creates your free account first. Then you can accept
                    the invite.
                  </p>
                </div>
              ) : (
                <div className="invite-actions">
                  <Link to="/" className="btn btn-secondary btn-block">
                    Back to home
                  </Link>
                </div>
              )}
            </>
          ) : loading && !data ? (
            <div className="skeleton-lines" aria-hidden="true">
              <Skeleton width="55%" height={24} />
              <Skeleton width="90%" height={13} />
              <Skeleton width="70%" height={13} />
              <Skeleton width="100%" height={40} />
            </div>
          ) : error && !data ? (
            <>
              <h1 id="invite-title" className="invite-title">
                This invite link cannot be used
              </h1>
              <ErrorState message={errorMessage(error)} onRetry={reload} />
              <div className="invite-actions">
                <Link to="/app" className="btn btn-secondary btn-block">
                  Go to your workspace
                </Link>
              </div>
            </>
          ) : data ? (
            <>
              <span className="invite-icon" aria-hidden="true">
                <Icon name="layers" size={24} />
              </span>
              <p className="eyebrow center-text">Workspace invitation</p>
              <h1 id="invite-title" className="invite-title">
                Join “{data.workspaceName}” on QuotePing
              </h1>
              <p className="invite-lead">
                You were invited as <strong>{data.email}</strong>. Members of this workspace share
                its clients, proposals, reminders and email templates.
              </p>

              <dl className="kv invite-kv">
                <div className="kv-row">
                  <dt>Workspace</dt>
                  <dd>{data.workspaceName}</dd>
                </div>
                <div className="kv-row">
                  <dt>Invited email</dt>
                  <dd>{data.email}</dd>
                </div>
                <div className="kv-row">
                  <dt>Signed in as</dt>
                  <dd>{session.user.email || 'No email on your account'}</dd>
                </div>
                <div className="kv-row">
                  <dt>Invite expires</dt>
                  <dd>{formatDate(data.expiresAt)}</dd>
                </div>
              </dl>

              {acceptError ? (
                <div className="invite-actions">
                  <Banner tone="error" title="Could not accept the invite">
                    {errorMessage(acceptError)}
                  </Banner>
                </div>
              ) : null}

              {data.canAccept ? (
                <div className="invite-actions">
                  <Button
                    variant="primary"
                    size="lg"
                    block
                    icon="check"
                    loading={accepting}
                    onClick={() => void accept()}
                  >
                    Accept invite
                  </Button>
                  <p className="field-hint center-text">
                    You will switch to this shared workspace. You can leave it at any time from the
                    Team page.
                  </p>
                </div>
              ) : (
                <>
                  <Banner tone="warning" title="This invite cannot be accepted right now">
                    {data.reason || 'Ask the workspace owner for a new invitation.'}
                  </Banner>
                  <div className="invite-actions">
                    <Link to="/app" className="btn btn-secondary btn-block">
                      Go to your workspace
                    </Link>
                  </div>
                </>
              )}
            </>
          ) : null}
        </div>
      </div>
    </section>
  )
}
