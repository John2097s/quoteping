import type { Context } from 'hono'
import { appOrigin } from '../auth'
import { ensureSchema } from '../db'
import { consumeRateLimit, getUsage, type App, type AppContext } from '../core'
import { HttpError, readJsonBody } from '../errors'
import {
  paymentsConfigured,
  priceIdFor,
  processStripeEvent,
  stripeRequest,
  StripeRequestError,
  verifyStripeSignature,
  type StripeEvent,
} from '../stripe'
import { parseEnum, rejectUnknownKeys } from '../validate'
import { PLANS, normalizePlan, type BillingInterval, type PaidPlanId } from '../../shared/plans'
import type {
  BillingData,
  PaymentRecord,
  SubscriptionInfo,
  SubscriptionStatus,
} from '../../shared/types'

type SubscriptionRow = {
  id: string
  plan: PaidPlanId
  interval: BillingInterval
  status: SubscriptionStatus
  unit_amount_cents: number
  currency: string
  current_period_end: number | null
  cancel_at_period_end: number
  canceled_at: number | null
  created_at: number
  updated_at: number
}

type PaymentRow = {
  id: string
  type: PaymentRecord['type']
  amount_cents: number
  currency: string
  status: string
  plan: PaidPlanId | null
  interval: BillingInterval | null
  description: string
  occurred_at: number
}

