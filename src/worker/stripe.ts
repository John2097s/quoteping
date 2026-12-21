import type { Env } from './auth'
import { notify } from './core'
import {
  PLANS,
  STRIPE_PRICE_ENV,
  type BillingInterval,
  type PaidPlanId,
} from '../shared/plans'
import type { SubscriptionStatus } from '../shared/types'

export class StripeRequestError extends Error {
  status: number
  code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export type StripePriceConfig = Record<
  PaidPlanId,
  Record<BillingInterval, string | undefined>
>

export function stripePriceIds(env: Env): StripePriceConfig {
  return {
    pro: {
      month: env.STRIPE_PRICE_PRO_MONTHLY?.trim() || undefined,
      year: env.STRIPE_PRICE_PRO_YEARLY?.trim() || undefined,
    },
    business: {
      month: env.STRIPE_PRICE_BUSINESS_MONTHLY?.trim() || undefined,
      year: env.STRIPE_PRICE_BUSINESS_YEARLY?.trim() || undefined,
    },
  }
}

export function stripeStatus(env: Env) {
  const prices = stripePriceIds(env)
  return {
    secret: Boolean(env.STRIPE_SECRET_KEY),
    webhookSecret: Boolean(env.STRIPE_WEBHOOK_SECRET),
    prices: {
      proMonthly: Boolean(prices.pro.month),
      proYearly: Boolean(prices.pro.year),
      businessMonthly: Boolean(prices.business.month),
      businessYearly: Boolean(prices.business.year),
    },
  }
}

export function paymentsConfigured(env: Env): boolean {
  if (!env.STRIPE_SECRET_KEY) return false
  const prices = stripePriceIds(env)
  return Boolean(
    prices.pro.month || prices.pro.year || prices.business.month || prices.business.year,
  )
}

export function priceIdFor(
  env: Env,
  plan: PaidPlanId,
  interval: BillingInterval,
): string | undefined {
  return stripePriceIds(env)[plan][interval]
}

export function planFromPriceId(
  env: Env,
  priceId: string | undefined | null,
): { plan: PaidPlanId; interval: BillingInterval } | null {
  if (!priceId) return null
  const prices = stripePriceIds(env)
  for (const plan of ['pro', 'business'] as PaidPlanId[]) {
    for (const interval of ['month', 'year'] as BillingInterval[]) {
      if (prices[plan][interval] === priceId) return { plan, interval }
    }
  }
  return null
}

export function stripePriceEnvName(plan: PaidPlanId, interval: BillingInterval): string {
  return STRIPE_PRICE_ENV[plan][interval]
}

function appendForm(search: URLSearchParams, value: unknown, key: string): void {
  if (value === undefined || value === null || key === '') return
  if (Array.isArray(value)) {
    value.forEach((item, index) => appendForm(search, item, `${key}[${index}]`))
    return
  }
  if (typeof value === 'object') {
    for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
      appendForm(search, childValue, `${key}[${childKey}]`)
    }
    return
  }
  search.append(key, typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value))
}

export function encodeStripeParams(params: Record<string, unknown>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) appendForm(search, value, key)
  return search.toString()
}

/** Minimal server-side Stripe REST client (no card data ever touches QuotePing). */
export async function stripeRequest<T>(
  env: Env,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  params?: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<T> {
  if (!env.STRIPE_SECRET_KEY) {
    throw new StripeRequestError('Payments are not configured.', 503, 'stripe_not_configured')
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
  }
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
  let url = `https://api.stripe.com/v1${path}`
  let body: string | undefined
  if (method === 'GET' && params) {
    const query = encodeStripeParams(params)
    if (query) url += `?${query}`
  } else if (params) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    body = encodeStripeParams(params)
  }
  let response: Response
  try {
    response = await fetch(url, { method, headers, body })
  } catch {
    throw new StripeRequestError('Could not reach the payment provider. Please try again.', 502)
  }
  const data = (await response.json().catch(() => null)) as
    | { error?: { message?: string; code?: string } }
    | null
  if (!response.ok) {
    throw new StripeRequestError(
      data?.error?.message || `The payment provider returned an error (${response.status}).`,
      response.status >= 500 ? 502 : 400,
      data?.error?.code,
    )
  }
  return data as T
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function hmacHex(secret: string, payload: string): Promise<string> {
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

/**
 * Verify a Stripe-Signature header against the raw request body.
 * https://docs.stripe.com/webhooks/signature
 */
export async function verifyStripeSignature(
  payload: string,
  header: string | null | undefined,
  secret: string,
  toleranceSeconds = 300,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!header || !secret) return false
  let timestamp: number | null = null
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const [key, value] = part.trim().split('=', 2)
    if (key === 't') timestamp = Number(value)
    else if (key === 'v1' && value) signatures.push(value)
  }
  if (timestamp === null || !Number.isFinite(timestamp) || signatures.length === 0) return false
  if (Math.abs(Math.floor(nowMs / 1000) - timestamp) > toleranceSeconds) return false
  const expected = await hmacHex(secret, `${timestamp}.${payload}`)
  return signatures.some((candidate) => timingSafeEqualHex(expected, candidate))
}

