import { logActivity, mapReminder, type App, type ReminderRow } from '../core'
import { HttpError, planLimit, readJsonBody } from '../errors'
import {
  PROPOSAL_SUMMARY_SELECT,
  mapProposalSummary,
  type ProposalSummaryRow,
} from '../mappers'
import {
  CURRENCIES,
  escapeLike,
  moneyToCents,
  optionalText,
  parseDateInput,
  parseEnum,
  parsePositiveInt,
  rejectUnknownKeys,
  requiredText,
} from '../validate'
import { PLANS } from '../../shared/plans'
import {
  PROPOSAL_STATUSES,
  PROPOSAL_STATUS_LABELS,
  type ProposalDetail,
  type ProposalListResponse,
  type ProposalStatus,
  type ProposalSummary,
} from '../../shared/types'

const DAY = 86_400_000
const NINE_AM = 9 * 60 * 60 * 1000

function utcDay(ms: number | null): number | null {
  if (ms === null) return null
  const date = new Date(ms)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

async function expireProposals(db: D1Database, workspaceId: string): Promise<number> {
  const now = Date.now()
  const due = await db
    .prepare(
      `SELECT id, title FROM proposals
       WHERE workspace_id = ? AND status IN ('sent', 'viewed')
         AND expiration_date IS NOT NULL AND expiration_date + ? <= ?
       LIMIT 100`,
    )
    .bind(workspaceId, DAY, now)
    .all<{ id: string; title: string }>()
  if (!due.results.length) return 0
  const statements: D1PreparedStatement[] = []
  for (const proposal of due.results) {
    statements.push(
      db
        .prepare(
          "UPDATE proposals SET status = 'expired', updated_at = ? WHERE id = ? AND workspace_id = ? AND status IN ('sent', 'viewed')",
        )
        .bind(now, proposal.id, workspaceId),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, NULL, NULL, 'proposal', ?, 'proposal.expired', ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          workspaceId,
          proposal.id,
          `Proposal "${proposal.title}" expired automatically after its expiration date`,
          now,
        ),
    )
  }
  await db.batch(statements)
  return due.results.length
}

async function statusCounts(db: D1Database, workspaceId: string): Promise<Record<ProposalStatus, number>> {
  const rows = await db
    .prepare('SELECT status, COUNT(*) AS n FROM proposals WHERE workspace_id = ? GROUP BY status')
    .bind(workspaceId)
    .all<{ status: ProposalStatus; n: number }>()
  const counts: Record<ProposalStatus, number> = {
    draft: 0,
    sent: 0,
    viewed: 0,
    accepted: 0,
    rejected: 0,
    expired: 0,
  }
  for (const row of rows.results) counts[row.status] = row.n
  return counts
}

type ProposalFullRow = ProposalSummaryRow & {
  description: string | null
  notes: string | null
  sent_at: number | null
  viewed_at: number | null
  decided_at: number | null
  created_by_name: string | null
}

const PROPOSAL_FULL_SELECT = `
  SELECT ${PROPOSAL_SUMMARY_SELECT}, p.description, p.notes, p.sent_at, p.viewed_at, p.decided_at,
         u.name AS created_by_name
  FROM proposals p
  LEFT JOIN clients c ON c.id = p.client_id
  LEFT JOIN users u ON u.id = p.created_by_user_id
`

async function loadProposal(
  db: D1Database,
  workspaceId: string,
  id: string,
): Promise<ProposalFullRow | null> {
  return db
    .prepare(`${PROPOSAL_FULL_SELECT} WHERE p.id = ? AND p.workspace_id = ?`)
    .bind(id, workspaceId)
    .first<ProposalFullRow>()
}

