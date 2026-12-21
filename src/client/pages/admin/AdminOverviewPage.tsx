import { api, errorMessage } from '../../api'
import { formatMoney, percent, type Tone } from '../../format'
import { useAsync, useDocumentTitle } from '../../hooks'
import { Link } from '../../router'
import {
  Badge,
  Banner,
  Button,
  ErrorState,
  Icon,
  PageHeader,
  Skeleton,
  type IconName,
} from '../../ui'
import type { AdminOverview, SystemHealth } from '../../../shared/types'
import { AdminAuditTable, type AdminPageProps } from './shared'

type HealthItem = {
  name: string
  description: string
  ok: boolean
  okLabel?: string
  badLabel?: string
  badTone?: Tone
}

function healthItems(health: SystemHealth): HealthItem[] {
  return [
    {
      name: 'Database (D1)',
      description: 'Primary storage for accounts, workspaces, clients, proposals and reminders.',
      ok: health.database === 'ok',
      okLabel: 'OK',
      badLabel: 'Error',
      badTone: 'red',
    },
    {
      name: 'Authentication — Freebuff sign-in',
      description: 'Native OpenID Connect sign-in. Without it, hosted sign-in is unavailable.',
      ok: health.authConfigured,
    },
    {
      name: 'Stripe secret key',
      description: 'Server-side key used to create Checkout sessions and billing portal links.',
      ok: health.stripeSecret,
    },
    {
      name: 'Stripe webhook secret',
      description: 'Verifies webhook signatures. Subscription state changes only from verified Stripe events.',
      ok: health.stripeWebhookSecret,
    },
    {
      name: 'Stripe price — Pro monthly',
      description: 'Price ID for Pro with monthly billing ($9 per month).',
      ok: health.stripePrices.proMonthly,
    },
    {
      name: 'Stripe price — Pro yearly',
      description: 'Price ID for Pro with yearly billing ($90 per year).',
      ok: health.stripePrices.proYearly,
    },
    {
      name: 'Stripe price — Business monthly',
      description: 'Price ID for Business with monthly billing ($19 per month).',
      ok: health.stripePrices.businessMonthly,
    },
    {
      name: 'Stripe price — Business yearly',
      description: 'Price ID for Business with yearly billing ($190 per year).',
      ok: health.stripePrices.businessYearly,
    },
    {
      name: 'Email delivery (Resend)',
      description: 'Sends follow-up emails and team invites on explicit action. In-app notifications work without it.',
      ok: health.email,
    },
    {
      name: 'Admin allowlist',
      description: 'ADMIN_SUBS lists the Freebuff account IDs that receive the admin role.',
      ok: health.adminAllowlist,
    },
  ]
}

function OverviewSkeleton() {
  return (
    <div className="adm-stack" role="status" aria-live="polite">
      <span className="sr-only">Loading admin overview…</span>
      <div className="kpi-grid" aria-hidden="true">
        {Array.from({ length: 8 }).map((_, index) => (
          <div className="kpi" key={index}>
            <Skeleton width={96} height={10} />
            <Skeleton width={110} height={24} />
            <Skeleton width="80%" height={10} />
          </div>
        ))}
      </div>
      <div className="adm-overview-grid" aria-hidden="true">
        <div className="card card-pad skeleton-lines">
          <Skeleton width={180} height={14} />
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} width="100%" height={26} />
          ))}
        </div>
        <div className="card card-pad skeleton-lines">
          <Skeleton width={160} height={14} />
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} width="100%" height={30} />
          ))}
        </div>
      </div>
      <div className="card card-pad skeleton-lines" aria-hidden="true">
        <Skeleton width={200} height={14} />
        <Skeleton width="100%" height={120} />
      </div>
    </div>
  )
}

