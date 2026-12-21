import { useEffect, useRef, useState } from 'react'

/** Set the browser tab title for client-side pages. */
export function useDocumentTitle(title: string | null | undefined): void {
  useEffect(() => {
    if (!title) return
    document.title = title.includes('QuotePing') ? title : `${title} | QuotePing`
  }, [title])
}

/** Copy text to the clipboard. Returns true on success. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

/** Run an async loader with loading/error state and a stable reload function. */
export function useAsync<T>(loader: (signal: AbortSignal) => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [nonce, setNonce] = useState(0)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  useEffect(() => {
    const controller = new AbortController()
    let live = true
    setLoading(true)
    setError(null)
    loaderRef.current(controller.signal)
      .then((result) => {
        if (live) {
          setData(result)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!live || (err instanceof DOMException && err.name === 'AbortError')) return
        setError(err)
        setLoading(false)
      })
    return () => {
      live = false
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce])

  return {
    data,
    setData,
    loading,
    error,
    reload: () => setNonce((value) => value + 1),
  }
}

/** Debounce a rapidly changing value (for search inputs). */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}