export type StripeEvent = {
  id: string
  type: string
  created?: number
  data: { object: Record<string, unknown> }
}

type SubscriptionRowLite = {
  id: string
  user_id: string
  created_at: number
  workspace_id: string
  plan: PaidPlanId
  interval: BillingInterval
  status: SubscriptionStatus
  stripe_customer_id: string | null
  stripe_price_id: string | null
  unit_amount_cents: number
  currency: string
  cancel_at_period_end: number
}

const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  'incomplete',
  'incomplete_expired',
  'trialing',
  'active',
  'past_due',
  'canceled',
  'unpaid',
  'paused',
]

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null
}

function idOf(value: unknown): string | null {
  if (typeof value === 'string') return value
  const record = asRecord(value)
  return asString(record.id)
}

function secondsToMs(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value * 1000)
    : null
}

async function stripeCustomerIdFor(
  db: D1Database,
  userId: string,
  workspaceId: string,
  customerId: string | null,
  now: number,
): Promise<void> {
  if (!customerId) return
  await db
    .prepare(
      `INSERT INTO billing_customers (user_id, workspace_id, stripe_customer_id, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET stripe_customer_id = excluded.stripe_customer_id, workspace_id = excluded.workspace_id`,
    )
    .bind(userId, workspaceId, customerId, now)
    .run()
}

export async function resolveBillingOwner(
  db: D1Database,
  customerId: string | null,
  metadata: Record<string, unknown> | undefined,
  subscriptionId?: string | null,
): Promise<{ userId: string; workspaceId: string } | null> {
  if (subscriptionId) {
    const existing = await db
      .prepare('SELECT user_id, workspace_id FROM subscriptions WHERE id = ?')
      .bind(subscriptionId)
      .first<{ user_id: string; workspace_id: string }>()
    if (existing) return { userId: existing.user_id, workspaceId: existing.workspace_id }
  }
  if (customerId) {
    const byCustomer = await db
      .prepare('SELECT user_id, workspace_id FROM billing_customers WHERE stripe_customer_id = ?')
      .bind(customerId)
      .first<{ user_id: string; workspace_id: string }>()
    if (byCustomer) return { userId: byCustomer.user_id, workspaceId: byCustomer.workspace_id }
  }
  const metaUserId = asString(metadata?.user_id)
  if (metaUserId) {
    const user = await db.prepare('SELECT id FROM users WHERE id = ?').bind(metaUserId).first<{ id: string }>()
    if (user) {
      const metaWorkspace = asString(metadata?.workspace_id)
      let workspaceId: string | null = null
      if (metaWorkspace) {
        const owned = await db
          .prepare('SELECT id FROM workspaces WHERE id = ? AND owner_user_id = ?')
          .bind(metaWorkspace, user.id)
          .first<{ id: string }>()
        workspaceId = owned?.id ?? null
      }
      if (!workspaceId) {
        const own = await db
          .prepare(
            "SELECT w.id FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id WHERE w.owner_user_id = ? AND m.user_id = ? AND m.role = 'owner' LIMIT 1",
          )
          .bind(user.id, user.id)
          .first<{ id: string }>()
        workspaceId = own?.id ?? null
      }
      if (workspaceId) return { userId: user.id, workspaceId }
    }
  }
  return null
}

