import { Link } from '../../router'
import { useDocumentTitle } from '../../hooks'
import { Icon } from '../../ui/icons'
import { CtaBand, FaqList, PageHero } from './shared'
import { FAQ_ITEMS } from './content'

export function FaqPage() {
  useDocumentTitle('Frequently asked questions')

  return (
    <>
      <PageHero
        eyebrow="FAQ"
        title="Frequently asked questions"
        lead="Straight answers about accounts, plans, payments, reminders, teams and your data. If something is missing, send us a message."
        center
      />

      <section className="section faq-page-section" aria-label="Questions and answers">
        <div className="container faq-layout">
          <div className="faq-aside">
            <div className="card card-pad faq-aside-card">
              <h2>Jump to a topic</h2>
              <ul className="faq-topics">
                <li>
                  <a href="#faq-start">Getting started</a>
                  <span>What QuotePing is and how sign-in works</span>
                </li>
                <li>
                  <a href="#faq-plans">Plans and billing</a>
                  <span>Free limits, Pro, Business, Stripe and cancellation</span>
                </li>
                <li>
                  <a href="#faq-followups">Follow-ups and templates</a>
                  <span>Reminders, notifications and copy-ready messages</span>
                </li>
                <li>
                  <a href="#faq-data">Teams, data and privacy</a>
                  <span>Shared workspaces, exports, deletion and cookies</span>
                </li>
              </ul>
            </div>
            <div className="card card-pad faq-aside-card">
              <h2>Still stuck?</h2>
              <p className="muted">
                Send a question through the contact form. It goes straight to the QuotePing support
                inbox.
              </p>
              <Link to="/contact" className="btn btn-secondary btn-block">
                <Icon name="mail" size={16} />
                Contact support
              </Link>
            </div>
          </div>

          <div className="faq-main">
            <h2 id="faq-start" className="faq-group-title">
              Getting started
            </h2>
            <FaqList items={FAQ_ITEMS.slice(0, 3)} defaultOpen={0} />

            <h2 id="faq-plans" className="faq-group-title">
              Plans and billing
            </h2>
            <FaqList items={FAQ_ITEMS.slice(3, 6)} defaultOpen={null} />

            <h2 id="faq-followups" className="faq-group-title">
              Follow-ups and templates
            </h2>
            <FaqList items={FAQ_ITEMS.slice(6, 9)} defaultOpen={null} />

            <h2 id="faq-data" className="faq-group-title">
              Teams, data and privacy
            </h2>
            <FaqList items={FAQ_ITEMS.slice(9)} defaultOpen={null} />
          </div>
        </div>
      </section>

      <CtaBand
        title="Ready to see it with your own proposals?"
        text="Create your free workspace and add your first client. No credit card is needed."
      />
    </>
  )
}
