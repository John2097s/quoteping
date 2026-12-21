import { Link } from '../../router'
import { useSession } from '../../session'
import { useDocumentTitle } from '../../hooks'
import { Icon, LogoMark } from '../../ui/icons'
import { PLANS, PLAN_ORDER, formatUsd } from '../../../shared/plans'
import { CtaBand, FaqList } from './shared'
import {
  BENEFITS,
  FEATURE_SECTIONS,
  LANDING_FAQ,
  PLACEHOLDER_TESTIMONIALS,
} from './content'

function ProductPreview() {
  return (
    <figure className="hero-visual">
      <div className="mock-float mock-float-one" aria-hidden="true">
        <span className="mock-float-icon mock-float-icon-amber">
          <Icon name="clock" size={14} />
        </span>
        <span>
          <strong>Follow-up due today</strong>
          <small>Cedar &amp; Co. · Brand identity</small>
        </span>
      </div>
      <div className="mock-float mock-float-two" aria-hidden="true">
        <span className="mock-float-icon mock-float-icon-green">
          <Icon name="check" size={14} />
        </span>
        <span>
          <strong>Proposal accepted</strong>
          <small>Bright Labs · $1,800</small>
        </span>
      </div>

      <div className="mock">
        <div className="mock-chrome" aria-hidden="true">
          <span className="mock-dots">
            <span />
            <span />
            <span />
          </span>
          <span className="mock-url">quoteping.app/app</span>
          <span className="mock-tag">Product preview</span>
        </div>
        <div className="mock-body">
          <div className="mock-side" aria-hidden="true">
            <div className="mock-side-brand">
              <LogoMark size={18} />
              <span>QuotePing</span>
            </div>
            <div className="mock-side-item is-active">
              <Icon name="dashboard" size={13} /> Dashboard
            </div>
            <div className="mock-side-item">
              <Icon name="users" size={13} /> Clients
            </div>
            <div className="mock-side-item">
              <Icon name="file" size={13} /> Proposals
            </div>
            <div className="mock-side-item">
              <Icon name="clock" size={13} /> Reminders
            </div>
            <div className="mock-side-item">
              <Icon name="message" size={13} /> Templates
            </div>
          </div>
          <div className="mock-main">
            <div className="mock-greet">
              <strong>Good morning, Alex</strong>
              <span className="mock-sample">Sample data</span>
            </div>
            <div className="mock-kpis">
              <div className="mock-kpi">
                <span>Open proposals</span>
                <strong>4</strong>
              </div>
              <div className="mock-kpi">
                <span>Accepted value</span>
                <strong>$24,750</strong>
              </div>
              <div className="mock-kpi">
                <span>Win rate</span>
                <strong>83%</strong>
              </div>
            </div>
            <div className="mock-list">
              <div className="mock-row">
                <div className="mock-row-main">
                  <strong>Website redesign</strong>
                  <small>Northwind Studio · follow up tomorrow</small>
                </div>
                <div className="mock-row-right">
                  <span className="mock-amount">$4,800</span>
                  <span className="mock-badge mock-badge-sent">Sent</span>
                </div>
              </div>
              <div className="mock-row mock-row-highlight">
                <div className="mock-row-main">
                  <strong>Brand identity</strong>
                  <small>Cedar &amp; Co. · follow-up due today</small>
                </div>
                <div className="mock-row-right">
                  <span className="mock-amount">$2,400</span>
                  <span className="mock-badge mock-badge-viewed">Viewed</span>
                </div>
              </div>
              <div className="mock-row">
                <div className="mock-row-main">
                  <strong>Monthly retainer</strong>
                  <small>Bright Labs · decided</small>
                </div>
                <div className="mock-row-right">
                  <span className="mock-amount">$1,800</span>
                  <span className="mock-badge mock-badge-accepted">Accepted</span>
                </div>
              </div>
              <div className="mock-row">
                <div className="mock-row-main">
                  <strong>E-commerce build</strong>
                  <small>Harbor Supply · not sent yet</small>
                </div>
                <div className="mock-row-right">
                  <span className="mock-amount">$6,400</span>
                  <span className="mock-badge mock-badge-draft">Draft</span>
                </div>
              </div>
            </div>
            <div className="mock-reminder">
              <span className="mock-reminder-icon" aria-hidden="true">
                <Icon name="bell" size={14} />
              </span>
              <span className="mock-reminder-text">
                <strong>Today, 4:00 PM — Follow up with Cedar &amp; Co.</strong>
                <small>Reminder linked to “Brand identity”</small>
              </span>
              <span className="mock-reminder-due">Due soon</span>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mock-caption">
        <Icon name="info" size={14} />
        Product preview — sample data. Your workspace shows your own clients and proposals.
      </figcaption>
    </figure>
  )
}

