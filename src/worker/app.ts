import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { appOrigin, authMode, currentUser, type Env } from './auth'
import {
  createCore,
  getWorkspaceInfo,
  mapSessionUser,
  resolveWorkspace,
  syncAccount,
  syncDueReminders,
  unreadNotificationCount,
  type AppContext,
  type Authenticate,
} from './core'
import { ensureSchema } from './db'
import { emailConfigured } from './email'
import { HttpError } from './errors'
import { paymentsConfigured, StripeRequestError } from './stripe'
import { ValidationError } from './validate'
import {
  metaForPath,
  renderHtmlHead,
  robotsTxt,
  sitemapXml,
} from './seo'
import { registerPublicRoutes } from './routes/public'
import { registerAccountRoutes } from './routes/account'
import { registerClientRoutes } from './routes/clients'
import { registerProposalRoutes } from './routes/proposals'
import { registerReminderRoutes } from './routes/reminders'
import { registerTemplateRoutes } from './routes/templates'
import { registerNotificationRoutes } from './routes/notifications'
import { registerDashboardRoutes } from './routes/dashboard'
import { handleBillingWebhook, registerBillingRoutes } from './routes/billing'
import { registerTeamRoutes } from './routes/team'
import { registerAdminRoutes } from './routes/admin'
import type { PublicConfig, Session } from '../shared/types'

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "font-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ')

/** Tests inject identities; production always uses the Freebuff SDK. */
export function createApp(authenticate: Authenticate = currentUser) {
  const app = new Hono<AppContext>()
  const core = createCore(authenticate)

  // Response hardening for every route (API, assets and HTML).
  app.use('*', async (c, next) => {
    await next()
    const response = c.res
    const headers = new Headers(response.headers)
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
    if (new URL(c.req.url).protocol === 'https:') {
      headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    }
    c.res = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  })

  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    if (c.req.path === '/api/billing/webhook') return next()
    const limit = bodyLimit({
      maxSize: 64 * 1024,
      onError: (ctx) => ctx.json({ error: 'Request is too large.', code: 'too_large' }, 413),
    })
    return limit(c, next)
  })

  // ---- Public API (no session required) ----
  registerPublicRoutes(app)
  app.post('/api/billing/webhook', handleBillingWebhook)

  // ---- Session (returns the signed-in user, or null) ----
  app.get('/api/session', async (c) => {
    const mode = authMode(c.req.raw, c.env)
    const publicConfig: PublicConfig = {
      payments: paymentsConfigured(c.env),
      email: emailConfigured(c.env),
      auth: mode,
    }
    const empty: Session = {
      user: null,
      mode,
      database: Boolean(c.env.DB),
      workspace: null,
      unreadNotifications: 0,
      publicConfig,
    }
    if (!c.env.DB) return c.json(empty)
    const fbUser = await core.authenticate(c.req.raw, c.env)
    if (!fbUser) return c.json(empty)
    await ensureSchema(c.env.DB)
    const account = await syncAccount(c.env.DB, fbUser, c.env)
    if (account.status !== 'active') {
      return c.json({
        ...empty,
        user: mapSessionUser(account),
      } satisfies Session)
    }
    const resolved = await resolveWorkspace(c.env.DB, account)
    await syncDueReminders(c.env.DB, resolved.workspace.id)
    const [workspace, unread] = await Promise.all([
      getWorkspaceInfo(c.env.DB, resolved),
      unreadNotificationCount(c.env.DB, account.id),
    ])
    return c.json({
      user: mapSessionUser(account),
      mode,
      database: true,
      workspace,
      unreadNotifications: unread,
      publicConfig,
    } satisfies Session)
  })

  // ---- Everything below requires a valid session + same-origin writes ----
  app.use('/api/*', core.requireAuth)
  registerAccountRoutes(app)
  registerClientRoutes(app)
  registerProposalRoutes(app)
  registerReminderRoutes(app)
  registerTemplateRoutes(app)
  registerNotificationRoutes(app)
  registerDashboardRoutes(app)
  registerBillingRoutes(app)
  registerTeamRoutes(app)
  registerAdminRoutes(app, core.requireAdmin)

  // ---- SEO files ----
  app.get('/robots.txt', (c) => {
    const origin = appOrigin(c.req.raw, c.env) ?? new URL(c.req.url).origin
    c.header('Cache-Control', 'public, max-age=3600')
    return c.text(robotsTxt(origin))
  })
  app.get('/sitemap.xml', (c) => {
    const origin = appOrigin(c.req.raw, c.env) ?? new URL(c.req.url).origin
    const lastmod = new Date().toISOString().slice(0, 10)
    c.header('Cache-Control', 'public, max-age=3600')
    c.header('Content-Type', 'application/xml; charset=utf-8')
    return c.body(sitemapXml(origin, lastmod))
  })

  // ---- HTML shell with per-route SEO tags ----
  app.get('*', (c) => {
    if (c.req.path === '/api' || c.req.path.startsWith('/api/')) {
      return c.json({ error: 'Endpoint not found.', code: 'not_found' }, 404)
    }
    return serveHtml(c)
  })

  app.notFound((c) => {
    if (c.req.path === '/api' || c.req.path.startsWith('/api/')) {
      return c.json({ error: 'Endpoint not found.', code: 'not_found' }, 404)
    }
    return c.env.ASSETS.fetch(c.req.raw)
  })

  app.onError((error, c) => {
    if (error instanceof ValidationError) {
      return c.json({ error: error.message, code: 'validation' }, 400)
    }
    if (error instanceof HttpError) {
      return c.json(
        { error: error.message, code: error.code ?? 'error', ...(error.extra ?? {}) },
        error.status,
      )
    }
    if (error instanceof StripeRequestError) {
      return c.json(
        { error: error.message, code: error.code ?? 'stripe_error' },
        error.status === 503 ? 503 : 502,
      )
    }
    console.error('Unhandled request error:', error instanceof Error ? error.message : 'unknown')
    return c.json({ error: 'Something went wrong. Please try again.', code: 'server_error' }, 500)
  })

  return app
}

async function serveHtml(c: Context<AppContext>): Promise<Response> {
  const url = new URL(c.req.url)
  const path = url.pathname
  const lastSegment = path.split('/').pop() || ''
  // Static files and hashed assets go straight to the asset binding.
  if (path.startsWith('/assets/') || /\.[A-Za-z0-9]{1,8}$/.test(lastSegment)) {
    return c.env.ASSETS.fetch(c.req.raw)
  }
  let asset: Response
  try {
    asset = await c.env.ASSETS.fetch(
      new Request(new URL('/index.html', url).toString(), {
        method: 'GET',
        headers: c.req.raw.headers,
      }),
    )
  } catch {
    asset = await c.env.ASSETS.fetch(c.req.raw)
  }
  if (!asset.ok) return c.env.ASSETS.fetch(c.req.raw)

  const template = await asset.text()
  const origin = appOrigin(c.req.raw, c.env) ?? url.origin
  const meta = metaForPath(path)
  const head = renderHtmlHead(meta, origin, path)
  const html = template.replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/, () => head)
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': meta.noindex ? 'private, no-store' : 'public, max-age=0, must-revalidate',
  })
  // Only hosted deployments get the strict CSP; the local Vite dev server
  // injects its own inline refresh preamble.
  if (c.env.APP_ORIGIN) headers.set('Content-Security-Policy', HTML_CSP)
  return new Response(html, { status: 200, headers })
}

export type { Env }