async function applySubscription(
  db: D1Database,
  env: Env,
  sub: Record<string, unknown>,
  now: number,
): Promise<void> {
  const subscriptionId = asString(sub.id)
  if (!subscriptionId) return
  const existing = await db
    .prepare('SELECT * FROM subscriptions WHERE id = ?')
    .bind(subscriptionId)
    .first<SubscriptionRowLite>()
  const metadata = asRecord(sub.metadata) as Record<string, unknown>
  const customerId = idOf(sub.customer)
  const owner = await resolveBillingOwner(db, customerId, metadata, subscriptionId)
  if (!owner) {
    console.warn('Stripe subscription event has no matching QuotePing account.')
    return
  }

  const items = asRecord(sub.items)
  const firstItem = asRecord(Array.isArray(items.data) ? items.data[0] : undefined)
  const price = asRecord(firstItem.price)
  const priceId = asString(price.id)
  const mapped = planFromPriceId(env, priceId)
  const metaPlan = metadata.plan === 'business' || metadata.plan === 'pro' ? metadata.plan : null
  const metaInterval = metadata.interval === 'year' || metadata.interval === 'month' ? metadata.interval : null
  const plan: PaidPlanId | null = mapped?.plan ?? (priceId ? null : metaPlan) ?? existing?.plan ?? null
  const interval: BillingInterval | null = mapped?.interval ?? (priceId ? null : metaInterval) ?? existing?.interval ?? null
  if (!plan || !interval) {
    console.warn('Stripe subscription event has an unrecognized price.')
    return
  }

  const rawStatus = asString(sub.status) as SubscriptionStatus | null
  const status: SubscriptionStatus =
    rawStatus && SUBSCRIPTION_STATUSES.includes(rawStatus) ? rawStatus : 'incomplete'
  const recurring = asRecord(price.recurring)
  const priceInterval = recurring.interval === 'year' || recurring.interval === 'month' ? recurring.interval : null
  const finalInterval: BillingInterval = mapped?.interval ?? priceInterval ?? interval
  const unitAmount =
    typeof price.unit_amount === 'number'
      ? price.unit_amount
      : existing?.unit_amount_cents ??
        PLANS[plan].priceMonthlyUsd * 100 * (finalInterval === 'year' ? 12 : 1)
  const currency = (asString(price.currency) || existing?.currency || 'usd').toLowerCase()
  const periodStart =
    secondsToMs(sub.current_period_start) ?? secondsToMs(firstItem.current_period_start)
  const periodEnd =
    secondsToMs(sub.current_period_end) ?? secondsToMs(firstItem.current_period_end)
  const cancelAtPeriodEnd = sub.cancel_at_period_end === true ? 1 : 0
  const canceledAt = secondsToMs(sub.canceled_at)
  const createdMs = existing?.created_at ?? secondsToMs(sub.created) ?? now

  await db
    .prepare(
      `INSERT INTO subscriptions
        (id, user_id, workspace_id, plan, interval, status, stripe_customer_id, stripe_price_id,
         unit_amount_cents, currency, current_period_start, current_period_end,
         cancel_at_period_end, canceled_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         plan = excluded.plan,
         interval = excluded.interval,
         status = excluded.status,
         stripe_customer_id = excluded.stripe_customer_id,
         stripe_price_id = excluded.stripe_price_id,
         unit_amount_cents = excluded.unit_amount_cents,
         currency = excluded.currency,
         current_period_start = excluded.current_period_start,
         current_period_end = excluded.current_period_end,
         cancel_at_period_end = excluded.cancel_at_period_end,
         canceled_at = excluded.canceled_at,
         updated_at = excluded.updated_at`,
    )
    .bind(
      subscriptionId,
      owner.userId,
      owner.workspaceId,
      plan,
      finalInterval,
      status,
      customerId,
      priceId,
      unitAmount,
      currency,
      periodStart,
      periodEnd,
      cancelAtPeriodEnd,
      canceledAt,
      createdMs,
      now,
    )
    .run()

  await stripeCustomerIdFor(db, owner.userId, owner.workspaceId, customerId, now)

  const oldPaid = existing ? existing.status === 'active' || existing.status === 'trialing' : false
  const newPaid = status === 'active' || status === 'trialing'
  const planName = PLANS[plan].name
  const intervalLabel = finalInterval === 'year' ? 'yearly' : 'monthly'
  if (!oldPaid && newPaid) {
    await notify(db, {
      userId: owner.userId,
      workspaceId: owner.workspaceId,
      type: 'subscription',
      title: `Your ${planName} plan is active`,
      body: `You now have the ${planName} plan (${intervalLabel} billing). Manage it at any time from Billing.`,
      link: '/app/billing',
      dedupeKey: `sub-activated:${subscriptionId}:${status}:${now}`,
    })
  } else if (oldPaid && !newPaid) {
    await notify(db, {
      userId: owner.userId,
      workspaceId: owner.workspaceId,
      type: 'subscription',
      title: 'Your paid plan is no longer active',
      body:
        status === 'past_due'
          ? 'Your last payment did not go through. Update your payment method in the billing portal to restore your plan.'
          : 'Your workspace has moved to the Free plan limits. You can resubscribe at any time from Billing.',
      link: '/app/billing',
      dedupeKey: `sub-ended:${subscriptionId}:${status}`,
    })
  } else if (oldPaid && newPaid && existing && (existing.plan !== plan || existing.interval !== finalInterval)) {
    await notify(db, {
      userId: owner.userId,
      workspaceId: owner.workspaceId,
      type: 'subscription',
      title: `Your plan changed to ${planName}`,
      body: `Your subscription is now on ${planName} with ${intervalLabel} billing.`,
      link: '/app/billing',
      dedupeKey: `sub-changed:${subscriptionId}:${plan}:${finalInterval}:${now}`,
    })
  } else if (
    newPaid &&
    existing &&
    !existing.cancel_at_period_end &&
    cancelAtPeriodEnd === 1
  ) {
    await notify(db, {
      userId: owner.userId,
      workspaceId: owner.workspaceId,
      type: 'subscription',
      title: 'Your subscription will end soon',
      body: periodEnd
        ? `Your ${planName} plan ends on ${new Date(periodEnd).toISOString().slice(0, 10)}. You keep access until then.`
        : 'Your subscription is set to cancel at the end of the current billing period.',
      link: '/app/billing',
      dedupeKey: `sub-ending:${subscriptionId}:${periodEnd ?? now}`,
    })
  }
}

