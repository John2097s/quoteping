import type { Context } from 'hono'
import { isRecord, ValidationError } from './validate'

export type HttpStatus = 400 | 401 | 402 | 403 | 404 | 409 | 413 | 429 | 500 | 502 | 503

export class HttpError extends Error {
  status: HttpStatus
  code?: string
  extra?: Record<string, unknown>
  constructor(status: HttpStatus, message: string, code?: string, extra?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export async function readJsonBody(c: Context): Promise<Record<string, unknown>> {
  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    throw new ValidationError('Send a valid JSON body.')
  }
  if (!isRecord(body)) throw new ValidationError('Send a valid JSON object.')
  return body
}

export function planLimit(message: string, upgrade: 'pro' | 'business' | null = 'pro'): HttpError {
  return new HttpError(403, message, 'plan_limit', upgrade ? { upgrade } : undefined)
}
