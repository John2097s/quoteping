import { Link, useLocation } from '../../router'
import { signInHref, useSession } from '../../session'
import { useDocumentTitle } from '../../hooks'
import { Avatar, Badge, Banner, Spinner } from '../../ui'
import { Icon, type IconName } from '../../ui/icons'
import { PLANS, formatUsd } from '../../../shared/plans'

function AuthLoading({ title }: { title: string }) {
  return (
    <section className="auth-section">
      <div className="container">
        <div className="auth-center card card-pad auth-loading" role="status" aria-live="polite">
          <Spinner size={22} />
          <p>{title}</p>
        </div>
      </div>
    </section>
  )
}

function AlreadySignedIn({
  name,
  email,
  picture,
}: {
  name: string | null
  email: string | null
  picture: string | null
}) {
  return (
    <section className="auth-section">
      <div className="container">
        <div className="auth-center card card-pad auth-signed-in">
          <Avatar name={name} email={email} src={picture} size={58} />
          <h1>You are already signed in</h1>
          <p className="auth-lead">
            Signed in as <strong>{name || email || 'your account'}</strong>
            {name && email ? ` (${email})` : ''}.
          </p>
          <Link to="/app" className="btn btn-primary btn-lg btn-block">
            Open your dashboard
            <Icon name="arrowRight" size={17} />
          </Link>
          <p className="field-hint auth-footnote">
            Want to use a different account? Sign out from the dashboard first, then sign in again.
          </p>
        </div>
      </div>
    </section>
  )
}

const FREE_POINTS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'file',
    title: 'Every proposal in view',
    text: 'Draft, Sent, Viewed, Accepted, Rejected or Expired — with a full activity timeline.',
  },
  {
    icon: 'clock',
    title: 'Follow-ups that do not slip',
    text: 'Upcoming and overdue reminders sit at the top of your dashboard, with in-app notifications.',
  },
  {
    icon: 'shield',
    title: 'Your data stays yours',
    text: 'Private workspace, server-side access checks, JSON export and account deletion in Settings.',
  },
]