async function applyInvoice(
  db: D1Database,
  env: Env,
  event: StripeEvent,
  failed: boolean,
): Promise<void> {
  const invoice = event.data.object
  const customerId = idOf(invoice.customer)
  const parent = asRecord(invoice.parent)
  const subscriptionDetails = asRecord(parent.subscription_details)
  const lines = asRecord(invoice.lines)
  const firstLine = asRecord(Array.isArray(lines.data) ? lines.data[0] : undefined)
  const lineParent = asRecord(firstLine.parent)
  const subscriptionItemDetails = asRecord(lineParent.subscription_item_details)
  const subscriptionId =
    idOf(invoice.subscription) ??
    idOf(subscriptionDetails.subscription) ??
    idOf(subscriptionItemDetails.subscription)
  const owner = await resolveBillingOwner(db, customerId, undefined, subscriptionId)
  if (!owner) {
    console.warn('Stripe invoice event has no matching QuotePing account.')
    return
  }
  const linePrice = asRecord(firstLine.price)
  const pricing = asRecord(firstLine.pricing)
  const priceDetails = asRecord(pricing.price_details)
  const priceId = asString(linePrice.id) ?? asString(priceDetails.price)
  const existing = subscriptionId
    ? await db
        .prepare('SELECT plan, interval FROM subscriptions WHERE id = ?')
        .bind(subscriptionId)
        .first<{ plan: PaidPlanId; interval: BillingInterval }>()
    : null
  const mapped = planFromPriceId(env, priceId)
  const plan = mapped?.plan ?? existing?.plan ?? null
  const interval = mapped?.interval ?? existing?.interval ?? null
  const amount =
    typeof (failed ? invoice.amount_due : invoice.amount_paid) === 'number'
      ? Math.trunc((failed ? invoice.amount_due : invoice.amount_paid) as number)
      : 0
  const currency = (asString(invoice.currency) || 'usd').toLowerCase()
  const now = Date.now()
  const occurredAt = secondsToMs(event.created) ?? now
  const description = plan
    ? `${PLANS[plan].name} plan — ${interval === 'year' ? 'yearly' : 'monthly'} billing`
    : 'QuotePing subscription payment'

  await db
    .prepare(
      `INSERT OR IGNORE INTO payment_events
        (id, user_id, workspace_id, subscription_id, stripe_customer_id, type, amount_cents, currency, status, plan, interval, description, occurred_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      event.id,
      owner.userId,
      owner.workspaceId,
      subscriptionId,
      customerId,
      failed ? 'payment_failed' : 'payment_succeeded',
      Math.max(0, amount),
      currency,
      failed ? 'failed' : 'paid',
      plan,
      interval,
      description,
      occurredAt,
      now,
    )
    .run()

  if (failed) {
    await notify(db, {
      userId: owner.userId,
      workspaceId: owner.workspaceId,
      type: 'subscription',
      title: 'A payment did not go through',
      body: 'We could not charge your payment method. Update it in the billing portal to keep your plan active.',
      link: '/app/billing',
      dedupeKey: `payment-failed:${event.id}`,
    })
  } else if (amount > 0) {
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amount / 100)
    await notify(db, {
      userId: owner.userId,
      workspaceId: owner.workspaceId,
      type: 'subscription',
      title: 'Payment received',
      body: `We received ${formatted} for your QuotePing subscription. The receipt is in your billing history.`,
      link: '/app/billing',
      dedupeKey: `payment-received:${event.id}`,
    })
  }
}

async function applyRefund(
  db: D1Database,
  event: StripeEvent,
  now: number,
): Promise<void> {
  const charge = event.data.object
  const customerId = idOf(charge.customer)
  const owner = await resolveBillingOwner(db, customerId, undefined)
  if (!owner) return
  const amount = typeof charge.amount_refunded === 'number' ? Math.trunc(charge.amount_refunded) : 0
  const currency = (asString(charge.currency) || 'usd').toLowerCase()
  await db
    .prepare(
      `INSERT OR IGNORE INTO payment_events
        (id, user_id, workspace_id, stripe_customer_id, type, amount_cents, currency, status, description, occurred_at, created_at)
       VALUES (?, ?, ?, ?, 'refund', ?, ?, 'refunded', 'Refund issued to your payment method', ?, ?)`,
    )
    .bind(event.id, owner.userId, owner.workspaceId, customerId, Math.max(0, amount), currency, secondsToMs(event.created) ?? now, now)
    .run()
}

/**
 * Process a verified Stripe event exactly once. The event id is claimed in
 * stripe_events first; duplicates return { duplicate: true } without changes.
 */
export async function processStripeEvent(
  db: D1Database,
  env: Env,
  event: StripeEvent,
): Promise<{ duplicate?: boolean; ignored?: boolean }> {
  if (!event?.id || !event.type) throw new Error('Invalid Stripe event.')
  const claim = await db
    .prepare('INSERT OR IGNORE INTO stripe_events (id, type, processed_at) VALUES (?, ?, 0)')
    .bind(event.id, event.type)
    .run()
  if (claim.meta.changes === 0) return { duplicate: true }

  try {
    const now = Date.now()
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object
        if (asString(session.mode) !== 'subscription') break
        const userId = asString(session.client_reference_id) ?? asString(asRecord(session.metadata).user_id)
        const workspaceId = asString(asRecord(session.metadata).workspace_id)
        const customerId = idOf(session.customer)
        const subscriptionId = idOf(session.subscription)
        if (userId && workspaceId) {
          await stripeCustomerIdFor(db, userId, workspaceId, customerId, now)
          if (subscriptionId && customerId) {
            const existing = await db
              .prepare('SELECT id FROM subscriptions WHERE id = ?')
              .bind(subscriptionId)
              .first<{ id: string }>()
            if (!existing) {
              const meta = asRecord(session.metadata)
              const plan: PaidPlanId = meta.plan === 'business' ? 'business' : 'pro'
              const interval: BillingInterval = meta.interval === 'year' ? 'year' : 'month'
              const amount = PLANS[plan][interval === 'year' ? 'priceYearlyUsd' : 'priceMonthlyUsd'] * 100
              // Provisional record only. customer.subscription.created/updated
              // webhooks replace it with Stripe's authoritative values.
              await db
                .prepare(
                  `INSERT OR IGNORE INTO subscriptions
                    (id, user_id, workspace_id, plan, interval, status, stripe_customer_id, stripe_price_id,
                     unit_amount_cents, currency, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, 'incomplete', ?, ?, ?, 'usd', ?, ?)`,
                )
                .bind(
                  subscriptionId,
                  userId,
                  workspaceId,
                  plan,
                  interval,
                  customerId,
                  priceIdFor(env, plan, interval) ?? null,
                  amount,
                  now,
                  now,
                )
                .run()
            }
          }
        }
        break
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await applySubscription(db, env, event.data.object, now)
        break
      case 'invoice.paid':
      case 'invoice.payment_succeeded':
        await applyInvoice(db, env, event, false)
        break
      case 'invoice.payment_failed':
        await applyInvoice(db, env, event, true)
        break
      case 'charge.refunded':
        await applyRefund(db, event, now)
        break
      default:
        await db
          .prepare('UPDATE stripe_events SET processed_at = ? WHERE id = ?')
          .bind(now, event.id)
          .run()
        return { ignored: true }
    }
    await db
      .prepare('UPDATE stripe_events SET processed_at = ? WHERE id = ?')
      .bind(Date.now(), event.id)
      .run()
    return {}
  } catch (error) {
    await db.prepare('DELETE FROM stripe_events WHERE id = ?').bind(event.id).run().catch(() => undefined)
    throw error
  }
}
