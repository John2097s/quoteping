import { isSameOriginRequest } from '@freebuff/auth'
import type { FreebuffUser } from '@freebuff/auth'
import type { Context, Hono, MiddlewareHandler } from 'hono'
import { appOrigin, currentUser, type Env } from './auth'
import { ensureSchema } from './db'
import { PLANS, TEMPLATE_KINDS, type BillingInterval, type PlanId } from '../shared/plans'
import { DEFAULT_TEMPLATES } from '../shared/templates'
import type {
  Activity,
  NotificationType,
  Preferences,
  Reminder,
  ReminderSource,
  ReminderStatus,
  Role,
  SessionUser,
  SubscriptionStatus,
  UsageInfo,
  UserStatus,
  WorkspaceInfo,
} from '../shared/types'

export type Authenticate = (request: Request, env: Env) => Promise<FreebuffUser | null>

export type AccountRow = {
  id: string
  sub: string
  email: string | null
  name: string | null
  picture: string | null
  email_verified: number
  profile_edited: number
  role: Role
  role_source: 'manual' | 'env'
  status: UserStatus
  active_workspace_id: string | null
  created_at: number
  updated_at: number
  last_seen_at: number
  suspended_at: number | null
  suspended_reason: string | null
}

export type WorkspaceRow = {
  id: string
  name: string
  owner_user_id: string
  created_at: number
  updated_at: number
}

export type PlanState = {
  plan: PlanId
  status: SubscriptionStatus | null
  interval: BillingInterval | null
}

export type ResolvedWorkspace = PlanState & {
  workspace: WorkspaceRow
  role: 'owner' | 'member'
}

export type AppContext = {
  Bindings: Env
  Variables: {
    fbUser: FreebuffUser
    account: AccountRow
    db: D1Database
    workspace: WorkspaceRow
    workspaceRole: 'owner' | 'member'
    plan: PlanId
    workspacePlanStatus: SubscriptionStatus | null
    workspaceInterval: BillingInterval | null
  }
}

export type App = Hono<AppContext>

export const PAID_STATUSES: SubscriptionStatus[] = ['active', 'trialing']

export function parseAdminSubs(env: Env): Set<string> {
  return new Set(
    (env.ADMIN_SUBS || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  )
}

export async function getWorkspacePlan(
  db: D1Database,
  workspaceId: string,
): Promise<PlanState> {
  const row = await db
    .prepare(
      `SELECT plan, status, interval FROM subscriptions
       WHERE workspace_id = ? AND status IN ('active', 'trialing')
       ORDER BY updated_at DESC LIMIT 1`,
    )
    .bind(workspaceId)
    .first<{ plan: 'pro' | 'business'; status: SubscriptionStatus; interval: BillingInterval }>()
  if (row) return { plan: row.plan, status: row.status, interval: row.interval }
  return { plan: 'free', status: null, interval: null }
}

export function mapSessionUser(account: AccountRow): SessionUser {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    picture: account.picture,
    role: account.role,
    status: account.status,
  }
}

function profileName(user: FreebuffUser): string {
  const name = user.name?.replace(/\s+/g, ' ').trim().slice(0, 100)
  if (name) return name
  if (user.email) return user.email.split('@')[0]!.slice(0, 100)
  return 'New user'
}

