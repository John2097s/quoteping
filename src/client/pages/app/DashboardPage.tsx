import { Link } from '../../router'
import { useSession } from '../../session'
import { api, errorMessage } from '../../api'
import { useAsync } from '../../hooks'
import { useDocumentTitle } from '../../hooks'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PageHeader,
  Skeleton,
} from '../../ui'
import {
  formatCompactMoney,
  formatDate,
  formatDateTime,
  formatMoney,
  percent,
  timeAgo,
} from '../../format'
import { PLANS } from '../../../shared/plans'
import type { Activity, DashboardData, Reminder } from '../../../shared/types'
import { ListSkeleton } from './shared'

function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number)
  if (!year || !month) return key
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', {
    month: 'short',
    timeZone: 'UTC',
  })
}

function activityIcon(activity: Activity) {
  if (activity.entityType === 'client') return 'users' as const
  if (activity.entityType === 'reminder' || activity.entityType === 'email') return 'clock' as const
  if (activity.entityType === 'template') return 'message' as const
  if (activity.entityType === 'team') return 'layers' as const
  return 'file' as const
}

function ReminderLine({ reminder }: { reminder: Reminder }) {
  const overdue = reminder.dueAt < Date.now() && reminder.status === 'pending'
  return (
    <li className="reminder-line">
      <span className={`reminder-dot${overdue ? ' is-overdue' : ''}`} aria-hidden="true">
        <Icon name={overdue ? 'alert' : 'clock'} size={14} />
      </span>
      <div className="reminder-line-text">
        <Link to="/app/reminders" className="reminder-line-title">
          {reminder.title}
        </Link>
        <span className="reminder-line-meta">
          {overdue ? 'Overdue · ' : ''}
          {formatDateTime(reminder.dueAt)}
          {reminder.clientName ? ` · ${reminder.clientName}` : ''}
        </span>
      </div>
      {reminder.source === 'auto' ? <Badge tone="blue">Auto</Badge> : null}
    </li>
  )
}

function DashboardSkeleton() {
  return (
    <div className="stack" aria-hidden="true">
      <div className="skeleton-lines">
        <span className="skeleton" style={{ width: 260, height: 30 }} />
        <span className="skeleton" style={{ width: 380, height: 13 }} />
      </div>
      <div className="dash-kpis">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="kpi">
            <Skeleton width="55%" height={11} />
            <span className="skeleton" style={{ width: '42%', height: 26, marginTop: 8 }} />
            <Skeleton width="70%" height={10} />
          </div>
        ))}
      </div>
      <div className="dash-grid">
        <div className="card card-pad">
          <ListSkeleton rows={5} />
        </div>
        <div className="card card-pad">
          <ListSkeleton rows={4} />
        </div>
      </div>
    </div>
  )
}

