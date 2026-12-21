import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'

export type Location = { path: string; search: string; hash: string }

function readLocation(): Location {
  const { pathname, search, hash } = window.location
  return { path: pathname.replace(/\/+$/, '') || '/', search, hash }
}

type RouterValue = {
  loc: Location
  navigate: (to: string, options?: { replace?: boolean }) => void
}

const RouterContext = createContext<RouterValue | null>(null)

export function RouterProvider({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState<Location>(readLocation)

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    let url: URL
    try {
      url = new URL(to, window.location.origin)
    } catch {
      return
    }
    if (url.origin !== window.location.origin) {
      window.location.assign(url.toString())
      return
    }
    const next = `${url.pathname}${url.search}${url.hash}`
    if (options?.replace) window.history.replaceState(null, '', next)
    else window.history.pushState(null, '', next)
    setLoc(readLocation())
    if (url.hash) {
      const target = document.getElementById(decodeURIComponent(url.hash.slice(1)))
      if (target) target.scrollIntoView()
      else window.scrollTo(0, 0)
    } else {
      window.scrollTo(0, 0)
    }
  }, [])

  useEffect(() => {
    const onPop = () => setLoc(readLocation())
    window.addEventListener('popstate', onPop)
    // Any plain same-origin link (including links in copy) navigates without
    // a full page reload. Auth routes must stay real navigations.
    const onClick = (event: Event) => {
      const mouse = event as globalThis.MouseEvent
      if (mouse.defaultPrevented || mouse.button !== 0) return
      if (mouse.metaKey || mouse.ctrlKey || mouse.shiftKey || mouse.altKey) return
      const target = mouse.target as Element | null
      const anchor = target?.closest?.('a')
      if (!anchor) return
      const href = anchor.getAttribute('href')
      if (!href || !href.startsWith('/') || href.startsWith('//')) return
      if (href.startsWith('/auth/') || href.startsWith('/api/')) return
      if (anchor.hasAttribute('download')) return
      const anchorTarget = anchor.getAttribute('target')
      if (anchorTarget && anchorTarget !== '_self') return
      mouse.preventDefault()
      navigate(href)
    }
    document.addEventListener('click', onClick)
    return () => {
      window.removeEventListener('popstate', onPop)
      document.removeEventListener('click', onClick)
    }
  }, [navigate])

  const value = useMemo(() => ({ loc, navigate }), [loc, navigate])
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
}

export function useRouter(): RouterValue {
  const value = useContext(RouterContext)
  if (!value) throw new Error('useRouter must be used inside RouterProvider')
  return value
}

export function useLocation() {
  const { loc, navigate } = useRouter()
  const query = useMemo(() => new URLSearchParams(loc.search), [loc.search])
  return { ...loc, query, navigate }
}

type LinkProps = { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>

export function Link({ to, children, onClick, ...rest }: LinkProps) {
  const { navigate } = useRouter()
  const external = /^(https?:)?\/\//.test(to) || to.startsWith('mailto:') || to.startsWith('tel:')
  const fullNavigation = to.startsWith('/auth/') || to.startsWith('/api/')
  function handleClick(event: ReactMouseEvent<HTMLAnchorElement>) {
    onClick?.(event)
    if (event.defaultPrevented) return
    if (external || fullNavigation) return
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (rest.target === '_blank' || rest.download !== undefined) return
    event.preventDefault()
    navigate(to)
  }
  return (
    <a href={to} {...rest} onClick={handleClick}>
      {children}
    </a>
  )
}

/** Match "/app/proposals/:id" against "/app/proposals/abc". Returns params or null. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const patternParts = pattern.split('/').filter(Boolean)
  const pathParts = path.split('/').filter(Boolean)
  if (patternParts.length !== pathParts.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < patternParts.length; i++) {
    const segment = patternParts[i]!
    const value = pathParts[i]!
    if (segment.startsWith(':')) {
      try {
        params[segment.slice(1)] = decodeURIComponent(value)
      } catch {
        return null
      }
    } else if (segment !== value) {
      return null
    }
  }
  return params
}

/** Build a query string from a record, skipping empty values. */
export function buildQuery(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue
    search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}
