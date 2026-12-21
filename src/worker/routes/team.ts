import { appOrigin } from '../auth'
import {
  consumeRateLimit,
  logActivity,
  notify,
  type App,
} from '../core'
import { emailConfigured, sendEmail } from '../email'
import { HttpError, planLimit, readJsonBody } from '../errors'
import {
  parsePositiveInt,
  rejectUnknownKeys,
  requiredEmail,
} from '../validate'
import { PLANS } from '../../shared/plans'
import type { InviteInfo, TeamData, TeamInvite, TeamMember } from '../../shared/types'

const INVITE_TTL = 7 * 24 * 60 * 60 * 1000

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function randomToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

type InviteRow = {
  id: string
  workspace_id: string
  email: string
  status: 'pending' | 'accepted' | 'revoked'
  created_at: number
  expires_at: number
}

function inviteStatus(invite: { status: string; expires_at: number }, now = Date.now()) {
  if (invite.status === 'pending' && invite.expires_at <= now) return 'expired' as const
  return invite.status as 'pending' | 'accepted' | 'revoked' | 'expired'
}

async function loadInviteByToken(db: D1Database, token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null
  const hash = await sha256Hex(token)
  return db
    .prepare(
      `SELECT i.id, i.workspace_id, i.email, i.status, i.created_at, i.expires_at,
              w.name AS workspace_name, w.owner_user_id
       FROM team_invites i JOIN workspaces w ON w.id = i.workspace_id
       WHERE i.token_hash = ?`,
    )
    .bind(hash)
    .first<InviteRow & { workspace_name: string; owner_user_id: string }>()
}