export function DashboardPage() {
  useDocumentTitle('Dashboard')
  const { session } = useSession()
  const { data, loading, error, reload } = useAsync<DashboardData>(
    (signal) => api<DashboardData>('/api/dashboard', { signal }),
    [],
  )

  if (loading && !data) return <DashboardSkeleton />
  if (error && !data) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      </>
    )
  }
  if (!data) return null

  const { stats, recentActivity, upcomingReminders, advanced, usage } = data
  const plan = PLANS[data.plan]
  const workspace = session?.workspace
  const firstName = session?.user?.name?.split(' ')[0]
  const usagePercent = (value: number, limit: number | null) =>
    limit === null ? 0 : Math.min(100, Math.round((value / Math.max(1, limit)) * 100))
  const monthMax = advanced ? Math.max(1, ...advanced.monthly.map((month) => month.valueCents)) : 1

  return (
    <div className="stack dash">
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : 'Dashboard'}
        subtitle="Here is what needs your attention today."
      >
        <Link to="/app/proposals/new" className="btn btn-primary">
          <Icon name="plus" size={16} />
          <span>New proposal</span>
        </Link>
        <Link to="/app/clients" className="btn btn-secondary">
          <Icon name="users" size={16} />
          <span>Clients</span>
        </Link>
      </PageHeader>

      <section aria-label="Key numbers" className="dash-kpis">
        <div className="kpi kpi-blue">
          <span className="kpi-label">
            <Icon name="file" size={14} /> Total proposals
          </span>
          <span className="kpi-value">{stats.totalProposals}</span>
          <span className="kpi-sub">
            {stats.draftProposals} draft{stats.draftProposals === 1 ? '' : 's'} · {stats.expiredProposals} expired
          </span>
        </div>
        <div className="kpi kpi-blue">
          <span className="kpi-label">
            <Icon name="send" size={14} /> Open proposals
          </span>
          <span className="kpi-value">{stats.openProposals}</span>
          <span className="kpi-sub">{formatMoney(stats.openValueCents)} awaiting a decision</span>
        </div>
        <div className="kpi kpi-green">
          <span className="kpi-label">
            <Icon name="check" size={14} /> Accepted
          </span>
          <span className="kpi-value">{stats.acceptedProposals}</span>
          <span className="kpi-sub">{formatMoney(stats.acceptedValueCents)} won</span>
        </div>
        <div className="kpi kpi-amber">
          <span className="kpi-label">
            <Icon name="x" size={14} /> Rejected
          </span>
          <span className="kpi-value">{stats.rejectedProposals}</span>
          <span className="kpi-sub">{stats.expiredProposals} expired without a decision</span>
        </div>
        <div className="kpi kpi-violet">
          <span className="kpi-label">
            <Icon name="trending" size={14} /> Conversion rate
          </span>
          <span className="kpi-value">{percent(stats.conversionRate)}</span>
          <span className="kpi-sub">Accepted ÷ decided proposals</span>
        </div>
        <div className="kpi kpi-blue">
          <span className="kpi-label">
            <Icon name="chart" size={14} /> Total proposal value
          </span>
          <span className="kpi-value">{formatCompactMoney(stats.totalValueCents)}</span>
          <span className="kpi-sub">
            USD, non-draft proposals
            {stats.otherCurrencyProposals > 0
              ? ` · ${stats.otherCurrencyProposals} other-currency proposal${stats.otherCurrencyProposals === 1 ? '' : 's'} not included`
              : ''}
          </span>
        </div>
        <div className="kpi kpi-amber">
          <span className="kpi-label">
            <Icon name="calendar" size={14} /> Pending follow-ups
          </span>
          <span className="kpi-value">{stats.pendingFollowUps}</span>
          <span className={`kpi-sub${stats.overdueFollowUps > 0 ? ' text-amber' : ''}`}>
            {stats.overdueFollowUps > 0
              ? `${stats.overdueFollowUps} overdue — open proposals past their follow-up date`
              : 'Open proposals with a follow-up date'}
          </span>
        </div>
        <div className="kpi kpi-amber">
          <span className="kpi-label">
            <Icon name="clock" size={14} /> Pending reminders
          </span>
          <span className="kpi-value">{stats.pendingReminders}</span>
          <span className={`kpi-sub${stats.overdueReminders > 0 ? ' text-red' : ''}`}>
            {stats.overdueReminders > 0
              ? `${stats.overdueReminders} overdue · ${stats.completedReminders} completed`
              : `${stats.completedReminders} completed so far`}
          </span>
        </div>
        <div className="kpi kpi-violet">
          <span className="kpi-label">
            <Icon name="target" size={14} /> Next reminder
          </span>
          <span className="kpi-value kpi-value-small">
            {upcomingReminders.length ? formatDate(upcomingReminders[0]!.dueAt) : '—'}
          </span>
          <span className="kpi-sub truncate">
            {upcomingReminders.length ? upcomingReminders[0]!.title : 'Nothing scheduled yet'}
          </span>
        </div>
      </section>

      <div className="dash-grid">
        <div className="stack">
          <section className="card card-pad" aria-labelledby="recent-title">
            <div className="card-head">
              <div>
                <h2 id="recent-title" className="card-title">
                  Recent activity
                </h2>
                <p className="card-sub">The latest changes in this workspace.</p>
              </div>
              <Link to="/app/proposals" className="btn btn-ghost btn-sm">
                View proposals
              </Link>
            </div>
            {recentActivity.length === 0 ? (
              <EmptyState
                icon="sparkles"
                title="Your activity will appear here"
                action={
                  <Link to="/app/proposals/new" className="btn btn-primary btn-sm">
                    Create your first proposal
                  </Link>
                }
              >
                Add a client and a proposal to get started.
              </EmptyState>
            ) : (
              <ul className="activity-list">
                {recentActivity.map((activity) => (
                  <li key={activity.id} className="activity-item">
                    <span className="activity-icon" aria-hidden="true">
                      <Icon name={activityIcon(activity)} size={15} />
                    </span>
                    <div className="activity-text">
                      <p className="activity-summary">{activity.summary}</p>
                      <span className="activity-meta">
                        {activity.actorName ? `${activity.actorName} · ` : ''}
                        {timeAgo(activity.createdAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card card-pad" aria-labelledby="analytics-title">
            <div className="card-head">
              <div>
                <h2 id="analytics-title" className="card-title">
                  {advanced ? 'Pipeline analytics' : 'Advanced analytics'}
                </h2>
                <p className="card-sub">
                  {advanced
                    ? 'Based on your USD proposals. Other currencies are not mixed into totals.'
                    : 'Win-rate trends, monthly pipeline value and your best clients.'}
                </p>
              </div>
              {advanced ? <Badge tone="blue">{plan.name}</Badge> : <Badge tone="slate">Pro feature</Badge>}
            </div>

            {!advanced ? (
              <div className="dash-locked">
                <span className="dash-locked-icon" aria-hidden="true">
                  <Icon name="lock" size={19} />
                </span>
                <div>
                  <h3>See where your pipeline is heading</h3>
                  <p>
                    Advanced analytics adds a six-month value chart, status breakdown, average time to a
                    decision and your top clients by value.
                  </p>
                </div>
                {workspace?.isOwner ? (
                  <Link to="/app/billing" className="btn btn-primary btn-sm">
                    Upgrade to Pro
                  </Link>
                ) : (
                  <span className="muted">Ask the workspace owner to upgrade.</span>
                )}
              </div>
            ) : (
              <div className="analytics">
                <div className="analytics-metrics">
                  <div className="mini-stat">
                    <span>Avg. accepted value</span>
                    <strong>
                      {advanced.avgAcceptedValueCents === null
                        ? '—'
                        : formatMoney(advanced.avgAcceptedValueCents)}
                    </strong>
                  </div>
                  <div className="mini-stat">
                    <span>Avg. time to decision</span>
                    <strong>
                      {advanced.avgDecisionDays === null ? '—' : `${advanced.avgDecisionDays} days`}
                    </strong>
                  </div>
                  <div className="mini-stat">
                    <span>Reminders completed</span>
                    <strong>{percent(advanced.reminderCompletionRate)}</strong>
                  </div>
                </div>

                <h3 className="analytics-subtitle">Proposal value, last 6 months</h3>
                <div className="dash-bars" role="img" aria-label="Proposal value created per month for the last six months">
                  {advanced.monthly.map((month) => (
                    <div key={month.month} className="dash-bar-col">
                      <span className="dash-bar-val">{formatCompactMoney(month.valueCents)}</span>
                      <div className="dash-bar-track">
                        <div
                          className="dash-bar-fill"
                          style={{ height: `${Math.max(4, Math.round((month.valueCents / monthMax) * 100))}%` }}
                        />
                      </div>
                      <span className="dash-bar-label">{monthLabel(month.month)}</span>
                    </div>
                  ))}
                </div>

                <div className="analytics-columns">
                  <div>
                    <h3 className="analytics-subtitle">By status</h3>
                    <ul className="status-bars">
                      {advanced.byStatus.map((row) => (
                        <li key={row.status}>
                          <span className="status-bar-head">
                            <span>{row.status.charAt(0).toUpperCase() + row.status.slice(1)}</span>
                            <span className="num">
                              {row.count} · {formatCompactMoney(row.valueCents)}
                            </span>
                          </span>
                          <span className="status-bar-track">
                            <span
                              className={`status-bar-fill status-bar-${row.status}`}
                              style={{
                                width: `${stats.totalProposals > 0 ? Math.max(2, Math.round((row.count / Math.max(1, stats.totalProposals - stats.draftProposals)) * 100)) : 0}%`,
                              }}
                            />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="analytics-subtitle">Top clients by value</h3>
                    {advanced.topClients.length === 0 ? (
                      <p className="muted">No proposals yet.</p>
                    ) : (
                      <ul className="top-clients">
                        {advanced.topClients.map((client, index) => (
                          <li key={`${client.clientId ?? 'none'}-${index}`}>
                            <span className="top-client-rank">{index + 1}</span>
                            <span className="top-client-name truncate">
                              {client.clientId ? (
                                <Link to={`/app/clients/${client.clientId}`}>{client.name}</Link>
                              ) : (
                                client.name
                              )}
                              <small>
                                {client.proposals} proposal{client.proposals === 1 ? '' : 's'} ·{' '}
                                {formatMoney(client.acceptedValueCents)} won
                              </small>
                            </span>
                            <span className="top-client-value num">{formatMoney(client.valueCents)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card card-pad" aria-labelledby="upcoming-title">
            <div className="card-head">
              <div>
                <h2 id="upcoming-title" className="card-title">
                  Upcoming reminders
                </h2>
                <p className="card-sub">Your next follow-ups, in order.</p>
              </div>
              <Link to="/app/reminders" className="btn btn-ghost btn-sm">
                All reminders
              </Link>
            </div>
            {upcomingReminders.length === 0 ? (
              <EmptyState
                icon="clock"
                title="No reminders scheduled"
                action={
                  <Link to="/app/reminders" className="btn btn-secondary btn-sm">
                    Schedule a reminder
                  </Link>
                }
              >
                Set a date and time so a follow-up never slips.
              </EmptyState>
            ) : (
              <ul className="reminder-lines">
                {upcomingReminders.map((reminder) => (
                  <ReminderLine key={reminder.id} reminder={reminder} />
                ))}
              </ul>
            )}
          </section>

          <section className="card card-pad" aria-labelledby="usage-title">
            <div className="card-head">
              <div>
                <h2 id="usage-title" className="card-title">
                  Plan usage
                </h2>
                <p className="card-sub">
                  {plan.name} plan · {plan.tagline}
                </p>
              </div>
              <Badge tone={data.plan === 'business' ? 'violet' : data.plan === 'pro' ? 'blue' : 'slate'}>
                {plan.name}
              </Badge>
            </div>
            <div className="usage-list">
              {(
                [
                  { label: 'Proposals', used: usage.proposals, limit: usage.limits.proposals },
                  { label: 'Clients', used: usage.clients, limit: usage.limits.clients },
                  { label: 'Team members', used: usage.members, limit: usage.limits.members },
                ] as const
              ).map((row) => (
                <div key={row.label} className="usage-row">
                  <div className="usage-head">
                    <span>{row.label}</span>
                    <span className="num">
                      {row.used} {row.limit === null ? '· Unlimited' : `/ ${row.limit}`}
                    </span>
                  </div>
                  {row.limit !== null ? (
                    <span className="usage-track">
                      <span
                        className={`usage-fill${usagePercent(row.used, row.limit) >= 100 ? ' is-full' : ''}`}
                        style={{ width: `${usagePercent(row.used, row.limit)}%` }}
                      />
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
            {data.plan === 'free' && workspace?.isOwner ? (
              <Link to="/app/billing" className="btn btn-primary btn-block mt-16">
                <Icon name="sparkles" size={15} />
                <span>See Pro and Business plans</span>
              </Link>
            ) : (
              <Link to="/app/billing" className="btn btn-secondary btn-block mt-16">
                Manage plan and billing
              </Link>
            )}
          </section>

          <section className="card card-pad dash-tip" aria-labelledby="tip-title">
            <span className="dash-tip-icon" aria-hidden="true">
              <Icon name="send" size={17} />
            </span>
            <div>
              <h2 id="tip-title" className="card-title">
                Follow up while it is fresh
              </h2>
              <p className="card-sub">
                Most accepted proposals get a polite nudge within a week. Open a reminder or use a
                template to send yours.
              </p>
              <div className="row wrap mt-8">
                <Link to="/app/templates" className="btn btn-secondary btn-sm">
                  Open templates
                </Link>
                <Link to="/app/reminders" className="btn btn-ghost btn-sm">
                  Schedule follow-up
                </Link>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
