import { logActivity, type App } from '../core'
import { HttpError, planLimit, readJsonBody } from '../errors'
import { PROPOSAL_SUMMARY_SELECT, mapProposalSummary, type ProposalSummaryRow } from '../mappers'
import {
  escapeLike,
  optionalEmail,
  optionalText,
  parsePositiveInt,
  rejectUnknownKeys,
  requiredText,
} from '../validate'
import { PLANS } from '../../shared/plans'
import type { Client, ClientDetail, ClientListResponse } from '../../shared/types'

type ClientRow = {
  id: string
  name: string
  email: string | null
  company: string | null
  phone: string | null
  notes: string | null
  created_at: number
  updated_at: number
  proposal_count: number
  proposals_value_cents: number
}

const CLIENT_SELECT = `
  SELECT c.id, c.name, c.email, c.company, c.phone, c.notes, c.created_at, c.updated_at,
    (SELECT COUNT(*) FROM proposals p WHERE p.client_id = c.id) AS proposal_count,
    (SELECT COALESCE(SUM(p.amount_cents), 0) FROM proposals p
      WHERE p.client_id = c.id AND p.currency = 'USD' AND p.status != 'draft') AS proposals_value_cents
  FROM clients c
`

function mapClient(row: ClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    company: row.company,
    phone: row.phone,
    notes: row.notes,
    proposalCount: Number(row.proposal_count ?? 0),
    proposalsValueCents: Number(row.proposals_value_cents ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function parsePhone(value: unknown): string | null {
  const phone = optionalText(value, 'Phone', 40)
  if (phone && !/^[0-9+()\-.\s]{3,40}$/.test(phone)) {
    throw new HttpError(400, 'Enter a valid phone number, or leave the field empty.')
  }
  return phone
}

async function loadClient(db: D1Database, workspaceId: string, id: string): Promise<ClientRow | null> {
  return db
    .prepare(`${CLIENT_SELECT} WHERE c.id = ? AND c.workspace_id = ?`)
    .bind(id, workspaceId)
    .first<ClientRow>()
}

export function registerClientRoutes(app: App): void {
  app.get('/api/clients', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const plan = c.get('plan')
    const search = (c.req.query('search') || '').trim().slice(0, 100)
    const sortParam = c.req.query('sort')
    const sort = sortParam === 'name' || sortParam === 'created' ? sortParam : 'updated'
    const dir = c.req.query('dir') === 'asc' ? 'ASC' : 'DESC'
    const limit = parsePositiveInt(c.req.query('limit'), 50, 1, 100)
    const offset = parsePositiveInt(c.req.query('offset'), 0, 0, 100_000)

    const conditions = ['c.workspace_id = ?']
    const params: (string | number)[] = [workspace.id]
    if (search) {
      const like = `%${escapeLike(search)}%`
      conditions.push(
        "(c.name LIKE ? ESCAPE '\\' OR COALESCE(c.company, '') LIKE ? ESCAPE '\\' OR COALESCE(c.email, '') LIKE ? ESCAPE '\\')",
      )
      params.push(like, like, like)
    }
    const where = conditions.join(' AND ')
    const orderBy =
      sort === 'name'
        ? `c.name COLLATE NOCASE ${dir}, c.id DESC`
        : sort === 'created'
          ? `c.created_at ${dir}, c.id DESC`
          : `c.updated_at ${dir}, c.id DESC`

    const [rows, total, usage] = await Promise.all([
      db
        .prepare(`${CLIENT_SELECT} WHERE ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
        .bind(...params, limit, offset)
        .all<ClientRow>(),
      db
        .prepare(`SELECT COUNT(*) AS n FROM clients c WHERE ${where}`)
        .bind(...params)
        .first<{ n: number }>(),
      db.prepare('SELECT COUNT(*) AS n FROM clients WHERE workspace_id = ?').bind(workspace.id).first<{ n: number }>(),
    ])
    const count = usage?.n ?? 0
    const response: ClientListResponse = {
      clients: rows.results.map(mapClient),
      total: total?.n ?? 0,
      limit,
      offset,
      usage: { clients: count, clientLimit: PLANS[plan].limits.clients },
    }
    return c.json(response)
  })

  app.post('/api/clients', async (c) => {
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['name', 'email', 'company', 'phone', 'notes'])
    const name = requiredText(body.name, 'Client name', 120, 1)
    const email = optionalEmail(body.email)
    const company = optionalText(body.company, 'Company', 120)
    const phone = parsePhone(body.phone)
    const notes = optionalText(body.notes, 'Notes', 2000)
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const plan = c.get('plan')
    const limit = PLANS[plan].limits.clients ?? 1_000_000
    const now = Date.now()
    const id = crypto.randomUUID()

    // The limit is enforced inside the INSERT so parallel requests cannot
    // exceed the plan quota.
    const result = await db
      .prepare(
        `INSERT INTO clients (id, workspace_id, name, email, company, phone, notes, created_by_user_id, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM clients WHERE workspace_id = ?) < ?`,
      )
      .bind(id, workspace.id, name, email, company, phone, notes, account.id, now, now, workspace.id, limit)
      .run()
    if (result.meta.changes === 0) {
      throw planLimit(
        `The ${PLANS[plan].name} plan includes up to ${limit} clients. Upgrade to Pro for unlimited clients.`,
        'pro',
      )
    }
    await logActivity(db, {
      workspaceId: workspace.id,
      userId: account.id,
      actorName: account.name,
      entityType: 'client',
      entityId: id,
      action: 'client.created',
      summary: `Added client ${name}${company ? ` (${company})` : ''}`,
    })
    const row = await loadClient(db, workspace.id, id)
    if (!row) throw new HttpError(500, 'The client was saved but could not be loaded.')
    return c.json({ client: mapClient(row) }, 201)
  })

  app.get('/api/clients/:id', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const row = await loadClient(db, workspace.id, c.req.param('id'))
    if (!row) throw new HttpError(404, 'Client not found.')
    const proposals = await db
      .prepare(
        `SELECT ${PROPOSAL_SUMMARY_SELECT}
         FROM proposals p LEFT JOIN clients c ON c.id = p.client_id
         WHERE p.workspace_id = ? AND p.client_id = ?
         ORDER BY p.updated_at DESC, p.id DESC LIMIT 100`,
      )
      .bind(workspace.id, row.id)
      .all<ProposalSummaryRow>()
    const detail: ClientDetail = {
      client: mapClient(row),
      proposals: proposals.results.map(mapProposalSummary),
    }
    return c.json(detail)
  })

  app.patch('/api/clients/:id', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const existing = await loadClient(db, workspace.id, c.req.param('id'))
    if (!existing) throw new HttpError(404, 'Client not found.')
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['name', 'email', 'company', 'phone', 'notes'])
    if (Object.keys(body).length === 0) throw new HttpError(400, 'Choose at least one field to update.')

    const next = {
      name: existing.name,
      email: existing.email,
      company: existing.company,
      phone: existing.phone,
      notes: existing.notes,
    }
    if ('name' in body) next.name = requiredText(body.name, 'Client name', 120, 1)
    if ('email' in body) next.email = optionalEmail(body.email)
    if ('company' in body) next.company = optionalText(body.company, 'Company', 120)
    if ('phone' in body) next.phone = parsePhone(body.phone)
    if ('notes' in body) next.notes = optionalText(body.notes, 'Notes', 2000)

    await db
      .prepare(
        `UPDATE clients SET name = ?, email = ?, company = ?, phone = ?, notes = ?, updated_at = ?
         WHERE id = ? AND workspace_id = ?`,
      )
      .bind(next.name, next.email, next.company, next.phone, next.notes, Date.now(), existing.id, workspace.id)
      .run()
    await logActivity(db, {
      workspaceId: workspace.id,
      userId: account.id,
      actorName: account.name,
      entityType: 'client',
      entityId: existing.id,
      action: 'client.updated',
      summary: `Updated client ${next.name}`,
    })
    const row = await loadClient(db, workspace.id, existing.id)
    return c.json({ client: mapClient(row!) })
  })

  app.delete('/api/clients/:id', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const existing = await db
      .prepare('SELECT id, name FROM clients WHERE id = ? AND workspace_id = ?')
      .bind(c.req.param('id'), workspace.id)
      .first<{ id: string; name: string }>()
    if (!existing) throw new HttpError(404, 'Client not found.')
    const now = Date.now()
    const linked = await db
      .prepare('SELECT COUNT(*) AS n FROM proposals WHERE client_id = ? AND workspace_id = ?')
      .bind(existing.id, workspace.id)
      .first<{ n: number }>()
    const detached = linked?.n ?? 0
    // Proposals are kept and become "Unassigned client"; nothing is lost.
    await db.batch([
      db
        .prepare('UPDATE proposals SET client_id = NULL, updated_at = ? WHERE client_id = ? AND workspace_id = ?')
        .bind(now, existing.id, workspace.id),
      db.prepare('DELETE FROM clients WHERE id = ? AND workspace_id = ?').bind(existing.id, workspace.id),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'client', ?, 'client.deleted', ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          workspace.id,
          account.id,
          account.name,
          existing.id,
          detached > 0
            ? `Deleted client ${existing.name}. ${detached} proposal${detached === 1 ? '' : 's'} kept as unassigned.`
            : `Deleted client ${existing.name}`,
          now,
        ),
    ])
    return c.json({ ok: true, detachedProposals: detached })
  })
}