export function registerTeamRoutes(app: App): void {
  app.get('/api/team', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const workspaceRole = c.get('workspaceRole')
    const plan = c.get('plan')
    const account = c.get('account')
    const now = Date.now()
    const [memberRows, inviteRows] = await Promise.all([
      db
        .prepare(
          `SELECT m.user_id, m.role, m.joined_at, u.name, u.email
           FROM workspace_members m JOIN users u ON u.id = m.user_id
           WHERE m.workspace_id = ?
           ORDER BY CASE WHEN m.role = 'owner' THEN 0 ELSE 1 END, m.joined_at ASC`,
        )
        .bind(workspace.id)
        .all<{ user_id: string; role: 'owner' | 'member'; joined_at: number; name: string | null; email: string | null }>(),
      db
        .prepare(
          `SELECT id, email, status, created_at, expires_at FROM team_invites
           WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 25`,
        )
        .bind(workspace.id)
        .all<InviteRow>(),
    ])
    const members: TeamMember[] = memberRows.results.map((row) => ({
      userId: row.user_id,
      name: row.name,
      email: row.email,
      role: row.role,
      joinedAt: row.joined_at,
      isYou: row.user_id === account.id,
    }))
    const invites: TeamInvite[] = inviteRows.results.map((row) => ({
      id: row.id,
      email: row.email,
      status: inviteStatus(row, now),
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    }))
    const data: TeamData = {
      allowed: PLANS[plan].features.teamManagement,
      plan,
      maxMembers: PLANS[plan].limits.members,
      memberCount: members.length,
      pendingInvites: invites.filter((invite) => invite.status === 'pending').length,
      members,
      invites,
      isOwner: workspaceRole === 'owner',
      workspaceName: workspace.name,
    }
    return c.json(data)
  })

  app.post('/api/team/invites', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const workspaceRole = c.get('workspaceRole')
    const plan = c.get('plan')
    const account = c.get('account')
    if (!PLANS[plan].features.teamManagement) {
      throw planLimit('Team members and shared workspaces are available on the Business plan.', 'business')
    }
    if (workspaceRole !== 'owner') {
      throw new HttpError(403, 'Only the workspace owner can invite team members.', 'owner_only')
    }
    const body = await readJsonBody(c)
    rejectUnknownKeys(body, ['email'])
    const email = requiredEmail(body.email, 'Invite email')
    const limited = await consumeRateLimit(db, 'team-invite', account.id, 20, 60 * 60 * 1000)
    if (!limited.allowed) {
      throw new HttpError(429, 'Too many invites in the last hour. Please try again later.', 'rate_limited')
    }
    const now = Date.now()
    const maxMembers = PLANS[plan].limits.members
    const [members, pendingRows] = await Promise.all([
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM workspace_members m JOIN users u ON u.id = m.user_id
           WHERE m.workspace_id = ?`,
        )
        .bind(workspace.id)
        .first<{ n: number }>(),
      db
        .prepare("SELECT id, email FROM team_invites WHERE workspace_id = ? AND status = 'pending' AND expires_at > ?")
        .bind(workspace.id, now)
        .all<{ id: string; email: string }>(),
    ])
    const usedSeats = (members?.n ?? 0) + pendingRows.results.length
    if (usedSeats >= maxMembers) {
      throw new HttpError(
        403,
        `The Business plan supports up to ${maxMembers} team members, including the owner. Remove a member or revoke a pending invite to free a seat.`,
        'limit_reached',
      )
    }
    const alreadyMember = await db
      .prepare(
        `SELECT 1 AS ok FROM workspace_members m JOIN users u ON u.id = m.user_id
         WHERE m.workspace_id = ? AND lower(u.email) = ?`,
      )
      .bind(workspace.id, email)
      .first<{ ok: number }>()
    if (alreadyMember) throw new HttpError(409, 'That person is already a member of this workspace.', 'already_member')
    const duplicate = pendingRows.results.find((row) => row.email === email)
    if (duplicate) {
      throw new HttpError(409, 'There is already a pending invite for that email address.', 'invite_exists')
    }

    const token = randomToken()
    const tokenHash = await sha256Hex(token)
    const id = crypto.randomUUID()
    const expiresAt = now + INVITE_TTL
    await db.batch([
      db
        .prepare(
          `INSERT INTO team_invites (id, workspace_id, email, token_hash, status, invited_by_user_id, created_at, expires_at)
           VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`,
        )
        .bind(id, workspace.id, email, tokenHash, account.id, now, expiresAt),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'team', ?, 'team.invited', ?, ?)`,
        )
        .bind(crypto.randomUUID(), workspace.id, account.id, account.name, id, `Invited ${email} to the workspace`, now),
    ])

    const origin = appOrigin(c.req.raw, c.env)
    const inviteUrl = `${origin ?? ''}/invite/${token}`
    let emailSent = false
    if (emailConfigured(c.env)) {
      const result = await sendEmail(c.env, {
        to: email,
        subject: `${account.name || 'A teammate'} invited you to ${workspace.name} on QuotePing`,
        text: `${account.name || 'A teammate'} invited you to join the "${workspace.name}" workspace on QuotePing.

Open this link and sign in with the email address ${email} to accept:
${inviteUrl}

This invite expires on ${new Date(expiresAt).toISOString().slice(0, 10)}. If you were not expecting it, you can ignore this email.`,
      })
      emailSent = result.sent
      await db
        .prepare(
          `INSERT INTO email_deliveries (id, workspace_id, user_id, reminder_id, proposal_id, client_id, kind, to_email, subject, provider, provider_message_id, status, error, created_at)
           VALUES (?, ?, ?, NULL, NULL, NULL, 'team_invite', ?, ?, 'resend', ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          workspace.id,
          account.id,
          email,
          `Invitation to ${workspace.name} on QuotePing`,
          result.id ?? null,
          result.sent ? 'sent' : 'failed',
          result.sent ? null : (result.error ?? 'Unknown error').slice(0, 300),
          Date.now(),
        )
        .run()
    }
    return c.json(
      {
        invite: { id, email, status: 'pending', createdAt: now, expiresAt } satisfies TeamInvite,
        inviteUrl,
        emailSent,
      },
      201,
    )
  })

  app.delete('/api/team/invites/:id', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    if (c.get('workspaceRole') !== 'owner') {
      throw new HttpError(403, 'Only the workspace owner can revoke invites.', 'owner_only')
    }
    const invite = await db
      .prepare("SELECT id, email FROM team_invites WHERE id = ? AND workspace_id = ? AND status = 'pending'")
      .bind(c.req.param('id'), workspace.id)
      .first<{ id: string; email: string }>()
    if (!invite) throw new HttpError(404, 'Pending invite not found.')
    const now = Date.now()
    await db.batch([
      db.prepare("UPDATE team_invites SET status = 'revoked' WHERE id = ? AND workspace_id = ?").bind(invite.id, workspace.id),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'team', ?, 'team.invite_revoked', ?, ?)`,
        )
        .bind(crypto.randomUUID(), workspace.id, account.id, account.name, invite.id, `Revoked the invite for ${invite.email}`, now),
    ])
    return c.json({ ok: true })
  })

  app.delete('/api/team/members/:userId', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    if (c.get('workspaceRole') !== 'owner') {
      throw new HttpError(403, 'Only the workspace owner can remove team members.', 'owner_only')
    }
    const targetId = c.req.param('userId')
    if (targetId === account.id) throw new HttpError(400, 'The workspace owner cannot be removed. Transfer ownership is not supported.')
    const target = await db
      .prepare("SELECT user_id FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND role = 'member'")
      .bind(workspace.id, targetId)
      .first<{ user_id: string }>()
    if (!target) throw new HttpError(404, 'Team member not found.')
    const now = Date.now()
    await db.batch([
      db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?').bind(workspace.id, targetId),
      db
        .prepare('UPDATE users SET active_workspace_id = NULL, updated_at = ? WHERE id = ? AND active_workspace_id = ?')
        .bind(now, targetId, workspace.id),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'team', ?, 'team.member_removed', ?, ?)`,
        )
        .bind(crypto.randomUUID(), workspace.id, account.id, account.name, targetId, 'Removed a team member from the workspace', now),
    ])
    await notify(db, {
      userId: targetId,
      workspaceId: null,
      type: 'team',
      title: `You were removed from ${workspace.name}`,
      body: 'You no longer have access to that workspace. You can continue in your own personal workspace.',
      link: '/app',
      dedupeKey: `team-removed:${workspace.id}:${now}`,
    })
    return c.json({ ok: true })
  })

  app.post('/api/team/leave', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const account = c.get('account')
    if (c.get('workspaceRole') !== 'member') {
      throw new HttpError(400, 'The workspace owner cannot leave their own workspace.')
    }
    const now = Date.now()
    await db.batch([
      db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?').bind(workspace.id, account.id),
      db.prepare('UPDATE users SET active_workspace_id = NULL, updated_at = ? WHERE id = ?').bind(now, account.id),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'team', ?, 'team.member_left', ?, ?)`,
        )
        .bind(crypto.randomUUID(), workspace.id, account.id, account.name, account.id, `${account.name || 'A member'} left the workspace`, now),
    ])
    await notify(db, {
      userId: workspace.owner_user_id,
      workspaceId: workspace.id,
      type: 'team',
      title: 'A team member left your workspace',
      body: `${account.name || 'A team member'} left ${workspace.name}. The seat is free again.`,
      link: '/app/team',
      dedupeKey: `team-left:${workspace.id}:${account.id}:${now}`,
    })
    return c.json({ ok: true })
  })

  app.get('/api/team/invites/:token', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    const invite = await loadInviteByToken(db, c.req.param('token'))
    if (!invite) throw new HttpError(404, 'This invite link is not valid.', 'invite_invalid')
    const status = inviteStatus(invite)
    const now = Date.now()
    let reason: string | null = null
    if (status === 'expired') reason = 'This invite has expired. Ask the workspace owner for a new one.'
    else if (status === 'revoked') reason = 'This invite was revoked by the workspace owner.'
    else if (status === 'accepted') reason = 'This invite was already accepted.'
    else if (!account.email || account.email.toLowerCase() !== invite.email.toLowerCase()) {
      reason = `Sign in with the email address ${invite.email} to accept this invite.`
    } else {
      const plan = await db
        .prepare(
          `SELECT s.plan FROM subscriptions s
           WHERE s.workspace_id = ? AND s.status IN ('active', 'trialing') LIMIT 1`,
        )
        .bind(invite.workspace_id)
        .first<{ plan: string }>()
      if (plan?.plan !== 'business') reason = 'This workspace no longer has an active Business plan, so it cannot add members right now.'
    }
    const info: InviteInfo = {
      workspaceName: invite.workspace_name,
      email: invite.email,
      status,
      expiresAt: invite.expires_at,
      canAccept: reason === null,
      reason,
    }
    void now
    return c.json(info)
  })

  app.post('/api/team/invites/:token/accept', async (c) => {
    const db = c.get('db')
    const account = c.get('account')
    const invite = await loadInviteByToken(db, c.req.param('token'))
    if (!invite) throw new HttpError(404, 'This invite link is not valid.', 'invite_invalid')
    const now = Date.now()
    const status = inviteStatus(invite, now)
    if (status !== 'pending') {
      throw new HttpError(
        409,
        status === 'expired'
          ? 'This invite has expired. Ask the workspace owner for a new one.'
          : 'This invite can no longer be accepted.',
        'invite_unavailable',
      )
    }
    if (!account.email || account.email.toLowerCase() !== invite.email.toLowerCase()) {
      throw new HttpError(
        403,
        `Sign in with the email address ${invite.email} to accept this invite.`,
        'invite_email_mismatch',
      )
    }
      const plan = await db
      .prepare(
        `SELECT plan FROM subscriptions WHERE workspace_id = ? AND status IN ('active', 'trialing') LIMIT 1`,
      )
      .bind(invite.workspace_id)
      .first<{ plan: string }>()
    if (plan?.plan !== 'business') {
      throw planLimit('This workspace needs an active Business plan to add team members.', 'business')
    }
    const existing = await db
      .prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .bind(invite.workspace_id, account.id)
      .first<{ role: string }>()
    if (existing) {
      await db.prepare('UPDATE users SET active_workspace_id = ?, updated_at = ? WHERE id = ?').bind(invite.workspace_id, now, account.id)
      return c.json({ ok: true, workspaceId: invite.workspace_id, workspaceName: invite.workspace_name })
    }
    const count = await db
      .prepare('SELECT COUNT(*) AS n FROM workspace_members WHERE workspace_id = ?')
      .bind(invite.workspace_id)
      .first<{ n: number }>()
    const maxMembers = PLANS.business.limits.members
    if ((count?.n ?? 0) >= maxMembers) {
      throw new HttpError(
        403,
        `This workspace has reached its limit of ${maxMembers} team members.`,
        'limit_reached',
      )
    }
    await db.batch([
      db
        .prepare("INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)")
        .bind(invite.workspace_id, account.id, now),
      db
        .prepare("UPDATE team_invites SET status = 'accepted', accepted_at = ?, accepted_by_user_id = ? WHERE id = ?")
        .bind(now, account.id, invite.id),
      db.prepare('UPDATE users SET active_workspace_id = ?, updated_at = ? WHERE id = ?').bind(invite.workspace_id, now, account.id),
      db
        .prepare(
          `INSERT INTO activities (id, workspace_id, user_id, actor_name, entity_type, entity_id, action, summary, created_at)
           VALUES (?, ?, ?, ?, 'team', ?, 'team.joined', ?, ?)`,
        )
        .bind(crypto.randomUUID(), invite.workspace_id, account.id, account.name, account.id, `${account.name || 'A new member'} joined the workspace`, now),
    ])
    await notify(db, {
      userId: account.id,
      workspaceId: invite.workspace_id,
      type: 'team',
      title: `You joined ${invite.workspace_name}`,
      body: 'You now share this workspace with the team. Clients, proposals and reminders here are visible to all members.',
      link: '/app',
      dedupeKey: `team-joined:${invite.workspace_id}:${now}`,
    })
    await notify(db, {
      userId: invite.owner_user_id,
      workspaceId: invite.workspace_id,
      type: 'team',
      title: 'A new member joined your workspace',
      body: `${account.name || 'A new member'} accepted your invite to ${invite.workspace_name}.`,
      link: '/app/team',
      dedupeKey: `team-owner-joined:${invite.id}`,
    })
    return c.json({ ok: true, workspaceId: invite.workspace_id, workspaceName: invite.workspace_name })
  })
}

export { parsePositiveInt }
