import type { ProposalStatus, SubscriptionStatus } from '../shared/types'

export function formatMoney(cents: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100)
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`
  }
}

export function formatCompactMoney(cents: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
      notation: cents >= 1_000_000 ? 'compact' : 'standard',
      maximumFractionDigits: cents >= 1_000_000 ? 1 : 0,
    }).format(cents / 100)
  } catch {
    return formatMoney(cents, currency)
  }
}

/** Date-only values (proposal dates) are stored at UTC midnight. */
export function formatDate(ms: number | null | undefined, fallback = 'Not set'): string {
  if (!ms) return fallback
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function formatLongDate(ms: number | null | undefined, fallback = 'Not set'): string {
  if (!ms) return fallback
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function formatDateTime(ms: number | null | undefined, fallback = 'Not set'): string {
  if (!ms) return fallback
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatDateTimeWithZone(ms: number | null | undefined, fallback = 'Not set'): string {
  if (!ms) return fallback
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
}

export function timeAgo(ms: number, now = Date.now()): string {
  const diff = now - ms
  const future = diff < 0
  const abs = Math.abs(diff)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  let text: string
  if (abs < minute) text = 'just now'
  else if (abs < hour) text = `${Math.round(abs / minute)}m`
  else if (abs < day) text = `${Math.round(abs / hour)}h`
  else if (abs < 30 * day) text = `${Math.round(abs / day)}d`
  else text = formatDate(ms)
  if (text === 'just now' || future) return text === 'just now' ? text : `in ${text}`
  return `${text} ago`
}

/** YYYY-MM-DD for <input type="date"> from a UTC date-only value. */
export function toDateInput(ms: number | null | undefined): string {
  if (!ms) return ''
  return new Date(ms).toISOString().slice(0, 10)
}

/** YYYY-MM-DDTHH:mm in the browser's local time for <input type="datetime-local">. */
export function toDateTimeLocalValue(ms: number | null | undefined): string {
  if (!ms) return ''
  const date = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Convert a datetime-local value (local time) to an ISO UTC string. */
export function fromDateTimeLocal(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

export function toDateInputValue(ms: number | null | undefined): string {
  return toDateInput(ms)
}

export type Tone = 'blue' | 'green' | 'amber' | 'red' | 'slate' | 'violet' | 'cyan'

export function proposalStatusTone(status: ProposalStatus): Tone {
  switch (status) {
    case 'sent':
      return 'blue'
    case 'viewed':
      return 'violet'
    case 'accepted':
      return 'green'
    case 'rejected':
      return 'red'
    case 'expired':
      return 'amber'
    default:
      return 'slate'
  }
}

export function subscriptionStatusTone(status: SubscriptionStatus | null | undefined): Tone {
  switch (status) {
    case 'active':
      return 'green'
    case 'trialing':
      return 'cyan'
    case 'past_due':
    case 'unpaid':
      return 'amber'
    case 'canceled':
    case 'incomplete_expired':
      return 'red'
    case 'incomplete':
    case 'paused':
      return 'slate'
    default:
      return 'slate'
  }
}

export function subscriptionStatusLabel(status: string | null | undefined): string {
  if (!status) return 'No subscription'
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function initials(name: string | null | undefined, email?: string | null): string {
  const source = (name || email || '?').trim()
  if (!source) return '?'
  const parts = source.split(/[\s@._-]+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
}

export function percent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${value.toFixed(digits).replace(/\.0$/, '')}%`
}

export function countdownUntil(ms: number, now = Date.now()): string {
  const diff = ms - now
  if (diff <= 0) return 'now'
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < hour) return `in ${Math.max(1, Math.round(diff / minute))} min`
  if (diff < day) return `in ${Math.round(diff / hour)} h`
  return `in ${Math.round(diff / day)} d`
}

export function isOverdue(ms: number, now = Date.now()): boolean {
  return ms < now
}
