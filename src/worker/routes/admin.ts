import {
  logAdminAudit,
  parseAdminSubs,
  type App,
  type AppContext,
} from '../core'
import type { MiddlewareHandler } from 'hono'
import { emailConfigured } from '../email'
import { HttpError, readJsonBody } from '../errors'
import { stripeStatus } from '../stripe'
import {
  escapeLike,
  parseEnum,
  parsePositiveInt,
  rejectUnknownKeys,
  requiredText,
} from '../validate'
import {
  normalizePlan,
  type BillingInterval,
  type PaidPlanId,
  type PlanId,
} from '../../shared/plans'
import type {
  AdminAuditRow,
  AdminOverview,
  AdminSubscriptionRow,
  AdminUserDetail,
  AdminUserRow,
  PaymentRecord,
  SubscriptionInfo,
  SubscriptionStatus,
  SupportCategory,
  SupportMessage,
} from '../../shared/types'

type AuditRow = {
  id: string
  admin_name: string | null
  admin_email: string | null
  action: string
  target_type: string
  target_id: string | null
  details: string | null
  created_at: number
}

function mapAudit(row: AuditRow): AdminAuditRow {
  return {
    id: row.id,
    adminName: row.admin_name,
    adminEmail: row.admin_email,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    details: row.details,
    createdAt: row.created_at,
  }
}

const AUDIT_SELECT = 'SELECT id, admin_name, admin_email, action, target_type, target_id, details, created_at FROM admin_audit_logs'

type AdminUserQueryRow = {
  id: string
  name: string | null
  email: string | null
  role: 'user' | 'admin'
  status: 'active' | 'suspended'
  created_at: number
  last_seen_at: number
  workspace_id: string | null
  workspace_name: string | null
  plan: string | null
  subscription_status: SubscriptionStatus | null
  subscription_interval: string | null
  proposals: number
  clients: number
}

const ADMIN_USER_FROM = `
  FROM users u
  LEFT JOIN workspaces w ON w.id = (
    SELECT w2.id FROM workspaces w2 JOIN workspace_members m ON m.workspace_id = w2.id
    WHERE w2.owner_user_id = u.id AND m.user_id = u.id AND m.role = 'owner' LIMIT 1
  )
  LEFT JOIN subscriptions s ON s.id = (
    SELECT s2.id FROM subscriptions s2 WHERE s2.workspace_id = w.id AND s2.status IN ('active', 'trialing')
    ORDER BY s2.updated_at DESC LIMIT 1
  )
`

const ADMIN_USER_SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.status, u.created_at, u.last_seen_at,
         w.id AS workspace_id, w.name AS workspace_name,
         COALESCE(s.plan, 'free') AS plan, s.status AS subscription_status, s.interval AS subscription_interval,
         (SELECT COUNT(*) FROM proposals p WHERE p.workspace_id = w.id) AS proposals,
         (SELECT COUNT(*) FROM clients c WHERE c.workspace_id = w.id) AS clients