function mapSubscription(row: SubscriptionRow): SubscriptionInfo {
  return {
    plan: row.plan,
    interval: row.interval,
    status: row.status,
    amountCents: row.unit_amount_cents,
    currency: row.currency,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    canceledAt: row.canceled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapPayment(row: PaymentRow): PaymentRecord {
  return {
    id: row.id,
    type: row.type,
    amountCents: row.amount_cents,
    currency: row.currency,
    status: row.status,
    plan: row.plan,
    interval: row.interval,
    description: row.description,
    occurredAt: row.occurred_at,
  }
}

/** Stripe webhook endpoint. Mounted before session auth: Stripe has no cookie. */
export async function handleBillingWebhook(c: Context<AppContext>): Promise<Response> {
  if (!c.env.DB) {
    return c.json({ error: 'QuotePing is still being set up.' }, 503)
  }
  const secret = c.env.STRIPE_WEBHOOK_SECRET
  if (!secret) {
    return c.json({ error: 'Stripe webhooks are not configured on this deployment.' }, 503)
  }
  const payload = await c.req.text()
  if (payload.length > 256 * 1024) {
    return c.json({ error: 'Webhook payload is too large.' }, 413)
  }
  const valid = await verifyStripeSignature(payload, c.req.header('stripe-signature'), secret)
  if (!valid) {
    return c.json({ error: 'Invalid Stripe signature.' }, 400)
  }
  let event: StripeEvent
  try {
    event = JSON.parse(payload) as StripeEvent
  } catch {
    return c.json({ error: 'Invalid Stripe event payload.' }, 400)
  }
  if (!event || typeof event.id !== 'string' || typeof event.type !== 'string' || !event.data?.object) {
    return c.json({ error: 'Invalid Stripe event payload.' }, 400)
  }
  await ensureSchema(c.env.DB)
  const result = await processStripeEvent(c.env.DB, c.env, event)
  return c.json({ received: true, ...result })
}

function requireOwner(role: 'owner' | 'member'): void {
  if (role !== 'owner') {
    throw new HttpError(403, 'Only the workspace owner can manage billing.', 'owner_only')
  }
}

export function registerBillingRoutes(app: App): void {
  app.get('/api/billing', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    const workspace = c.get('workspace')
    const plan = c.get('plan')
    const [subscription, payments, customer, usage] = await Promise.all([
      db
        .prepare(
          `SELECT id, plan, interval, status, unit_amount_cents, currency, current_period_end,
                  cancel_at_period_end, canceled_at, created_at, updated_at
           FROM subscriptions WHERE workspace_id = ?
           ORDER BY CASE WHEN status IN ('active','trialing') THEN 0 ELSE 1 END, updated_at DESC LIMIT 1`,
        )
        .bind(workspace.id)
        .first<SubscriptionRow>(),
      db
        .prepare(
          `SELECT id, type, amount_cents, currency, status, plan, interval, description, occurred_at
           FROM payment_events WHERE user_id = ? ORDER BY occurred_at DESC, rowid DESC LIMIT 50`,
        )
        .bind(account.id)
        .all<PaymentRow>(),
      db
        .prepare('SELECT stripe_customer_id FROM billing_customers WHERE user_id = ?')
        .bind(account.id)
        .first<{ stripe_customer_id: string }>(),
      getUsage(db, workspace.id, plan),
    ])
    const configured = paymentsConfigured(c.env)
    const data: BillingData = {
      configured,
      portalAvailable: Boolean(configured && customer && c.env.STRIPE_SECRET_KEY),
      plan: normalizePlan(plan),
      planSource: plan === 'free' ? 'free' : 'stripe',
      subscription: subscription ? mapSubscription(subscription) : null,
      payments: payments.results.map(mapPayment),
      usage,
      webhookConfigured: Boolean(c.env.STRIPE_SECRET_KEY && c.env.STRIPE_WEBHOOK_SECRET),
    }
    return c.json(data)
  })

  app.post('/api/billing/checkout', async (c) => {
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['plan', 'interval'])
    const plan = parseEnum<PaidPlanId>(body.plan, ['pro', 'business'], 'Plan')
    const interval = parseEnum<BillingInterval>(body.interval, ['month', 'year'], 'Billing interval')
    const db = c.get('db')
    const account = c.get('account')
    const workspace = c.get('workspace')
    requireOwner(c.get('workspaceRole'))

    if (c.get('plan') !== 'free') {
      throw new HttpError(
        409,
        'This workspace already has an active paid plan. Use the billing portal to change or cancel it.',
        'use_portal',
      )
    }
    if (!paymentsConfigured(c.env)) {
      throw new HttpError(
        503,
        'Payments are not connected on this deployment. No checkout was created and no charge was made.',
        'stripe_not_configured',
      )
    }
    const priceId = priceIdFor(c.env, plan, interval)
    if (!priceId) {
      throw new HttpError(
        503,
        `Checkout for ${PLANS[plan].name} (${interval === 'year' ? 'yearly' : 'monthly'}) is not available yet because its Stripe price is not configured.`,
        'stripe_price_missing',
      )
    }
    const limited = await consumeRateLimit(db, 'checkout', account.id, 10, 10 * 60 * 1000)
    if (!limited.allowed) {
      throw new HttpError(429, 'Too many checkout attempts. Please wait a few minutes and try again.', 'rate_limited')
    }
    const origin = appOrigin(c.req.raw, c.env)
    if (!origin) throw new HttpError(503, 'The site origin is not configured.', 'setup')
    const customer = await db
      .prepare('SELECT stripe_customer_id FROM billing_customers WHERE user_id = ?')
      .bind(account.id)
      .first<{ stripe_customer_id: string }>()

    const metadata = {
      user_id: account.id,
      workspace_id: workspace.id,
      plan,
      interval,
    }
    try {
      const session = await stripeRequest<{ id?: string; url?: string }>(
        c.env,
        'POST',
        '/checkout/sessions',
        {
          mode: 'subscription',
          line_items: [{ price: priceId, quantity: 1 }],
          success_url: `${origin}/app/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${origin}/app/billing?checkout=cancelled`,
          client_reference_id: account.id,
          ...(customer
            ? { customer: customer.stripe_customer_id }
            : account.email
              ? { customer_email: account.email }
              : {}),
          metadata,
          subscription_data: { metadata },
          allow_promotion_codes: true,
        },
        crypto.randomUUID(),
      )
      if (!session.url) throw new HttpError(502, 'Stripe did not return a checkout link. Please try again.', 'stripe_error')
      return c.json({ url: session.url, id: session.id ?? null })
    } catch (error) {
      if (error instanceof StripeRequestError) {
        throw new HttpError(error.status === 503 ? 503 : 502, error.message, 'stripe_error')
      }
      throw error
    }
  })

  app.post('/api/billing/portal', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    requireOwner(c.get('workspaceRole'))
    if (!c.env.STRIPE_SECRET_KEY) {
      throw new HttpError(503, 'Payments are not connected on this deployment.', 'stripe_not_configured')
    }
    const customer = await db
      .prepare('SELECT stripe_customer_id FROM billing_customers WHERE user_id = ?')
      .bind(account.id)
      .first<{ stripe_customer_id: string }>()
    if (!customer) {
      throw new HttpError(400, 'There is no billing profile yet. Choose a paid plan first.', 'no_customer')
    }
    const origin = appOrigin(c.req.raw, c.env)
    if (!origin) throw new HttpError(503, 'The site origin is not configured.', 'setup')
    try {
      const session = await stripeRequest<{ url?: string }>(
        c.env,
        'POST',
        '/billing_portal/sessions',
        { customer: customer.stripe_customer_id, return_url: `${origin}/app/billing` },
        crypto.randomUUID(),
      )
      if (!session.url) throw new HttpError(502, 'Stripe did not return a billing portal link.', 'stripe_error')
      return c.json({ url: session.url })
    } catch (error) {
      if (error instanceof StripeRequestError) {
        throw new HttpError(502, error.message, 'stripe_error')
      }
      throw error
    }
  })
}
