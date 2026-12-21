import {
  getUsage,
  mapActivity,
  mapReminder,
  syncDueReminders,
  type App,
  type ReminderRow,
} from '../core'
import { PLANS } from '../../shared/plans'
import { PROPOSAL_STATUSES, type DashboardData, type ProposalStatus } from '../../shared/types'
import { expireProposals } from './proposals'

export function registerDashboardRoutes(app: App): void {
  app.get('/api/dashboard', async (c) => {
    const db = c.get('db')
    const workspace = c.get('workspace')
    const plan = c.get('plan')
    await expireProposals(db, workspace.id)
    await syncDueReminders(db, workspace.id)
    const now = Date.now()
    const nowDate = new Date(now)
    const todayStart = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate())

    const [statsRow, reminderCounts, recent, upcoming, usage] = await Promise.all([
      db
        .prepare(
          `SELECT
             COUNT(*) AS total,
             COALESCE(SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END), 0) AS draft,
             COALESCE(SUM(CASE WHEN status IN ('sent','viewed') THEN 1 ELSE 0 END), 0) AS open,
             COALESCE(SUM(CASE WHEN status = 'accepted' THEN 1 ELSE 0 END), 0) AS accepted,
             COALESCE(SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected,
             COALESCE(SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END), 0) AS expired,
             COALESCE(SUM(CASE WHEN currency = 'USD' AND status != 'draft' THEN amount_cents ELSE 0 END), 0) AS total_value,
             COALESCE(SUM(CASE WHEN currency = 'USD' AND status = 'accepted' THEN amount_cents ELSE 0 END), 0) AS accepted_value,
             COALESCE(SUM(CASE WHEN currency = 'USD' AND status IN ('sent','viewed') THEN amount_cents ELSE 0 END), 0) AS open_value,
             COALESCE(SUM(CASE WHEN currency != 'USD' THEN 1 ELSE 0 END), 0) AS other_currency,
             COALESCE(SUM(CASE WHEN status IN ('sent','viewed') AND follow_up_date IS NOT NULL THEN 1 ELSE 0 END), 0) AS pending_followups,
             COALESCE(SUM(CASE WHEN status IN ('sent','viewed') AND follow_up_date IS NOT NULL AND follow_up_date < ? THEN 1 ELSE 0 END), 0) AS overdue_followups
           FROM proposals WHERE workspace_id = ?`,
        )
        .bind(todayStart, workspace.id)
        .first<Record<string, number>>(),
      db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending,
             COALESCE(SUM(CASE WHEN status = 'pending' AND due_at < ? THEN 1 ELSE 0 END), 0) AS overdue,
             COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed
           FROM reminders WHERE workspace_id = ?`,
        )
        .bind(now, workspace.id)
        .first<{ pending: number; overdue: number; completed: number }>(),
      db
        .prepare(
          `SELECT id, entity_type, entity_id, action, summary, actor_name, created_at
           FROM activities WHERE workspace_id = ? ORDER BY created_at DESC, id DESC LIMIT 8`,
        )
        .bind(workspace.id)
        .all<Parameters<typeof mapActivity>[0]>(),
      db
        .prepare(
          `SELECT r.*, p.title AS proposal_title, c.name AS client_name
           FROM reminders r
           LEFT JOIN proposals p ON p.id = r.proposal_id
           LEFT JOIN clients c ON c.id = p.client_id
           WHERE r.workspace_id = ? AND r.status = 'pending'
           ORDER BY r.due_at ASC LIMIT 5`,
        )
        .bind(workspace.id)
        .all<ReminderRow>(),
      getUsage(db, workspace.id, plan),
    ])

    const s = statsRow ?? {}
    const num = (key: string) => Number(s[key] ?? 0)
    const accepted = num('accepted')
    const rejected = num('rejected')
    const decided = accepted + rejected
    const conversionRate = decided > 0 ? Math.round((accepted / decided) * 1000) / 10 : null

    const stats = {
      totalProposals: num('total'),
      draftProposals: num('draft'),
      openProposals: num('open'),
      acceptedProposals: accepted,
      rejectedProposals: rejected,
      expiredProposals: num('expired'),
      pendingFollowUps: num('pending_followups'),
      overdueFollowUps: num('overdue_followups'),
      pendingReminders: reminderCounts?.pending ?? 0,
      overdueReminders: reminderCounts?.overdue ?? 0,
      completedReminders: reminderCounts?.completed ?? 0,
      totalValueCents: num('total_value'),
      acceptedValueCents: num('accepted_value'),
      openValueCents: num('open_value'),
      conversionRate,
      otherCurrencyProposals: num('other_currency'),
    }

    let advanced: DashboardData['advanced'] = null
    if (PLANS[plan].features.advancedAnalytics) {
      const monthStart = (offset: number) =>
        Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - offset, 1)
      const rangeStart = monthStart(5)
      const [byStatusRows, monthlyRows, decisionRow, topClientsRows] = await Promise.all([
        db
          .prepare(
            `SELECT status, COUNT(*) AS n,
                    COALESCE(SUM(CASE WHEN currency = 'USD' THEN amount_cents ELSE 0 END), 0) AS value
             FROM proposals WHERE workspace_id = ? AND status != 'draft' GROUP BY status`,
          )
          .bind(workspace.id)
          .all<{ status: ProposalStatus; n: number; value: number }>(),
        db
          .prepare(
            `SELECT strftime('%Y-%m', created_at / 1000, 'unixepoch') AS month,
                    COUNT(*) AS proposals,
                    COALESCE(SUM(CASE WHEN currency = 'USD' THEN amount_cents ELSE 0 END), 0) AS value,
                    COALESCE(SUM(CASE WHEN currency = 'USD' AND status = 'accepted' THEN amount_cents ELSE 0 END), 0) AS accepted_value
             FROM proposals WHERE workspace_id = ? AND created_at >= ?
             GROUP BY month ORDER BY month ASC`,
          )
          .bind(workspace.id, rangeStart)
          .all<{ month: string; proposals: number; value: number; accepted_value: number }>(),
        db
          .prepare(
            `SELECT AVG(decided_at - sent_at) AS avg_ms FROM proposals
             WHERE workspace_id = ? AND decided_at IS NOT NULL AND sent_at IS NOT NULL AND decided_at >= sent_at`,
          )
          .bind(workspace.id)
          .first<{ avg_ms: number | null }>(),
        db
          .prepare(
            `SELECT p.client_id AS client_id, COALESCE(c.name, 'Unassigned client') AS name,
                    COUNT(*) AS proposals,
                    COALESCE(SUM(CASE WHEN p.currency = 'USD' THEN p.amount_cents ELSE 0 END), 0) AS value,
                    COALESCE(SUM(CASE WHEN p.currency = 'USD' AND p.status = 'accepted' THEN p.amount_cents ELSE 0 END), 0) AS accepted_value
             FROM proposals p LEFT JOIN clients c ON c.id = p.client_id
             WHERE p.workspace_id = ? AND p.status != 'draft'
             GROUP BY p.client_id ORDER BY value DESC LIMIT 5`,
          )
          .bind(workspace.id)
          .all<{ client_id: string | null; name: string; proposals: number; value: number; accepted_value: number }>(),
      ])

      const byStatusMap = new Map(byStatusRows.results.map((row) => [row.status, row]))
      const byStatus = PROPOSAL_STATUSES.filter((status) => status !== 'draft').map((status) => ({
        status,
        count: byStatusMap.get(status)?.n ?? 0,
        valueCents: Number(byStatusMap.get(status)?.value ?? 0),
      }))

      const monthlyMap = new Map(monthlyRows.results.map((row) => [row.month, row]))
      const monthly = []
      for (let offset = 5; offset >= 0; offset--) {
        const key = new Date(monthStart(offset)).toISOString().slice(0, 7)
        const row = monthlyMap.get(key)
        monthly.push({
          month: key,
          proposals: row?.proposals ?? 0,
          valueCents: Number(row?.value ?? 0),
          acceptedValueCents: Number(row?.accepted_value ?? 0),
        })
      }

      const totalReminders = stats.pendingReminders + stats.completedReminders
      advanced = {
        avgAcceptedValueCents: accepted > 0 ? Math.round(stats.acceptedValueCents / accepted) : null,
        winRate: conversionRate,
        avgDecisionDays:
          decisionRow?.avg_ms && decisionRow.avg_ms > 0
            ? Math.round((decisionRow.avg_ms / 86_400_000) * 10) / 10
            : null,
        byStatus,
        monthly,
        topClients: topClientsRows.results.map((row) => ({
          clientId: row.client_id,
          name: row.name,
          proposals: row.proposals,
          valueCents: Number(row.value),
          acceptedValueCents: Number(row.accepted_value),
        })),
        reminderCompletionRate:
          totalReminders > 0 ? Math.round((stats.completedReminders / totalReminders) * 1000) / 10 : null,
      }
    }

    const data: DashboardData = {
      stats,
      recentActivity: recent.results.map(mapActivity),
      upcomingReminders: upcoming.results.map(mapReminder),
      advanced,
      plan,
      usage,
    }
    return c.json(data)
  })
}