export function AdminOverviewPage(_props: AdminPageProps) {
  useDocumentTitle('Admin overview')
  const { data, loading, error, reload } = useAsync<AdminOverview>(
    (signal) => api<AdminOverview>('/api/admin/overview', { signal }),
    [],
  )

  const kpis: {
    label: string
    value: string
    sub: string
    icon: IconName
    tone: 'blue' | 'green' | 'violet' | 'amber' | 'slate'
  }[] = data
    ? [
        {
          label: 'Total users',
          value: data.totals.users.toLocaleString('en-US'),
          sub: `${data.totals.admins} admin${data.totals.admins === 1 ? '' : 's'} · ${data.totals.suspendedUsers} suspended`,
          icon: 'users',
          tone: 'blue',
        },
        {
          label: 'New registrations',
          value: data.totals.newUsers30d.toLocaleString('en-US'),
          sub: `Last 30 days · ${data.totals.newUsers7d} in the last 7 days`,
          icon: 'trending',
          tone: 'green',
        },
        {
          label: 'Active subscriptions',
          value: data.totals.activeSubscriptions.toLocaleString('en-US'),
          sub: `${data.totals.trialing} trialing · ${data.totals.pastDue} past due`,
          icon: 'card',
          tone: 'violet',
        },
        {
          label: 'Monthly recurring revenue',
          value: formatMoney(data.totals.mrrCents, 'USD'),
          sub: `Annual run rate: ${formatMoney(data.totals.arrCents, 'USD')}`,
          icon: 'chart',
          tone: 'blue',
        },
        {
          label: 'Paid workspaces',
          value: data.totals.paidWorkspaces.toLocaleString('en-US'),
          sub: 'On an active Pro or Business plan',
          icon: 'crown',
          tone: 'green',
        },
        {
          label: 'Free workspaces',
          value: data.totals.freeWorkspaces.toLocaleString('en-US'),
          sub: 'Without an active paid plan',
          icon: 'layers',
          tone: 'slate',
        },
        {
          label: 'Open support messages',
          value: data.totals.openSupport.toLocaleString('en-US'),
          sub: 'Waiting in the support inbox',
          icon: 'inbox',
          tone: 'amber',
        },
        {
          label: 'Suspended users',
          value: data.totals.suspendedUsers.toLocaleString('en-US'),
          sub: 'Blocked from using the app',
          icon: 'lock',
          tone: 'amber',
        },
      ]
    : []

  const distribution = data
    ? [
        { key: 'free', label: 'Free', count: data.distribution.free, tone: 'free' },
        { key: 'proMonthly', label: 'Pro — monthly', count: data.distribution.proMonthly, tone: 'pro' },
        { key: 'proYearly', label: 'Pro — yearly', count: data.distribution.proYearly, tone: 'pro' },
        {
          key: 'businessMonthly',
          label: 'Business — monthly',
          count: data.distribution.businessMonthly,
          tone: 'business',
        },
        {
          key: 'businessYearly',
          label: 'Business — yearly',
          count: data.distribution.businessYearly,
          tone: 'business',
        },
      ]
    : []
  const totalWorkspaces = distribution.reduce((sum, row) => sum + row.count, 0)
  const health = data ? healthItems(data.health) : []
  const healthyCount = health.filter((item) => item.ok).length

  return (
    <div className="adm-stack">
      <PageHeader
        title="Admin overview"
        subtitle="Platform activity, verified revenue and system health."
      >
        <Button
          variant="secondary"
          icon="refresh"
          loading={loading && Boolean(data)}
          onClick={reload}
        >
          Refresh
        </Button>
      </PageHeader>

      {!data && loading ? <OverviewSkeleton /> : null}

      {!data && error ? (
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      ) : null}

      {data ? (
        <>
          {error ? (
            <Banner tone="error" title="Could not refresh the overview">
              {errorMessage(error)}
            </Banner>
          ) : null}

          <section className="kpi-grid" aria-label="Key metrics">
            {kpis.map((kpi) => (
              <article className={`kpi kpi-${kpi.tone}`} key={kpi.label}>
                <span className="kpi-label">
                  <Icon name={kpi.icon} size={15} />
                  {kpi.label}
                </span>
                <span className="kpi-value">{kpi.value}</span>
                <span className="kpi-sub">{kpi.sub}</span>
              </article>
            ))}
          </section>

          <Banner tone="info" title="Revenue data comes from verified payment records">
            Monthly recurring revenue and active subscription counts use verified Stripe subscription
            records only. When payments are not connected, they show $0 and 0.
          </Banner>

          <div className="adm-overview-grid">
            <section className="card card-pad" aria-labelledby="adm-distribution-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="adm-distribution-title">
                    Subscription distribution
                  </h2>
                  <p className="card-sub">
                    {totalWorkspaces} workspace{totalWorkspaces === 1 ? '' : 's'} · paid counts include
                    active and trialing subscriptions
                  </p>
                </div>
              </div>
              {totalWorkspaces === 0 ? (
                <p className="adm-empty-inline">No workspaces exist yet.</p>
              ) : (
                <ul className="adm-bars">
                  {distribution.map((row) => {
                    const share = totalWorkspaces > 0 ? (row.count / totalWorkspaces) * 100 : 0
                    return (
                      <li className="adm-bar-row" key={row.key}>
                        <div className="adm-bar-head">
                          <span className="adm-bar-label">{row.label}</span>
                          <span className="adm-bar-value">
                            {row.count} workspace{row.count === 1 ? '' : 's'} · {percent(share, 1)}
                          </span>
                        </div>
                        <div className="adm-bar-track" aria-hidden="true">
                          <div
                            className={`adm-bar-fill is-${row.tone}`}
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
              <p className="adm-note">
                <Icon name="info" size={14} />
                A workspace is on a paid plan only while its subscription status is active or trialing.
              </p>
            </section>

            <section className="card card-pad" aria-labelledby="adm-health-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="adm-health-title">
                    System health
                  </h2>
                  <p className="card-sub">Which capabilities are configured on this deployment</p>
                </div>
                <Badge tone={healthyCount === health.length ? 'green' : 'amber'}>
                  {healthyCount} of {health.length} ready
                </Badge>
              </div>
              <ul className="adm-health-list">
                {health.map((item) => (
                  <li className="adm-health-row" key={item.name}>
                    <div>
                      <span className="adm-health-name">{item.name}</span>
                      <p className="adm-health-desc">{item.description}</p>
                    </div>
                    <Badge tone={item.ok ? 'green' : (item.badTone ?? 'amber')}>
                      {item.ok ? (item.okLabel ?? 'Configured') : (item.badLabel ?? 'Not configured')}
                    </Badge>
                  </li>
                ))}
              </ul>
              <p className="adm-note">
                <Icon name="lock" size={14} />
                Secret values are never shown here. Only whether each setting is present.
              </p>
            </section>
          </div>

          <section className="card card-pad" aria-labelledby="adm-recent-audit-title">
            <div className="card-head">
              <div>
                <h2 className="card-title" id="adm-recent-audit-title">
                  Recent admin activity
                </h2>
                <p className="card-sub">The latest privileged actions on this deployment</p>
              </div>
              <Link to="/admin/audit-logs" className="btn btn-secondary btn-sm">
                View all audit logs
                <Icon name="arrowRight" size={14} />
              </Link>
            </div>
            <AdminAuditTable logs={data.recentAudit} caption="Recent admin activity" />
          </section>
        </>
      ) : null}
    </div>
  )
}
