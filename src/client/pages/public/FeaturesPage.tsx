import { Link } from '../../router'
import { useDocumentTitle } from '../../hooks'
import { Icon } from '../../ui/icons'
import { PLANS, PLAN_ORDER, formatUsd } from '../../../shared/plans'
import { CtaBand, PageHero } from './shared'
import { FEATURE_SECTIONS } from './content'
import { MiniDemo } from './LandingPage'

export function FeaturesPage() {
  useDocumentTitle('Features — Clients, proposals and follow-ups in one place')

  return (
    <>
      <PageHero
        eyebrow="Features"
        title="Everything you need to win the follow-up"
        lead="QuotePing is a focused workspace for your client list, proposal pipeline and follow-up reminders. Here is exactly what each part does, and which plan includes it."
      >
        <Link to="/register" className="btn btn-primary btn-lg">
          Start free
          <Icon name="arrowRight" size={17} />
        </Link>
        <Link to="/pricing" className="btn btn-secondary btn-lg">
          Compare plans
        </Link>
      </PageHero>

      <section className="section-tight" aria-label="Jump to a feature">
        <div className="container">
          <nav className="feature-jumps" aria-label="Feature sections">
            {FEATURE_SECTIONS.map((section) => (
              <a key={section.id} href={`#${section.id}`} className="chip">
                <Icon name={section.icon} size={14} />
                {section.eyebrow}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="section features-section" aria-label="Feature details">
        <div className="container">
          <div className="feature-rows">
            {FEATURE_SECTIONS.map((section, index) => (
              <article
                key={section.id}
                id={section.id}
                className={`feature-row${index % 2 === 1 ? ' is-reversed' : ''}`}
              >
                <div className="feature-copy">
                  <span className="feature-kicker">
                    <Icon name={section.icon} size={15} />
                    {section.eyebrow}
                  </span>
                  <h2>{section.title}</h2>
                  <p>{section.text}</p>
                  <ul className="check-list">
                    {section.points.map((point) => (
                      <li key={point}>
                        <Icon name="check" size={15} />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="feature-visual">
                  <MiniDemo demo={section.demo} />
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section landing-pricing" aria-labelledby="features-plans-title">
        <div className="container">
          <div className="section-head is-center">
            <p className="eyebrow">Plans at a glance</p>
            <h2 id="features-plans-title">Pick the plan that fits your pipeline</h2>
            <p className="section-lead">
              All prices are in USD. Every plan starts with the same core workspace — paid plans
              raise the limits and unlock automation and team tools.
            </p>
          </div>
          <div className="plans-grid">
            {PLAN_ORDER.map((planId) => {
              const plan = PLANS[planId]
              return (
                <article key={planId} className={`plan-card${planId === 'pro' ? ' is-featured' : ''}`}>
                  {planId === 'pro' ? <span className="plan-flag">Most popular</span> : null}
                  <h3 className="plan-name">{plan.name}</h3>
                  <p className="plan-tagline">{plan.tagline}</p>
                  <div className="plan-price">
                    <strong>{formatUsd(plan.priceMonthlyUsd * 100)}</strong>
                    <span>{plan.priceMonthlyUsd === 0 ? 'forever' : '/ month'}</span>
                  </div>
                  <p className="plan-price-note">
                    {plan.priceYearlyUsd > 0
                      ? `or ${formatUsd(plan.priceYearlyUsd * 100)} per year`
                      : 'No credit card needed'}
                  </p>
                  <ul className="plan-list">
                    {plan.highlights.map((item) => (
                      <li key={item}>
                        <Icon name="check" size={15} />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <Link to={`/pricing`} className={`btn btn-block ${planId === 'pro' ? 'btn-primary' : 'btn-secondary'}`}>
                    See {plan.name} details
                  </Link>
                </article>
              )
            })}
          </div>
          <p className="plans-note">
            Limits are enforced on the server. If you reach a Free limit, QuotePing stops the extra
            record and shows upgrade options — existing data stays.
          </p>
        </div>
      </section>

      <CtaBand
        title="See your whole pipeline in one place."
        text="Create a free workspace in under a minute. Add a client, create your first proposal, and set a follow-up so it does not get lost."
      />
    </>
  )
}