export function MiniDemo({ demo }: { demo: (typeof FEATURE_SECTIONS)[number]['demo'] }) {
  return (
    <div className="mini-panel">
      <div className="mini-panel-head">
        <span>{demo.label}</span>
        <span className="mock-sample">Sample data</span>
      </div>
      <div className="mock-list">
        {demo.rows.map((row, index) => (
          <div key={index} className="mock-row">
            <div className="mock-row-main">
              <strong>{row.main}</strong>
              <small>{row.sub}</small>
            </div>
            <span className={`mini-pill mini-pill-${row.tone}`}>{row.right}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function LandingPage() {
  useDocumentTitle('QuotePing — Never lose a client because you forgot to follow up.')
  const { session } = useSession()
  const signedIn = Boolean(session?.user)

  return (
    <>
      {/* Hero */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-bg" aria-hidden="true" />
        <div className="container hero-inner">
          <div className="hero-copy">
            <p className="eyebrow">
              <Icon name="sparkles" size={13} />
              Proposal follow-up software
            </p>
            <h1 id="hero-title" className="hero-title">
              Never lose a client because you <span className="hero-accent">forgot to follow up.</span>
            </h1>
            <p className="hero-lead">
              QuotePing keeps your clients, proposals and follow-ups in one calm workspace — so
              every open deal gets the nudge it needs, on time.
            </p>
            <div className="hero-actions">
              <Link to={signedIn ? '/app' : '/register'} className="btn btn-primary btn-lg">
                {signedIn ? 'Open your dashboard' : 'Start free'}
                <Icon name="arrowRight" size={17} />
              </Link>
              <Link to="/how-it-works" className="btn btn-secondary btn-lg">
                See how it works
              </Link>
            </div>
            <ul className="hero-points">
              <li>
                <Icon name="check" size={15} /> Free plan: 5 proposals and 10 clients
              </li>
              <li>
                <Icon name="check" size={15} /> No credit card needed to start
              </li>
              <li>
                <Icon name="check" size={15} /> Sign in with Freebuff — Google, GitHub or Apple
              </li>
            </ul>
          </div>
          <ProductPreview />
        </div>
      </section>

      {/* Audience strip */}
      <section className="trust-strip" aria-label="Who QuotePing is for">
        <div className="container trust-inner">
          <span className="trust-label">Made for people who sell their time and expertise</span>
          <ul className="trust-list">
            <li>Freelancers</li>
            <li>Agencies</li>
            <li>Consultants</li>
            <li>Studios</li>
            <li>Small businesses</li>
          </ul>
        </div>
      </section>

      {/* Benefits */}
      <section className="section" aria-labelledby="benefits-title">
        <div className="container">
          <div className="section-head is-center">
            <p className="eyebrow">Why QuotePing</p>
            <h2 id="benefits-title">The follow-up is where deals are won or lost</h2>
            <p className="section-lead">
              You do not need another complicated CRM. You need a clear answer to one question:
              which proposal needs my attention today?
            </p>
          </div>
          <div className="benefit-grid">
            {BENEFITS.map((benefit) => (
              <article key={benefit.title} className="benefit-card">
                <span className="feature-icon" aria-hidden="true">
                  <Icon name={benefit.icon} size={19} />
                </span>
                <h3>{benefit.title}</h3>
                <p>{benefit.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Feature explanations */}
      <section className="section landing-features" aria-labelledby="features-title">
        <div className="container">
          <div className="section-head">
            <p className="eyebrow">A closer look</p>
            <h2 id="features-title">Everything you need to run your proposal pipeline</h2>
            <p className="section-lead">
              Six core tools that work together, with no setup maze. Start with the free plan and
              add more when your pipeline grows.
            </p>
          </div>
          <div className="feature-rows">
            {FEATURE_SECTIONS.filter((section) =>
              ['clients', 'proposals', 'followups', 'templates', 'analytics', 'team'].includes(section.id),
            ).map((section, index) => (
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
                  <h3>{section.title}</h3>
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
          <div className="center-link">
            <Link to="/features" className="btn btn-secondary">
              Explore all features
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        </div>
      </section>

      {/* Pricing preview */}
      <section className="section landing-pricing" aria-labelledby="pricing-preview-title">
        <div className="container">
          <div className="section-head is-center">
            <p className="eyebrow">Pricing</p>
            <h2 id="pricing-preview-title">Simple pricing in USD. Start free.</h2>
            <p className="section-lead">
              Monthly or yearly billing. Cancel any time from the billing portal. Yearly billing
              saves you two months on Pro and Business.
            </p>
          </div>
          <div className="plans-grid">
            {PLAN_ORDER.map((planId) => {
              const plan = PLANS[planId]
              const featured = planId === 'pro'
              return (
                <article key={planId} className={`plan-card${featured ? ' is-featured' : ''}`}>
                  {featured ? <span className="plan-flag">Most popular</span> : null}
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
                  <Link
                    to={signedIn ? '/app/billing' : `/register?plan=${planId}`}
                    className={`btn btn-block ${featured ? 'btn-primary' : 'btn-secondary'}`}
                  >
                    {signedIn ? (planId === 'free' ? 'View billing' : `Choose ${plan.name}`) : planId === 'free' ? 'Start free' : `Start with ${plan.name}`}
                  </Link>
                </article>
              )
            })}
          </div>
          <p className="plans-note">
            Prices are in USD. Online checkout is powered by Stripe when connected on this
            deployment. <Link to="/pricing">Compare plans in detail</Link>
          </p>
        </div>
      </section>

      {/* Testimonials — clearly marked placeholders */}
      <section className="section landing-testimonials" aria-labelledby="testimonials-title">
        <div className="container">
          <div className="section-head is-center">
            <p className="eyebrow">Customer stories</p>
            <h2 id="testimonials-title">Real words from real customers — coming soon</h2>
            <p className="section-lead">
              QuotePing does not publish invented reviews. The cards below are placeholders to be
              replaced with verified customer quotes after launch.
            </p>
          </div>
          <div className="testimonial-grid">
            {PLACEHOLDER_TESTIMONIALS.map((item) => (
              <article key={item.heading} className="testimonial-card">
                <span className="badge badge-amber">Placeholder</span>
                <h3>{item.heading}</h3>
                <p>{item.body}</p>
                <footer>Placeholder — replace with a real customer quote before launch.</footer>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ preview */}
      <section className="section landing-faq" aria-labelledby="faq-preview-title">
        <div className="container faq-layout">
          <div className="faq-aside">
            <p className="eyebrow">Questions</p>
            <h2 id="faq-preview-title">Answers before you sign up</h2>
            <p className="section-lead">
              A few things people ask first. The full list covers plans, billing, teams, privacy
              and more.
            </p>
            <Link to="/faq" className="btn btn-secondary mt-16">
              Read all questions
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
          <FaqList items={LANDING_FAQ} />
        </div>
      </section>

      <CtaBand />
    </>
  )
}