async function createPersonalWorkspace(
  db: D1Database,
  account: AccountRow,
  workspaceName: string,
): Promise<WorkspaceRow> {
  const now = Date.now()
  const workspace: WorkspaceRow = {
    id: crypto.randomUUID(),
    name: workspaceName,
    owner_user_id: account.id,
    created_at: now,
    updated_at: now,
  }
  const statements = [
    db
      .prepare(
        'INSERT OR IGNORE INTO workspaces (id, name, owner_user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(workspace.id, workspace.name, account.id, now, now),
    db
      .prepare(
        "INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)",
      )
      .bind(workspace.id, account.id, now),
    db
      .prepare(
        'INSERT OR IGNORE INTO user_preferences (user_id, updated_at) VALUES (?, ?)',
      )
      .bind(account.id, now),
    db
      .prepare('UPDATE users SET active_workspace_id = ?, updated_at = ? WHERE id = ?')
      .bind(workspace.id, now, account.id),
    ...TEMPLATE_KINDS.map((kind) => {
      const template = DEFAULT_TEMPLATES[kind]
      return db
        .prepare(
          `INSERT OR IGNORE INTO email_templates
            (id, workspace_id, kind, name, subject, body, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          workspace.id,
          kind,
          template.name,
          template.subject,
          template.body,
          now,
          now,
        )
    }),
  ]
  await db.batch(statements)
  return workspace
}

/**
 * Create or refresh the local account for a signed-in Freebuff user.
 * The role is only ever promoted from the server-side ADMIN_SUBS allowlist or
 * by a trusted database change. No request field can set it.
 */
export async function syncAccount(
  db: D1Database,
  fbUser: FreebuffUser,
  env: Env,
): Promise<AccountRow> {
  const now = Date.now()
  const email = fbUser.email?.trim().toLowerCase().slice(0, 254) || null
  const picture = fbUser.picture?.slice(0, 500) || null
  const verified = fbUser.email_verified ? 1 : 0
  const admins = parseAdminSubs(env)
  const shouldAdmin = admins.has(fbUser.sub)

  let account = await db
    .prepare('SELECT * FROM users WHERE sub = ?')
    .bind(fbUser.sub)
    .first<AccountRow>()

  let fresh = false
  if (!account) {
    const candidateId = crypto.randomUUID()
    const inserted = await db
      .prepare(
        `INSERT OR IGNORE INTO users
          (id, sub, email, name, picture, email_verified, role, role_source, status, created_at, updated_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'active', ?, ?, ?)`,
      )
      .bind(candidateId, fbUser.sub, email, profileName(fbUser), picture, verified, shouldAdmin ? 'admin' : 'user', now, now, now)
      .run()
    account = await db
      .prepare('SELECT * FROM users WHERE sub = ?')
      .bind(fbUser.sub)
      .first<AccountRow>()
    if (!account) throw new Error('Could not create the account.')
    fresh = inserted.meta.changes > 0
  }

  // A name the user edited in QuotePing is kept. Otherwise it follows the
  // sign-in profile.
  const name = account.profile_edited ? account.name || profileName(fbUser) : profileName(fbUser)

  let role: Role = account.role
  let roleSource: 'manual' | 'env' = account.role_source
  if (shouldAdmin) {
    role = 'admin'
    roleSource = 'env'
  } else if (account.role_source === 'env' && account.role === 'admin') {
    role = 'user'
    roleSource = 'manual'
  }

  if (!account.active_workspace_id) {
    const personal = await db
      .prepare(
        "SELECT w.* FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id WHERE w.owner_user_id = ? AND m.user_id = ? AND m.role = 'owner' LIMIT 1",
      )
      .bind(account.id, account.id)
      .first<WorkspaceRow>()
    if (personal) {
      await db
        .prepare('UPDATE users SET active_workspace_id = ?, updated_at = ? WHERE id = ?')
        .bind(personal.id, now, account.id)
        .run()
      account = { ...account, active_workspace_id: personal.id }
    } else {
      // Self-heal older accounts that have no workspace yet.
      const workspace = await createPersonalWorkspace(
        db,
        account,
        `${(account.name || 'My').slice(0, 70)}'s workspace`,
      )
      await db
        .prepare(
          `INSERT OR IGNORE INTO notifications (id, user_id, workspace_id, type, title, body, link, created_at)
           VALUES (?, ?, ?, 'account', ?, ?, '/app', ?)`,
        )
        .bind(
          crypto.randomUUID(),
          account.id,
          workspace.id,
          'Welcome to QuotePing',
          'Your workspace is ready. Add a client, create a proposal, and set a follow-up.',
          now,
        )
        .run()
      account = { ...account, active_workspace_id: workspace.id }
    }
  }

  const changed =
    account.email !== email ||
    account.name !== name ||
    account.picture !== picture ||
    account.email_verified !== verified ||
    account.role !== role ||
    account.role_source !== roleSource
  const staleSeen = now - account.last_seen_at > 5 * 60 * 1000
  if (changed || staleSeen || fresh) {
    await db
      .prepare(
        `UPDATE users SET email = ?, name = ?, picture = ?, email_verified = ?, role = ?, role_source = ?, last_seen_at = ?, updated_at = ? WHERE id = ?`,
      )
      .bind(
        email,
        name,
        picture,
        verified,
        role,
        roleSource,
        now,
        changed ? now : account.updated_at,
        account.id,
      )
      .run()
    account = {
      ...account,
      email,
      name,
      picture,
      email_verified: verified,
      role,
      role_source: roleSource,
      last_seen_at: now,
      updated_at: changed ? now : account.updated_at,
    }
  }
  return account
}

export async function resolveWorkspace(
  db: D1Database,
  account: AccountRow,
): Promise<ResolvedWorkspace> {
  const own = await db
    .prepare(
      "SELECT w.* FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id WHERE w.owner_user_id = ? AND m.user_id = ? AND m.role = 'owner' LIMIT 1",
    )
    .bind(account.id, account.id)
    .first<WorkspaceRow>()
  let ownWorkspace = own
  if (!ownWorkspace) {
    ownWorkspace = await createPersonalWorkspace(
      db,
      account,
      `${(account.name || 'My').slice(0, 70)}'s workspace`,
    )
  }

  if (account.active_workspace_id && account.active_workspace_id !== ownWorkspace.id) {
    const membership = await db
      .prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .bind(account.active_workspace_id, account.id)
      .first<{ role: 'owner' | 'member' }>()
    const shared = await db
      .prepare('SELECT * FROM workspaces WHERE id = ?')
      .bind(account.active_workspace_id)
      .first<WorkspaceRow>()
    if (membership && shared) {
      const plan = await getWorkspacePlan(db, shared.id)
      // A shared workspace without an active Business plan falls back to the
      // member's own workspace. Nobody keeps access to unpaid team data.
      if (membership.role === 'owner' || plan.plan === 'business') {
        return { workspace: shared, role: membership.role, ...plan }
      }
    }
  }

  const plan = await getWorkspacePlan(db, ownWorkspace.id)
  return { workspace: ownWorkspace, role: 'owner', ...plan }
}

export async function getUsage(
  db: D1Database,
  workspaceId: string,
  plan: PlanId,
): Promise<UsageInfo> {
  const [proposals, clients, members] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM proposals WHERE workspace_id = ?').bind(workspaceId).first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM clients WHERE workspace_id = ?').bind(workspaceId).first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM workspace_members WHERE workspace_id = ?').bind(workspaceId).first<{ n: number }>(),
  ])
  return {
    proposals: proposals?.n ?? 0,
    clients: clients?.n ?? 0,
    members: members?.n ?? 0,
    plan,
    limits: PLANS[plan].limits,
  }
}

