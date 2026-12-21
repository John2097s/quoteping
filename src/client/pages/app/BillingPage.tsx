import { useEffect, useState } from 'react'
import { Link, useLocation } from '../../router'
import { api, errorMessage, isApiError } from '../../api'
import { useAsync, useDocumentTitle } from '../../hooks'
import { useSession } from '../../session'
import {
  Badge,
  Banner,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PageHeader,
  Skeleton,
  useToast,
} from '../../ui'
import {
  formatDate,
  formatDateTime,
  formatMoney,
  subscriptionStatusLabel,
  subscriptionStatusTone,
} from '../../format'
import {
  PLANS,
  formatUsd,
  type BillingInterval,
  type PaidPlanId,
} from '../../../shared/plans'
import type { BillingData, PaymentRecord } from '../../../shared/types'

function paymentTone(payment: PaymentRecord): 'green' | 'red' | 'amber' | 'slate' {
  switch (payment.type) {
    case 'payment_succeeded':
      return 'green'
    case 'payment_failed':
      return 'red'
    case 'refund':
      return 'amber'
    default:
      return 'slate'
  }
}

function BillingSkeleton() {
  return (
    <div className="stack" aria-hidden="true">
      <div className="skeleton-lines">
        <span className="skeleton" style={{ width: 240, height: 28 }} />
        <span className="skeleton" style={{ width: 360, height: 12 }} />
      </div>
      <div className="billing-grid">
        <div className="card card-pad skeleton-lines">
          <span className="skeleton" style={{ width: '35%', height: 18 }} />
          <span className="skeleton" style={{ width: '60%', height: 13 }} />
          <span className="skeleton" style={{ width: '90%', height: 13 }} />
          <span className="skeleton" style={{ width: '45%', height: 36, marginTop: 8 }} />
        </div>
        <div className="card card-pad skeleton-lines">
          <span className="skeleton" style={{ width: '45%', height: 16 }} />
          <span className="skeleton" style={{ width: '100%', height: 13 }} />
          <span className="skeleton" style={{ width: '100%', height: 13 }} />
        </div>
      </div>
    </div>
  )
}

