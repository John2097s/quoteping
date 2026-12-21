import { logActivity, type App } from '../core'
import { HttpError, planLimit, readJsonBody } from '../errors'
import {
  parseEnum,
  rejectUnknownKeys,
  requiredText,
} from '../validate'
import {
  PLANS,
  TEMPLATE_KINDS,
  templateLockedForPlan,
  type TemplateKind,
} from '../../shared/plans'
import { DEFAULT_TEMPLATES } from '../../shared/templates'
import type { EmailTemplate } from '../../shared/types'

type TemplateRow = {
  kind: TemplateKind
  subject: string
  body: string
  updated_at: number
}

export function registerTemplateRoutes(app: App): void {
  app.get('/api/templates', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const plan = c.get('plan')
    const rows = await db
      .prepare('SELECT kind, subject, body, updated_at FROM email_templates WHERE workspace_id = ?')
      .bind(workspace.id)
      .all<TemplateRow>()
    const byKind = new Map(rows.results.map((row) => [row.kind, row]))
    const templates: EmailTemplate[] = TEMPLATE_KINDS.map((kind) => {
      const definition = DEFAULT_TEMPLATES[kind]
      const row = byKind.get(kind)
      const locked = templateLockedForPlan(plan, kind)
      return {
        kind,
        name: definition.name,
        description: definition.description,
        subject: locked ? null : (row?.subject ?? definition.subject),
        body: locked ? null : (row?.body ?? definition.body),
        locked,
        updatedAt: locked ? null : (row?.updated_at ?? null),
      }
    })
    return c.json({ templates, plan, templateLimit: PLANS[plan].limits.templates })
  })

  app.patch('/api/templates/:kind', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const plan = c.get('plan')
    const kind = parseEnum(c.req.param('kind'), TEMPLATE_KINDS, 'Template')
    const definition = DEFAULT_TEMPLATES[kind]
    if (templateLockedForPlan(plan, kind)) {
      throw planLimit(
        `The ${definition.name} template is available on the Pro and Business plans.`,
        'pro',
      )
    }
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['subject', 'body'])
    const subject = requiredText(body.subject, 'Subject', 200, 2)
    const text = requiredText(body.body, 'Message', 5000, 10)
    const now = Date.now()
    await db
      .prepare(
        `INSERT INTO email_templates (id, workspace_id, kind, name, subject, body, updated_by_user_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id, kind) DO UPDATE SET
           subject = excluded.subject,
           body = excluded.body,
           updated_by_user_id = excluded.updated_by_user_id,
           updated_at = excluded.updated_at`,
      )
      .bind(crypto.randomUUID(), workspace.id, kind, definition.name, subject, text, account.id, now, now)
      .run()
    await logActivity(db, {
      workspaceId: workspace.id,
      userId: account.id,
      actorName: account.name,
      entityType: 'template',
      entityId: kind,
      action: 'template.updated',
      summary: `Updated the "${definition.name}" email template`,
    })
    const template: EmailTemplate = {
      kind,
      name: definition.name,
      description: definition.description,
      subject,
      body: text,
      locked: false,
      updatedAt: now,
    }
    return c.json({ template })
  })

  app.post('/api/templates/:kind/reset', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    const plan = c.get('plan')
    const kind = parseEnum(c.req.param('kind'), TEMPLATE_KINDS, 'Template')
    const definition = DEFAULT_TEMPLATES[kind]
    if (templateLockedForPlan(plan, kind)) {
      throw planLimit(
        `The ${definition.name} template is available on the Pro and Business plans.`,
        'pro',
      )
    }
    const now = Date.now()
    await db
      .prepare(
        `INSERT INTO email_templates (id, workspace_id, kind, name, subject, body, updated_by_user_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id, kind) DO UPDATE SET
           subject = excluded.subject,
           body = excluded.body,
           updated_by_user_id = excluded.updated_by_user_id,
           updated_at = excluded.updated_at`,
      )
      .bind(crypto.randomUUID(), workspace.id, kind, definition.name, definition.subject, definition.body, account.id, now, now)
      .run()
    await logActivity(db, {
      workspaceId: workspace.id,
      userId: account.id,
      actorName: account.name,
      entityType: 'template',
      entityId: kind,
      action: 'template.reset',
      summary: `Restored the default "${definition.name}" template`,
    })
    const template: EmailTemplate = {
      kind,
      name: definition.name,
      description: definition.description,
      subject: definition.subject,
      body: definition.body,
      locked: false,
      updatedAt: now,
    }
    return c.json({ template })
  })
}
