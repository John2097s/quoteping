import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { Miniflare } from 'miniflare'
import { createApp } from '../src/worker/app'
import { currentUser, type Env } from '../src/worker/auth'

const runtime = new Miniflare({
  workers: [
    {
      config: {
        name: 'test-db',
        compatibilityDate: '2026-11-11',
        manifest: {
          mainModule: 'index.js',
          modules: {
            'index.js': {
              type: 'esm',
              contents: 'export default { fetch() { return new Response("test") } }',
            },
          },
        },
        env: { DB: { type: 'd1', name: 'quoteping-test' } },
      },
    },
  ],
  port: 0,
})

const APP = 'https://app.example.test'
const WEBHOOK_SECRET = 'whsec_test_secret_for_unit_tests'
const PRICES = {
  pro: { month: 'price_pro_month', year: 'price_pro_year' },
  business: { month: 'price_business_month', year: 'price_business_year' },
}
const INDEX_HTML =
  '<!doctype html><html lang="en"><head><!--seo:start--><title>Old</title><!--seo:end--></head><body><div id="root"></div></body></html>'

let env: Env
beforeAll(async () => {
  const db = await runtime.getD1Database('DB')
  env = {
    DB: db as unknown as D1Database,
    APP_ORIGIN: APP,
    FREEBUFF_CLIENT_ID: 'test-client-id',
    ADMIN_SUBS: 'root-admin,root-admin-2',
    STRIPE_SECRET_KEY: 'sk_test_fake_key_for_tests',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_PRICE_PRO_MONTHLY: PRICES.pro.month,
    STRIPE_PRICE_PRO_YEARLY: PRICES.pro.year,
    STRIPE_PRICE_BUSINESS_MONTHLY: PRICES.business.month,
    STRIPE_PRICE_BUSINESS_YEARLY: PRICES.business.year,
    ASSETS: {
      fetch: async (request: Request) => {
        const path = new URL(request.url).pathname
        if (path === '/' || path === '/index.html') {
          return new Response(INDEX_HTML, { headers: { 'Content-Type': 'text/html' } })
        }
        return new Response('static asset', { status: 200 })
      },
    } as unknown as Fetcher,
  }
}, 20_000)

afterAll(() => runtime.dispose())

const IDENTITIES: Record<string, { sub: string; email?: string; name?: string }> = {
  'root-admin': { sub: 'root-admin', email: 'root@example.test', name: 'Root Admin' },
  'root-admin-2': { sub: 'root-admin-2', email: 'root2@example.test', name: 'Second Admin' },
  alice: { sub: 'alice', email: 'alice@example.test', name: 'Alice Adams' },
  bob: { sub: 'bob', email: 'bob@example.test', name: 'Bob Brown' },
  carol: { sub: 'carol', email: 'carol@example.test', name: 'Carol Clark' },
  dave: { sub: 'dave', email: 'dave@example.test', name: 'Dave Davis' },
  erin: { sub: 'erin', email: 'erin@example.test', name: 'Erin Evans' },
  frank: { sub: 'frank', email: 'frank@example.test', name: 'Frank Foster' },
  'team-owner': { sub: 'team-owner', email: 'owner@team.test', name: 'Team Owner' },
  'team-carol': { sub: 'team-carol', email: 'carol@team.test', name: 'Team Carol' },
  'team-dan': { sub: 'team-dan', email: 'dan@team.test', name: 'Team Dan' },
  'team-eve': { sub: 'team-eve', email: 'eve@team.test', name: 'Team Eve' },
  'team-finn': { sub: 'team-finn', email: 'finn@team.test', name: 'Team Finn' },
  'team-gina': { sub: 'team-gina', email: 'gina@team.test', name: 'Team Gina' },
  'limit-user': { sub: 'limit-user', email: 'limit@example.test', name: 'Limit Tester' },
  'crud-user': { sub: 'crud-user', email: 'crud@example.test', name: 'CRUD Tester' },
  'deal-user': { sub: 'deal-user', email: 'deal@example.test', name: 'Deal Tester' },
  'remind-user': { sub: 'remind-user', email: 'remind@example.test', name: 'Reminder Tester' },
  'export-user': { sub: 'export-user', email: 'export@example.test', name: 'Export Tester' },
  'pay-user': { sub: 'pay-user', email: 'pay@example.test', name: 'Pay Tester' },
  'suspend-user': { sub: 'suspend-user', email: 'suspend@example.test', name: 'Suspend Tester' },
}

// This identity seam exists only in the app factory. The Worker entrypoint
// never reads these test headers and always calls the real auth SDK.
const app = createApp(async (request) => {
  const key = request.headers.get('test-user')
  if (!key) return null
  const identity = IDENTITIES[key]
  return identity ? { ...identity } : { sub: key, name: key }
})

type CallOptions = {
  method?: string
  body?: unknown
  origin?: string | null
  headers?: Record<string, string>
  env?: Env
  rawBody?: string
}

async function call(path: string, user?: string, options: CallOptions = {}): Promise<Response> {
  const method = options.method ?? (options.body !== undefined || options.rawBody !== undefined ? 'POST' : 'GET')
  const headers: Record<string, string> = { ...(options.headers ?? {}) }
  if (user) headers['test-user'] = user
  if (options.origin !== null) headers['Origin'] = options.origin ?? APP
  if (options.body !== undefined || options.rawBody !== undefined) headers['Content-Type'] = 'application/json'
  return app.request(
    `${APP}${path}`,
    {
      method,
      headers,
      ...(options.rawBody !== undefined
        ? { body: options.rawBody }
        : options.body !== undefined
          ? { body: JSON.stringify(options.body) }
          : {}),
    },
    options.env ?? env,
  )
}

async function data<T = Record<string, any>>(response: Response): Promise<T> {
  return (await response.json()) as T
}

async function sessionFor(user: string, envOverride?: Env) {
  const response = await call('/api/session', user, { env: envOverride })
  expect(response.status).toBe(200)
  return data<{
    user: { id: string; role: string; status: string } | null
    workspace: { id: string; plan: string; role: string } | null
  }>(response)
}

let eventCounter = 0
function nextEventId(prefix = 'evt') {
  eventCounter += 1
  return `${prefix}_${Date.now()}_${eventCounter}`
}

async function hmac(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

async function sendWebhook(
  event: Record<string, unknown>,
  options: { secret?: string; timestamp?: number; signature?: string } = {},
) {
  const payload = JSON.stringify(event)
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000)
  const signature =
    options.signature ?? (await hmac(options.secret ?? WEBHOOK_SECRET, `${timestamp}.${payload}`))
  const response = await call('/api/billing/webhook', undefined, {
    method: 'POST',
    origin: null,
    rawBody: payload,
    headers: { 'Stripe-Signature': `t=${timestamp},v1=${signature}` },
  })
  return { response, body: await data(response) }
}

function subscriptionObject(input: {
  subId: string
  customerId: string
  userId: string
  workspaceId: string
  plan: 'pro' | 'business'
  interval?: 'month' | 'year'
  status?: string
  cancelAtPeriodEnd?: boolean
}) {
  const interval = input.interval ?? 'month'
  const nowSec = Math.floor(Date.now() / 1000)
  return {
    id: input.subId,
    customer: input.customerId,
    status: input.status ?? 'active',
    metadata: {
      user_id: input.userId,
      workspace_id: input.workspaceId,
      plan: input.plan,
      interval,
    },
    items: {
      data: [
        {
          price: {
            id: PRICES[input.plan][interval],
            unit_amount: (input.plan === 'pro' ? 9 : 19) * 100 * (interval === 'year' ? 10 : 1),
            currency: 'usd',
            recurring: { interval },
          },
          current_period_start: nowSec,
          current_period_end: nowSec + (interval === 'year' ? 365 : 30) * 86_400,
        },
      ],
    },
    cancel_at_period_end: input.cancelAtPeriodEnd ?? false,
    created: nowSec,
  }
}

