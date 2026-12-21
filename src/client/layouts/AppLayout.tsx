import { useEffect, useState, type ReactNode } from 'react'
import { PLANS } from '../../shared/plans'
import { Link, useLocation } from '../router'
import { useSession } from '../session'
import { Avatar, Badge, Icon, Wordmark, type IconName } from '../ui'

type NavItem = { to: string; label: string; icon: IconName; exact?: boolean }

const WORKSPACE_NAV: NavItem[] = [
  { to: '/app', label: 'Dashboard', icon: 'dashboard', exact: true },
  { to: '/app/clients', label: 'Clients', icon: 'users' },
  { to: '/app/proposals', label: 'Proposals', icon: 'file' },
  { to: '/app/reminders', label: 'Reminders', icon: 'clock' },
  { to: '/app/templates', label: 'Email templates', icon: 'message' },
  { to: '/app/notifications', label: 'Notifications', icon: 'bell' },
  { to: '/app/team', label: 'Team', icon: 'layers' },
]

const ACCOUNT_NAV: NavItem[] = [
  { to: '/app/billing', label: 'Billing & plan', icon: 'card' },
  { to: '/app/settings', label: 'Settings', icon: 'sliders' },
]

function isActive(path: string, item: NavItem): boolean {
  if (item.exact) return path === item.to
  return path === item.to || path.startsWith(`${item.to}/`)
}

export function AppLayout({ children }: { children: ReactNode }) {
  const { session, refresh } = useSession()
  const { path } = useLocation()
  const [navOpen, setNavOpen] = useState(false)

  useEffect(() => {
    setNavOpen(false)
  }, [path])

  useEffect(() => {
    if (!navOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navOpen])

  const user = session?.user
  const workspace = session?.workspace
  const unread = session?.unreadNotifications ?? 0
  const plan = workspace?.plan ?? 'free'
  const planInfo = PLANS[plan]
  const isLocal = session?.mode === 'local'

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside id="app-sidebar" className={`app-sidebar${navOpen ? ' is-open' : ''}`} aria-label="Workspace navigation">
        <div className="app-sidebar-head">
          <Link to="/app" className="brand-link" aria-label="QuotePing dashboard">
            <Wordmark compact />
          </Link>
          <button
            type="button"
            className="app-sidebar-close"
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="app-workspace-chip" title={workspace?.name ?? 'Workspace'}>
          <span className="app-workspace-avatar" aria-hidden="true">
            <Icon name="building" size={15} />
          </span>
          <span className="app-workspace-text">
            <span className="app-workspace-name">{workspace?.name ?? 'Your workspace'}</span>
            <span className="app-workspace-role">
              {workspace?.role === 'member' ? 'Team member' : 'Owner'}
            </span>
          </span>
          <Badge tone={plan === 'business' ? 'violet' : plan === 'pro' ? 'blue' : 'slate'}>
            {planInfo.name}
          </Badge>
        </div>

        <nav className="app-nav" aria-label="Main">
          <p className="app-nav-label">Workspace</p>
          {WORKSPACE_NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`app-nav-link${isActive(path, item) ? ' is-active' : ''}`}
              aria-current={isActive(path, item) ? 'page' : undefined}
            >
              <Icon name={item.icon} size={17} />
              <span>{item.label}</span>
              {item.to === '/app/notifications' && unread > 0 ? (
                <span className="app-nav-count" aria-label={`${unread} unread`}>
                  {unread > 99 ? '99+' : unread}
                </span>
              ) : null}
            </Link>
          ))}
          <p className="app-nav-label">Account</p>
          {ACCOUNT_NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`app-nav-link${isActive(path, item) ? ' is-active' : ''}`}
              aria-current={isActive(path, item) ? 'page' : undefined}
            >
              <Icon name={item.icon} size={17} />
              <span>{item.label}</span>
            </Link>
          ))}
          {user?.role === 'admin' ? (
            <>
              <p className="app-nav-label">Administration</p>
              <Link to="/admin" className="app-nav-link app-nav-link-admin">
                <Icon name="shield" size={17} />
                <span>Admin console</span>
              </Link>
            </>
          ) : null}
        </nav>

        <div className="app-sidebar-foot">
          {plan === 'free' && workspace?.isOwner ? (
            <div className="app-upgrade-card">
              <p className="app-upgrade-title">
                <Icon name="sparkles" size={15} /> Free plan
              </p>
              <p className="app-upgrade-text">Unlimited proposals, all templates and auto-scheduled reminders with Pro.</p>
              <Link to="/app/billing" className="btn btn-primary btn-sm btn-block">
                Upgrade to Pro
              </Link>
            </div>
          ) : null}
          <div className="app-user">
            <Avatar name={user?.name} email={user?.email} src={user?.picture} size={34} />
            <div className="app-user-text">
              <span className="app-user-name">{user?.name || 'Signed in'}</span>
              <span className="app-user-email">{user?.email || (isLocal ? 'Local preview session' : '')}</span>
            </div>
          </div>
          {isLocal ? (
            <span className="badge badge-blue">Local preview</span>
          ) : user ? (
            <form method="post" action="/auth/freebuff/signout">
              <button type="submit" className="btn btn-ghost btn-sm btn-block" onClick={() => void refresh()}>
                <Icon name="logout" size={15} />
                <span>Sign out</span>
              </button>
            </form>
          ) : null}
        </div>
      </aside>

      {navOpen ? (
        <button
          type="button"
          className="app-overlay"
          aria-label="Close navigation"
          onClick={() => setNavOpen(false)}
        />
      ) : null}

      <div className="app-frame">
        <header className="app-topbar">
          <button
            type="button"
            className="app-topbar-menu"
            aria-label="Open navigation"
            aria-controls="app-sidebar"
            aria-expanded={navOpen}
            onClick={() => setNavOpen(true)}
          >
            <Icon name="menu" size={21} />
          </button>
          <Link to="/app" className="brand-link" aria-label="QuotePing dashboard">
            <Wordmark compact />
          </Link>
          <Link
            to="/app/notifications"
            className="app-topbar-bell"
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
          >
            <Icon name="bell" size={19} />
            {unread > 0 ? <span className="app-topbar-dot" aria-hidden="true" /> : null}
          </Link>
        </header>
        <main id="main" className="app-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  )
}
