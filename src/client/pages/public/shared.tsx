import { useId, useState, type ReactNode } from 'react'
import { Link } from '../../router'
import { useSession } from '../../session'
import { Icon } from '../../ui/icons'
import type { FaqItem } from './content'

export function FaqList({ items, defaultOpen = 0 }: { items: FaqItem[]; defaultOpen?: number | null }) {
  const [open, setOpen] = useState<number | null>(defaultOpen)
  const baseId = useId()
  return (
    <div className="faq-list">
      {items.map((item, index) => {
        const isOpen = open === index
        const buttonId = `${baseId}-q-${index}`
        const panelId = `${baseId}-a-${index}`
        return (
          <div key={item.q} className={`faq-item${isOpen ? ' is-open' : ''}`}>
            <h3 className="faq-q">
              <button
                type="button"
                id={buttonId}
                className="faq-trigger"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen(isOpen ? null : index)}
              >
                <span>{item.q}</span>
                <span className="faq-icon" aria-hidden="true">
                  <Icon name={isOpen ? 'x' : 'plus'} size={15} />
                </span>
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              className="faq-panel"
              hidden={!isOpen}
            >
              <p>{item.a}</p>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function PageHero({
  eyebrow,
  title,
  lead,
  children,
  center = false,
}: {
  eyebrow: string
  title: ReactNode
  lead: ReactNode
  children?: ReactNode
  center?: boolean
}) {
  return (
    <section className={`subhero${center ? ' is-center' : ''}`}>
      <div className="subhero-glow" aria-hidden="true" />
      <div className="container subhero-inner">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="subhero-title">{title}</h1>
        <p className="subhero-lead">{lead}</p>
        {children ? <div className="subhero-actions">{children}</div> : null}
      </div>
    </section>
  )
}

export function CtaBand({
  title = 'Your next proposal deserves a follow-up.',
  text = 'Start free with 5 proposals and 10 clients. No credit card is needed, and you can upgrade only when QuotePing is already saving you deals.',
}: {
  title?: string
  text?: string
}) {
  const { session } = useSession()
  const signedIn = Boolean(session?.user)
  return (
    <section className="section section-tight" aria-labelledby="cta-band-title">
      <div className="container">
        <div className="cta-card">
          <div className="cta-glow" aria-hidden="true" />
          <h2 id="cta-band-title">{title}</h2>
          <p>{text}</p>
          <div className="cta-actions">
            {signedIn ? (
              <Link to="/app" className="btn btn-primary btn-lg">
                Open your dashboard
                <Icon name="arrowRight" size={17} />
              </Link>
            ) : (
              <>
                <Link to="/register" className="btn btn-primary btn-lg">
                  Start free
                  <Icon name="arrowRight" size={17} />
                </Link>
                <Link to="/pricing" className="btn btn-secondary btn-lg">
                  See pricing
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

/** Marks an editable placeholder that must be completed before launch. */
export function Ph({ children }: { children: ReactNode }) {
  return <span className="legal-placeholder">{children}</span>
}

export function CheckList({ items }: { items: string[] }) {
  return (
    <ul className="check-list">
      {items.map((item) => (
        <li key={item}>
          <Icon name="check" size={15} />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

export function LegalLayout({
  title,
  lead,
  children,
}: {
  title: string
  lead: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <section className="subhero subhero-compact">
        <div className="subhero-glow" aria-hidden="true" />
        <div className="container subhero-inner">
          <p className="eyebrow">Legal</p>
          <h1 className="subhero-title">{title}</h1>
          <p className="subhero-lead">{lead}</p>
        </div>
      </section>
      <section className="section legal-section">
        <div className="container legal-layout">
          <aside className="card card-pad legal-notice" aria-label="Important notice">
            <span className="legal-notice-icon" aria-hidden="true">
              <Icon name="alert" size={18} />
            </span>
            <div>
              <strong>Template for review — not legal advice</strong>
              <p>
                This document is a starting template with clearly marked editable placeholders.
                Have qualified legal counsel review and complete it for your entity and
                jurisdiction before you rely on it or launch publicly.
              </p>
            </div>
          </aside>
          <article className="legal-body">{children}</article>
        </div>
      </section>
    </>
  )
}