`

function mapAdminUser(row: AdminUserQueryRow): AdminUserRow {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    plan: normalizePlan(row.plan),
    subscriptionStatus: row.subscription_status,
    interval:
      row.subscription_interval === 'month' || row.subscription_interval === 'year'
        ? row.subscription_interval
        : null,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    proposals: Number(row.proposals ?? 0),
    clients: Number(row.clients ?? 0),
  }
}

type SubscriptionListRow = {
  id: string
  user_id: string
  user_name: string | null
  user_email: string | null
  plan: PaidPlanId
  interval: BillingInterval
  status: SubscriptionStatus
  unit_amount_cents: number
  currency: string
  current_period_end: number | null
  cancel_at_period_end: number
  created_at: number
  updated_at: number
}

type SupportRow = {
  id: string
  user_id: string | null
  name: string
  email: string
  subject: string
  category: SupportCategory
  message: string
  status: 'open' | 'resolved'
  created_at: number
  resolved_at: number | null
}

function mapSupport(row: SupportRow): SupportMessage {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    subject: row.subject,
    category: row.category,
    message: row.message,
    status: row.status,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  }
}

export function registerAdminRoutes(app: App, requireAdmin: MiddlewareHandler<AppContext>): void {
  app.use('/api/admin/*', requireAdmin)

  app.get('/api/admin/overview', async (c) => {
    const db = c.get('db')
    const now = Date.now()
    const day = 86_400_000
    const [users, workspaces, subs, mrrRow, distributionRows, support, audit, dbCheck] = await Promise.all([
      db
        .prepare(
          `SELECT COUNT(*) AS total,
                  COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS new7,
                  COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS new30,
                  COALESCE(SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END), 0) AS suspended,
                  COALESCE(SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END), 0) AS admins
           FROM users`,
        )
        .bind(now - 7 * day, now - 30 * day)
        .first<{ total: number; new7: number; new30: number; suspended: number; admins: number }>(),
      db.prepare('SELECT COUNT(*) AS n FROM workspaces').first<{ n: number }>(),
      db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN status IN ('active','trialing') THEN 1 ELSE 0 END), 0) AS active_paid,
                  COALESCE(SUM(CASE WHEN status = 'trialing' THEN 1 ELSE 0 END), 0) AS trialing,
                  COALESCE(SUM(CASE WHEN status = 'past_due' THEN 1 ELSE 0 END), 0) AS past_due,
                  COALESCE(SUM(CASE WHEN status = 'canceled' THEN 1 ELSE 0 END), 0) AS canceled,
                  COUNT(DISTINCT CASE WHEN status IN ('active','trialing') THEN workspace_id END) AS paid_workspaces
           FROM subscriptions`,
        )
        .first<{ active_paid: number; trialing: number; past_due: number; canceled: number; paid_workspaces: number }>(),
      db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN interval = 'month' THEN unit_amount_cents ELSE CAST(unit_amount_cents AS REAL) / 12 END), 0) AS mrr
           FROM subscriptions WHERE status IN ('active', 'trialing')`,
        )
        .first<{ mrr: number }>(),
      db
        .prepare(
          `SELECT plan, interval, COUNT(*) AS n FROM subscriptions
           WHERE status IN ('active', 'trialing') GROUP BY plan, interval`,
        )
        .all<{ plan: PaidPlanId; interval: BillingInterval; n: number }>(),
      db
        .prepare("SELECT COUNT(*) AS n FROM support_messages WHERE status = 'open'")
        .first<{ n: number }>(),
      db
        .prepare(`${AUDIT_SELECT} ORDER BY created_at DESC, id DESC LIMIT 10`)
        .all<AuditRow>(),
      db.prepare('SELECT 1 AS ok').first<{ ok: number }>(),
    ])

    const distribution = { free: 0, proMonthly: 0, proYearly: 0, businessMonthly: 0, businessYearly: 0 }
    for (const row of distributionRows.results) {
      if (row.plan === 'pro' && row.interval === 'month') distribution.proMonthly = row.n
      if (row.plan === 'pro' && row.interval === 'year') distribution.proYearly = row.n
      if (row.plan === 'business' && row.interval === 'month') distribution.businessMonthly = row.n
      if (row.plan === 'business' && row.interval === 'year') distribution.businessYearly = row.n
    }
    const paidWorkspaces = subs?.paid_workspaces ?? 0
    const totalWorkspaces = workspaces?.n ?? 0
    distribution.free = Math.max(0, totalWorkspaces - paidWorkspaces)
    const mrrCents = Math.round(mrrRow?.mrr ?? 0)
    const stripe = stripeStatus(c.env)
    const overview: AdminOverview = {
      totals: {
        users: users?.total ?? 0,
        newUsers7d: users?.new7 ?? 0,
        newUsers30d: users?.new30 ?? 0,
        suspendedUsers: users?.suspended ?? 0,
        admins: users?.admins ?? 0,
        activeSubscriptions: subs?.active_paid ?? 0,
        trialing: subs?.trialing ?? 0,
        pastDue: subs?.past_due ?? 0,
        canceled: subs?.canceled ?? 0,
        paidWorkspaces,
        freeWorkspaces: distribution.free,
        mrrCents,
        arrCents: mrrCents * 12,
        openSupport: support?.n ?? 0,
      },
      distribution,
      health: {
        database: dbCheck?.ok === 1 ? 'ok' : 'error',
        authConfigured: Boolean(c.env.FREEBUFF_CLIENT_ID && c.env.APP_ORIGIN),
        stripeSecret: stripe.secret,
        stripeWebhookSecret: stripe.webhookSecret,
        stripePrices: stripe.prices,
        email: emailConfigured(c.env),
        adminAllowlist: parseAdminSubs(c.env).size > 0,
      },
      recentAudit: audit.results.map(mapAudit),
    }
    return c.json(overview)
  })

  app.get('/api/admin/users', async (c) => {
    const db = c.get('db')
    const search = (c.req.query('search') || '').trim().slice(0, 100)
    const planParam = c.req.query('plan')
    const plan = planParam && ['free', 'pro', 'business'].includes(planParam) ? (planParam as PlanId) : null
    const statusParam = c.req.query('status')
    const status = statusParam === 'active' || statusParam === 'suspended' ? statusParam : null
    const roleParam = c.req.query('role')
    const role = roleParam === 'user' || roleParam === 'admin' ? roleParam : null
    const sortParam = c.req.query('sort')
    const sort = ['created', 'last_seen', 'email'].includes(sortParam || '') ? sortParam! : 'created'
    const limit = parsePositiveInt(c.req.query('limit'), 25, 1, 100)
    const offset = parsePositiveInt(c.req.query('offset'), 0, 0, 100_000)

    const conditions: string[] = []
    const params: (string | number)[] = []
    if (search) {
      const like = `%${escapeLike(search)}%`
      conditions.push("(u.email LIKE ? ESCAPE '\\' OR COALESCE(u.name, '') LIKE ? ESCAPE '\\' OR u.id = ?)")
      params.push(like, like, search)
    }
    if (plan) {
      conditions.push("COALESCE(s.plan, 'free') = ?")
      params.push(plan)
    }
    if (status) {
      conditions.push('u.status = ?')
      params.push(status)
    }
    if (role) {
      conditions.push('u.role = ?')
      params.push(role)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const orderBy =
      sort === 'last_seen'
        ? 'u.last_seen_at DESC, u.id DESC'
        : sort === 'email'
          ? 'u.email COLLATE NOCASE ASC, u.id DESC'
          : 'u.created_at DESC, u.id DESC'

    const [rows, total] = await Promise.all([
      db
        .prepare(`${ADMIN_USER_SELECT} ${ADMIN_USER_FROM} ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
        .bind(...params, limit, offset)
        .all<AdminUserQueryRow>(),
      db
        .prepare(`SELECT COUNT(*) AS n ${ADMIN_USER_FROM} ${where}`)
        .bind(...params)
        .first<{ n: number }>(),
    ])
    return c.json({
      users: rows.results.map(mapAdminUser),
      total: total?.n ?? 0,
      limit,
      offset,
    })
  })

  app.get('/api/admin/users/:id', async (c) => {
    const db = c.get('db')
    const id = c.req.param('id')
    const row = await db
      .prepare(`${ADMIN_USER_SELECT} ${ADMIN_USER_FROM} WHERE u.id = ? LIMIT 1`)
      .bind(id)
      .first<AdminUserQueryRow>()
    if (!row) throw new HttpError(404, 'User not found.')
    const meta = await db
      .prepare('SELECT picture, email_verified, suspended_at, suspended_reason FROM users WHERE id = ?')
      .bind(id)
      .first<{
        picture: string | null
        email_verified: number
        suspended_at: number | null
        suspended_reason: string | null
      }>()
    const workspaceId = row.workspace_id
    const [subscription, payments, teamMembers, counts, audit, notificationCount] = await Promise.all([
      workspaceId
        ? db
            .prepare(
              `SELECT plan, interval, status, unit_amount_cents, currency, current_period_end,
                      cancel_at_period_end, canceled_at, created_at, updated_at
               FROM subscriptions WHERE workspace_id = ?
               ORDER BY CASE WHEN status IN ('active','trialing') THEN 0 ELSE 1 END, updated_at DESC LIMIT 1`,
            )
            .bind(workspaceId)
            .first<{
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
            }>()
        : Promise.resolve(null),
      db
        .prepare(
          `SELECT id, type, amount_cents, currency, status, plan, interval, description, occurred_at
           FROM payment_events WHERE user_id = ? ORDER BY occurred_at DESC, rowid DESC LIMIT 20`,
        )
        .bind(id)
        .all<PaymentRecord & { amount_cents: number; occurred_at: number }>(),
      workspaceId
        ? db
            .prepare(
              `SELECT u.id, u.name, u.email, m.role FROM workspace_members m JOIN users u ON u.id = m.user_id
               WHERE m.workspace_id = ? ORDER BY CASE WHEN m.role = 'owner' THEN 0 ELSE 1 END, m.joined_at ASC`,
            )
            .bind(workspaceId)
            .all<{ id: string; name: string | null; email: string | null; role: string }>()
        : Promise.resolve({ results: [] as { id: string; name: string | null; email: string | null; role: string }[] }),
      workspaceId
        ? db
            .prepare(
              `SELECT
                 (SELECT COUNT(*) FROM clients WHERE workspace_id = ?) AS clients,
                 (SELECT COUNT(*) FROM proposals WHERE workspace_id = ?) AS proposals,
                 (SELECT COUNT(*) FROM reminders WHERE workspace_id = ?) AS reminders,
                 (SELECT COUNT(*) FROM email_templates WHERE workspace_id = ?) AS templates`,
            )
            .bind(workspaceId, workspaceId, workspaceId, workspaceId)
            .first<{ clients: number; proposals: number; reminders: number; templates: number }>()
        : Promise.resolve(null),
      db
        .prepare(`${AUDIT_SELECT} WHERE target_id = ? ORDER BY created_at DESC, id DESC LIMIT 10`)
        .bind(id)
        .all<AuditRow>(),
      db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?').bind(id).first<{ n: number }>(),
    ])

    // No client names, notes or proposal content are exposed here: support
    // work never needs the contents of a user's customer records.
    const subscriptionInfo: SubscriptionInfo | null = subscription
      ? {
          plan: subscription.plan,
          interval: subscription.interval,
          status: subscription.status,
          amountCents: subscription.unit_amount_cents,
          currency: subscription.currency,
          currentPeriodEnd: subscription.current_period_end,
          cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
          canceledAt: subscription.canceled_at,
          createdAt: subscription.created_at,
          updatedAt: subscription.updated_at,
        }
      : null
    const detail: AdminUserDetail = {
      user: {
        ...mapAdminUser(row),
        picture: meta?.picture ?? null,
        emailVerified: Boolean(meta?.email_verified),
        workspaceId,
        workspaceName: row.workspace_name,
        suspendedAt: meta?.suspended_at ?? null,
        suspendedReason: meta?.suspended_reason ?? null,
      },
      subscription: subscriptionInfo,
      payments: payments.results.map((payment) => ({
        id: payment.id,
        type: payment.type,
        amountCents: payment.amount_cents,
        currency: payment.currency,
        status: payment.status,
        plan: payment.plan,
        interval: payment.interval,
        description: payment.description,
        occurredAt: payment.occurred_at,
      })),
      teamMembers: teamMembers.results,
      counts: {
        clients: counts?.clients ?? 0,
        proposals: counts?.proposals ?? 0,
        reminders: counts?.reminders ?? 0,
        templates: counts?.templates ?? 0,
        notifications: notificationCount?.n ?? 0,
      },
      recentAudit: audit.results.map(mapAudit),
    }
    return c.json(detail)
  })

  app.post('/api/admin/users/:id/suspend', async (c) => {
    const db = c.get('db')
    const admin = c.get('account')
    const id = c.req.param('id')
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['reason'])
    const reason = requiredText(body.reason, 'Reason', 300, 3)
    const target = await db
      .prepare('SELECT id, role, status, email FROM users WHERE id = ?')
      .bind(id)
      .first<{ id: string; role: string; status: string; email: string | null }>()
    if (!target) throw new HttpError(404, 'User not found.')
    if (target.role === 'admin') {
      throw new HttpError(400, 'Admin accounts cannot be suspended from this console. Remove the account from ADMIN_SUBS instead.')
    }
    const now = Date.now()
    await db
      .prepare("UPDATE users SET status = 'suspended', suspended_at = COALESCE(suspended_at, ?), suspended_reason = ?, updated_at = ? WHERE id = ?")
      .bind(now, reason, now, id)
      .run()
    await logAdminAudit(db, admin, 'user.suspended', 'user', id, `Reason: ${reason}`)
    return c.json({ ok: true, status: 'suspended' })
  })

  app.post('/api/admin/users/:id/reactivate', async (c) => {
    const db = c.get('db')
    const admin = c.get('account')
    const id = c.req.param('id')
    const target = await db.prepare('SELECT id, status FROM users WHERE id = ?').bind(id).first<{ id: string; status: string }>()
    if (!target) throw new HttpError(404, 'User not found.')
    const now = Date.now()
    await db
      .prepare("UPDATE users SET status = 'active', suspended_at = NULL, suspended_reason = NULL, updated_at = ? WHERE id = ?")
      .bind(now, id)
      .run()
    await logAdminAudit(db, admin, 'user.reactivated', 'user', id, 'Account reactivated')
    return c.json({ ok: true, status: 'active' })
  })

  app.get('/api/admin/subscriptions', async (c) => {
    const db = c.get('db')
    const statusParam = c.req.query('status')
    const status =
      statusParam && ['active', 'trialing', 'past_due', 'canceled', 'incomplete', 'unpaid', 'paused', 'incomplete_expired'].includes(statusParam)
        ? statusParam
        : null
    const planParam = c.req.query('plan')
    const plan = planParam === 'pro' || planParam === 'business' ? planParam : null
    const limit = parsePositiveInt(c.req.query('limit'), 25, 1, 100)
    const offset = parsePositiveInt(c.req.query('offset'), 0, 0, 100_000)
    const conditions: string[] = []
    const params: string[] = []
    if (status) {
      conditions.push('s.status = ?')
      params.push(status)
    }
    if (plan) {
      conditions.push('s.plan = ?')
      params.push(plan)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const [rows, total] = await Promise.all([
      db
        .prepare(
          `SELECT s.id, s.user_id, u.name AS user_name, u.email AS user_email, s.plan, s.interval, s.status,
                  s.unit_amount_cents, s.currency, s.current_period_end, s.cancel_at_period_end, s.created_at, s.updated_at
           FROM subscriptions s LEFT JOIN users u ON u.id = s.user_id
           ${where} ORDER BY s.updated_at DESC, s.id DESC LIMIT ? OFFSET ?`,
        )
        .bind(...params, limit, offset)
        .all<SubscriptionListRow>(),
      db.prepare(`SELECT COUNT(*) AS n FROM subscriptions s ${where}`).bind(...params).first<{ n: number }>(),
    ])
    const subscriptions: AdminSubscriptionRow[] = rows.results.map((row) => ({
      id: row.id,
      userId: row.user_id,
      userName: row.user_name,
      userEmail: row.user_email,
      plan: row.plan,
      interval: row.interval,
      status: row.status,
      amountCents: row.unit_amount_cents,
      currency: row.currency,
      currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))
    return c.json({ subscriptions, total: total?.n ?? 0, limit, offset })
  })

  app.get('/api/admin/support', async (c) => {
    const db = c.get('db')
    const statusParam = c.req.query('status')
    const status = statusParam === 'open' || statusParam === 'resolved' ? statusParam : null
    const limit = parsePositiveInt(c.req.query('limit'), 25, 1, 100)
    const offset = parsePositiveInt(c.req.query('offset'), 0, 0, 100_000)
    const where = status ? 'WHERE status = ?' : ''
    const params = status ? [status] : []
    const [rows, total, open] = await Promise.all([
      db
        .prepare(
          `SELECT id, user_id, name, email, subject, category, message, status, created_at, resolved_at
           FROM support_messages ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
        )
        .bind(...params, limit, offset)
        .all<SupportRow>(),
      db.prepare(`SELECT COUNT(*) AS n FROM support_messages ${where}`).bind(...params).first<{ n: number }>(),
      db.prepare("SELECT COUNT(*) AS n FROM support_messages WHERE status = 'open'").first<{ n: number }>(),
    ])
    return c.json({
      messages: rows.results.map(mapSupport),
      total: total?.n ?? 0,
      openCount: open?.n ?? 0,
      limit,
      offset,
    })
  })

  app.patch('/api/admin/support/:id', async (c) => {
    const db = c.get('db')
    const admin = c.get('account')
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['status'])
    const status = parseEnum(body.status, ['open', 'resolved'] as const, 'Status')
    const now = Date.now()
    const updated = await db
      .prepare(
        `UPDATE support_messages SET status = ?, resolved_at = ?, resolved_by_user_id = ?, updated_at = ?
         WHERE id = ? RETURNING id`,
      )
      .bind(status, status === 'resolved' ? now : null, status === 'resolved' ? admin.id : null, now, c.req.param('id'))
      .first<{ id: string }>()
    if (!updated) throw new HttpError(404, 'Support message not found.')
    await logAdminAudit(db, admin, 'support.updated', 'support_message', updated.id, `Marked as ${status}`)
    return c.json({ ok: true, status })
  })

  app.get('/api/admin/audit-logs', async (c) => {
    const db = c.get('db')
    const limit = parsePositiveInt(c.req.query('limit'), 50, 1, 100)
    const offset = parsePositiveInt(c.req.query('offset'), 0, 0, 100_000)
    const [rows, total] = await Promise.all([
      db
        .prepare(`${AUDIT_SELECT} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
        .bind(limit, offset)
        .all<AuditRow>(),
      db.prepare('SELECT COUNT(*) AS n FROM admin_audit_logs').first<{ n: number }>(),
    ])
    return c.json({ logs: rows.results.map(mapAudit), total: total?.n ?? 0, limit, offset })
  })
}