export async function getWorkspaceInfo(
  db: D1Database,
  resolved: ResolvedWorkspace,
): Promise<WorkspaceInfo> {
  const count = await db
    .prepare('SELECT COUNT(*) AS n FROM workspace_members WHERE workspace_id = ?')
    .bind(resolved.workspace.id)
    .first<{ n: number }>()
  return {
    id: resolved.workspace.id,
    name: resolved.workspace.name,
    role: resolved.role,
    plan: resolved.plan,
    planStatus: resolved.status,
    interval: resolved.interval,
    isOwner: resolved.role === 'owner',
    memberCount: count?.n ?? 1,
  }
}

export async function logActivity(
  db: D1Database,
  input: {
    workspaceId: string
    userId?: string | null
    actorName?: string | null
    entityType: string
    entityId?: string | null
    action: string
    summary: string
    metadata?: Record<string, unknown>
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      input.workspaceId,
      input.userId ?? null,
      input.actorName ?? null,
      input.entityType,
      input.entityId ?? null,
      input.action,
      input.summary.slice(0, 300),
      input.metadata ? JSON.stringify(input.metadata).slice(0, 2000) : null,
      Date.now(),
    )
    .run()
}

export function preferenceColumnFor(type: NotificationType): keyof Pick<Preferences, 'inAppReminders' | 'inAppSubscription' | 'inAppAccount'> {
  if (type === 'reminder') return 'inAppReminders'
  if (type === 'subscription') return 'inAppSubscription'
  return 'inAppAccount'
}

