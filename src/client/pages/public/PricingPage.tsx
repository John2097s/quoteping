import { useState } from 'react'
import { Link } from '../../router'
import { useSession } from '../../session'
import { api, errorMessage, isApiError } from '../../api'
import { useDocumentTitle } from '../../hooks'
import { Banner, Button, useToast } from '../../ui'
import { Icon } from '../../ui/icons'
import {
  PLANS,
  PLAN_ORDER,
  formatUsd,
  type BillingInterval,
  type PaidPlanId,
  type PlanId,
} from '../../../shared/plans'
import { CtaBand, FaqList, PageHero } from './shared'
import { FAQ_ITEMS } from './content'

type CompareValue = string | boolean

const COMPARISON: { label: string; values: [CompareValue, CompareValue, CompareValue] }[] = [
  { label: 'Proposals', values: ['Up to 5', 'Unlimited', 'Unlimited'] },
  { label: 'Clients', values: ['Up to 10', 'Unlimited', 'Unlimited'] },
  { label: 'Manual follow-up reminders', values: [true, true, true] },
  { label: 'Automated reminder scheduling', values: [false, true, true] },
  { label: 'Email templates', values: ['3 of 4', 'All 4', 'All 4'] },
  { label: 'Basic analytics', values: [true, true, true] },
  { label: 'Advanced analytics', values: [false, true, true] },
  { label: 'CSV export', values: [false, true, true] },
  { label: 'Users per workspace', values: ['1', '1', 'Up to 5'] },
  { label: 'Team management and shared workspace', values: [false, false, true] },
  { label: 'Priority support', values: [false, false, true] },
]

function yearlySaving(planId: PaidPlanId): number {
  const plan = PLANS[planId]
  return plan.priceMonthlyUsd * 12 - plan.priceYearlyUsd
}