async function loadProposalDetail(
  db: D1Database,
  workspaceId: string,
  id: string,
): Promise<ProposalDetail | null> {
  const row = await loadProposal(db, workspaceId, id)
  if (!row) return null
  const [activities, reminders] = await Promise.all([
    db
      .prepare(
        `SELECT id, entity_type, entity_id, action, summary, actor_name, created_at
         FROM activities
         WHERE workspace_id = ? AND entity_type = 'proposal' AND entity_id = ?
         ORDER BY created_at DESC, id DESC LIMIT 50`,
      )
      .bind(workspaceId, id)
      .all<{
        id: string
        entity_type: string
        entity_id: string | null
        action: string
        summary: string
        actor_name: string | null
        created_at: number
      }>(),
    db
      .prepare(
        `SELECT r.*, p.title AS proposal_title, c.name AS client_name
         FROM reminders r
         LEFT JOIN proposals p ON p.id = r.proposal_id
         LEFT JOIN clients c ON c.id = p.client_id
         WHERE r.workspace_id = ? AND r.proposal_id = ?
         ORDER BY r.due_at ASC`,
      )
      .bind(workspaceId, id)
      .all<ReminderRow>(),
  ])
  return {
    proposal: {
      ...mapProposalSummary(row),
      description: row.description,
      notes: row.notes,
      sentAt: row.sent_at,
      viewedAt: row.viewed_at,
      decidedAt: row.decided_at,
      createdByName: row.created_by_name,
    },
    activities: activities.results.map((activity) => ({
      id: activity.id,
      entityType: activity.entity_type,
      entityId: activity.entity_id,
      action: activity.action,
      summary: activity.summary,
      actorName: activity.actor_name,
      createdAt: activity.created_at,
    })),
    reminders: reminders.results.map(mapReminder),
  }
}

function autoReminderPlan(issueDate: number, followUpDate: number | null) {
  if (followUpDate) {
    return [
      { label: 'First follow-up', dueAt: followUpDate + NINE_AM },
      { label: 'Second follow-up', dueAt: followUpDate + 4 * DAY + NINE_AM },
      { label: 'Final follow-up', dueAt: followUpDate + 9 * DAY + NINE_AM },
    ]
  }
  return [
    { label: 'First follow-up', dueAt: issueDate + 3 * DAY + NINE_AM },
    { label: 'Second follow-up', dueAt: issueDate + 7 * DAY + NINE_AM },
    { label: 'Final follow-up', dueAt: issueDate + 14 * DAY + NINE_AM },
  ]
}

