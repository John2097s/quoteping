import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from '../router'
import { useSession } from '../session'
import { Avatar, Badge, Icon, Wordmark, type IconName } from '../ui'

type NavItem = { to: string; label: string; icon: IconName; exact?: boolean }

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: 'dashboard', exact: true },
  { to: '/admin/users', label: 'Users', icon: 'users' },
  { to: '/admin/subscriptions', label: 'Subscriptions', icon: 'card' },
  { to: '/admin/support', label: 'Support inbox', icon: 'inbox' },
  { to: '/admin/audit-logs', label: 'Audit logs', icon: 'shield' },
]

function isActive(path: string, item: NavItem): boolean {
  if (item.exact) return path === item.to
  return path === item.to || path.startsWith(`${item.to}/`)
}

export function AdminLayout({ children }: { children: ReactNode }) {
  const { session } = useSession()
  const { path } = useLocation()
  const [navOpen, setNavOpen] = useState(false)
  const user = session?.user

  useEffect(() => {
    setNavOpen(false)
  }, [path])

  return (
    <div className="app-shell admin-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside
        id="admin-sidebar"
        className={`app-sidebar admin-sidebar${navOpen ? ' is-open' : ''}`}
        aria-label="Admin navigation"
      >
        <div className="app-sidebar-head">
          <Link to="/admin" className="brand-link" aria-label="QuotePing admin">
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
        <div className="admin-badge-row">
          <Badge tone="violet">
            <Icon name="shield" size={12} /> Admin console
          </Badge>
        </div>
        <nav className="app-nav" aria-label="Admin">
          <p className="app-nav-label">Operations</p>
          {ADMIN_NAV.map((item) => (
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
        </nav>
        <div className="app-sidebar-foot">
          <div className="app-user">
            <Avatar name={user?.name} email={user?.email} src={user?.picture} size={34} />
            <div className="app-user-text">
              <span className="app-user-name">{user?.name || 'Admin'}</span>
              <span className="app-user-email">{user?.email || ''}</span>
            </div>
          </div>
          <Link to="/app" className="btn btn-secondary btn-sm btn-block">
            <Icon name="arrowLeft" size={15} />
            <span>Back to workspace</span>
          </Link>
          {session?.mode !== 'local' ? (
            <form method="post" action="/auth/freebuff/signout">
              <button type="submit" className="btn btn-ghost btn-sm btn-block">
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
            aria-controls="admin-sidebar"
            aria-expanded={navOpen}
            onClick={() => setNavOpen(true)}
          >
            <Icon name="menu" size={21} />
          </button>
          <span className="app-topbar-title">
            <Icon name="shield" size={16} /> Admin console
          </span>
          <Link to="/app" className="btn btn-ghost btn-sm">
            Workspace
          </Link>
        </header>
        <main id="main" className="app-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  )
}