/** Insert an in-app notification if the user's preference allows that type. */
export async function notify(
  db: D1Database,
  input: {
    userId: string
    workspaceId?: string | null
    type: NotificationType
    title: string
    body: string
    link?: string | null
    dedupeKey?: string | null
  },
): Promise<void> {
  const prefs = await db
    .prepare('SELECT in_app_reminders, in_app_subscription, in_app_account FROM user_preferences WHERE user_id = ?')
    .bind(input.userId)
    .first<{ in_app_reminders: number; in_app_subscription: number; in_app_account: number }>()
  if (prefs) {
    const column = preferenceColumnFor(input.type)
    const allowed =
      column === 'inAppReminders'
        ? prefs.in_app_reminders
        : column === 'inAppSubscription'
          ? prefs.in_app_subscription
          : prefs.in_app_account
    if (!allowed) return
  }
  await db
    .prepare(
      `INSERT OR IGNORE INTO notifications (id, user_id, workspace_id, type, title, body, link, dedupe_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      input.userId,
      input.workspaceId ?? null,
      input.type,
      input.title.slice(0, 160),
      input.body.slice(0, 600),
      input.link ?? null,
      input.dedupeKey ?? null,
      Date.now(),
    )
    .run()
}

/**
 * Turn due reminders into in-app notifications. Each reminder notifies a user
 * at most once (enforced by a unique dedupe key). No email is sent here.
 */
export async function syncDueReminders(
  db: D1Database,
  workspaceId: string,
): Promise<void> {
  const now = Date.now()
  const since = now - 30 * 24 * 60 * 60 * 1000
  const due = await db
    .prepare(
      `SELECT id, title, due_at FROM reminders
       WHERE workspace_id = ? AND status = 'pending' AND due_at <= ? AND due_at >= ?
       ORDER BY due_at ASC LIMIT 25`,
    )
    .bind(workspaceId, now, since)
    .all<{ id: string; title: string; due_at: number }>()
  if (!due.results.length) return
  const members = await db
    .prepare(
      `SELECT m.user_id FROM workspace_members m
       JOIN user_preferences p ON p.user_id = m.user_id
       JOIN users u ON u.id = m.user_id
       WHERE m.workspace_id = ? AND u.status = 'active' AND p.in_app_reminders = 1`,
    )
    .bind(workspaceId)
    .all<{ user_id: string }>()
  if (!members.results.length) return
  const statements: D1PreparedStatement[] = []
  for (const reminder of due.results) {
    for (const member of members.results) {
      statements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO notifications (id, user_id, workspace_id, type, title, body, link, dedupe_key, created_at)
             VALUES (?, ?, ?, 'reminder', ?, ?, '/app/reminders', ?, ?)`,
          )
          .bind(
            crypto.randomUUID(),
            member.user_id,
            workspaceId,
            `Reminder due: ${reminder.title}`.slice(0, 160),
            'This follow-up reminder is due. Open it to mark it complete or postpone it.',
            `reminder-due:${reminder.id}`,
            now,
          ),
      )
    }
  }
  for (let i = 0; i < statements.length; i += 50) {
    await db.batch(statements.slice(i, i + 50))
  }
}

export async function unreadNotificationCount(
  db: D1Database,
  userId: string,
): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL')
    .bind(userId)
    .first<{ n: number }>()
  return row?.n ?? 0
}

export async function logAdminAudit(
  db: D1Database,
  admin: AccountRow,
  action: string,
  targetType: string,
  targetId: string | null,
  details?: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO admin_audit_logs (id, admin_user_id, admin_email, admin_name, action, target_type, target_id, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      admin.id,
      admin.email,
      admin.name,
      action,
      targetType,
      targetId,
      details?.slice(0, 500) ?? null,
      Date.now(),
    )
    .run()
}

export function clientIp(c: Context): string {
  return (
    c.req.header('cf-connecting-ip') ||
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  )
}

const RATE_WINDOW = 10 * 60 * 1000

/**
 * Fixed-window rate limit backed by D1. Returns whether the request is allowed.
 * Fails open only if the limiter itself errors, so a limiter outage never takes
 * down sign-in or the app.
 */