export function registerProposalRoutes(app: App): void {
  app.get('/api/proposals', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const plan = c.get('plan')
    await expireProposals(db, workspace.id)

    const search = (c.req.query('search') || '').trim().slice(0, 100)
    const statusParam = c.req.query('status')
    const status = statusParam && (PROPOSAL_STATUSES as string[]).includes(statusParam) ? (statusParam as ProposalStatus) : null
    const clientId = (c.req.query('clientId') || '').slice(0, 64)
    const sortParam = c.req.query('sort')
    const sort = ['updated', 'created', 'amount', 'expiration', 'followup', 'title'].includes(sortParam || '')
      ? sortParam!
      : 'updated'
    const dir = c.req.query('dir') === 'asc' ? 'ASC' : 'DESC'
    const limit = parsePositiveInt(c.req.query('limit'), 25, 1, 100)
    const offset = parsePositiveInt(c.req.query('offset'), 0, 0, 100_000)

    const conditions = ['p.workspace_id = ?']
    const params: (string | number)[] = [workspace.id]
    if (status) {
      conditions.push('p.status = ?')
      params.push(status)
    }
    if (clientId) {
      conditions.push('p.client_id = ?')
      params.push(clientId)
    }
    if (search) {
      const like = `%${escapeLike(search)}%`
      conditions.push(
        "(p.title LIKE ? ESCAPE '\\' OR COALESCE(c.name, '') LIKE ? ESCAPE '\\' OR COALESCE(p.description, '') LIKE ? ESCAPE '\\')",
      )
      params.push(like, like, like)
    }
    const where = conditions.join(' AND ')
    let orderBy: string
    switch (sort) {
      case 'created':
        orderBy = `p.created_at ${dir}, p.id DESC`
        break
      case 'amount':
        orderBy = `p.amount_cents ${dir}, p.id DESC`
        break
      case 'expiration':
        orderBy = `(p.expiration_date IS NULL) ASC, p.expiration_date ${dir}, p.id DESC`
        break
      case 'followup':
        orderBy = `(p.follow_up_date IS NULL) ASC, p.follow_up_date ${dir}, p.id DESC`
        break
      case 'title':
        orderBy = `p.title COLLATE NOCASE ${dir}, p.id DESC`
        break
      default:
        orderBy = `p.updated_at ${dir}, p.id DESC`
    }

    const [rows, total, counts, usage] = await Promise.all([
      db
        .prepare(
          `SELECT ${PROPOSAL_SUMMARY_SELECT}
           FROM proposals p LEFT JOIN clients c ON c.id = p.client_id
           WHERE ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        )
        .bind(...params, limit, offset)
        .all<ProposalSummaryRow>(),
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM proposals p LEFT JOIN clients c ON c.id = p.client_id WHERE ${where}`,
        )
        .bind(...params)
        .first<{ n: number }>(),
      statusCounts(db, workspace.id),
      db.prepare('SELECT COUNT(*) AS n FROM proposals WHERE workspace_id = ?').bind(workspace.id).first<{ n: number }>(),
    ])
    const response: ProposalListResponse = {
      proposals: rows.results.map(mapProposalSummary),
      total: total?.n ?? 0,
      limit,
      offset,
      statusCounts: counts,
      usage: { proposals: usage?.n ?? 0, proposalLimit: PLANS[plan].limits.proposals },
    }
    return c.json(response)
  })

  app.post('/api/proposals', async (c) => {
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, [
      'clientId',
      'title',
      'description',
      'amount',
      'currency',
      'issueDate',
      'expirationDate',
      'status',
      'followUpDate',
      'notes',
      'autoSchedule',
    ])
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const plan = c.get('plan')

    const clientId = requiredText(body.clientId, 'Client', 64)
    const client = await db
      .prepare('SELECT id, name FROM clients WHERE id = ? AND workspace_id = ?')
      .bind(clientId, workspace.id)
      .first<{ id: string; name: string }>()
    if (!client) throw new HttpError(400, 'Choose a client from your workspace.')

    const title = requiredText(body.title, 'Title', 160, 2)
    const description = optionalText(body.description, 'Description', 5000)
    const notes = optionalText(body.notes, 'Notes', 5000)
    const amountCents = moneyToCents(body.amount, 'Amount')
    const currency =
      body.currency === undefined || body.currency === null || body.currency === ''
        ? 'USD'
        : parseEnum(String(body.currency).toUpperCase(), CURRENCIES, 'Currency')
    const issueDate = utcDay(parseDateInput(body.issueDate, 'Creation date') ?? Date.now())!
    const expirationDate = utcDay(parseDateInput(body.expirationDate, 'Expiration date'))
    const followUpDate = utcDay(parseDateInput(body.followUpDate, 'Follow-up date'))
    const status: ProposalStatus =
      body.status === undefined || body.status === null || body.status === ''
        ? 'draft'
        : parseEnum(body.status, PROPOSAL_STATUSES, 'Status')
    if (expirationDate !== null && expirationDate < issueDate) {
      throw new HttpError(400, 'The expiration date must be on or after the creation date.')
    }
    const autoSchedule = body.autoSchedule === true
    if (body.autoSchedule !== undefined && typeof body.autoSchedule !== 'boolean') {
      throw new HttpError(400, 'autoSchedule must be true or false.')
    }
    if (autoSchedule && !PLANS[plan].features.autoScheduling) {
      throw planLimit('Automated reminder scheduling is available on Pro and Business.', 'pro')
    }

    const now = Date.now()
    const id = crypto.randomUUID()
    const limit = PLANS[plan].limits.proposals ?? 1_000_000
    const sentAt = status === 'sent' || status === 'viewed' || status === 'accepted' || status === 'rejected' ? now : null
    const viewedAt = status === 'viewed' || status === 'accepted' ? now : null
    const decidedAt = status === 'accepted' || status === 'rejected' ? now : null

    const inserted = await db
      .prepare(
        `INSERT INTO proposals
          (id, workspace_id, client_id, title, description, amount_cents, currency, issue_date, expiration_date,
           status, follow_up_date, notes, sent_at, viewed_at, decided_at, created_by_user_id, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM proposals WHERE workspace_id = ?) < ?`,
      )
      .bind(
        id, workspace.id, clientId, title, description, amountCents, currency, issueDate, expirationDate,
        status, followUpDate, notes, sentAt, viewedAt, decidedAt, account.id, now, now,
        workspace.id, limit,
      )
      .run()
    if (inserted.meta.changes === 0) {
      throw planLimit(
        `The Free plan includes up to ${limit} proposals. Upgrade to Pro for unlimited proposals.`,
        'pro',
      )
    }

    const followUps = autoSchedule ? autoReminderPlan(issueDate, followUpDate) : []
    const statements: D1PreparedStatement[] = followUps.map((item) =>
      db
        .prepare(
          `INSERT INTO reminders (id, workspace_id, proposal_id, title, notes, due_at, status, source, created_by_user_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', 'auto', ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          workspace.id,
          id,
          `${item.label}: ${title}`.slice(0, 160),
          'Created automatically by your reminder schedule. Edit or delete it at any time.',
          item.dueAt,
          account.id,
          now,
          now,
        ),
    )
    statements.push(
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'proposal', ?, 'proposal.created', ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          workspace.id,
          account.id,
          account.name,
          id,
          `Created proposal "${title}" for ${client.name}${followUps.length ? ` with ${followUps.length} scheduled reminders` : ''}`,
          now,
        ),
    )
    await db.batch(statements)

    const detail = await loadProposalDetail(db, workspace.id, id)
    return c.json({ proposal: detail!.proposal, createdReminders: followUps.length }, 201)
  })

  app.get('/api/proposals/:id', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    await expireProposals(db, workspace.id)
    const detail = await loadProposalDetail(db, workspace.id, c.req.param('id'))
    if (!detail) throw new HttpError(404, 'Proposal not found.')
    return c.json(detail)
  })

  app.patch('/api/proposals/:id', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const existing = await loadProposal(db, workspace.id, c.req.param('id'))
    if (!existing) throw new HttpError(404, 'Proposal not found.')
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, [
      'clientId',
      'title',
      'description',
      'amount',
      'currency',
      'issueDate',
      'expirationDate',
      'status',
      'followUpDate',
      'notes',
    ])
    if (Object.keys(body).length === 0) throw new HttpError(400, 'Choose at least one field to update.')

    const next = {
      clientId: existing.client_id,
      title: existing.title,
      description: existing.description,
      amountCents: existing.amount_cents,
      currency: existing.currency,
      issueDate: existing.issue_date,
      expirationDate: existing.expiration_date,
      followUpDate: existing.follow_up_date,
      status: existing.status,
      notes: existing.notes,
    }
    if ('clientId' in body) {
      const clientId = requiredText(body.clientId, 'Client', 64)
      const client = await db
        .prepare('SELECT id FROM clients WHERE id = ? AND workspace_id = ?')
        .bind(clientId, workspace.id)
        .first<{ id: string }>()
      if (!client) throw new HttpError(400, 'Choose a client from your workspace.')
      next.clientId = clientId
    }
    if ('title' in body) next.title = requiredText(body.title, 'Title', 160, 2)
    if ('description' in body) next.description = optionalText(body.description, 'Description', 5000)
    if ('notes' in body) next.notes = optionalText(body.notes, 'Notes', 5000)
    if ('amount' in body) next.amountCents = moneyToCents(body.amount, 'Amount')
    if ('currency' in body) {
      next.currency = parseEnum(String(body.currency ?? '').toUpperCase(), CURRENCIES, 'Currency')
    }
    if ('issueDate' in body) {
      const parsed = parseDateInput(body.issueDate, 'Creation date')
      if (parsed === null) throw new HttpError(400, 'Creation date is required.')
      next.issueDate = utcDay(parsed)!
    }
    if ('expirationDate' in body) next.expirationDate = utcDay(parseDateInput(body.expirationDate, 'Expiration date'))
    if ('followUpDate' in body) next.followUpDate = utcDay(parseDateInput(body.followUpDate, 'Follow-up date'))
    if ('status' in body) next.status = parseEnum(body.status, PROPOSAL_STATUSES, 'Status')
    if (next.expirationDate !== null && next.expirationDate < next.issueDate) {
      throw new HttpError(400, 'The expiration date must be on or after the creation date.')
    }

    const now = Date.now()
    let sentAt = existing.sent_at
    let viewedAt = existing.viewed_at
    let decidedAt = existing.decided_at
    if (next.status !== existing.status) {
      if (next.status === 'draft') {
        sentAt = null
        viewedAt = null
        decidedAt = null
      } else if (next.status === 'sent' || next.status === 'viewed') {
        if (!sentAt) sentAt = now
        if (next.status === 'viewed' && !viewedAt) viewedAt = now
        decidedAt = null
      } else if (next.status === 'accepted' || next.status === 'rejected') {
        if (!sentAt) sentAt = now
        decidedAt = now
      }
    }

    const updated = await db
      .prepare(
        `UPDATE proposals SET
           client_id = ?, title = ?, description = ?, amount_cents = ?, currency = ?, issue_date = ?,
           expiration_date = ?, follow_up_date = ?, status = ?, notes = ?, sent_at = ?, viewed_at = ?,
           decided_at = ?, updated_at = ?
         WHERE id = ? AND workspace_id = ?
         RETURNING id`,
      )
      .bind(
        next.clientId, next.title, next.description, next.amountCents, next.currency, next.issueDate,
        next.expirationDate, next.followUpDate, next.status, next.notes, sentAt, viewedAt, decidedAt,
        now, existing.id, workspace.id,
      )
      .first<{ id: string }>()
    if (!updated) throw new HttpError(404, 'Proposal not found.')

    const statusChanged = next.status !== existing.status
    await logActivity(db, {
      workspaceId: workspace.id,
      userId: account.id,
      actorName: account.name,
      entityType: 'proposal',
      entityId: existing.id,
      action: statusChanged ? 'proposal.status_changed' : 'proposal.updated',
      summary: statusChanged
        ? `Marked "${next.title}" as ${PROPOSAL_STATUS_LABELS[next.status]}`
        : `Updated proposal "${next.title}"`,
      metadata: statusChanged ? { from: existing.status, to: next.status } : undefined,
    })
    const detail = await loadProposalDetail(db, workspace.id, existing.id)
    return c.json({ proposal: detail!.proposal })
  })

  app.delete('/api/proposals/:id', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const existing = await db
      .prepare('SELECT id, title, status FROM proposals WHERE id = ? AND workspace_id = ?')
      .bind(c.req.param('id'), workspace.id)
      .first<{ id: string; title: string; status: ProposalStatus }>()
    if (!existing) throw new HttpError(404, 'Proposal not found.')
    const now = Date.now()
    await db.batch([
      db.prepare('DELETE FROM reminders WHERE proposal_id = ? AND workspace_id = ?').bind(existing.id, workspace.id),
      db.prepare('DELETE FROM proposals WHERE id = ? AND workspace_id = ?').bind(existing.id, workspace.id),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'proposal', ?, 'proposal.deleted', ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          workspace.id,
          account.id,
          account.name,
          existing.id,
          `Deleted proposal "${existing.title}"`,
          now,
        ),
    ])
    return c.json({ ok: true })
  })
}

export type { ProposalSummary }
export { expireProposals }
