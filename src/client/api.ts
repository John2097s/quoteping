export class ApiError extends Error {
  status: number
  code?: string
  extra: Record<string, unknown>
  constructor(message: string, status: number, code?: string, extra: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.extra = extra
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

function defaultMessage(status: number): string {
  if (status === 401) return 'Sign in to continue.'
  if (status === 403) return 'You do not have access to that.'
  if (status === 404) return 'We could not find that record.'
  if (status === 413) return 'That request is too large.'
  if (status === 429) return 'Too many requests. Please wait a moment and try again.'
  if (status >= 500) return 'Something went wrong on our side. Please try again.'
  return 'The request failed. Please try again.'
}

function buildError(payload: Record<string, unknown> | null, status: number): ApiError {
  const message = typeof payload?.error === 'string' && payload.error ? payload.error : defaultMessage(status)
  const code = typeof payload?.code === 'string' ? payload.code : undefined
  return new ApiError(message, status, code, payload ?? {})
}

/** JSON API helper. Always same-origin with credentials; errors become ApiError. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET')
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('Could not reach QuotePing. Check your connection and try again.', 0, 'network')
  }
  const text = await response.text()
  let payload: Record<string, unknown> | null = null
  if (text) {
    try {
      payload = JSON.parse(text) as Record<string, unknown>
    } catch {
      payload = null
    }
  }
  if (!response.ok) throw buildError(payload, response.status)
  return payload as T
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.message) return error.message
  return 'Something went wrong. Please try again.'
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

/** Download a file from an authenticated endpoint (JSON/CSV export). */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  let response: Response
  try {
    response = await fetch(path, { credentials: 'same-origin', headers: { Accept: '*/*' } })
  } catch {
    throw new ApiError('Could not reach QuotePing. Check your connection and try again.', 0, 'network')
  }
  if (!response.ok) {
    let payload: Record<string, unknown> | null = null
    try {
      payload = (await response.json()) as Record<string, unknown>
    } catch {
      payload = null
    }
    throw buildError(payload, response.status)
  }
  const blob = await response.blob()
  const disposition = response.headers.get('Content-Disposition') || ''
  const match = /filename="([^"]+)"/.exec(disposition)
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = match?.[1] || fallbackName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}
