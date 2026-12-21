import { isLocalPreview } from '../auth'
import {
  consumeRateLimit,
  mapPreferences,
  mapSessionUser,
  notify,
  type App,
} from '../core'
import { HttpError, planLimit, readJsonBody } from '../errors'
import { stripeRequest } from '../stripe'
import {
  booleanValue,
  rejectUnknownKeys,
  requiredText,
} from '../validate'
import { PLANS } from '../../shared/plans'
import type { AccountData, Preferences } from '../../shared/types'

export function registerAccountRoutes(app: App): void {
  app.get('/api/account', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    const prefs = await db
      .prepare('SELECT * FROM user_preferences WHERE user_id = ?')
      .bind(account.id)
      .first<Parameters<typeof mapPreferences>[0]>()
    const data: AccountData = {
      user: {
        ...mapSessionUser(account),
        accountId: account.sub,
        emailVerified: Boolean(account.email_verified),
        createdAt: account.created_at,
        lastSeenAt: account.last_seen_at,
      },
      preferences: prefs
        ? mapPreferences(prefs)
        : {
            inAppReminders: true,
            inAppSubscription: true,
            inAppAccount: true,
            productEmails: false,
            timezone: null,
            updatedAt: Date.now(),
          },
      authProvider: isLocalPreview(c.req.raw, c.env) ? 'local' : 'freebuff',
    }
    return c.json(data)
  })

  app.patch('/api/account/profile', async (c) => {
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['name'])
    const name = requiredText(body.name, 'Name', 100, 2)
    const db = c.get('db')
    const account = c.get('account')
    await db
      .prepare('UPDATE users SET name = ?, profile_edited = 1, updated_at = ? WHERE id = ?')
      .bind(name, Date.now(), account.id)
      .run()
    return c.json({ user: { ...mapSessionUser(account), name } })
  })

  app.patch('/api/account/preferences', async (c) => {
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, [
      'inAppReminders',
      'inAppSubscription',
      'inAppAccount',
      'productEmails',
      'timezone',
    ])
    if (Object.keys(body).length === 0) {
      throw new HttpError(400, 'Choose at least one preference to update.')
    }
    const db = c.get('db')
    const account = c.get('account')
    const current = await db
      .prepare('SELECT * FROM user_preferences WHERE user_id = ?')
      .bind(account.id)
      .first<Parameters<typeof mapPreferences>[0]>()
    const currentPrefs: Preferences = current
      ? mapPreferences(current)
      : {
          inAppReminders: true,
          inAppSubscription: true,
          inAppAccount: true,
          productEmails: false,
          timezone: null,
          updatedAt: Date.now(),
        }
    const next = {
      inAppReminders:
        body.inAppReminders === undefined
          ? currentPrefs.inAppReminders
          : booleanValue(body.inAppReminders, 'Reminder notifications'),
      inAppSubscription:
        body.inAppSubscription === undefined
          ? currentPrefs.inAppSubscription
          : booleanValue(body.inAppSubscription, 'Subscription notifications'),
      inAppAccount:
        body.inAppAccount === undefined
          ? currentPrefs.inAppAccount
          : booleanValue(body.inAppAccount, 'Account notifications'),
      productEmails:
        body.productEmails === undefined
          ? currentPrefs.productEmails
          : booleanValue(body.productEmails, 'Product emails'),
      timezone:
        body.timezone === undefined
          ? currentPrefs.timezone
          : body.timezone === null || body.timezone === ''
            ? null
            : validTimeZone(body.timezone)
            ? (body.timezone as string)
            : (() => {
                throw new HttpError(400, 'Choose a valid time zone.')
              })(),
    }
    const now = Date.now()
    await db
      .prepare(
        `INSERT INTO user_preferences (user_id, in_app_reminders, in_app_subscription, in_app_account, product_emails, timezone, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           in_app_reminders = excluded.in_app_reminders,
           in_app_subscription = excluded.in_app_subscription,
           in_app_account = excluded.in_app_account,
           product_emails = excluded.product_emails,
           timezone = excluded.timezone,
           updated_at = excluded.updated_at`,
      )
      .bind(
        account.id,
        next.inAppReminders ? 1 : 0,
        next.inAppSubscription ? 1 : 0,
        next.inAppAccount ? 1 : 0,
        next.productEmails ? 1 : 0,
        next.timezone,
        now,
      )
      .run()
    return c.json({ preferences: { ...next, updatedAt: now } satisfies Preferences })
  })

  app.get('/api/account/export', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    const workspace = c.get('workspace')
    const limited = await consumeRateLimit(db, 'export', account.id, 10, 60 * 60 * 1000)
    if (!limited.allowed) {
      throw new HttpError(429, 'You have exported your data several times in the last hour. Please try again later.', 'rate_limited')
    }
    const [prefs, clients, proposals, reminders, templates, notifications, subscriptions, payments, deliveries] =
      await Promise.all([
        db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').bind(account.id).first<Parameters<typeof mapPreferences>[0]>(),
        db.prepare('SELECT * FROM clients WHERE workspace_id = ? ORDER BY created_at ASC').bind(workspace.id).all(),
        db.prepare('SELECT * FROM proposals WHERE workspace_id = ? ORDER BY created_at ASC').bind(workspace.id).all(),
        db.prepare('SELECT * FROM reminders WHERE workspace_id = ? ORDER BY due_at ASC').bind(workspace.id).all(),
        db.prepare('SELECT kind, subject, body, created_at, updated_at FROM email_templates WHERE workspace_id = ?').bind(workspace.id).all(),
        db.prepare('SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at ASC').bind(account.id).all(),
        db.prepare('SELECT plan, interval, status, current_period_end, cancel_at_period_end, created_at, updated_at FROM subscriptions WHERE user_id = ? ORDER BY created_at ASC').bind(account.id).all(),
        db.prepare('SELECT type, amount_cents, currency, status, plan, interval, description, occurred_at FROM payment_events WHERE user_id = ? ORDER BY occurred_at ASC').bind(account.id).all(),
        db.prepare('SELECT kind, to_email, subject, status, created_at FROM email_deliveries WHERE workspace_id = ? ORDER BY created_at ASC').bind(workspace.id).all(),
      ])
    const payload = {
      exportedAt: new Date().toISOString(),
      product: 'QuotePing by TheAceDev',
      notice: 'This file contains the data linked to your QuotePing account. It does not include Freebuff sign-in credentials.',
      account: {
        id: account.id,
        freebuffAccountId: account.sub,
        name: account.name,
        email: account.email,
        role: account.role,
        status: account.status,
        emailVerified: Boolean(account.email_verified),
        createdAt: account.created_at,
        lastSeenAt: account.last_seen_at,
      },
      preferences: prefs ? mapPreferences(prefs) : null,
      workspace: {
        id: workspace.id,
        name: workspace.name,
        role: c.get('workspaceRole'),
        plan: c.get('plan'),
      },
      clients: clients.results,
      proposals: proposals.results,
      reminders: reminders.results,
      emailTemplates: templates.results,
      notifications: notifications.results,
      subscriptions: subscriptions.results,
      paymentEvents: payments.results,
      emailDeliveries: deliveries.results,
    }
    c.header('Content-Disposition', `attachment; filename="quoteping-export-${new Date().toISOString().slice(0, 10)}.json"`)
    return c.json(payload)
  })

  app.get('/api/account/export/csv', async (c) => {
    const type = c.req.query('type')
    if (type !== 'proposals' && type !== 'clients') {
      throw new HttpError(400, 'Choose CSV type "proposals" or "clients".')
    }
    const plan = c.get('plan')
    if (!PLANS[plan].features.csvExport) {
      throw planLimit('CSV export is available on the Pro and Business plans.', 'pro')
    }
    const db = c.get('db')
    const workspace = c.get('workspace')
    let rows: Record<string, unknown>[]
    if (type === 'clients') {
      const result = await db
        .prepare(
          `SELECT c.name, c.email, c.company, c.phone, c.notes,
                  (SELECT COUNT(*) FROM proposals p WHERE p.client_id = c.id) AS proposal_count,
                  c.created_at, c.updated_at
           FROM clients c WHERE c.workspace_id = ? ORDER BY c.name COLLATE NOCASE ASC`,
        )
        .bind(workspace.id)
        .all<Record<string, unknown>>()
      rows = result.results
    } else {
      const result = await db
        .prepare(
          `SELECT p.title, c.name AS client_name, c.company AS client_company, c.email AS client_email,
                  p.amount_cents, p.currency, p.status, p.issue_date, p.expiration_date, p.follow_up_date,
                  p.description, p.notes, p.created_at, p.updated_at
           FROM proposals p LEFT JOIN clients c ON c.id = p.client_id
           WHERE p.workspace_id = ? ORDER BY p.created_at DESC`,
        )
        .bind(workspace.id)
        .all<Record<string, unknown>>()
      rows = result.results.map((row) => ({
        ...row,
        amount: (Number(row.amount_cents) / 100).toFixed(2),
        issue_date: isoDate(row.issue_date),
        expiration_date: isoDate(row.expiration_date),
        follow_up_date: isoDate(row.follow_up_date),
      }))
    }
    const csv = toCsv(rows)
    c.header('Content-Type', 'text/csv; charset=utf-8')
    c.header('Content-Disposition', `attachment; filename="quoteping-${type}-${new Date().toISOString().slice(0, 10)}.csv"`)
    return c.body(csv)
  })

  app.delete('/api/account', async (c) => {
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['confirm'])
    if (body.confirm !== 'DELETE') {
      throw new HttpError(400, 'Type DELETE to confirm that you want to remove your account.')
    }
    const db = c.get('db')
    const account = c.get('account')
    const ownWorkspaces = await db
      .prepare('SELECT id FROM workspaces WHERE owner_user_id = ?')
      .bind(account.id)
      .all<{ id: string }>()
    const workspaceIds = ownWorkspaces.results.map((row) => row.id)

    // Cancel live Stripe subscriptions first. If that fails, stop before
    // deleting anything so the user is not left with a charge and no account.
    const liveSubscriptions = await db
      .prepare(
        `SELECT id FROM subscriptions
         WHERE (user_id = ? OR workspace_id IN (SELECT id FROM workspaces WHERE owner_user_id = ?))
           AND status NOT IN ('canceled', 'incomplete_expired')`,
      )
      .bind(account.id, account.id)
      .all<{ id: string }>()
    if (liveSubscriptions.results.length) {
      if (!c.env.STRIPE_SECRET_KEY) {
        throw new HttpError(409, 'Your subscription could not be canceled automatically because payments are not configured here. Contact support before deleting your account.', 'subscription_active')
      }
      for (const sub of liveSubscriptions.results) {
        try {
          await stripeRequest(c.env, 'DELETE', `/subscriptions/${encodeURIComponent(sub.id)}`)
        } catch (error) {
          throw new HttpError(
            502,
            'We could not cancel your subscription, so your account was not deleted. Try again, or cancel the plan from the billing portal first.',
            'cancel_failed',
          )
        }
      }
    }

    // Tell remaining team members before their access disappears.
    if (workspaceIds.length) {
      const placeholders = workspaceIds.map(() => '?').join(',')
      const members = await db
        .prepare(
          `SELECT user_id, workspace_id FROM workspace_members WHERE workspace_id IN (${placeholders}) AND user_id != ?`,
        )
        .bind(...workspaceIds, account.id)
        .all<{ user_id: string; workspace_id: string }>()
      for (const member of members.results) {
        await notify(db, {
          userId: member.user_id,
          workspaceId: null,
          type: 'team',
          title: 'A shared workspace was closed',
          body: 'The owner deleted their QuotePing account. You now see your own personal workspace.',
          link: '/app',
          dedupeKey: `workspace-closed:${member.workspace_id}`,
        })
      }
    }

    const statements: D1PreparedStatement[] = []
    if (workspaceIds.length) {
      const placeholders = workspaceIds.map(() => '?').join(',')
      statements.push(
        db.prepare(`UPDATE users SET active_workspace_id = NULL WHERE active_workspace_id IN (${placeholders}) AND id != ?`).bind(...workspaceIds, account.id),
        db.prepare(`DELETE FROM notifications WHERE workspace_id IN (${placeholders})`).bind(...workspaceIds),
        db.prepare(`DELETE FROM payment_events WHERE user_id = ? OR workspace_id IN (${placeholders})`).bind(account.id, ...workspaceIds),
        db.prepare(`DELETE FROM email_deliveries WHERE workspace_id IN (${placeholders})`).bind(...workspaceIds),
        db.prepare(`DELETE FROM billing_customers WHERE user_id = ? OR workspace_id IN (${placeholders})`).bind(account.id, ...workspaceIds),
        db.prepare(`DELETE FROM subscriptions WHERE user_id = ? OR workspace_id IN (${placeholders})`).bind(account.id, ...workspaceIds),
        db.prepare(`DELETE FROM workspaces WHERE id IN (${placeholders})`).bind(...workspaceIds),
      )
    }
    statements.push(
      db.prepare('UPDATE support_messages SET user_id = NULL WHERE user_id = ?').bind(account.id),
      db.prepare('DELETE FROM notifications WHERE user_id = ?').bind(account.id),
      db.prepare('DELETE FROM payment_events WHERE user_id = ?').bind(account.id),
      db.prepare('DELETE FROM billing_customers WHERE user_id = ?').bind(account.id),
      db.prepare('DELETE FROM subscriptions WHERE user_id = ?').bind(account.id),
      db.prepare('DELETE FROM users WHERE id = ?').bind(account.id),
    )
    // stripe_events holds only Stripe event ids and types (no personal data),
    // and is kept so a late webhook retry cannot re-apply a deleted account.
    await db.batch(statements)
    return c.json({ ok: true, deleted: true })
  })
}

function validTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64) return false
  if (!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)?$/.test(value)) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

function isoDate(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return ''
  return new Date(value).toISOString().slice(0, 10)
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  let text = typeof value === 'string' ? value : String(value)
  // Prevent spreadsheet formula injection from user-entered text.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '\uFEFF'
  const headers = Object.keys(rows[0]!)
  const lines = [headers.map(csvCell).join(',')]
  for (const row of rows) lines.push(headers.map((header) => csvCell(row[header])).join(','))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