export async function consumeRateLimit(
  db: D1Database,
  bucket: string,
  identifier: string,
  limit: number,
  windowMs = RATE_WINDOW,
): Promise<{ allowed: boolean; retryAfterSeconds: number; remaining: number }> {
  try {
    const now = Date.now()
    const windowStart = Math.floor(now / windowMs) * windowMs
    const key = `${bucket}:${identifier}:${windowStart}`
    const row = await db
      .prepare(
        `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(key) DO UPDATE SET count = count + 1
         RETURNING count, window_start`,
      )
      .bind(key, windowStart)
      .first<{ count: number; window_start: number }>()
    if (Math.random() < 0.02) {
      await db
        .prepare('DELETE FROM rate_limits WHERE window_start < ?')
        .bind(now - 24 * 60 * 60 * 1000)
        .run()
    }
    const count = row?.count ?? 1
    return {
      allowed: count <= limit,
      retryAfterSeconds: Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000)),
      remaining: Math.max(0, limit - count),
    }
  } catch {
    return { allowed: true, retryAfterSeconds: 0, remaining: 0 }
  }
}

export function mapActivity(row: {
  id: string
  entity_type: string
  entity_id: string | null
  action: string
  summary: string
  actor_name: string | null
  created_at: number
}): Activity {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    action: row.action,
    summary: row.summary,
    actorName: row.actor_name,
    createdAt: row.created_at,
  }
}

export type ReminderRow = {
  id: string
  workspace_id: string
  proposal_id: string | null
  title: string
  notes: string | null
  due_at: number
  status: ReminderStatus
  source: ReminderSource
  completed_at: number | null
  email_sent_at: number | null
  created_at: number
  updated_at: number
  proposal_title?: string | null
  client_name?: string | null
}

export function mapReminder(row: ReminderRow): Reminder {
  return {
    id: row.id,
    proposalId: row.proposal_id,
    proposalTitle: row.proposal_title ?? null,
    clientName: row.client_name ?? null,
    title: row.title,
    notes: row.notes,
    dueAt: row.due_at,
    status: row.status,
    source: row.source,
    completedAt: row.completed_at,
    emailSentAt: row.email_sent_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function mapPreferences(row: {
  in_app_reminders: number
  in_app_subscription: number
  in_app_account: number
  product_emails: number
  timezone: string | null
  updated_at: number
}): Preferences {
  return {
    inAppReminders: Boolean(row.in_app_reminders),
    inAppSubscription: Boolean(row.in_app_subscription),
    inAppAccount: Boolean(row.in_app_account),
    productEmails: Boolean(row.product_emails),
    timezone: row.timezone,
    updatedAt: row.updated_at,
  }
}

/** Core middleware factory bound to an authentication function. */
export function createCore(authenticate: Authenticate) {
  const requireAuth: MiddlewareHandler<AppContext> = async (c, next) => {
    if (!c.env.DB) {
      return c.json(
        { error: 'QuotePing is still being set up. Please try again later.', code: 'setup' },
        503,
      )
    }
    const fbUser = await authenticate(c.req.raw, c.env)
    if (!fbUser) {
      return c.json({ error: 'Sign in required.', code: 'unauthenticated' }, 401)
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      const origin = appOrigin(c.req.raw, c.env)
      if (!origin || !isSameOriginRequest(c.req.raw, origin)) {
        return c.json(
          { error: 'Cross-origin request refused.', code: 'forbidden_origin' },
          403,
        )
      }
    }
    await ensureSchema(c.env.DB)
    const account = await syncAccount(c.env.DB, fbUser, c.env)
    if (account.status !== 'active') {
      return c.json(
        {
          error: 'This account is suspended. Contact support if you believe this is a mistake.',
          code: 'account_suspended',
        },
        403,
      )
    }
    const resolved = await resolveWorkspace(c.env.DB, account)
    c.set('fbUser', fbUser)
    c.set('account', account)
    c.set('db', c.env.DB)
    c.set('workspace', resolved.workspace)
    c.set('workspaceRole', resolved.role)
    c.set('plan', resolved.plan)
    c.set('workspacePlanStatus', resolved.status)
    c.set('workspaceInterval', resolved.interval)
    await next()
  }

  const requireAdmin: MiddlewareHandler<AppContext> = async (c, next) => {
    const account = c.get('account')
    if (!account || account.role !== 'admin' || account.status !== 'active') {
      return c.json({ error: 'Admin access required.', code: 'forbidden' }, 403)
    }
    await next()
  }

  return { requireAuth, requireAdmin, authenticate }
}
