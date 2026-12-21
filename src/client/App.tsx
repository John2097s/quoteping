import type { ComponentType, ReactNode } from 'react'
import { Link, matchPath, useLocation } from './router'
import { signInHref, useSession } from './session'
import { Button, Icon, Spinner, Wordmark } from './ui'
import { PublicLayout } from './layouts/PublicLayout'
import { AppLayout } from './layouts/AppLayout'
import { AdminLayout } from './layouts/AdminLayout'
import {
  ContactPage,
  CookieSettingsPage,
  FaqPage,
  FeaturesPage,
  ForgotPasswordPage,
  HowItWorksPage,
  LandingPage,
  LoginPage,
  NotFoundPage,
  PricingPage,
  PrivacyPage,
  RegisterPage,
  TermsPage,
} from './pages/public'
import {
  AdminAuditLogsPage,
  AdminOverviewPage,
  AdminSubscriptionsPage,
  AdminSupportPage,
  AdminUserDetailPage,
  AdminUsersPage,
  type AdminPageProps,
} from './pages/admin'
import {
  BillingPage,
  ClientDetailPage,
  ClientsPage,
  DashboardPage,
  InvitePage,
  NotificationsPage,
  ProposalDetailPage,
  ProposalFormPage,
  ProposalsPage,
  RemindersPage,
  SettingsPage,
  TeamPage,
  TemplatesPage,
  type AppPageProps,
} from './pages/app'

const PUBLIC_PAGES: Record<string, ComponentType> = {
  '/': LandingPage,
  '/features': FeaturesPage,
  '/how-it-works': HowItWorksPage,
  '/pricing': PricingPage,
  '/faq': FaqPage,
  '/contact': ContactPage,
  '/login': LoginPage,
  '/register': RegisterPage,
  '/forgot-password': ForgotPasswordPage,
  '/privacy': PrivacyPage,
  '/terms': TermsPage,
  '/cookie-settings': CookieSettingsPage,
}

type AppRoute = { pattern: string; component: ComponentType<AppPageProps> }

// Order matters: static segments (e.g. /app/proposals/new) come before :id routes.
const APP_ROUTES: AppRoute[] = [
  { pattern: '/app', component: DashboardPage },
  { pattern: '/app/clients', component: ClientsPage },
  { pattern: '/app/clients/:id', component: ClientDetailPage },
  { pattern: '/app/proposals', component: ProposalsPage },
  { pattern: '/app/proposals/new', component: ProposalFormPage },
  { pattern: '/app/proposals/:id/edit', component: ProposalFormPage },
  { pattern: '/app/proposals/:id', component: ProposalDetailPage },
  { pattern: '/app/reminders', component: RemindersPage },
  { pattern: '/app/templates', component: TemplatesPage },
  { pattern: '/app/notifications', component: NotificationsPage },
  { pattern: '/app/billing', component: BillingPage },
  { pattern: '/app/settings', component: SettingsPage },
  { pattern: '/app/team', component: TeamPage },
]

const ADMIN_ROUTES: AppRoute[] = [
  { pattern: '/admin', component: AdminOverviewPage as ComponentType<AdminPageProps> },
  { pattern: '/admin/users', component: AdminUsersPage as ComponentType<AdminPageProps> },
  { pattern: '/admin/users/:id', component: AdminUserDetailPage as ComponentType<AdminPageProps> },
  { pattern: '/admin/subscriptions', component: AdminSubscriptionsPage as ComponentType<AdminPageProps> },
  { pattern: '/admin/support', component: AdminSupportPage as ComponentType<AdminPageProps> },
  { pattern: '/admin/audit-logs', component: AdminAuditLogsPage as ComponentType<AdminPageProps> },
]

function GateShell({ children }: { children: ReactNode }) {
  return (
    <div className="gate">
      <div className="gate-card">
        <div className="gate-brand">
          <Link to="/" className="brand-link" aria-label="QuotePing home">
            <Wordmark />
          </Link>
        </div>
        {children}
      </div>
    </div>
  )
}

