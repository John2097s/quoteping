export class ValidationError extends Error {}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function rejectUnknownKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
): void {
  const unknown = Object.keys(value).find((key) => !allowed.includes(key))
  if (unknown) throw new ValidationError('This request includes a field that is not accepted.')
}

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

function clean(value: string): string {
  return value.replace(CONTROL_CHARS, '').trim()
}

export function requiredText(
  value: unknown,
  label: string,
  max: number,
  min = 1,
): string {
  if (typeof value !== 'string') throw new ValidationError(`${label} is required.`)
  const text = clean(value)
  if (text.length < min) {
    throw new ValidationError(
      min === 1 ? `${label} is required.` : `${label} must be at least ${min} characters.`,
    )
  }
  if (text.length > max) {
    throw new ValidationError(`${label} must be ${max} characters or fewer.`)
  }
  return text
}

export function optionalText(
  value: unknown,
  label: string,
  max: number,
): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new ValidationError(`${label} must be text.`)
  const text = clean(value)
  if (!text) return null
  if (text.length > max) {
    throw new ValidationError(`${label} must be ${max} characters or fewer.`)
  }
  return text
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function requiredEmail(value: unknown, label = 'Email'): string {
  if (typeof value !== 'string') throw new ValidationError(`${label} is required.`)
  const email = value.trim().toLowerCase()
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new ValidationError('Enter a valid email address.')
  }
  return email
}

export function optionalEmail(value: unknown, label = 'Email'): string | null {
  if (value === undefined || value === null) return null
  if (typeof value === 'string' && !value.trim()) return null
  return requiredEmail(value, label)
}

export function integerInRange(
  value: unknown,
  label: string,
  min: number,
  max: number,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new ValidationError(`${label} must be a whole number between ${min} and ${max}.`)
  }
  return value
}

export function moneyToCents(value: unknown, label = 'Amount'): number {
  const amount =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN
  if (!Number.isFinite(amount) || amount < 0) {
    throw new ValidationError(`${label} must be a number of 0 or more.`)
  }
  if (amount > 1_000_000_000) {
    throw new ValidationError(`${label} is too large.`)
  }
  const cents = Math.round(amount * 100)
  if (!Number.isSafeInteger(cents)) throw new ValidationError(`${label} is not valid.`)
  return cents
}

export function booleanValue(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new ValidationError(`${label} must be true or false.`)
  return value
}

/** Accepts a date (YYYY-MM-DD, stored as UTC midnight) or an ISO date-time. */
export function parseDateInput(
  value: unknown,
  label: string,
): number | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') throw new ValidationError(`${label} must be a date.`)
  const raw = value.trim()
  let ms: number
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (dateOnly) {
    const year = Number(dateOnly[1])
    const month = Number(dateOnly[2])
    const day = Number(dateOnly[3])
    const probe = new Date(Date.UTC(year, month - 1, day))
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() !== month - 1 ||
      probe.getUTCDate() !== day
    ) {
      throw new ValidationError(`${label} is not a valid date.`)
    }
    ms = probe.getTime()
  } else {
    ms = Date.parse(raw)
    if (!Number.isFinite(ms)) throw new ValidationError(`${label} is not a valid date.`)
  }
  const year = new Date(ms).getUTCFullYear()
  if (year < 2000 || year > 2100) {
    throw new ValidationError(`${label} must be between the years 2000 and 2100.`)
  }
  return ms
}

export function parseEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
): T {
  if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
    return value as T
  }
  throw new ValidationError(`${label} is not valid.`)
}

export function parseOptionalEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  label: string,
): T | null {
  if (value === undefined || value === null || value === '') return null
  return parseEnum(value, allowed, label)
}

export function parsePositiveInt(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!value) return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(parsed)))
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'SGD', 'AED', 'JPY'] as const
