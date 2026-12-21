import {
  consumeRateLimit,
  logActivity,
  mapReminder,
  type App,
  type ReminderRow,
} from '../core'
import { emailConfigured, sendEmail } from '../email'
import { HttpError, planLimit, readJsonBody } from '../errors'
import {
  optionalText,
  parseDateInput,
  parseEnum,
  parsePositiveInt,
  rejectUnknownKeys,
  requiredText,
} from '../validate'
import {
  PLANS,
  TEMPLATE_KINDS,
  templateLockedForPlan,
  type TemplateKind,
} from '../../shared/plans'
import {
  DEFAULT_TEMPLATES,
  renderTemplateText,
  type TemplateVars,
} from '../../shared/templates'
import type { Reminder, ReminderStatus } from '../../shared/types'

const REMINDER_SELECT = `
  SELECT r.*, p.title AS proposal_title, c.name AS client_name
  FROM reminders r
  LEFT JOIN proposals p ON p.id = r.proposal_id
  LEFT JOIN clients c ON c.id = p.client_id
`

function formatUtcDate(ms: number | null, fallback: string): string {
  if (!ms) return fallback
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100)
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`
  }
}

export function registerReminderRoutes(app: App): void {
  app.get('/api/reminders', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const now = Date.now()
    const filterParam = c.req.query('filter') || 'upcoming'
    const filter = ['upcoming', 'overdue', 'pending', 'completed', 'all'].includes(filterParam)
      ? filterParam
      : 'upcoming'
    const proposalId = (c.req.query('proposalId') || '').slice(0, 64)
    const limit = parsePositiveInt(c.req.query('limit'), 50, 1, 100)
    const offset = parsePositiveInt(c.req.query('offset'), 0, 0, 100_000)

    const conditions = ['r.workspace_id = ?']
    const params: (string | number)[] = [workspace.id]
    if (proposalId) {
      conditions.push('r.proposal_id = ?')
      params.push(proposalId)
    }
    if (filter === 'upcoming') {
      conditions.push("r.status = 'pending' AND r.due_at >= ?")
      params.push(now)
    } else if (filter === 'overdue') {
      conditions.push("r.status = 'pending' AND r.due_at < ?")
      params.push(now)
    } else if (filter === 'pending') {
      conditions.push("r.status = 'pending'")
    } else if (filter === 'completed') {
      conditions.push("r.status = 'completed'")
    }
    const orderBy =
      filter === 'completed'
        ? 'r.completed_at DESC, r.due_at DESC'
        : filter === 'all'
          ? "CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END ASC, CASE WHEN r.status = 'pending' THEN r.due_at ELSE -r.completed_at END ASC"
          : 'r.due_at ASC, r.id DESC'

    const [rows, counts] = await Promise.all([
      db
        .prepare(`${REMINDER_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
        .bind(...params, limit, offset)
        .all<ReminderRow>(),
      db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN status = 'pending' AND due_at >= ? THEN 1 ELSE 0 END), 0) AS upcoming,
             COALESCE(SUM(CASE WHEN status = 'pending' AND due_at < ? THEN 1 ELSE 0 END), 0) AS overdue,
             COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
             COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending
           FROM reminders WHERE workspace_id = ?`,
        )
        .bind(now, now, workspace.id)
        .first<{ upcoming: number; overdue: number; completed: number; pending: number }>(),
    ])
    return c.json({
      reminders: rows.results.map(mapReminder),
      counts: {
        upcoming: counts?.upcoming ?? 0,
        overdue: counts?.overdue ?? 0,
        completed: counts?.completed ?? 0,
        pending: counts?.pending ?? 0,
      },
      filter,
      limit,
      offset,
    })
  })

  app.post('/api/reminders', async (c) => {
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['title', 'notes', 'dueAt', 'proposalId'])
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const title = requiredText(body.title, 'Reminder title', 160, 2)
    const notes = optionalText(body.notes, 'Notes', 1000)
    const dueAt = parseDateInput(body.dueAt, 'Due date and time')
    if (dueAt === null) throw new HttpError(400, 'Choose a date and time for the reminder.')
    let proposalId: string | null = null
    if (body.proposalId !== undefined && body.proposalId !== null && body.proposalId !== '') {
      proposalId = requiredText(body.proposalId, 'Proposal', 64)
      const proposal = await db
        .prepare('SELECT id FROM proposals WHERE id = ? AND workspace_id = ?')
        .bind(proposalId, workspace.id)
        .first<{ id: string }>()
      if (!proposal) throw new HttpError(400, 'Choose a proposal from your workspace.')
    }
    const now = Date.now()
    const id = crypto.randomUUID()
    await db.batch([
      db
        .prepare(
          `INSERT INTO reminders (id, workspace_id, proposal_id, title, notes, due_at, status, source, created_by_user_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', 'manual', ?, ?, ?)`,
        )
        .bind(id, workspace.id, proposalId, title, notes, dueAt, account.id, now, now),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'reminder', ?, 'reminder.created', ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          workspace.id,
          account.id,
          account.name,
          id,
          `Scheduled reminder "${title}" for ${new Date(dueAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`,
          now,
        ),
    ])
    const row = await db.prepare(`${REMINDER_SELECT} WHERE r.id = ? AND r.workspace_id = ?`).bind(id, workspace.id).first<ReminderRow>()
    return c.json({ reminder: mapReminder(row!) }, 201)
  })

  app.patch('/api/reminders/:id', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const existing = await db
      .prepare('SELECT * FROM reminders WHERE id = ? AND workspace_id = ?')
      .bind(c.req.param('id'), workspace.id)
      .first<ReminderRow>()
    if (!existing) throw new HttpError(404, 'Reminder not found.')
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['title', 'notes', 'dueAt', 'status'])
    if (Object.keys(body).length === 0) throw new HttpError(400, 'Choose at least one field to update.')

    const next = {
      title: existing.title,
      notes: existing.notes,
      dueAt: existing.due_at,
      status: existing.status,
    }
    if ('title' in body) next.title = requiredText(body.title, 'Reminder title', 160, 2)
    if ('notes' in body) next.notes = optionalText(body.notes, 'Notes', 1000)
    if ('dueAt' in body) {
      const dueAt = parseDateInput(body.dueAt, 'Due date and time')
      if (dueAt === null) throw new HttpError(400, 'Choose a date and time for the reminder.')
      next.dueAt = dueAt
    }
    if ('status' in body) next.status = parseEnum<ReminderStatus>(body.status, ['pending', 'completed'], 'Status')

    const now = Date.now()
    let completedAt = existing.completed_at
    if (next.status === 'completed' && existing.status !== 'completed') completedAt = now
    if (next.status === 'pending') completedAt = null

    await db
      .prepare(
        `UPDATE reminders SET title = ?, notes = ?, due_at = ?, status = ?, completed_at = ?, updated_at = ?
         WHERE id = ? AND workspace_id = ?`,
      )
      .bind(next.title, next.notes, next.dueAt, next.status, completedAt, now, existing.id, workspace.id)
      .run()

    let action = 'reminder.updated'
    let summary = `Updated reminder "${next.title}"`
    if (next.status === 'completed' && existing.status !== 'completed') {
      action = 'reminder.completed'
      summary = `Completed reminder "${next.title}"`
    } else if (next.status === 'pending' && existing.status === 'completed') {
      action = 'reminder.reopened'
      summary = `Reopened reminder "${next.title}"`
    } else if (next.dueAt !== existing.due_at) {
      action = 'reminder.postponed'
      summary = `Moved reminder "${next.title}" to ${new Date(next.dueAt).toISOString().slice(0, 16).replace('T', ' ')} UTC`
    }
    await logActivity(db, {
      workspaceId: workspace.id,
      userId: account.id,
      actorName: account.name,
      entityType: 'reminder',
      entityId: existing.id,
      action,
      summary,
    })
    const row = await db.prepare(`${REMINDER_SELECT} WHERE r.id = ? AND r.workspace_id = ?`).bind(existing.id, workspace.id).first<ReminderRow>()
    return c.json({ reminder: mapReminder(row!) })
  })

  app.delete('/api/reminders/:id', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const existing = await db
      .prepare('SELECT id, title FROM reminders WHERE id = ? AND workspace_id = ?')
      .bind(c.req.param('id'), workspace.id)
      .first<{ id: string; title: string }>()
    if (!existing) throw new HttpError(404, 'Reminder not found.')
    const now = Date.now()
    await db.batch([
      db.prepare('DELETE FROM reminders WHERE id = ? AND workspace_id = ?').bind(existing.id, workspace.id),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'reminder', ?, 'reminder.deleted', ?, ?)`,
        )
        .bind(crypto.randomUUID(), workspace.id, account.id, account.name, existing.id, `Deleted reminder "${existing.title}"`, now),
    ])
    return c.json({ ok: true })
  })

  /**
   * Explicitly send a follow-up email for one reminder. This only runs when an
   * email provider is connected, and it never runs on a schedule by itself.
   */
  app.post('/api/reminders/:id/email', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const plan = c.get('plan')
    const limited = await consumeRateLimit(db, 'reminder-email', account.id, 10, 60 * 60 * 1000)
    if (!limited.allowed) {
      throw new HttpError(429, 'You have sent several emails in the last hour. Please try again later.', 'rate_limited')
    }
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['kind'])
    const kind: TemplateKind =
      body.kind === undefined || body.kind === null || body.kind === ''
        ? 'friendly_reminder'
        : parseEnum(body.kind, TEMPLATE_KINDS, 'Template')
    const templateName = DEFAULT_TEMPLATES[kind].name
    if (templateLockedForPlan(plan, kind)) {
      throw planLimit(`The ${templateName} template is available on the Pro and Business plans.`, 'pro')
    }
    if (!emailConfigured(c.env)) {
      throw new HttpError(
        503,
        'Email delivery is not connected. Copy the message and send it from your own email app instead.',
        'email_not_configured',
      )
    }
    const reminder = await db
      .prepare(
        `SELECT r.id, r.workspace_id, r.proposal_id, r.status, p.title AS proposal_title,
                p.amount_cents, p.currency, p.expiration_date, p.follow_up_date,
                c.name AS client_name, c.company AS client_company, c.email AS client_email
         FROM reminders r
         LEFT JOIN proposals p ON p.id = r.proposal_id
         LEFT JOIN clients c ON c.id = p.client_id
         WHERE r.id = ? AND r.workspace_id = ?`,
      )
      .bind(c.req.param('id'), workspace.id)
      .first<{
        id: string
        proposal_id: string | null
        status: ReminderStatus
        proposal_title: string | null
        amount_cents: number | null
        currency: string | null
        expiration_date: number | null
        follow_up_date: number | null
        client_name: string | null
        client_company: string | null
        client_email: string | null
      }>()
    if (!reminder) throw new HttpError(404, 'Reminder not found.')
    if (!reminder.proposal_id || !reminder.client_email || !reminder.client_name || !reminder.proposal_title) {
      throw new HttpError(
        400,
        'Link this reminder to a proposal whose client has an email address. You can still copy the message and send it yourself.',
        'missing_recipient',
      )
    }
    const templateRow = await db
      .prepare('SELECT subject, body FROM email_templates WHERE workspace_id = ? AND kind = ?')
      .bind(workspace.id, kind)
      .first<{ subject: string; body: string }>()
    const template = templateRow ?? DEFAULT_TEMPLATES[kind]
    const senderName = account.name || 'The QuotePing team'
    const vars: TemplateVars = {
      client_name: reminder.client_name,
      client_company: reminder.client_company || '',
      proposal_title: reminder.proposal_title,
      proposal_amount: formatMoney(reminder.amount_cents ?? 0, reminder.currency || 'USD'),
      expiration_date: formatUtcDate(reminder.expiration_date, 'the date shown in the proposal'),
      follow_up_date: formatUtcDate(reminder.follow_up_date, 'the agreed date'),
      sender_name: senderName,
      workspace_name: workspace.name,
    }
    const subject = renderTemplateText(template.subject, vars).slice(0, 200)
    const text = renderTemplateText(template.body, vars).slice(0, 8000)
    const result = await sendEmail(c.env, { to: reminder.client_email, subject, text })
    const now = Date.now()
    const deliveryId = crypto.randomUUID()
    await db
      .prepare(
        `INSERT INTO email_deliveries (id, workspace_id, user_id, reminder_id, proposal_id, client_id, kind, to_email, subject, provider, provider_message_id, status, error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'resend', ?, ?, ?, ?)`,
      )
      .bind(
        deliveryId,
        workspace.id,
        account.id,
        reminder.id,
        reminder.proposal_id,
        null,
        kind,
        reminder.client_email,
        subject,
        result.id ?? null,
        result.sent ? 'sent' : 'failed',
        result.sent ? null : (result.error ?? 'Unknown error').slice(0, 300),
        now,
      )
      .run()
    if (!result.sent) {
      throw new HttpError(
        502,
        `The email provider did not accept the message, so nothing was sent. ${result.error ?? ''}`.trim(),
        'email_failed',
      )
    }
    await db
      .prepare('UPDATE reminders SET email_sent_at = ?, updated_at = ? WHERE id = ? AND workspace_id = ?')
      .bind(now, now, reminder.id, workspace.id)
      .run()
    await logActivity(db, {
      workspaceId: workspace.id,
      userId: account.id,
      actorName: account.name,
      entityType: 'reminder',
      entityId: reminder.id,
      action: 'email.sent',
      summary: `Emailed "${templateName}" to ${reminder.client_email}`,
    })
    return c.json({ sent: true, deliveryId })
  })
}