function RequireAuth({ admin = false, children }: { admin?: boolean; children: ReactNode }) {
  const { session, loading, error, refresh } = useSession()
  const { path, search } = useLocation()

  if (loading && !session) {
    return (
      <div className="sr-loading-shell">
        <div className="gate-loading">
          <Spinner size={22} />
          <span>Loading QuotePing…</span>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <GateShell>
        <span className="gate-icon gate-icon-danger" aria-hidden="true">
          <Icon name="alert" size={24} />
        </span>
        <h1>We could not reach QuotePing</h1>
        <p>{error || 'Check your internet connection and try again.'}</p>
        <div className="gate-actions">
          <Button variant="primary" icon="refresh" onClick={() => void refresh()}>
            Try again
          </Button>
          <Link to="/" className="btn btn-ghost">
            Back to home
          </Link>
        </div>
      </GateShell>
    )
  }

  if (session.mode === 'setup' || !session.database) {
    return (
      <GateShell>
        <span className="gate-icon" aria-hidden="true">
          <Icon name="sliders" size={24} />
        </span>
        <h1>QuotePing is still being set up</h1>
        <p>
          The database for this deployment is not ready yet. Please try again in a moment.
        </p>
        <div className="gate-actions">
          <Link to="/" className="btn btn-secondary">
            Back to home
          </Link>
        </div>
      </GateShell>
    )
  }

  if (!session.user) {
    const returnTo = `${path}${search}`
    return (
      <GateShell>
        <span className="gate-icon" aria-hidden="true">
          <Icon name="lock" size={24} />
        </span>
        <h1>Sign in to continue</h1>
        <p>
          Your clients, proposals and reminders are private to your account. Sign in with Freebuff
          to open your workspace.
        </p>
        <div className="gate-actions">
          {session.mode === 'freebuff' ? (
            <a href={signInHref(returnTo)} className="btn btn-primary btn-lg btn-block">
              <Icon name="shield" size={17} />
              <span>Sign in with Freebuff</span>
            </a>
          ) : (
            <p className="field-hint">
              Real sign-in with Freebuff is available on the deployed site. This local preview
              signs you in automatically.
            </p>
          )}
          <Link to="/" className="btn btn-ghost">
            Back to home
          </Link>
        </div>
        <p className="gate-footnote">
          New to QuotePing? Signing in creates your free account. By continuing you agree to the{' '}
          <Link to="/terms" className="link">
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link to="/privacy" className="link">
            Privacy Policy
          </Link>
          .
        </p>
      </GateShell>
    )
  }

  if (session.user.status === 'suspended') {
    return (
      <GateShell>
        <span className="gate-icon gate-icon-danger" aria-hidden="true">
          <Icon name="alert" size={24} />
        </span>
        <h1>Your account is suspended</h1>
        <p>
          Access to QuotePing is paused for this account. If you think this is a mistake, contact
          support and include the email address you sign in with.
        </p>
        <div className="gate-actions">
          <Link to="/contact" className="btn btn-primary">
            Contact support
          </Link>
          {session.mode === 'freebuff' ? (
            <form method="post" action="/auth/freebuff/signout">
              <button type="submit" className="btn btn-secondary btn-block">
                Sign out
              </button>
            </form>
          ) : null}
        </div>
      </GateShell>
    )
  }

  if (admin && session.user.role !== 'admin') {
    return (
      <GateShell>
        <span className="gate-icon gate-icon-danger" aria-hidden="true">
          <Icon name="shield" size={24} />
        </span>
        <h1>Admin access required</h1>
        <p>
          This area is for QuotePing administrators. Your account does not have admin permissions.
        </p>
        <div className="gate-actions">
          <Link to="/app" className="btn btn-primary">
            Back to your workspace
          </Link>
        </div>
      </GateShell>
    )
  }

  return <>{children}</>
}

export function App() {
  const { path } = useLocation()

  const publicPage = PUBLIC_PAGES[path]
  if (publicPage) {
    const Page = publicPage
    return (
      <PublicLayout>
        <Page />
      </PublicLayout>
    )
  }

  const inviteParams = matchPath('/invite/:token', path)
  if (inviteParams) {
    return (
      <PublicLayout>
        <InvitePage params={inviteParams} />
      </PublicLayout>
    )
  }

  for (const route of APP_ROUTES) {
    const params = matchPath(route.pattern, path)
    if (params) {
      const Page = route.component
      return (
        <RequireAuth>
          <AppLayout>
            <Page params={params} />
          </AppLayout>
        </RequireAuth>
      )
    }
  }

  for (const route of ADMIN_ROUTES) {
    const params = matchPath(route.pattern, path)
    if (params) {
      const Page = route.component
      return (
        <RequireAuth admin>
          <AdminLayout>
            <Page params={params} />
          </AdminLayout>
        </RequireAuth>
      )
    }
  }

  return (
    <PublicLayout>
      <NotFoundPage />
    </PublicLayout>
  )
}