function AuthSide() {
  return (
    <div className="auth-side">
      <Badge tone="blue">Free plan included</Badge>
      <h2>Start with 5 proposals and 10 clients</h2>
      <p className="muted">
        No credit card is needed. Your workspace is created the first time you sign in, and you
        can upgrade from Billing whenever you are ready.
      </p>
      <ul className="auth-side-list">
        {FREE_POINTS.map((point) => (
          <li key={point.title}>
            <span className="auth-side-icon" aria-hidden="true">
              <Icon name={point.icon} size={17} />
            </span>
            <span>
              <strong>{point.title}</strong>
              <small>{point.text}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function LoginPage() {
  useDocumentTitle('Log in')
  const { session, loading } = useSession()
  if (loading && !session) return <AuthLoading title="Checking your session…" />
  if (session?.user) {
    return (
      <AlreadySignedIn
        name={session.user.name}
        email={session.user.email}
        picture={session.user.picture}
      />
    )
  }

  return (
    <section className="auth-section" aria-labelledby="login-title">
      <div className="container auth-layout">
        <div className="card card-pad auth-card">
          <span className="auth-icon" aria-hidden="true">
            <Icon name="lock" size={22} />
          </span>
          <p className="eyebrow">Welcome back</p>
          <h1 id="login-title" className="auth-title">
            Log in to QuotePing
          </h1>
          <p className="auth-lead">
            Sign in with your Freebuff account to open your workspace.
          </p>

          {session?.mode === 'setup' ? (
            <div className="auth-banner">
              <Banner tone="warning" title="Sign-in is not configured on this deployment yet.">
                The site operator needs to connect Freebuff sign-in before accounts can log in.
              </Banner>
            </div>
          ) : null}

          <a href={signInHref('/app')} className="btn btn-primary btn-lg btn-block auth-provider">
            Sign in with Freebuff
            <Icon name="arrowRight" size={17} />
          </a>
          <p className="auth-provider-note">
            Continue with Google, GitHub or Apple through Freebuff. QuotePing never sees your
            password, and there is no separate QuotePing password to remember.
          </p>

          <div className="auth-divider" aria-hidden="true">
            <span>New to QuotePing?</span>
          </div>

          <div className="auth-links">
            <Link to="/register" className="btn btn-secondary btn-block">
              Create an account
            </Link>
            <Link to="/forgot-password" className="auth-text-link">
              Trouble signing in? Account recovery
            </Link>
          </div>
        </div>
        <AuthSide />
      </div>
    </section>
  )
}

export function RegisterPage() {
  useDocumentTitle('Create your account')
  const { session, loading } = useSession()
  const { query } = useLocation()

  const planParam = query.get('plan')
  const intervalParam = query.get('interval') === 'year' ? 'year' : 'month'
  const chosenPlan = planParam === 'pro' || planParam === 'business' ? planParam : null

  if (loading && !session) return <AuthLoading title="Checking your session…" />
  if (session?.user) {
    return (
      <AlreadySignedIn
        name={session.user.name}
        email={session.user.email}
        picture={session.user.picture}
      />
    )
  }

  return (
    <section className="auth-section" aria-labelledby="register-title">
      <div className="container auth-layout">
        <div className="card card-pad auth-card">
          <span className="auth-icon" aria-hidden="true">
            <Icon name="sparkles" size={22} />
          </span>
          <p className="eyebrow">Get started</p>
          <h1 id="register-title" className="auth-title">
            Create your QuotePing account
          </h1>
          <p className="auth-lead">
            One click starts everything: sign in with Freebuff and your workspace is ready on the
            Free plan.
          </p>

          {chosenPlan ? (
            <div className="auth-banner">
              <Banner tone="info" title={`You picked ${PLANS[chosenPlan].name} (${intervalParam === 'year' ? 'yearly' : 'monthly'} billing)`}>
                {PLANS[chosenPlan].name} costs{' '}
                {formatUsd(
                  (intervalParam === 'year'
                    ? PLANS[chosenPlan].priceYearlyUsd
                    : PLANS[chosenPlan].priceMonthlyUsd) * 100,
                )}{' '}
                per {intervalParam}. After you sign in, open Billing in your workspace to continue to
                checkout. Nothing is charged during sign-up.
              </Banner>
            </div>
          ) : null}

          {session?.mode === 'setup' ? (
            <div className="auth-banner">
              <Banner tone="warning" title="Sign-in is not configured on this deployment yet.">
                The site operator needs to connect Freebuff sign-in before new accounts can be
                created.
              </Banner>
            </div>
          ) : null}

          <a href={signInHref('/app')} className="btn btn-primary btn-lg btn-block auth-provider">
            Sign in with Freebuff
            <Icon name="arrowRight" size={17} />
          </a>
          <p className="auth-provider-note">
            Use Google, GitHub or Apple through Freebuff. First time here? Your Freebuff sign-in
            creates the QuotePing account automatically.
          </p>

          <ol className="auth-steps">
            <li>
              <span className="auth-step-num" aria-hidden="true">
                1
              </span>
              <span>
                <strong>Sign in or create a Freebuff account</strong>
                <small>Choose Google, GitHub or Apple on Freebuff’s secure page.</small>
              </span>
            </li>
            <li>
              <span className="auth-step-num" aria-hidden="true">
                2
              </span>
              <span>
                <strong>Your workspace opens on Free</strong>
                <small>5 proposals, 10 clients, manual reminders, 3 templates and basic analytics.</small>
              </span>
            </li>
            <li>
              <span className="auth-step-num" aria-hidden="true">
                3
              </span>
              <span>
                <strong>Upgrade only if you need more</strong>
                <small>Pro and Business are one click away in Billing when checkout is connected.</small>
              </span>
            </li>
          </ol>

          <div className="auth-divider" aria-hidden="true">
            <span>Already have an account?</span>
          </div>
          <div className="auth-links">
            <Link to="/login" className="btn btn-secondary btn-block">
              Log in instead
            </Link>
          </div>
        </div>
        <AuthSide />
      </div>
    </section>
  )
}

export function ForgotPasswordPage() {
  useDocumentTitle('Account recovery')
  const { session, loading } = useSession()
  const signedIn = Boolean(session?.user)

  return (
    <section className="auth-section" aria-labelledby="recovery-title">
      <div className="container auth-layout">
        <div className="card card-pad auth-card">
          <span className="auth-icon" aria-hidden="true">
            <Icon name="help" size={22} />
          </span>
          <p className="eyebrow">Account recovery</p>
          <h1 id="recovery-title" className="auth-title">
            Can’t get into your account?
          </h1>
          <p className="auth-lead">
            QuotePing does not have its own password. Freebuff manages sign-in, so password resets
            happen with Freebuff — not here.
          </p>

          <ol className="auth-steps auth-steps-roomy">
            <li>
              <span className="auth-step-num" aria-hidden="true">
                1
              </span>
              <span>
                <strong>Try signing in again</strong>
                <small>
                  Use the same option you used before — Google, GitHub or Apple through Freebuff —
                  and make sure it is the same email address you signed up with.
                </small>
              </span>
            </li>
            <li>
              <span className="auth-step-num" aria-hidden="true">
                2
              </span>
              <span>
                <strong>Recover your Freebuff account</strong>
                <small>
                  If you cannot get into Google, GitHub, Apple or Freebuff itself, recover that
                  account with your provider first. QuotePing has no way to reset those credentials.
                </small>
              </span>
            </li>
            <li>
              <span className="auth-step-num" aria-hidden="true">
                3
              </span>
              <span>
                <strong>Still locked out? Contact support</strong>
                <small>
                  Send a message from the Contact page with the email address linked to your
                  QuotePing account (or your account ID from Settings) and what happens when you try
                  to sign in.
                </small>
              </span>
            </li>
          </ol>

          {signedIn ? (
            <div className="auth-banner">
              <Banner tone="success" title="You are signed in right now">
                Open your dashboard from the button below, or sign out first to test another
                account.
              </Banner>
            </div>
          ) : null}

          <div className="auth-links">
            <Link to={signedIn ? '/app' : '/login'} className="btn btn-primary btn-lg btn-block">
              {signedIn ? 'Open your dashboard' : 'Go to log in'}
              <Icon name="arrowRight" size={17} />
            </Link>
            <Link to="/contact" className="btn btn-secondary btn-block">
              Contact support
            </Link>
          </div>
          <p className="field-hint auth-footnote">
            For your security, never send passwords, one-time codes or card numbers in a support
            message.
          </p>
        </div>

        <div className="auth-side">
          <Badge tone="slate">Why no password form?</Badge>
          <h2>One secure way in</h2>
          <p className="muted">
            Freebuff signs you in with OpenID Connect, so QuotePing never stores or checks a
            password for you. That removes a whole category of risk from your account.
          </p>
          <ul className="auth-side-list">
            <li>
              <span className="auth-side-icon" aria-hidden="true">
                <Icon name="lock" size={17} />
              </span>
              <span>
                <strong>No QuotePing password exists</strong>
                <small>Nothing to leak, reuse or reset on our side.</small>
              </span>
            </li>
            <li>
              <span className="auth-side-icon" aria-hidden="true">
                <Icon name="globe" size={17} />
              </span>
              <span>
                <strong>Google, GitHub or Apple through Freebuff</strong>
                <small>Choose whichever provider you already use and trust.</small>
              </span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  )
}