export function PricingPage() {
  useDocumentTitle('Pricing — Free, Pro $9/month, Business $19/month')
  const { session } = useSession()
  const toast = useToast()
  const [interval, setInterval] = useState<BillingInterval>('month')
  const [busy, setBusy] = useState<PaidPlanId | null>(null)

  const workspace = session?.workspace
  const signedIn = Boolean(session?.user)
  const paymentsConnected = session?.publicConfig.payments !== false

  async function startCheckout(plan: PaidPlanId) {
    if (busy) return
    setBusy(plan)
    try {
      const result = await api<{ url: string }>('/api/billing/checkout', {
        method: 'POST',
        body: { plan, interval },
      })
      if (!result.url) throw new Error('The payment provider did not return a checkout link.')
      window.location.assign(result.url)
    } catch (error) {
      if (
        isApiError(error) &&
        (error.code === 'stripe_not_configured' || error.code === 'stripe_price_missing')
      ) {
        toast.error(`${error.message} No charge was made. You can keep using the Free plan.`)
      } else if (isApiError(error) && error.code === 'use_portal') {
        toast.error('This workspace already has an active paid plan. Use the billing portal to change it.')
      } else {
        toast.error(errorMessage(error))
      }
      setBusy(null)
    }
  }

  function renderCta(planId: PlanId, featured: boolean) {
    const plan = PLANS[planId]
    const buttonClass = `btn btn-block ${featured ? 'btn-primary' : 'btn-secondary'}`

    if (planId === 'free') {
      if (!signedIn) {
        return (
          <Link to="/register" className={buttonClass}>
            Start free
          </Link>
        )
      }
      if (workspace?.plan === 'free') {
        return (
          <span className={`${buttonClass} pricing-current`} aria-disabled="true">
            Your current plan
          </span>
        )
      }
      return (
        <Link to="/app" className={buttonClass}>
          Open dashboard
        </Link>
      )
    }

    if (!signedIn) {
      return (
        <Link to={`/register?plan=${planId}&interval=${interval}`} className={buttonClass}>
          Start with {plan.name}
        </Link>
      )
    }
    if (!workspace?.isOwner) {
      return (
        <p className="pricing-note-inline">
          Only the workspace owner can change this workspace’s plan.
        </p>
      )
    }
    if (workspace.plan === planId) {
      return (
        <span className={`${buttonClass} pricing-current`} aria-disabled="true">
          Your current plan
        </span>
      )
    }
    if (workspace.plan !== 'free') {
      return (
        <Link to="/app/billing" className={buttonClass}>
          Change plan in billing
        </Link>
      )
    }
    return (
      <Button
        variant={featured ? 'primary' : 'secondary'}
        block
        loading={busy === planId}
        disabled={busy !== null && busy !== planId}
        onClick={() => void startCheckout(planId)}
      >
        Upgrade to {plan.name}
      </Button>
    )
  }

  return (
    <>
      <PageHero
        eyebrow="Pricing"
        title="Simple pricing that grows with your pipeline"
        lead="Start free with real proposal tracking and reminders. Upgrade when you need unlimited records, automated follow-up schedules or a shared team workspace. All prices are in USD."
        center
      />

      <section className="section pricing-section" aria-labelledby="plans-title">
        <div className="container">
          <h2 id="plans-title" className="sr-only">
            Choose a plan
          </h2>

          <div className="pricing-toggle-row">
            <div className="billing-toggle" role="group" aria-label="Billing interval">
              <button
                type="button"
                className="billing-option"
                aria-pressed={interval === 'month'}
                onClick={() => setInterval('month')}
              >
                Monthly
              </button>
              <button
                type="button"
                className="billing-option"
                aria-pressed={interval === 'year'}
                onClick={() => setInterval('year')}
              >
                Yearly
                <span className="save-pill">2 months free</span>
              </button>
            </div>
            <p className="pricing-toggle-note">
              {interval === 'month'
                ? 'Billed month to month. Switch to yearly to save.'
                : 'Billed once a year. Pro saves $18, Business saves $38 compared with monthly.'}
            </p>
          </div>

          {session && !paymentsConnected ? (
            <div className="pricing-payments-note">
              <Banner tone="warning" title="Online checkout is not connected on this deployment yet.">
                No payment can be taken here, and paid plans cannot be activated until Stripe is
                configured. You can use the Free plan in the meantime.
              </Banner>
            </div>
          ) : null}

          <div className="plans-grid pricing-plans">
            {PLAN_ORDER.map((planId) => {
              const plan = PLANS[planId]
              const featured = planId === 'pro'
              const isPaid = planId !== 'free'
              const price = isPaid
                ? interval === 'year'
                  ? plan.priceYearlyUsd
                  : plan.priceMonthlyUsd
                : 0
              const saving = isPaid ? yearlySaving(planId) : 0
              return (
                <article
                  key={planId}
                  className={`plan-card pricing-card${featured ? ' is-featured' : ''}`}
                  aria-labelledby={`plan-${planId}-name`}
                >
                  {featured ? <span className="plan-flag">Most popular</span> : null}
                  <div className="plan-head">
                    <h3 id={`plan-${planId}-name`} className="plan-name">
                      {plan.name}
                    </h3>
                    <p className="plan-tagline">{plan.tagline}</p>
                  </div>
                  <div className="plan-price">
                    <strong>{formatUsd(price * 100)}</strong>
                    <span>
                      {!isPaid ? 'forever' : interval === 'year' ? '/ year' : '/ month'}
                    </span>
                  </div>
                  <p className="plan-price-note">
                    {!isPaid
                      ? 'No credit card needed'
                      : interval === 'year'
                        ? `About ${formatUsd(Math.round((price * 100) / 12))} per month · save ${formatUsd(saving * 100)} a year`
                        : `or ${formatUsd(plan.priceYearlyUsd * 100)} per year · save ${formatUsd(saving * 100)}`}
                  </p>
                  <ul className="plan-list">
                    {plan.highlights.map((item) => (
                      <li key={item}>
                        <Icon name="check" size={15} />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="plan-cta">
                    {renderCta(planId, featured)}
                    {isPaid && signedIn && workspace?.isOwner && workspace.plan === 'free' ? (
                      <p className="pricing-note-inline">
                        Secure checkout by Stripe · billed {interval === 'year' ? 'yearly' : 'monthly'} · cancel any time
                      </p>
                    ) : null}
                  </div>
                </article>
              )
            })}
          </div>

          <p className="pricing-footnote">
            Prices are in USD. Subscriptions renew automatically until canceled in the billing
            portal. Plan changes take effect only after Stripe confirms them. Questions about
            refunds? <Link to="/contact">Contact support</Link>.
          </p>
        </div>
      </section>

      <section className="section compare-section" aria-labelledby="compare-title">
        <div className="container">
          <div className="section-head is-center">
            <p className="eyebrow">Compare plans</p>
            <h2 id="compare-title">What is included in each plan</h2>
            <p className="section-lead">
              Every limit and feature is enforced on the server, so what you see here is what the
              workspace enforces.
            </p>
          </div>
          <div className="table-wrap">
            <table className="data-table compare-table">
              <caption className="sr-only">Feature comparison of Free, Pro and Business plans</caption>
              <thead>
                <tr>
                  <th scope="col">Feature</th>
                  <th scope="col" className="compare-plan-col">
                    Free
                  </th>
                  <th scope="col" className="compare-plan-col">
                    Pro
                  </th>
                  <th scope="col" className="compare-plan-col">
                    Business
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.label}>
                    <th scope="row" className="compare-row-label">
                      {row.label}
                    </th>
                    {row.values.map((value, index) => (
                      <td key={index} className="compare-cell">
                        {typeof value === 'boolean' ? (
                          value ? (
                            <span className="compare-yes">
                              <Icon name="check" size={16} />
                              <span className="sr-only">Included</span>
                            </span>
                          ) : (
                            <span className="compare-no">
                              <span aria-hidden="true">—</span>
                              <span className="sr-only">Not included</span>
                            </span>
                          )
                        ) : (
                          value
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="compare-row-label">
                    Price
                  </th>
                  <td className="compare-cell compare-price">$0</td>
                  <td className="compare-cell compare-price">
                    {interval === 'year' ? '$90 / year' : '$9 / month'}
                  </td>
                  <td className="compare-cell compare-price">
                    {interval === 'year' ? '$190 / year' : '$19 / month'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section pricing-faq-section" aria-labelledby="pricing-faq-title">
        <div className="container faq-layout">
          <div className="faq-aside">
            <p className="eyebrow">Billing questions</p>
            <h2 id="pricing-faq-title">Before you upgrade</h2>
            <p className="section-lead">
              How payments, cancellations and reminders work, in plain language.
            </p>
            <Link to="/faq" className="btn btn-secondary mt-16">
              All questions
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
          <FaqList items={FAQ_ITEMS.slice(4, 7)} defaultOpen={0} />
        </div>
      </section>

      <CtaBand
        title="Start on Free. Upgrade only when it pays for itself."
        text="5 proposals and 10 clients are included on the Free plan, with no time limit and no credit card."
      />
    </>
  )
}
