import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, errorMessage } from './api'
import type { Session } from '../shared/types'

type SessionContextValue = {
  session: Session | null
  loading: boolean
  error: string | null
  refresh: () => Promise<Session | null>
  setUnread: (count: number) => void
}

const SessionContext = createContext<SessionContextValue | null>(null)

/** Start the native sign-in flow and return to a local path afterwards. */
export function signInHref(returnTo: string): string {
  const safe = returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/app'
  return `/auth/freebuff/signin?returnTo=${encodeURIComponent(safe)}`
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async (): Promise<Session | null> => {
    try {
      const next = await api<Session>('/api/session')
      setSession(next)
      setError(null)
      return next
    } catch (err) {
      setError(errorMessage(err))
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [refresh])

  const setUnread = useCallback((count: number) => {
    setSession((previous) => (previous ? { ...previous, unreadNotifications: count } : previous))
  }, [])

  const value = useMemo(
    () => ({ session, loading, error, refresh, setUnread }),
    [session, loading, error, refresh, setUnread],
  )
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession must be used inside SessionProvider')
  return value
}
