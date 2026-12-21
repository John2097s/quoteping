/**
 * D1 schema and forward-only migrations.
 * Every statement is idempotent so concurrent isolates can boot safely.
 */

export const MIGRATIONS: { version: number; statements: string[] }[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        sub TEXT NOT NULL UNIQUE,
        email TEXT,
        name TEXT,
        picture TEXT,
        email_verified INTEGER NOT NULL DEFAULT 0,
        profile_edited INTEGER NOT NULL DEFAULT 0,
        role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
        role_source TEXT NOT NULL DEFAULT 'manual' CHECK (role_source IN ('manual','env')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
        active_workspace_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        suspended_at INTEGER,
        suspended_reason TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS users_created ON users(created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS users_email ON users(email)`,
      `CREATE INDEX IF NOT EXISTS users_status ON users(status)`,

      `CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS workspaces_owner ON workspaces(owner_user_id)`,

      `CREATE TABLE IF NOT EXISTS workspace_members (
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('owner','member')),
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (workspace_id, user_id)
      )`,
      `CREATE INDEX IF NOT EXISTS workspace_members_user ON workspace_members(user_id)`,

      `CREATE TABLE IF NOT EXISTS team_invites (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','revoked')),
        invited_by_user_id TEXT,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        accepted_at INTEGER,
        accepted_by_user_id TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS team_invites_workspace ON team_invites(workspace_id, status)`,

      `CREATE TABLE IF NOT EXISTS user_preferences (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        in_app_reminders INTEGER NOT NULL DEFAULT 1,
        in_app_subscription INTEGER NOT NULL DEFAULT 1,
        in_app_account INTEGER NOT NULL DEFAULT 1,
        product_emails INTEGER NOT NULL DEFAULT 0,
        timezone TEXT,
        updated_at INTEGER NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        email TEXT,
        company TEXT,
        phone TEXT,
        notes TEXT,
        created_by_user_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS clients_workspace_updated ON clients(workspace_id, updated_at DESC, id DESC)`,
      `CREATE INDEX IF NOT EXISTS clients_workspace_name ON clients(workspace_id, name COLLATE NOCASE)`,

      `CREATE TABLE IF NOT EXISTS proposals (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        description TEXT,
        amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
        currency TEXT NOT NULL DEFAULT 'USD',
        issue_date INTEGER NOT NULL,
        expiration_date INTEGER,
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','viewed','accepted','rejected','expired')),
        follow_up_date INTEGER,
        notes TEXT,
        sent_at INTEGER,
        viewed_at INTEGER,
        decided_at INTEGER,
        created_by_user_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS proposals_workspace_updated ON proposals(workspace_id, updated_at DESC, id DESC)`,
      `CREATE INDEX IF NOT EXISTS proposals_workspace_status ON proposals(workspace_id, status)`,
      `CREATE INDEX IF NOT EXISTS proposals_workspace_followup ON proposals(workspace_id, follow_up_date)`,
      `CREATE INDEX IF NOT EXISTS proposals_client ON proposals(client_id)`,

      `CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        proposal_id TEXT REFERENCES proposals(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        notes TEXT,
        due_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
        source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','auto')),
        completed_at INTEGER,
        email_sent_at INTEGER,
        created_by_user_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS reminders_workspace_due ON reminders(workspace_id, status, due_at)`,
      `CREATE INDEX IF NOT EXISTS reminders_proposal ON reminders(proposal_id)`,

      `CREATE TABLE IF NOT EXISTS email_templates (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('first_followup','friendly_reminder','second_followup','final_followup')),
        name TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        updated_by_user_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE (workspace_id, kind)
      )`,

      `CREATE TABLE IF NOT EXISTS activities (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        user_id TEXT,
        actor_name TEXT,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        action TEXT NOT NULL,
        summary TEXT NOT NULL,
        metadata TEXT,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS activities_workspace_created ON activities(workspace_id, created_at DESC, id DESC)`,
      `CREATE INDEX IF NOT EXISTS activities_entity ON activities(workspace_id, entity_type, entity_id, created_at DESC)`,

      `CREATE TABLE IF NOT EXISTS billing_customers (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        workspace_id TEXT NOT NULL,
        stripe_customer_id TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        plan TEXT NOT NULL CHECK (plan IN ('pro','business')),
        interval TEXT NOT NULL CHECK (interval IN ('month','year')),
        status TEXT NOT NULL CHECK (status IN ('incomplete','incomplete_expired','trialing','active','past_due','canceled','unpaid','paused')),
        stripe_customer_id TEXT,
        stripe_price_id TEXT,
        unit_amount_cents INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'usd',
        current_period_start INTEGER,
        current_period_end INTEGER,
        cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
        canceled_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS subscriptions_workspace ON subscriptions(workspace_id, updated_at DESC)`,
      `CREATE INDEX IF NOT EXISTS subscriptions_user ON subscriptions(user_id, updated_at DESC)`,
      `CREATE INDEX IF NOT EXISTS subscriptions_customer ON subscriptions(stripe_customer_id)`,

      `CREATE TABLE IF NOT EXISTS payment_events (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        workspace_id TEXT,
        subscription_id TEXT,
        stripe_customer_id TEXT,
        type TEXT NOT NULL CHECK (type IN ('payment_succeeded','payment_failed','refund','subscription_change')),
        amount_cents INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'usd',
        status TEXT NOT NULL,
        plan TEXT,
        interval TEXT,
        description TEXT NOT NULL,
        occurred_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS payment_events_user ON payment_events(user_id, occurred_at DESC)`,
      `CREATE INDEX IF NOT EXISTS payment_events_customer ON payment_events(stripe_customer_id)`,

      `CREATE TABLE IF NOT EXISTS stripe_events (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        processed_at INTEGER NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        workspace_id TEXT,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        link TEXT,
        read_at INTEGER,
        dedupe_key TEXT,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS notifications_user_created ON notifications(user_id, created_at DESC, id DESC)`,
      `CREATE INDEX IF NOT EXISTS notifications_user_unread ON notifications(user_id, read_at)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe ON notifications(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL`,

      `CREATE TABLE IF NOT EXISTS support_messages (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        subject TEXT NOT NULL,
        category TEXT NOT NULL,
        message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        resolved_at INTEGER,
        resolved_by_user_id TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS support_status_created ON support_messages(status, created_at DESC)`,

      `CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        admin_user_id TEXT NOT NULL,
        admin_email TEXT,
        admin_name TEXT,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT,
        details TEXT,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS admin_audit_created ON admin_audit_logs(created_at DESC)`,

      `CREATE TABLE IF NOT EXISTS rate_limits (
        key TEXT PRIMARY KEY,
        window_start INTEGER NOT NULL,
        count INTEGER NOT NULL
      )`,

      `CREATE TABLE IF NOT EXISTS email_deliveries (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        user_id TEXT,
        reminder_id TEXT,
        proposal_id TEXT,
        client_id TEXT,
        kind TEXT NOT NULL,
        to_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        provider TEXT NOT NULL,
        provider_message_id TEXT,
        status TEXT NOT NULL CHECK (status IN ('sent','failed')),
        error TEXT,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS email_deliveries_workspace ON email_deliveries(workspace_id, created_at DESC)`,
    ],
  },
]

const ready = new WeakMap<D1Database, Promise<void>>()

export function ensureSchema(db: D1Database): Promise<void> {
  let pending = ready.get(db)
  if (!pending) {
    pending = migrate(db).catch((error) => {
      ready.delete(db)
      throw error
    })
    ready.set(db, pending)
  }
  return pending
}

async function migrate(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at INTEGER NOT NULL
      )`,
    )
    .run()
  const applied = await db
    .prepare('SELECT version FROM schema_migrations')
    .all<{ version: number }>()
  const done = new Set(applied.results.map((row) => row.version))
  for (const migration of MIGRATIONS) {
    if (done.has(migration.version)) continue
    // Table and index creation are idempotent, so a concurrent isolate that
    // applied the same version first does not cause an error.
    await db.batch(migration.statements.map((sql) => db.prepare(sql)))
    await db
      .prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)')
      .bind(migration.version, Date.now())
      .run()
  }
}
