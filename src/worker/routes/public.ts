import type { App, AppContext } from '../core'
import { authMode } from '../auth'
import { ensureSchema } from '../db'
import { emailConfigured } from '../email'
import { HttpError, readJsonBody } from '../errors'
import { paymentsConfigured } from '../stripe'
import { consumeRateLimit, clientIp } from '../core'
import {
  parseEnum,
  rejectUnknownKeys,
  requiredEmail,
  requiredText,
} from '../validate'
import { SUPPORT_CATEGORIES, type SupportCategory } from '../../shared/types'

const CATEGORY_IDS = SUPPORT_CATEGORIES.map((category) => category.id) as SupportCategory[]

export function registerPublicRoutes(app: App): void {
  app.get('/api/health', (c) => c.json({ ok: true, service: 'quoteping', time: Date.now() }))

  app.get('/api/public/config', (c) =>
    c.json({
      payments: paymentsConfigured(c.env),
      email: emailConfigured(c.env),
      auth: authMode(c.req.raw, c.env),
    }),
  )

  app.post('/api/contact', async (c) => {
    if (!c.env.DB) {
      throw new HttpError(503, 'QuotePing is still being set up. Please try again later.', 'setup')
    }
    await ensureSchema(c.env.DB)
    const limited = await consumeRateLimit(c.env.DB, 'contact', clientIp(c), 5, 10 * 60 * 1000)
    if (!limited.allowed) {
      c.header('Retry-After', String(limited.retryAfterSeconds))
      throw new HttpError(429, 'Too many messages in a short time. Please wait a few minutes and try again.', 'rate_limited')
    }
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['name', 'email', 'subject', 'category', 'message', 'website'])
    // Honeypot: real users never fill this hidden field.
    if (typeof body.website === 'string' && body.website.trim()) {
      return c.json({ ok: true }, 201)
    }
    const name = requiredText(body.name, 'Name', 100, 2)
    const email = requiredEmail(body.email)
    const subject = requiredText(body.subject, 'Subject', 160, 3)
    const category = parseEnum(body.category, CATEGORY_IDS, 'Category')
    const message = requiredText(body.message, 'Message', 5000, 10)
    const now = Date.now()
    await c.env.DB.prepare(
      `INSERT INTO support_messages (id, user_id, name, email, subject, category, message, status, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, ?, ?, 'open', ?, ?)`,
    )
      .bind(crypto.randomUUID(), name, email, subject, category, message, now, now)
      .run()
    return c.json({ ok: true }, 201)
  })
}
