import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from '../router'
import { useSession } from '../session'
import { Icon, Wordmark } from '../ui/icons'

const NAV_LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/faq', label: 'FAQ' },
  { to: '/contact', label: 'Contact' },
]

const NOTICE_KEY = 'quoteping.cookie-notice'

export function PublicLayout({ children }: { children: ReactNode }) {
  const { session } = useSession()
  const { path } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [noticeVisible, setNoticeVisible] = useState(false)

  useEffect(() => {
    setMenuOpen(false)
  }, [path])

  useEffect(() => {
    try {
      setNoticeVisible(window.localStorage.getItem(NOTICE_KEY) !== 'accepted')
    } catch {
      setNoticeVisible(false)
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  function acceptNotice() {
    try {
      window.localStorage.setItem(NOTICE_KEY, 'accepted')
    } catch {
      // Storage can be blocked; hiding for this visit is enough.
    }
    setNoticeVisible(false)
  }

  return (
    <div className="pub-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="pub-nav">
        <div className="container pub-nav-inner">
          <Link to="/" className="brand-link" aria-label="QuotePing home">
            <Wordmark />
          </Link>
          <nav className="pub-nav-links" aria-label="Primary">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`pub-nav-link${path === item.to ? ' is-active' : ''}`}
                aria-current={path === item.to ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="pub-nav-actions">
            {session?.user ? (
              <Link to="/app" className="btn btn-primary btn-sm">
                Open dashboard
                <Icon name="arrowRight" size={15} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm pub-login-link">
                  Log in
                </Link>
                <Link to="/register" className="btn btn-primary btn-sm">
                  Start free
                </Link>
              </>
            )}
            <button
              type="button"
              className="pub-nav-toggle"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="pub-mobile-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Icon name={menuOpen ? 'x' : 'menu'} size={22} />
            </button>
          </div>
        </div>
        {menuOpen ? (
          <div id="pub-mobile-menu" className="pub-mobile">
            <nav className="pub-mobile-links" aria-label="Mobile">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`pub-mobile-link${path === item.to ? ' is-active' : ''}`}
                  onClick={() => setMenuOpen(false)}
                >
                  {item.label}
                  <Icon name="chevronRight" size={16} />
                </Link>
              ))}
            </nav>
            <div className="pub-mobile-actions">
              {session?.user ? (
                <Link to="/app" className="btn btn-primary btn-block" onClick={() => setMenuOpen(false)}>
                  Open dashboard
                </Link>
              ) : (
                <>
                  <Link to="/login" className="btn btn-secondary btn-block" onClick={() => setMenuOpen(false)}>
                    Log in
                  </Link>
                  <Link to="/register" className="btn btn-primary btn-block" onClick={() => setMenuOpen(false)}>
                    Start free
                  </Link>
                </>
              )}
            </div>
          </div>
        ) : null}
      </header>

      <main id="main" className="pub-main" tabIndex={-1}>
        {children}
      </main>

      <footer className="pub-footer">
        <div className="container">
          <div className="pub-footer-grid">
            <div className="pub-footer-brand">
              <Link to="/" className="brand-link" aria-label="QuotePing home">
                <Wordmark />
              </Link>
              <p className="pub-footer-tagline">
                Never lose a client because you forgot to follow up.
              </p>
              <p className="pub-footer-note">QuotePing by TheAceDev — built for freelancers, agencies and small teams worldwide.</p>
            </div>
            <nav className="pub-footer-col" aria-label="Product">
              <h2>Product</h2>
              <Link to="/features">Features</Link>
              <Link to="/how-it-works">How it works</Link>
              <Link to="/pricing">Pricing</Link>
              <Link to="/faq">FAQ</Link>
            </nav>
            <nav className="pub-footer-col" aria-label="Account">
              <h2>Account</h2>
              <Link to="/login">Log in</Link>
              <Link to="/register">Create account</Link>
              <Link to="/forgot-password">Account recovery</Link>
              <Link to="/contact">Support</Link>
            </nav>
            <nav className="pub-footer-col" aria-label="Legal">
              <h2>Legal</h2>
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/terms">Terms of Service</Link>
              <Link to="/cookie-settings">Cookie settings</Link>
            </nav>
          </div>
          <div className="pub-footer-bottom">
            <span>© {new Date().getFullYear()} QuotePing by TheAceDev. All rights reserved.</span>
            <span>Prices in USD. Payments processed by Stripe when enabled.</span>
          </div>
        </div>
      </footer>

      {noticeVisible ? (
        <div className="cookie-notice" role="region" aria-label="Cookie notice">
          <p>
            QuotePing uses one essential cookie to keep you signed in. We do not use advertising or
            tracking cookies.{' '}
            <Link to="/cookie-settings" className="link">
              Cookie settings
            </Link>
          </p>
          <div className="cookie-notice-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={acceptNotice}>
              Got it
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