export function BillingPage() {
  useDocumentTitle('Billing and plan')
  const { query } = useLocation()
  const { session, refresh } = useSession()
  const toast = useToast()
  const checkout = query.get('checkout')

  const { data, setData, loading, error, reload } = useAsync<BillingData>(
    (signal) => api<BillingData>('/api/billing', { signal }),
    [],
  )
  const [interval, setIntervalChoice] = useState<BillingInterval>('month')
  const [busy, setBusy] = useState<string | null>(null)
  const [pollCount, setPollCount] = useState(0)

  const plan = data?.plan ?? 'free'
  const awaitingConfirmation = checkout === 'success' && plan === 'free'

  // After Stripe Checkout, plan activation waits for the verified webhook.
  // Re-check a few times so the page updates without a manual refresh.
  useEffect(() => {
    if (!awaitingConfirmation) return
    if (pollCount >= 10) return
    const timer = window.setTimeout(() => {
      setPollCount((count) => count + 1)
      reload()
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [awaitingConfirmation, pollCount, reload])

  // When the plan flips to paid, refresh the session so the sidebar matches.
  useEffect(() => {
    if (checkout === 'success' && data && data.plan !== 'free') {
      void refresh()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkout, data?.plan])

  const workspace = session?.workspace
  const isOwner = Boolean(workspace?.isOwner)

  async function startCheckout(target: PaidPlanId) {
    if (busy) return
    setBusy(target)
    try {
      const result = await api<{ url: string }>('/api/billing/checkout', {
        method: 'POST',
        body: { plan: target, interval },
      })
      if (!result.url) throw new Error('The payment provider did not return a checkout link.')
      window.location.assign(result.url)
    } catch (err) {
      if (isApiError(err) && err.code === 'use_portal') {
        toast.error(err.message)
        reload()
      } else {
        toast.error(errorMessage(err))
      }
      setBusy(null)
    }
  }

  async function openPortal() {
    if (busy) return
    setBusy('portal')
    try {
      const result = await api<{ url: string }>('/api/billing/portal', { method: 'POST' })
      if (!result.url) throw new Error('The payment provider did not return a billing portal link.')
      window.location.assign(result.url)
    } catch (err) {
      toast.error(errorMessage(err))
      setBusy(null)
    }
  }

  if (loading && !data) return <BillingSkeleton />
  if (error && !data) {
    return (
      <div className="stack">
        <PageHeader title="Billing & plan" />
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      </div>
    )
  }
  if (!data) return null

  const planInfo = PLANS[data.plan]
  const subscription = data.subscription
  const activeSubscription =
    subscription && (subscription.status === 'active' || subscription.status === 'trialing')
  const limits = data.usage.limits
  const rows = [
    { label: 'Proposals', used: data.usage.proposals, limit: limits.proposals },
    { label: 'Clients', used: data.usage.clients, limit: limits.clients },
    { label: 'Team members', used: data.usage.members, limit: limits.members },
  ]

  return (
    <div className="stack">
      <PageHeader
        title="Billing & plan"
        subtitle="Your current plan, usage and payment history. Plan changes take effect only after Stripe confirms them with a verified webhook."
      />

      {checkout === 'cancelled' ? (
        <Banner tone="warning" title="Checkout was cancelled">
          No payment was taken and your plan did not change. You can upgrade whenever you are ready.
        </Banner>
      ) : null}

      {checkout === 'success' ? (
        data.plan !== 'free' ? (
          <Banner tone="success" title={`Your ${planInfo.name} plan is active`}>
            Stripe confirmed your subscription. Thank you for upgrading.
          </Banner>
        ) : pollCount >= 10 ? (
          <Banner
            tone="warning"
            title="Still waiting for Stripe to confirm your subscription"
            action={
              <Button variant="secondary" size="sm" icon="refresh" onClick={() => { setPollCount(0); reload() }}>
                Check again
              </Button>
            }
          >
            If you completed payment, the plan will switch as soon as Stripe sends the confirmed
            subscription event. No paid features are enabled before that. This is expected if the
            webhook endpoint is not configured on this deployment.
          </Banner>
        ) : (
          <Banner tone="info" title="Checkout complete — waiting for Stripe to confirm">
            This page checks again every few seconds. Your plan changes only when the verified
            Stripe webhook arrives, never before.
          </Banner>
        )
      ) : null}

      {!data.configured ? (
        <Banner tone="warning" title="Payments are not connected on this deployment">
          Stripe keys and price IDs are not set, so checkout and the billing portal are off. No
          charge can be made and paid plans cannot be activated. The Free plan works normally. See
          the project README for the required environment values.
        </Banner>
      ) : !data.webhookConfigured ? (
        <Banner tone="warning" title="Stripe webhooks are not fully configured">
          Checkout can start, but plans activate only when Stripe sends a verified webhook. Set
          STRIPE_WEBHOOK_SECRET and add the webhook endpoint in Stripe before taking real payments.
        </Banner>
      ) : null}

      <div className="billing-grid">
        <div className="stack">
          <section className="card card-pad" aria-labelledby="current-plan-title">
            <div className="card-head">
              <div>
                <h2 id="current-plan-title" className="card-title">
                  Current plan
                </h2>
                <p className="card-sub">Plan for “{workspace?.name || 'this workspace'}”.</p>
              </div>
              <Badge tone={data.plan === 'business' ? 'violet' : data.plan === 'pro' ? 'blue' : 'slate'}>
                {planInfo.name}
              </Badge>
            </div>

            <div className="plan-summary">
              <div>
                <span className="plan-summary-price">
                  {formatUsd(
                    data.plan === 'free'
                      ? 0
                      : subscription?.interval === 'year'
                        ? PLANS[data.plan].priceYearlyUsd * 100
                        : PLANS[data.plan].priceMonthlyUsd * 100,
                  )}
                  <small>
                    {data.plan === 'free'
                      ? 'forever'
                      : subscription?.interval === 'year'
                        ? '/ year'
                        : '/ month'}
                  </small>
                </span>
                <p className="card-sub">{planInfo.tagline}</p>
              </div>
              {subscription ? (
                <div className="row wrap gap-8">
                  <Badge tone={subscriptionStatusTone(subscription.status)}>
                    {subscriptionStatusLabel(subscription.status)}
                  </Badge>
                  {subscription.cancelAtPeriodEnd ? <Badge tone="amber">Cancels at period end</Badge> : null}
                </div>
              ) : (
                <Badge tone="slate">Free plan · no card needed</Badge>
              )}
            </div>

            {subscription ? (
              <dl className="kv kv-grid mt-16">
                <div className="kv-row">
                  <dt>Billing interval</dt>
                  <dd>{subscription.interval === 'year' ? 'Yearly' : 'Monthly'}</dd>
                </div>
                <div className="kv-row">
                  <dt>Subscription price</dt>
                  <dd>
                    {formatMoney(subscription.amountCents, subscription.currency)}{' '}
                    {subscription.interval === 'year' ? 'per year' : 'per month'}
                  </dd>
                </div>
                <div className="kv-row">
                  <dt>
                    {subscription.cancelAtPeriodEnd
                      ? 'Access ends'
                      : subscription.status === 'canceled'
                        ? 'Ended on'
                        : 'Current period ends'}
                  </dt>
                  <dd>{formatDate(subscription.currentPeriodEnd, 'Not available')}</dd>
                </div>
                <div className="kv-row">
                  <dt>Last verified update</dt>
                  <dd>{formatDateTime(subscription.updatedAt)}</dd>
                </div>
              </dl>
            ) : (
              <p className="card-sub mt-12">
                You are on Free: up to {limits.proposals} proposals, {limits.clients} clients and{' '}
                {limits.templates} email templates. Paid plans are activated only by Stripe.
              </p>
            )}

            {!isOwner ? (
              <p className="info-note mt-16">
                <Icon name="info" size={15} />
                <span>
                  You are a member of this workspace. Only the workspace owner can change the plan
                  or open the billing portal.
                </span>
              </p>
            ) : activeSubscription || data.plan !== 'free' ? (
              <div className="billing-actions mt-16">
                <Button
                  variant="primary"
                  icon="external"
                  loading={busy === 'portal'}
                  disabled={!data.portalAvailable || busy !== null}
                  onClick={() => void openPortal()}
                >
                  Manage billing in Stripe
                </Button>
                <p className="field-hint">
                  {data.portalAvailable
                    ? 'Change plan, switch between monthly and yearly, update your payment method, cancel, or download invoices in the Stripe billing portal.'
                    : 'The billing portal becomes available after your first paid checkout creates a Stripe customer.'}
                </p>
              </div>
            ) : null}
          </section>

          {data.plan === 'free' && isOwner ? (
            <section className="card card-pad" aria-labelledby="upgrade-title">
              <div className="card-head">
                <div>
                  <h2 id="upgrade-title" className="card-title">
                    Upgrade your workspace
                  </h2>
                  <p className="card-sub">
                    Secure checkout by Stripe. Prices in USD. Cancel any time from the billing
                    portal.
                  </p>
                </div>
                <div className="billing-toggle" role="group" aria-label="Billing interval">
                  <button
                    type="button"
                    className="billing-option"
                    aria-pressed={interval === 'month'}
                    onClick={() => setIntervalChoice('month')}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    className="billing-option"
                    aria-pressed={interval === 'year'}
                    onClick={() => setIntervalChoice('year')}
                  >
                    Yearly
                    <span className="save-pill">Save 2 months</span>
                  </button>
                </div>
              </div>

              <div className="upgrade-grid">
                {(['pro', 'business'] as PaidPlanId[]).map((planId) => {
                  const info = PLANS[planId]
                  const price = interval === 'year' ? info.priceYearlyUsd : info.priceMonthlyUsd
                  return (
                    <article
                      key={planId}
                      className={`upgrade-card${planId === 'pro' ? ' is-featured' : ''}`}
                    >
                      <div className="row between gap-8">
                        <h3>{info.name}</h3>
                        {planId === 'pro' ? <Badge tone="blue">Most popular</Badge> : null}
                      </div>
                      <p className="upgrade-price">
                        {formatUsd(price * 100)}
                        <small>{interval === 'year' ? '/ year' : '/ month'}</small>
                      </p>
                      <p className="card-sub">{info.tagline}</p>
                      <ul className="plan-list">
                        {info.highlights.map((item) => (
                          <li key={item}>
                            <Icon name="check" size={15} />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                      <Button
                        variant={planId === 'pro' ? 'primary' : 'secondary'}
                        block
                        icon="card"
                        loading={busy === planId}
                        disabled={!data.configured || busy !== null}
                        onClick={() => void startCheckout(planId)}
                      >
                        {data.configured
                          ? `Upgrade to ${info.name}`
                          : `${info.name} — payments not connected`}
                      </Button>
                      {!data.configured ? (
                        <p className="field-hint">
                          Stripe is not configured on this deployment, so this button is disabled.
                        </p>
                      ) : null}
                    </article>
                  )
                })}
              </div>
              <p className="field-hint mt-12">
                To switch between Pro and Business, or move between monthly and yearly billing,
                use the billing portal after your first upgrade. Paid features turn on only after
                Stripe confirms your subscription.
              </p>
            </section>
          ) : null}

          <section className="card card-pad" aria-labelledby="billing-history-title">
            <div className="card-head">
              <div>
                <h2 id="billing-history-title" className="card-title">
                  Billing history
                </h2>
                <p className="card-sub">
                  Payments, refunds and subscription changes confirmed by Stripe webhooks. These
                  records are read-only.
                </p>
              </div>
            </div>
            {data.payments.length === 0 ? (
              <EmptyState icon="card" title="No billing events yet">
                When Stripe confirms a payment, renewal, refund or subscription change for your
                account, it appears here with its date and amount.
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <caption className="sr-only">Billing history</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Description</th>
                      <th scope="col">Type</th>
                      <th scope="col" className="num">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.payments.map((payment) => (
                      <tr key={payment.id}>
                        <td className="nowrap">{formatDate(payment.occurredAt)}</td>
                        <td>
                          <span className="cell-main cell-soft">{payment.description}</span>
                          {payment.plan ? (
                            <span className="cell-sub">
                              {PLANS[payment.plan].name}
                              {payment.interval ? ` · ${payment.interval === 'year' ? 'Yearly' : 'Monthly'}` : ''}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <Badge tone={paymentTone(payment)}>
                            {payment.type === 'payment_succeeded'
                              ? 'Payment'
                              : payment.type === 'payment_failed'
                                ? 'Failed'
                                : payment.type === 'refund'
                                  ? 'Refund'
                                  : 'Subscription'}
                          </Badge>
                        </td>
                        <td className="num nowrap">
                          {formatMoney(payment.amountCents, payment.currency || 'USD')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="stack">
          <section className="card card-pad" aria-labelledby="billing-usage-title">
            <h2 id="billing-usage-title" className="card-title">
              Plan usage
            </h2>
            <div className="usage-list mt-12">
              {rows.map((row) => (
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
                        className={`usage-fill${row.used >= row.limit ? ' is-full' : ''}`}
                        style={{ width: `${Math.min(100, Math.round((row.used / Math.max(1, row.limit)) * 100))}%` }}
                      />
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
            <p className="field-hint mt-12">
              {planInfo.name} includes {planInfo.highlights[0]?.toLowerCase()}. Limits are checked
              on the server for every request.
            </p>
          </section>

          <section className="card card-pad" aria-labelledby="billing-secure-title">
            <h2 id="billing-secure-title" className="card-title">
              <Icon name="shield" size={16} /> Secure payments
            </h2>
            <ul className="check-list mt-12">
              <li>
                <Icon name="check" size={15} />
                <span>Card details go directly to Stripe. QuotePing never sees or stores them.</span>
              </li>
              <li>
                <Icon name="check" size={15} />
                <span>Checkout pages are hosted by Stripe on its own domain.</span>
              </li>
              <li>
                <Icon name="check" size={15} />
                <span>Plan changes come only from webhooks with a valid Stripe signature.</span>
              </li>
              <li>
                <Icon name="check" size={15} />
                <span>QuotePing does not simulate or fake successful payments.</span>
              </li>
            </ul>
            <p className="field-hint mt-12">
              Billing questions? <Link to="/contact" className="link">Contact support</Link>.
            </p>
          </section>
        </aside>
      </div>
    </div>
  )
}
