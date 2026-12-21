import { Link } from '../../router'
import { useDocumentTitle } from '../../hooks'
import { Icon } from '../../ui/icons'
import { CtaBand, PageHero } from './shared'
import { STEPS } from './content'

export function HowItWorksPage() {
  useDocumentTitle('How QuotePing works — From proposal to accepted in five steps')

  return (
    <>
      <PageHero
        eyebrow="How it works"
        title="From first hello to a signed deal, in five clear steps"
        lead="QuotePing is built around a simple routine: save the client, send the proposal, follow up on time, record the decision. Here is how that routine looks inside the app."
      >
        <Link to="/register" className="btn btn-primary btn-lg">
          Start free
          <Icon name="arrowRight" size={17} />
        </Link>
        <Link to="/features" className="btn btn-secondary btn-lg">
          Explore features
        </Link>
      </PageHero>

      <section className="section" aria-labelledby="steps-title">
        <div className="container steps-wrap">
          <h2 id="steps-title" className="sr-only">
            The QuotePing workflow
          </h2>
          <ol className="steps-grid">
            {STEPS.map((step, index) => (
              <li key={step.title} className="step-card">
                <div className="step-rail" aria-hidden="true">
                  <span className="step-number">{String(index + 1).padStart(2, '0')}</span>
                  {index < STEPS.length - 1 ? <span className="step-line" /> : null}
                </div>
                <div className="step-body">
                  <div className="step-head">
                    <span className="feature-icon" aria-hidden="true">
                      <Icon name={step.icon} size={19} />
                    </span>
                    <h3>{step.title}</h3>
                  </div>
                  <p>{step.text}</p>
                  <ul className="step-chips" aria-label={`${step.title} details`}>
                    {step.chips.map((chip) => (
                      <li key={chip}>{chip}</li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section-tight" aria-labelledby="control-title">
        <div className="container">
          <div className="control-card card card-pad">
            <div className="control-copy">
              <p className="eyebrow">You stay in control</p>
              <h2 id="control-title">What QuotePing does — and what it never does</h2>
              <p className="section-lead">
                A follow-up tool should earn trust. QuotePing reminds you, prepares the message and
                keeps the history. Sending is always your call.
              </p>
            </div>
            <div className="control-columns">
              <div>
                <h3>
                  <Icon name="check" size={16} /> QuotePing does
                </h3>
                <ul className="check-list">
                  <li>
                    <Icon name="check" size={15} />
                    <span>Tracks your proposals and their status history</span>
                  </li>
                  <li>
                    <Icon name="check" size={15} />
                    <span>Creates in-app notifications when reminders are due</span>
                  </li>
                  <li>
                    <Icon name="check" size={15} />
                    <span>Fills your follow-up templates with real client and proposal details</span>
                  </li>
                  <li>
                    <Icon name="check" size={15} />
                    <span>Shows what your pipeline is worth</span>
                  </li>
                </ul>
              </div>
              <div>
                <h3>
                  <Icon name="x" size={16} /> QuotePing never
                </h3>
                <ul className="check-list check-list-no">
                  <li>
                    <Icon name="x" size={15} />
                    <span>Sends a follow-up email on its own</span>
                  </li>
                  <li>
                    <Icon name="x" size={15} />
                    <span>Marks an email as sent unless an email provider accepted it</span>
                  </li>
                  <li>
                    <Icon name="x" size={15} />
                    <span>Stores your card details — Stripe handles payments when connected</span>
                  </li>
                  <li>
                    <Icon name="x" size={15} />
                    <span>Uses advertising or tracking cookies</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <CtaBand
        title="Try the routine on your next proposal."
        text="The Free plan gives you 5 proposals, 10 clients and manual reminders. It takes less than a minute to start."
      />
    </>
  )
}