async function subscribe(
  user: string,
  input: {
    subId: string
    customerId: string
    plan: 'pro' | 'business'
    interval?: 'month' | 'year'
    status?: string
  },
) {
  const session = await sessionFor(user)
  const event = {
    id: nextEventId('evt_sub'),
    type: 'customer.subscription.created',
    created: Math.floor(Date.now() / 1000),
    data: {
      object: subscriptionObject({
        ...input,
        userId: session.user!.id,
        workspaceId: session.workspace!.id,
      }),
    },
  }
  const { response, body } = await sendWebhook(event)
  return { response, body, session, event }
}

describe('public site, session and access control', () => {
  test('serves the SPA shell with per-route SEO tags, robots.txt and sitemap.xml', async () => {
    const home = await call('/')
    expect(home.status).toBe(200)
    const homeHtml = await home.text()
    expect(homeHtml).toContain('<title>QuotePing — Never lose a client because you forgot to follow up.</title>')
    expect(homeHtml).toContain(`<link rel="canonical" href="${APP}/" />`)
    expect(homeHtml).toContain('property="og:title"')
    expect(homeHtml).toContain('name="robots" content="index, follow"')
    expect(homeHtml).not.toContain('http://localhost')
    expect(home.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(home.headers.get('Content-Security-Policy')).toContain("default-src 'self'")

    const pricing = await (await call('/pricing')).text()
    expect(pricing).toContain('Pricing — Free, Pro $9/month, Business $19/month | QuotePing')
    expect(pricing).toContain(`${APP}/pricing`)

    const appShell = await (await call('/app/proposals')).text()
    expect(appShell).toContain('name="robots" content="noindex, nofollow"')

    const robots = await call('/robots.txt')
    const robotsText = await robots.text()
    expect(robotsText).toContain('Disallow: /app')
    expect(robotsText).toContain(`Sitemap: ${APP}/sitemap.xml`)

    const sitemap = await (await call('/sitemap.xml')).text()
    expect(sitemap).toContain(`<loc>${APP}/how-it-works</loc>`)
    expect(sitemap).not.toContain(`<loc>${APP}/app`)
    expect(sitemap).not.toContain(`<loc>${APP}/admin`)

    const asset = await call('/favicon.svg')
    expect(await asset.text()).toBe('static asset')

    // Unknown API routes return JSON: 404 for a signed-in user, and 401 when
    // signed out because the auth guard runs before route resolution.
    const missingApi = await call('/api/does-not-exist', 'alice')
    expect(missingApi.status).toBe(404)
    expect((await data(missingApi)).error).toBeTruthy()
    expect((await call('/api/does-not-exist')).status).toBe(401)

    expect((await call('/api/health')).status).toBe(200)
  })

  test('signed-out visitors get a null session and cannot reach private APIs', async () => {
    const session = await data<{ user: unknown; mode: string; database: boolean }>(await call('/api/session'))
    expect(session.user).toBeNull()
    expect(session.mode).toBe('freebuff')
    expect(session.database).toBe(true)

    const privateRoutes: [string, string][] = [
      ['/api/account', 'GET'],
      ['/api/account/export', 'GET'],
      ['/api/clients', 'GET'],
      ['/api/clients', 'POST'],
      ['/api/proposals', 'GET'],
      ['/api/proposals/x', 'GET'],
      ['/api/reminders', 'GET'],
      ['/api/templates', 'GET'],
      ['/api/notifications', 'GET'],
      ['/api/dashboard', 'GET'],
      ['/api/billing', 'GET'],
      ['/api/team', 'GET'],
      ['/api/admin/overview', 'GET'],
      ['/api/admin/users', 'GET'],
    ]
    for (const [path, method] of privateRoutes) {
      const response = await call(path, undefined, { method, body: method === 'POST' ? {} : undefined })
      expect(response.status).toBe(401)
      expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    }
  })

  test('rejects cross-origin and missing-origin writes, malformed JSON and unknown fields', async () => {
    const foreign = await call('/api/clients', 'alice', {
      method: 'POST',
      origin: 'https://evil.example',
      body: { name: 'Evil' },
    })
    expect(foreign.status).toBe(403)
    const noOrigin = await call('/api/clients', 'alice', { method: 'POST', origin: null, body: { name: 'Evil' } })
    expect(noOrigin.status).toBe(403)
    const malformed = await call('/api/clients', 'alice', { method: 'POST', rawBody: 'not json' })
    expect(malformed.status).toBe(400)
    const spoof = await call('/api/clients', 'alice', {
      method: 'POST',
      body: { name: 'Spoof', workspace_id: 'other', role: 'admin', plan: 'business' },
    })
    expect(spoof.status).toBe(400)
    const huge = await call('/api/clients', 'alice', {
      method: 'POST',
      body: { name: 'Big', notes: 'x'.repeat(70_000) },
    })
    expect(huge.status).toBe(413)
  })
})

describe('clients, isolation and CRUD', () => {
  test('one user cannot read, edit or delete another user\'s clients or proposals', async () => {
    const aliceSession = await sessionFor('alice')
    const bobSession = await sessionFor('bob')
    expect(aliceSession.user!.id).not.toBe(bobSession.user!.id)
    expect(aliceSession.workspace!.id).not.toBe(bobSession.workspace!.id)

    const created = await call('/api/clients', 'alice', {
      body: { name: 'Acme Corp', email: 'hello@acme.test', company: 'Acme', phone: '+1 555 0100', notes: 'Private note' },
    })
    expect(created.status).toBe(201)
    const client = (await data(created)).client

    const createdProposal = await call('/api/proposals', 'alice', {
      body: { clientId: client.id, title: 'Acme redesign', amount: 4200, currency: 'USD' },
    })
    expect(createdProposal.status).toBe(201)
    const proposal = (await data(createdProposal)).proposal

    // Bob's list is empty and every direct reference returns 404 (not 403, to
    // avoid confirming that the record exists).
    expect((await data(await call('/api/clients', 'bob'))).clients).toHaveLength(0)
    expect((await data(await call('/api/proposals', 'bob'))).proposals).toHaveLength(0)
    expect((await call(`/api/clients/${client.id}`, 'bob')).status).toBe(404)
    expect((await call(`/api/clients/${client.id}`, 'bob', { method: 'PATCH', body: { name: 'Stolen' } })).status).toBe(404)
    expect((await call(`/api/clients/${client.id}`, 'bob', { method: 'DELETE' })).status).toBe(404)
    expect((await call(`/api/proposals/${proposal.id}`, 'bob')).status).toBe(404)
    expect((await call(`/api/proposals/${proposal.id}`, 'bob', { method: 'PATCH', body: { status: 'accepted' } })).status).toBe(404)
    expect((await call(`/api/proposals/${proposal.id}`, 'bob', { method: 'DELETE' })).status).toBe(404)
    // Bob cannot attach his own proposal to Alice's client.
    const hijack = await call('/api/proposals', 'bob', {
      body: { clientId: client.id, title: 'Hijack', amount: 1 },
    })
    expect(hijack.status).toBe(400)
    // Alice's data is untouched.
    const aliceClients = await data(await call('/api/clients', 'alice'))
    expect(aliceClients.clients).toHaveLength(1)
    expect(aliceClients.clients[0].name).toBe('Acme Corp')
  })

  test('client CRUD validates input, supports search and keeps proposals when a client is deleted', async () => {
    const user = 'crud-user'
    const created = await call('/api/clients', user, {
      body: { name: '  Bright Studio  ', email: 'HELLO@BRIGHT.TEST', company: 'Bright', phone: '+44 20 7946 0000', notes: 'Met at expo' },
    })
    expect(created.status).toBe(201)
    const client = (await data(created)).client
    expect(client.name).toBe('Bright Studio')
    expect(client.email).toBe('hello@bright.test')

    for (const bad of [
      {},
      { name: '' },
      { name: 'X', email: 'not-an-email' },
      { name: 'X', phone: 'call me maybe' },
      { name: 'X', notes: 'y'.repeat(2001) },
      [],
    ]) {
      const response = await call('/api/clients', user, { body: bad })
      expect(response.status).toBe(400)
    }

    const second = await data(await call('/api/clients', user, { body: { name: 'Cedar Works', company: 'Cedar' } }))
    expect(second.client.id).toBeTruthy()

    const updated = await call(`/api/clients/${client.id}`, user, {
      method: 'PATCH',
      body: { company: 'Bright Studio Ltd', notes: null },
    })
    expect(updated.status).toBe(200)
    const updatedClient = (await data(updated)).client
    expect(updatedClient.company).toBe('Bright Studio Ltd')
    expect(updatedClient.notes).toBeNull()

    const search = await data(await call('/api/clients?search=bright', user))
    expect(search.clients).toHaveLength(1)
    expect(search.total).toBe(1)
    expect(search.usage.clients).toBe(2)
    expect(search.usage.clientLimit).toBe(10)
    const sorted = await data(await call('/api/clients?sort=name&dir=asc', user))
    expect(sorted.clients.map((c: { name: string }) => c.name)).toEqual(['Bright Studio', 'Cedar Works'])
    // LIKE wildcards in the search term are treated literally.
    const wildcard = await data(await call('/api/clients?search=%25', user))
    expect(wildcard.clients).toHaveLength(0)

    const proposal = await call('/api/proposals', user, {
      body: { clientId: client.id, title: 'Brand refresh', amount: 1500 },
    })
    expect(proposal.status).toBe(201)
    const proposalId = (await data(proposal)).proposal.id

    const removed = await call(`/api/clients/${client.id}`, user, { method: 'DELETE' })
    expect(removed.status).toBe(200)
    expect((await data(removed)).detachedProposals).toBe(1)
    expect((await call(`/api/clients/${client.id}`, user)).status).toBe(404)
    const detail = await data(await call(`/api/proposals/${proposalId}`, user))
    expect(detail.proposal.clientId).toBeNull()
    expect(detail.proposal.clientName).toBeNull()
    expect(detail.proposal.title).toBe('Brand refresh')
    expect(detail.activities.some((a: { action: string }) => a.action === 'proposal.created')).toBe(true)
  })
})

describe('plans, limits and proposal workflow', () => {
  test('Free plan limits are enforced on the server, including direct API attempts', async () => {
    const user = 'limit-user'
    // 10 clients allowed on Free; the 11th is refused even when the client
    // claims a paid plan in the request body.
    for (let i = 0; i < 10; i++) {
      const response = await call('/api/clients', user, { body: { name: `Client ${i + 1}` } })
      expect(response.status).toBe(201)
    }
    const limitedClient = await call('/api/clients', user, { body: { name: 'Client 11' } })
    expect(limitedClient.status).toBe(403)
    expect((await data(limitedClient)).code).toBe('plan_limit')
    const bypassClient = await call('/api/clients', user, { body: { name: 'Client 12', plan: 'pro' } })
    expect(bypassClient.status).toBe(400)
    const clients = await data(await call('/api/clients?limit=100', user))
    expect(clients.clients).toHaveLength(10)

    // 5 proposals allowed on Free; the 6th is refused.
    const clientId = clients.clients[0].id
    for (let i = 0; i < 5; i++) {
      const response = await call('/api/proposals', user, {
        body: { clientId, title: `Proposal ${i + 1}`, amount: 100 + i },
      })
      expect(response.status).toBe(201)
    }
    const limitedProposal = await call('/api/proposals', user, {
      body: { clientId, title: 'Proposal 6', amount: 999, plan: 'pro', status: 'accepted' },
    })
    expect(limitedProposal.status).toBe(400)
    const sixth = await call('/api/proposals', user, { body: { clientId, title: 'Proposal 6', amount: 999 } })
    expect(sixth.status).toBe(403)
    expect((await data(sixth)).code).toBe('plan_limit')

    // Paid-only features are refused on Free.
    const auto = await call('/api/proposals', user, {
      body: { clientId, title: 'Auto schedule', amount: 10, autoSchedule: true },
    })
    expect(auto.status).toBe(403)
    const csv = await call('/api/account/export/csv?type=proposals', user)
    expect(csv.status).toBe(403)
    expect((await data(csv)).code).toBe('plan_limit')
    const templates = await data(await call('/api/templates', user))
    expect(templates.templates).toHaveLength(4)
    expect(templates.templates.filter((t: { locked: boolean }) => t.locked)).toHaveLength(1)
    expect(templates.templates.find((t: { kind: string }) => t.kind === 'final_followup').subject).toBeNull()
    const lockedEdit = await call('/api/templates/final_followup', user, {
      method: 'PATCH',
      body: { subject: 'Hi', body: 'Locked body text' },
    })
    expect(lockedEdit.status).toBe(403)
    const dashboard = await data(await call('/api/dashboard', user))
    expect(dashboard.advanced).toBeNull()
    // Paid-only team feature is refused without a Business plan.
    const invite = await call('/api/team/invites', user, { body: { email: 'someone@example.test' } })
    expect(invite.status).toBe(403)
    expect((await data(invite)).upgrade).toBe('business')
    // No payment was simulated by any of this.
    const billing = await data(await call('/api/billing', user))
    expect(billing.plan).toBe('free')
    expect(billing.planSource).toBe('free')
  })

  test('proposal CRUD, statuses, filters, sorting, expiry and activity timeline', async () => {
    const user = 'deal-user'
    const client = (await data(await call('/api/clients', user, { body: { name: 'Northwind Ltd', company: 'Northwind' } }))).client
    const otherClient = (await data(await call('/api/clients', user, { body: { name: 'Southgate Co' } }))).client

    const created = await call('/api/proposals', user, {
      body: {
        clientId: client.id,
        title: 'Annual retainer',
        description: 'Ongoing design support.',
        amount: '2400.50',
        currency: 'USD',
        issueDate: '2027-01-10',
        expirationDate: '2027-12-31',
        followUpDate: '2027-02-01',
        status: 'draft',
        notes: 'Payment in two parts',
      },
    })
    expect(created.status).toBe(201)
    const proposal = (await data(created)).proposal
    expect(proposal.amountCents).toBe(240050)
    expect(proposal.status).toBe('draft')
    expect(proposal.issueDate).toBe(Date.UTC(2027, 0, 10))
    expect(proposal.followUpDate).toBe(Date.UTC(2027, 1, 1))

    // Validation
    for (const bad of [
      { clientId: client.id, title: 'A', amount: 10 },
      { clientId: client.id, title: 'Valid', amount: -5 },
      { clientId: client.id, title: 'Valid', amount: 10, currency: 'ZZZ' },
      { clientId: client.id, title: 'Valid', amount: 10, status: 'won' },
      { clientId: client.id, title: 'Valid', amount: 10, issueDate: '2026-05-01', expirationDate: '2026-04-01' },
      { clientId: client.id, title: 'Valid', amount: 10, issueDate: '2026-02-30' },
      { clientId: client.id, title: 'Valid', amount: 10, expirationDate: '2026-12-31', status: 'sent', ownerId: 'x' },
      { title: 'No client', amount: 10 },
    ]) {
      expect((await call('/api/proposals', user, { body: bad })).status).toBe(400)
    }
    expect((await call('/api/proposals', user, { body: { clientId: 'missing', title: 'Valid title', amount: 10 } })).status).toBe(400)

    // Status workflow
    const sent = await data(await call(`/api/proposals/${proposal.id}`, user, { method: 'PATCH', body: { status: 'sent' } }))
    expect(sent.proposal.sentAt).toBeGreaterThan(0)
    const viewed = await data(await call(`/api/proposals/${proposal.id}`, user, { method: 'PATCH', body: { status: 'viewed' } }))
    expect(viewed.proposal.viewedAt).toBeGreaterThan(0)
    const accepted = await data(
      await call(`/api/proposals/${proposal.id}`, user, { method: 'PATCH', body: { status: 'accepted', amount: 2500 } }),
    )
    expect(accepted.proposal.status).toBe('accepted')
    expect(accepted.proposal.decidedAt).toBeGreaterThan(0)
    expect(accepted.proposal.amountCents).toBe(250000)

    const detail = await data(await call(`/api/proposals/${proposal.id}`, user))
    expect(detail.proposal.notes).toBe('Payment in two parts')
    expect(detail.proposal.clientName).toBe('Northwind Ltd')
    const actions = detail.activities.map((a: { action: string }) => a.action)
    expect(actions).toContain('proposal.created')
    expect(actions.filter((a: string) => a === 'proposal.status_changed').length).toBeGreaterThanOrEqual(3)

    // Second and third proposals for filtering/sorting
    const second = await data(
      await call('/api/proposals', user, {
        body: { clientId: otherClient.id, title: 'Landing page', amount: 900, currency: 'EUR', issueDate: '2027-03-01', expirationDate: '2027-03-31', status: 'sent' },
      }),
    )
    expect(second.proposal.amountCents).toBe(90000)
    const third = await data(
      await call('/api/proposals', user, {
        body: { clientId: client.id, title: 'Old campaign', amount: 300, issueDate: '2025-01-01', expirationDate: '2025-01-31', status: 'sent' },
      }),
    )
    // Lazy expiry: the 2025 proposal had a past expiration date.
    const filtered = await data(await call('/api/proposals?status=accepted', user))
    expect(filtered.total).toBe(1)
    expect(filtered.proposals[0].title).toBe('Annual retainer')
    expect(filtered.statusCounts.accepted).toBe(1)
    expect(filtered.statusCounts.expired).toBe(1)
    expect(filtered.statusCounts.draft).toBe(0)
    const expired = await data(await call(`/api/proposals/${third.proposal.id}`, user))
    expect(expired.proposal.status).toBe('expired')
    expect(expired.activities.some((a: { action: string }) => a.action === 'proposal.expired')).toBe(true)

    const search = await data(await call('/api/proposals?search=northwind', user))
    expect(search.total).toBe(2)
    const byAmount = await data(await call('/api/proposals?sort=amount&dir=desc', user))
    expect(byAmount.proposals[0].title).toBe('Annual retainer')
    const byTitle = await data(await call('/api/proposals?sort=title&dir=asc', user))
    expect(byTitle.proposals[0].title).toBe('Annual retainer')
    const byClient = await data(await call(`/api/proposals?clientId=${otherClient.id}`, user))
    expect(byClient.total).toBe(1)

    // Dashboard numbers reflect only USD, non-draft proposals in value totals.
    const dashboard = await data(await call('/api/dashboard', user))
    expect(dashboard.stats.totalProposals).toBe(3)
    expect(dashboard.stats.acceptedProposals).toBe(1)
    expect(dashboard.stats.expiredProposals).toBe(1)
    expect(dashboard.stats.totalValueCents).toBe(250000 + 30000)
    expect(dashboard.stats.acceptedValueCents).toBe(250000)
    expect(dashboard.stats.conversionRate).toBe(100)
    expect(dashboard.stats.otherCurrencyProposals).toBe(1)

    // Client detail lists its proposals.
    const clientDetail = await data(await call(`/api/clients/${client.id}`, user))
    expect(clientDetail.proposals).toHaveLength(2)
    expect(clientDetail.client.proposalCount).toBe(2)

    // Delete
    expect((await call(`/api/proposals/${proposal.id}`, user, { method: 'DELETE' })).status).toBe(200)
    expect((await call(`/api/proposals/${proposal.id}`, user)).status).toBe(404)
    expect((await data(await call(`/api/proposals/${proposal.id}`, user, { method: 'PATCH', body: { title: 'Nope' } }))).error).toBeTruthy()
  })

  test('templates can be edited and reset; exports are gated and contain real data', async () => {
    const user = 'export-user'
    const templates = await data(await call('/api/templates', user))
    const first = templates.templates.find((t: { kind: string }) => t.kind === 'first_followup')
    expect(first.subject).toBe('Quick check-in on {{proposal_title}}')

    const edited = await call('/api/templates/first_followup', user, {
      method: 'PATCH',
      body: { subject: 'Hello {{client_name}}', body: 'A custom follow-up for {{proposal_title}}.' },
    })
    expect(edited.status).toBe(200)
    const afterEdit = await data(await call('/api/templates', user))
    expect(afterEdit.templates.find((t: { kind: string }) => t.kind === 'first_followup').subject).toBe('Hello {{client_name}}')
    expect(afterEdit.templates.find((t: { kind: string }) => t.kind === 'first_followup').locked).toBe(false)

    expect((await call('/api/templates/first_followup', user, { method: 'PATCH', body: { subject: '', body: 'x' } })).status).toBe(400)
    const reset = await call('/api/templates/first_followup/reset', user, { method: 'POST' })
    expect(reset.status).toBe(200)
    expect((await data(reset)).template.subject).toBe('Quick check-in on {{proposal_title}}')

    const client = (await data(await call('/api/clients', user, { body: { name: '=Formula Client', company: 'Exports Inc' } }))).client
    await call('/api/proposals', user, {
      body: { clientId: client.id, title: 'Exportable deal', amount: 1234.56, status: 'sent' },
    })

    // JSON privacy export is available on every plan.
    const exported = await call('/api/account/export', user)
    expect(exported.status).toBe(200)
    expect(exported.headers.get('Content-Disposition')).toContain('quoteping-export-')
    const exportBody = await data(exported)
    expect(exportBody.account.email).toBe('export@example.test')
    expect(exportBody.clients).toHaveLength(1)
    expect(exportBody.proposals).toHaveLength(1)
    expect(exportBody.emailTemplates.length).toBe(4)
    expect(JSON.stringify(exportBody)).not.toContain('STRIPE')

    // CSV export requires Pro. Upgrade through a verified webhook.
    expect((await call('/api/account/export/csv?type=clients', user)).status).toBe(403)
    await subscribe(user, { subId: 'sub_export', customerId: 'cus_export', plan: 'pro' })

    const csvClients = await call('/api/account/export/csv?type=clients', user)
    expect(csvClients.status).toBe(200)
    expect(csvClients.headers.get('Content-Type')).toContain('text/csv')
    const csvText = await csvClients.text()
    // Formula injection is neutralised and commas are quoted.
    expect(csvText).toContain("'=Formula Client")
    expect(csvText).toContain('Exports Inc')

    const csvProposals = await call('/api/account/export/csv?type=proposals', user)
    const proposalsText = await csvProposals.text()
    expect(proposalsText).toContain('Exportable deal')
    expect(proposalsText).toContain('1234.56')
    expect((await call('/api/account/export/csv?type=bogus', user)).status).toBe(400)

    // Pro unlocks all templates, auto-scheduling and advanced analytics.
    const proTemplates = await data(await call('/api/templates', user))
    expect(proTemplates.templates.filter((t: { locked: boolean }) => t.locked)).toHaveLength(0)
    const autoProposal = await call('/api/proposals', user, {
      body: { clientId: client.id, title: 'Auto schedule', amount: 500, followUpDate: '2026-06-01', autoSchedule: true },
    })
    expect(autoProposal.status).toBe(201)
    expect((await data(autoProposal)).createdReminders).toBe(3)
    const reminders = await data(await call(`/api/reminders?filter=all`, user))
    expect(reminders.reminders.filter((r: { source: string }) => r.source === 'auto')).toHaveLength(3)
    const dashboard = await data(await call('/api/dashboard', user))
    expect(dashboard.advanced).not.toBeNull()
    expect(Array.isArray(dashboard.advanced.monthly)).toBe(true)
    expect(dashboard.advanced.monthly).toHaveLength(6)
    expect(dashboard.plan).toBe('pro')
  })

  test('reminders support create, edit, complete, postpone, delete and in-app notifications', async () => {
    const user = 'remind-user'
    const client = (await data(await call('/api/clients', user, { body: { name: 'Remind Client', email: 'client@remind.test' } }))).client
    const proposal = (
      await data(await call('/api/proposals', user, { body: { clientId: client.id, title: 'Reminder deal', amount: 800, status: 'sent' } }))
    ).proposal

    const past = new Date(Date.now() - 3600_000).toISOString()
    const future = new Date(Date.now() + 2 * 86_400_000).toISOString()

    const pastReminder = await call('/api/reminders', user, {
      body: { title: 'Call about the deal', notes: 'Mention the timeline', dueAt: past, proposalId: proposal.id },
    })
    expect(pastReminder.status).toBe(201)
    const reminder = (await data(pastReminder)).reminder
    expect(reminder.status).toBe('pending')
    expect(reminder.proposalTitle).toBe('Reminder deal')
    const futureReminder = await data(await call('/api/reminders', user, { body: { title: 'Send contract', dueAt: future } }))

    expect((await call('/api/reminders', user, { body: { title: 'No date' } })).status).toBe(400)
    expect((await call('/api/reminders', user, { body: { title: 'Bad date', dueAt: 'tomorrow-ish' } })).status).toBe(400)
    expect((await call('/api/reminders', user, { body: { title: 'Foreign proposal', dueAt: future, proposalId: 'nope' } })).status).toBe(400)

    const overdue = await data(await call('/api/reminders?filter=overdue', user))
    expect(overdue.reminders).toHaveLength(1)
    expect(overdue.counts.overdue).toBe(1)
    const upcoming = await data(await call('/api/reminders?filter=upcoming', user))
    expect(upcoming.reminders).toHaveLength(1)
    expect(upcoming.reminders[0].title).toBe('Send contract')

    // Opening notifications turns the overdue reminder into one in-app
    // notification, and never duplicates it.
    const notesBefore = await data(await call('/api/notifications', user))
    const dueNotes = notesBefore.notifications.filter((n: { type: string; title: string }) => n.type === 'reminder' && n.title.includes('Call about the deal'))
    expect(dueNotes).toHaveLength(1)
    const notesAgain = await data(await call('/api/notifications', user))
    expect(notesAgain.notifications.filter((n: { type: string; title: string }) => n.title.includes('Call about the deal'))).toHaveLength(1)

    const read = await call(`/api/notifications/${dueNotes[0].id}/read`, user, { method: 'POST', body: {} })
    expect(read.status).toBe(200)
    expect((await data(await call('/api/notifications', 'bob', { method: 'POST' }))).error).toBeTruthy()
    // Another user cannot mark or delete this notification.
    expect((await call(`/api/notifications/${dueNotes[0].id}/read`, 'bob', { method: 'POST', body: {} })).status).toBe(404)
    const readAll = await call('/api/notifications/read-all', user, { method: 'POST', body: {} })
    expect((await data(readAll)).unread).toBe(0)

    // Complete, reopen, postpone, edit, delete
    const completed = await data(await call(`/api/reminders/${reminder.id}`, user, { method: 'PATCH', body: { status: 'completed' } }))
    expect(completed.reminder.status).toBe('completed')
    expect(completed.reminder.completedAt).toBeGreaterThan(0)
    const reopened = await data(await call(`/api/reminders/${reminder.id}`, user, { method: 'PATCH', body: { status: 'pending' } }))
    expect(reopened.reminder.completedAt).toBeNull()
    const postponedDate = new Date(Date.now() + 5 * 86_400_000).toISOString()
    const postponed = await data(
      await call(`/api/reminders/${reminder.id}`, user, { method: 'PATCH', body: { dueAt: postponedDate, title: 'Call about the deal (rescheduled)' } }),
    )
    expect(postponed.reminder.title).toBe('Call about the deal (rescheduled)')
    expect(postponed.reminder.dueAt).toBe(Date.parse(postponedDate))

    // Email delivery is not connected in this environment: nothing is sent.
    const email = await call(`/api/reminders/${reminder.id}/email`, user, { method: 'POST', body: { kind: 'friendly_reminder' } })
    expect(email.status).toBe(503)
    expect((await data(email)).code).toBe('email_not_configured')
    const afterEmail = await data(await call('/api/reminders?filter=all', user))
    const sameReminder = afterEmail.reminders.find((r: { id: string }) => r.id === reminder.id)
    expect(sameReminder.emailSentAt).toBeNull()

    // Free plan cannot use the locked final follow-up template for sending.
    const lockedSend = await call(`/api/reminders/${reminder.id}/email`, user, { method: 'POST', body: { kind: 'final_followup' } })
    expect(lockedSend.status).toBe(403)

    expect((await call(`/api/reminders/${futureReminder.reminder.id}`, user, { method: 'DELETE' })).status).toBe(200)
    expect((await call(`/api/reminders/${futureReminder.reminder.id}`, 'bob', { method: 'DELETE' })).status).toBe(404)
  })
})

describe('billing, subscriptions and webhooks', () => {
  test('checkout is gated by configuration and input validation; no plan changes without a webhook', async () => {
    const user = 'pay-user'
    const session = await sessionFor(user)
    const unconfigured = await call('/api/billing/checkout', user, {
      body: { plan: 'pro', interval: 'month' },
      env: { ...env, STRIPE_SECRET_KEY: undefined },
    })
    expect(unconfigured.status).toBe(503)
    expect((await data(unconfigured)).code).toBe('stripe_not_configured')

    expect((await call('/api/billing/checkout', user, { body: { plan: 'free', interval: 'month' } })).status).toBe(400)
    expect((await call('/api/billing/checkout', user, { body: { plan: 'pro', interval: 'week' } })).status).toBe(400)
    expect((await call('/api/billing/checkout', user, { body: { plan: 'pro', interval: 'month', price: 'price_fake' } })).status).toBe(400)

    const missingPrice = await call('/api/billing/checkout', user, {
      body: { plan: 'pro', interval: 'year' },
      env: { ...env, STRIPE_PRICE_PRO_YEARLY: undefined },
    })
    expect(missingPrice.status).toBe(503)
    expect((await data(missingPrice)).code).toBe('stripe_price_missing')

    // Stripe portal cannot be opened before a customer exists.
    const portal = await call('/api/billing/portal', user, { method: 'POST', body: {} })
    expect(portal.status).toBe(400)
    expect((await data(portal)).code).toBe('no_customer')

    // Checkout session creation is sent server-side with the configured price.
    const originalFetch = globalThis.fetch
    let captured: { url: string; init?: RequestInit } | null = null
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured = { url: String(input), init }
      return new Response(JSON.stringify({ id: 'cs_test_123', url: 'https://checkout.stripe.test/c/pay/cs_test_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }) as typeof fetch
    try {
      const checkout = await call('/api/billing/checkout', user, { body: { plan: 'business', interval: 'year' } })
      expect(checkout.status).toBe(200)
      expect((await data(checkout)).url).toBe('https://checkout.stripe.test/c/pay/cs_test_123')
      expect(captured).not.toBeNull()
      expect(captured!.url).toBe('https://api.stripe.com/v1/checkout/sessions')
      const sent = String(captured!.init?.body)
      const params = new URLSearchParams(sent)
      expect(params.get('mode')).toBe('subscription')
      expect(params.get('line_items[0][price]')).toBe(PRICES.business.year)
      expect(params.get('client_reference_id')).toBe(session.user!.id)
      expect(params.get('metadata[workspace_id]')).toBe(session.workspace!.id)
      expect(params.get('metadata[plan]')).toBe('business')
      expect(params.get('success_url')).toBe(`${APP}/app/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`)
      expect((captured!.init?.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy()
      expect((captured!.init?.headers as Record<string, string>).Authorization).toBe('Bearer sk_test_fake_key_for_tests')
    } finally {
      globalThis.fetch = originalFetch
    }

    // After checkout the workspace is still on Free: only Stripe's verified
    // webhook can change the plan.
    const billing = await data(await call('/api/billing', user))
    expect(billing.plan).toBe('free')
    expect(billing.subscription).toBeNull()
    expect(billing.payments).toHaveLength(0)
    expect(billing.configured).toBe(true)
  })

  test('verified webhooks drive subscription state; duplicates and bad signatures are handled safely', async () => {
    const user = 'pay-user'
    const { session } = await subscribe(user, { subId: 'sub_pay_1', customerId: 'cus_pay_1', plan: 'pro' })

    let billing = await data(await call('/api/billing', user))
    expect(billing.plan).toBe('pro')
    expect(billing.planSource).toBe('stripe')
    expect(billing.subscription.status).toBe('active')
    expect(billing.subscription.plan).toBe('pro')
    expect(billing.subscription.interval).toBe('month')
    expect(billing.subscription.amountCents).toBe(900)

    const notesAfterActivation = await data(await call('/api/notifications', user))
    const activationNotes = notesAfterActivation.notifications.filter((n: { title: string }) => n.title === 'Your Pro plan is active')
    expect(activationNotes).toHaveLength(1)
    expect(notesAfterActivation.notifications.some((n: { type: string }) => n.type === 'subscription')).toBe(true)

    // Invalid signature: rejected, no change.
    const badSignature = await sendWebhook(
      {
        id: nextEventId(),
        type: 'customer.subscription.updated',
        data: { object: subscriptionObject({ subId: 'sub_pay_1', customerId: 'cus_pay_1', userId: session.user!.id, workspaceId: session.workspace!.id, plan: 'business' }) },
      },
      { secret: 'wrong_secret' },
    )
    expect(badSignature.response.status).toBe(400)
    // Stale timestamp: rejected even with a valid HMAC for that old time.
    const stale = await sendWebhook(
      { id: nextEventId(), type: 'customer.subscription.deleted', data: { object: { id: 'sub_pay_1', status: 'canceled' } } },
      { timestamp: Math.floor(Date.now() / 1000) - 3600 },
    )
    expect(stale.response.status).toBe(400)
    expect((await data(await call('/api/billing', user))).plan).toBe('pro')

    // Duplicate delivery of the same event is acknowledged but not re-applied.
    const duplicateEvent = {
      id: nextEventId('evt_dup'),
      type: 'customer.subscription.updated',
      created: Math.floor(Date.now() / 1000),
      data: {
        object: subscriptionObject({
          subId: 'sub_pay_1',
          customerId: 'cus_pay_1',
          userId: session.user!.id,
          workspaceId: session.workspace!.id,
          plan: 'business',
          interval: 'year',
        }),
      },
    }
    const firstDelivery = await sendWebhook(duplicateEvent)
    expect(firstDelivery.response.status).toBe(200)
    expect(firstDelivery.body.received).toBe(true)
    const secondDelivery = await sendWebhook(duplicateEvent)
    expect(secondDelivery.response.status).toBe(200)
    expect(secondDelivery.body.duplicate).toBe(true)

    billing = await data(await call('/api/billing', user))
    expect(billing.plan).toBe('business')
    expect(billing.subscription.interval).toBe('year')
    expect(billing.subscription.amountCents).toBe(19000)
    // Business upgrades unlock team management.
    const team = await data(await call('/api/team', user))
    expect(team.allowed).toBe(true)
    expect(team.maxMembers).toBe(5)

    // Invoices: one payment record per event, duplicates ignored.
    const nowSec = Math.floor(Date.now() / 1000)
    const invoiceEvent = {
      id: nextEventId('evt_inv'),
      type: 'invoice.paid',
      created: nowSec,
      data: {
        object: {
          id: 'in_pay_1',
          customer: 'cus_pay_1',
          subscription: 'sub_pay_1',
          amount_paid: 19000,
          amount_due: 19000,
          currency: 'usd',
          lines: { data: [{ price: { id: PRICES.business.year } }] },
        },
      },
    }
    expect((await sendWebhook(invoiceEvent)).response.status).toBe(200)
    expect((await sendWebhook(invoiceEvent)).body.duplicate).toBe(true)
    billing = await data(await call('/api/billing', user))
    expect(billing.payments).toHaveLength(1)
    expect(billing.payments[0].type).toBe('payment_succeeded')
    expect(billing.payments[0].amountCents).toBe(19000)
    expect(billing.payments[0].plan).toBe('business')
    expect(billing.payments[0].interval).toBe('year')
    const afterPaymentNotes = await data(await call('/api/notifications', user))
    expect(afterPaymentNotes.notifications.filter((n: { title: string }) => n.title === 'Payment received')).toHaveLength(1)

    const failedInvoice = await sendWebhook({
      id: nextEventId('evt_inv_fail'),
      type: 'invoice.payment_failed',
      created: nowSec,
      data: {
        object: {
          id: 'in_pay_2',
          customer: 'cus_pay_1',
          parent: { subscription_details: { subscription: 'sub_pay_1' } },
          amount_due: 19000,
          currency: 'usd',
          lines: { data: [{ pricing: { price_details: { price: PRICES.business.year } } }] },
        },
      },
    })
    expect(failedInvoice.response.status).toBe(200)
    billing = await data(await call('/api/billing', user))
    expect(billing.payments[0].type).toBe('payment_failed')
    expect((await data(await call('/api/notifications', user))).notifications.some((n: { title: string }) => n.title === 'A payment did not go through')).toBe(true)

    // Cancellation removes paid entitlements and returns the workspace to Free.
    const canceled = await sendWebhook({
      id: nextEventId('evt_cancel'),
      type: 'customer.subscription.deleted',
      created: nowSec,
      data: { object: subscriptionObject({ subId: 'sub_pay_1', customerId: 'cus_pay_1', userId: session.user!.id, workspaceId: session.workspace!.id, plan: 'business', interval: 'year', status: 'canceled' }) },
    })
    expect(canceled.response.status).toBe(200)
    billing = await data(await call('/api/billing', user))
    expect(billing.plan).toBe('free')
    expect(billing.subscription.status).toBe('canceled')
    expect(billing.planSource).toBe('free')
    const afterCancel = await data(await call('/api/team', user))
    expect(afterCancel.allowed).toBe(false)
    // The billing portal is now available because a Stripe customer exists.
    expect(billing.portalAvailable).toBe(true)
  })
})

describe('admin area, team workspaces and rate limits', () => {
  test('admin permissions are enforced server-side, actions are logged, suspension blocks access', async () => {
    await sessionFor('root-admin-2')
    await sessionFor('suspend-user')
    const regular = await call('/api/admin/overview', 'alice')
    expect(regular.status).toBe(403)
    expect((await data(regular)).code).toBe('forbidden')
    expect((await call('/api/admin/users', 'bob')).status).toBe(403)
    expect((await call('/api/admin/users/anything/suspend', 'alice', { method: 'POST', body: { reason: 'not allowed' } })).status).toBe(403)
    expect((await call('/api/admin/audit-logs', 'alice')).status).toBe(403)

    const overview = await data(await call('/api/admin/overview', 'root-admin'))
    expect(overview.totals.users).toBeGreaterThanOrEqual(11)
    expect(overview.totals.admins).toBe(2)
    expect(overview.health.database).toBe('ok')
    expect(overview.health.stripeSecret).toBe(true)
    expect(overview.health.stripePrices.proMonthly).toBe(true)
    expect(overview.health.email).toBe(false)
    expect(overview.health.adminAllowlist).toBe(true)
    expect(overview.totals.mrrCents).toBeGreaterThan(0)
    expect(overview.totals.paidWorkspaces).toBeGreaterThanOrEqual(1)
    expect(overview.totals.freeWorkspaces).toBeGreaterThanOrEqual(1)
    expect(overview.distribution.proMonthly + overview.distribution.proYearly + overview.distribution.businessMonthly + overview.distribution.businessYearly).toBe(overview.totals.activeSubscriptions)

    const list = await data(await call('/api/admin/users?search=suspend', 'root-admin'))
    expect(list.users).toHaveLength(1)
    const target = list.users[0]
    expect(target.email).toBe('suspend@example.test')

    // User cannot promote themselves through profile or other endpoints.
    expect((await call('/api/account/profile', 'suspend-user', { method: 'PATCH', body: { name: 'New Name', role: 'admin' } })).status).toBe(400)
    expect((await data(await call('/api/session', 'suspend-user'))).user.role).toBe('user')

    // Detail does not expose client records.
    await call('/api/clients', 'suspend-user', { body: { name: 'Very Private Client LLC', notes: 'secret note' } })
    const detailResponse = await call(`/api/admin/users/${target.id}`, 'root-admin')
    expect(detailResponse.status).toBe(200)
    const detailText = await detailResponse.clone().text()
    expect(detailText).not.toContain('Very Private Client')
    expect(detailText).not.toContain('secret note')
    const detail = JSON.parse(detailText)
    expect(detail.counts.clients).toBe(1)
    expect(detail.user.email).toBe('suspend@example.test')

    // Suspension
    expect((await call(`/api/admin/users/${target.id}/suspend`, 'root-admin', { method: 'POST', body: { reason: '' } })).status).toBe(400)
    const suspended = await call(`/api/admin/users/${target.id}/suspend`, 'root-admin', {
      method: 'POST',
      body: { reason: 'Repeated policy violations' },
    })
    expect(suspended.status).toBe(200)
    const blocked = await call('/api/clients', 'suspend-user')
    expect(blocked.status).toBe(403)
    expect((await data(blocked)).code).toBe('account_suspended')
    const blockedSession = await data(await call('/api/session', 'suspend-user'))
    expect(blockedSession.user.status).toBe('suspended')
    expect(blockedSession.workspace).toBeNull()
    // Suspended users cannot use write endpoints either.
    expect((await call('/api/clients', 'suspend-user', { body: { name: 'Blocked' } })).status).toBe(403)

    const filtered = await data(await call('/api/admin/users?status=suspended', 'root-admin'))
    expect(filtered.users.some((u: { id: string }) => u.id === target.id)).toBe(true)
    const planFilter = await data(await call('/api/admin/users?plan=pro', 'root-admin'))
    expect(planFilter.users.every((u: { plan: string }) => u.plan === 'pro')).toBe(true)

    // Reactivation restores access.
    const reactivated = await call(`/api/admin/users/${target.id}/reactivate`, 'root-admin', { method: 'POST', body: {} })
    expect(reactivated.status).toBe(200)
    const restored = await data(await call('/api/clients', 'suspend-user'))
    expect(restored.clients).toHaveLength(1)

    // Admin accounts cannot be suspended from the console.
    const adminList = await data(await call('/api/admin/users?search=root2', 'root-admin'))
    const secondAdmin = adminList.users.find((u: { email: string }) => u.email === 'root2@example.test')
    expect(secondAdmin).toBeTruthy()
    if (!secondAdmin) throw new Error('Expected the second admin to exist')
    expect((await call(`/api/admin/users/${secondAdmin.id}/suspend`, 'root-admin', { method: 'POST', body: { reason: 'Nope' } })).status).toBe(400)

    // Audit logs captured every privileged action.
    const logs = await data(await call('/api/admin/audit-logs', 'root-admin'))
    expect(logs.logs.some((l: { action: string; targetId: string }) => l.action === 'user.suspended' && l.targetId === target.id)).toBe(true)
    expect(logs.logs.some((l: { action: string; targetId: string }) => l.action === 'user.reactivated' && l.targetId === target.id)).toBe(true)
    expect(logs.logs[0].adminEmail).toBe('root@example.test')

    const overviewAfter = await data(await call('/api/admin/overview', 'root-admin'))
    expect(overviewAfter.recentAudit.length).toBeGreaterThan(0)
    expect(overviewAfter.totals.suspendedUsers).toBe(0)

    // Subscriptions overview and support overview are admin-only and read-only.
    const subs = await data(await call('/api/admin/subscriptions', 'root-admin'))
    expect(subs.subscriptions.length).toBeGreaterThanOrEqual(2)
    expect((await call('/api/admin/subscriptions', 'alice')).status).toBe(403)
    const support = await data(await call('/api/admin/support', 'root-admin'))
    expect(Array.isArray(support.messages)).toBe(true)
  })

  test('team invites are limited to Business seats, tied to the invited email and share one workspace', async () => {
    const owner = 'team-owner'
    // Free cannot invite.
    const freeInvite = await call('/api/team/invites', owner, { body: { email: 'carol@team.test' } })
    expect(freeInvite.status).toBe(403)

    await subscribe(owner, { subId: 'sub_team_1', customerId: 'cus_team_1', plan: 'business' })

    const firstInvite = await call('/api/team/invites', owner, { body: { email: 'carol@team.test' } })
    expect(firstInvite.status).toBe(201)
    const invite = await data(firstInvite)
    expect(invite.emailSent).toBe(false) // no email provider is connected
    expect(invite.inviteUrl).toContain('/invite/')
    const token = invite.inviteUrl.split('/invite/')[1]
    expect(token).toMatch(/^[a-f0-9]{64}$/)

    // Invalid and bad emails
    expect((await call('/api/team/invites', owner, { body: { email: 'nope' } })).status).toBe(400)
    expect((await call('/api/team/invites', owner, { body: { email: 'carol@team.test' } })).status).toBe(409)

    // The signed-in user must match the invited email.
    const wrongUserInfo = await data(await call(`/api/team/invites/${token}`, 'team-dan'))
    expect(wrongUserInfo.canAccept).toBe(false)
    expect((await call(`/api/team/invites/${token}/accept`, 'team-dan', { method: 'POST', body: {} })).status).toBe(403)

    const carolInfo = await data(await call(`/api/team/invites/${token}`, 'team-carol'))
    expect(carolInfo.workspaceName).toContain('workspace')
    expect(carolInfo.canAccept).toBe(true)
    const accepted = await call(`/api/team/invites/${token}/accept`, 'team-carol', { method: 'POST', body: {} })
    expect(accepted.status).toBe(200)
    // Same invite cannot be reused.
    expect((await call(`/api/team/invites/${token}/accept`, 'team-carol', { method: 'POST', body: {} })).status).toBe(409)

    const ownerSession = await sessionFor(owner)
    const carolSession = await sessionFor('team-carol')
    expect(carolSession.workspace!.id).toBe(ownerSession.workspace!.id)
    expect(carolSession.workspace!.role).toBe('member')
    expect(carolSession.workspace!.plan).toBe('business')

    // Shared workspace: Carol's client is visible to the owner, and Carol is
    // blocked from billing and team administration.
    const carolClient = await call('/api/clients', 'team-carol', { body: { name: 'Shared Client Co' } })
    expect(carolClient.status).toBe(201)
    const ownerClients = await data(await call('/api/clients', owner))
    expect(ownerClients.clients.some((c: { name: string }) => c.name === 'Shared Client Co')).toBe(true)
    expect((await call('/api/team/invites', 'team-carol', { body: { email: 'eve@team.test' } })).status).toBe(403)
    expect((await call('/api/billing/checkout', 'team-carol', { body: { plan: 'pro', interval: 'month' } })).status).toBe(403)

    // Seat limit: owner + carol = 2 members, so 3 more pending invites fit,
    // and the 4th is refused.
    expect((await call('/api/team/invites', owner, { body: { email: 'dan@team.test' } })).status).toBe(201)
    expect((await call('/api/team/invites', owner, { body: { email: 'eve@team.test' } })).status).toBe(201)
    expect((await call('/api/team/invites', owner, { body: { email: 'finn@team.test' } })).status).toBe(201)
    const overLimit = await call('/api/team/invites', owner, { body: { email: 'gina@team.test' } })
    expect(overLimit.status).toBe(403)
    expect((await data(overLimit)).code).toBe('limit_reached')

    // Revoking a pending invite frees a seat.
    const team = await data(await call('/api/team', owner))
    expect(team.memberCount).toBe(2)
    expect(team.pendingInvites).toBe(3)
    const pendingDan = team.invites.find((i: { email: string; status: string }) => i.email === 'dan@team.test' && i.status === 'pending')
    expect((await call(`/api/team/invites/${pendingDan.id}`, owner, { method: 'DELETE' })).status).toBe(200)
    expect((await call('/api/team/invites', owner, { body: { email: 'gina@team.test' } })).status).toBe(201)

    // Removing Carol revokes her access to the shared workspace immediately.
    expect((await call(`/api/team/members/${carolSession.user!.id}`, owner, { method: 'DELETE' })).status).toBe(200)
    const carolAfter = await sessionFor('team-carol')
    expect(carolAfter.workspace!.id).not.toBe(ownerSession.workspace!.id)
    const carolClients = await data(await call('/api/clients', 'team-carol'))
    expect(carolClients.clients).toHaveLength(0)
    // Owner keeps the shared client.
    const clientAfter = await data(await call('/api/clients', owner))
    expect(clientAfter.clients.some((c: { name: string }) => c.name === 'Shared Client Co')).toBe(true)

    // Downgrading cancels the plan: the Business workspace loses team access.
    const canceled = await sendWebhook({
      id: nextEventId('evt_team_cancel'),
      type: 'customer.subscription.deleted',
      created: Math.floor(Date.now() / 1000),
      data: {
        object: subscriptionObject({
          subId: 'sub_team_1',
          customerId: 'cus_team_1',
          userId: ownerSession.user!.id,
          workspaceId: ownerSession.workspace!.id,
          plan: 'business',
          status: 'canceled',
        }),
      },
    })
    expect(canceled.response.status).toBe(200)
    expect((await data(await call('/api/team', owner))).allowed).toBe(false)
  })

  test('contact form is validated, stored for the support inbox and rate limited', async () => {
    const ip = { 'CF-Connecting-IP': '203.0.113.9' }
    const invalid = await call('/api/contact', undefined, { body: { name: 'A', email: 'x', subject: 's', category: 'general', message: 'short' }, headers: ip })
    expect(invalid.status).toBe(400)
    const sent = await call('/api/contact', undefined, {
      body: { name: 'Dana Support', email: 'dana@example.test', subject: 'Question about Pro', category: 'billing', message: 'Does Pro include unlimited clients? I would like to know before upgrading.' },
      headers: ip,
    })
    expect(sent.status).toBe(201)
    // Honeypot submissions are accepted silently and not stored.
    const spam = await call('/api/contact', undefined, {
      body: { name: 'Spam Bot', email: 'bot@example.test', subject: 'Buy now', category: 'general', message: 'spam spam spam spam', website: 'http://spam.example' },
      headers: ip,
    })
    expect(spam.status).toBe(201)
    // The limiter allows 5 requests per window; the invalid, valid and honeypot
    // requests above already used 3, so two more are accepted.
    for (let i = 0; i < 2; i++) {
      expect(
        (await call('/api/contact', undefined, {
          body: { name: 'Dana Support', email: 'dana@example.test', subject: `Question ${i}`, category: 'general', message: 'A valid follow-up question for the support team.' },
          headers: ip,
        })).status,
      ).toBe(201)
    }
    const blocked = await call('/api/contact', undefined, {
      body: { name: 'Dana Support', email: 'dana@example.test', subject: 'Too many', category: 'general', message: 'One message too many for the rate limit.' },
      headers: ip,
    })
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('Retry-After')).toBeTruthy()

    const support = await data(await call('/api/admin/support?status=open', 'root-admin'))
    const ticket = support.messages.find((m: { email: string; subject: string }) => m.email === 'dana@example.test' && m.subject === 'Question about Pro') as { id: string } | undefined
    expect(ticket).toBeTruthy()
    if (!ticket) throw new Error('Expected the support ticket to exist')
    expect(support.messages.some((m: { email: string }) => m.email === 'bot@example.test')).toBe(false)
    const resolved = await call(`/api/admin/support/${ticket.id}`, 'root-admin', { method: 'PATCH', body: { status: 'resolved' } })
    expect(resolved.status).toBe(200)
    expect((await call(`/api/admin/support/${ticket.id}`, 'alice', { method: 'PATCH', body: { status: 'open' } })).status).toBe(403)
  })
})

describe('privacy: export, settings and account deletion', () => {
  test('account settings, preferences and deletion remove user data without touching other users', async () => {
    const user = 'export-user'
    const settings = await data(await call('/api/account', user))
    expect(settings.user.email).toBe('export@example.test')
    expect(settings.user.accountId).toBe('export-user')
    expect(settings.authProvider).toBe('freebuff')
    expect(settings.preferences.inAppReminders).toBe(true)

    const renamed = await call('/api/account/profile', user, { method: 'PATCH', body: { name: 'Renamed Tester' } })
    expect(renamed.status).toBe(200)
    expect((await data(await call('/api/account', user))).user.name).toBe('Renamed Tester')
    expect((await call('/api/account/profile', user, { method: 'PATCH', body: { name: 'x' } })).status).toBe(400)
    expect((await call('/api/account/profile', user, { method: 'PATCH', body: { name: 'Valid', email: 'hijack@example.test' } })).status).toBe(400)

    const prefs = await call('/api/account/preferences', user, {
      method: 'PATCH',
      body: { inAppReminders: false, productEmails: true, timezone: 'Europe/London' },
    })
    expect(prefs.status).toBe(200)
    expect((await data(prefs)).preferences).toMatchObject({
      inAppReminders: false,
      inAppSubscription: true,
      inAppAccount: true,
      productEmails: true,
      timezone: 'Europe/London',
    })
    expect((await call('/api/account/preferences', user, { method: 'PATCH', body: { timezone: 'Mars/Olympus' } })).status).toBe(400)
    expect((await call('/api/account/preferences', user, { method: 'PATCH', body: { isAdmin: true } })).status).toBe(400)

    const beforeDelete = await data(await call('/api/clients', user))
    expect(beforeDelete.clients.length).toBeGreaterThan(0)
    const aliceBefore = await data(await call('/api/clients', 'alice'))

    // Confirmation text is required.
    expect((await call('/api/account', user, { method: 'DELETE', body: { confirm: 'delete' } })).status).toBe(400)
    // Deletion cancels the live Stripe subscription first (verified via a
    // stubbed Stripe endpoint; no real charge or cancellation is made).
    const originalFetch = globalThis.fetch
    let deletedSubscription: string | null = null
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('https://api.stripe.com/v1/subscriptions/')) {
        deletedSubscription = decodeURIComponent(url.split('/subscriptions/')[1] ?? '')
        return new Response(JSON.stringify({ id: deletedSubscription, status: 'canceled' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return originalFetch(input, init)
    }) as typeof fetch
    let deleteResponse: Response
    try {
      deleteResponse = await call('/api/account', user, { method: 'DELETE', body: { confirm: 'DELETE' } })
    } finally {
      globalThis.fetch = originalFetch
    }
    expect(deleteResponse.status).toBe(200)
    expect((await data(deleteResponse)).deleted).toBe(true)
    expect(deletedSubscription as string | null).toBe('sub_export')

    // The account is rebuilt from scratch on the next sign-in: no old data.
    const recreated = await call('/api/session', user)
    expect(recreated.status).toBe(200)
    const fresh = await data(recreated)
    expect(fresh.user.status).toBe('active')
    expect(fresh.workspace.plan).toBe('free')
    const afterDelete = await data(await call('/api/clients', user))
    expect(afterDelete.clients).toHaveLength(0)
    const afterProposals = await data(await call('/api/proposals', user))
    expect(afterProposals.proposals).toHaveLength(0)
    // Templates were re-seeded with defaults after the reset.
    const templates = await data(await call('/api/templates', user))
    expect(templates.templates.find((t: { kind: string }) => t.kind === 'first_followup').locked).toBe(false)
    // Other accounts are unaffected.
    expect((await data(await call('/api/clients', 'alice'))).clients).toHaveLength(aliceBefore.clients.length)
  })

  test('local preview identity never activates on hosted origins', async () => {
    expect(await currentUser(new Request('https://app.example.test/'), {} as Env)).toBeNull()
    expect(await currentUser(new Request('http://localhost:5000/'), { APP_ORIGIN: APP } as Env)).toBeNull()
    expect(await currentUser(new Request('http://localhost:5000/'), {} as Env)).toMatchObject({ sub: 'local-preview' })
  })
})
