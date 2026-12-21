import { useEffect, useState, type FormEvent } from 'react'
import { Link } from '../../router'
import { api, errorMessage } from '../../api'
import { useDocumentTitle } from '../../hooks'
import { useSession } from '../../session'
import { Banner, Button, useToast } from '../../ui'
import { Icon } from '../../ui/icons'
import {
  SUPPORT_CATEGORIES,
  type SupportCategory,
} from '../../../shared/types'
import { PageHero, Ph } from './shared'

const EMPTY_FORM = {
  name: '',
  email: '',
  subject: '',
  category: 'general' as SupportCategory,
  message: '',
  website: '',
}

export function ContactPage() {
  useDocumentTitle('Contact and support')
  const { session } = useSession()
  const toast = useToast()
  const [form, setForm] = useState(EMPTY_FORM)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  // Prefill from the signed-in profile, without overwriting anything typed.
  useEffect(() => {
    const user = session?.user
    if (!user) return
    setForm((current) => ({
      ...current,
      name: current.name || user.name || '',
      email: current.email || user.email || '',
    }))
  }, [session?.user])

  function update<K extends keyof typeof EMPTY_FORM>(key: K, value: (typeof EMPTY_FORM)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setSent(false)
    try {
      await api('/api/contact', {
        method: 'POST',
        body: {
          name: form.name,
          email: form.email,
          subject: form.subject,
          category: form.category,
          message: form.message,
          website: form.website,
        },
      })
      setSent(true)
      setForm((current) => ({
        ...EMPTY_FORM,
        name: current.name,
        email: current.email,
      }))
      toast.success('Your message is in the support inbox.')
    } catch (err) {
      const message = errorMessage(err)
      setError(message)
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Talk to the team behind QuotePing"
        lead="A question about a plan, a technical problem, a privacy request or an idea for the product — send it here and it lands in the QuotePing support inbox."
      />

      <section className="section contact-section" aria-label="Contact form and help links">
        <div className="container contact-layout">
          <div className="card card-pad contact-form-card">
            <div className="contact-form-head">
              <h2>Send a message</h2>
              <p className="muted">
                Fields marked with an asterisk are required. Your message is stored so the team
                can read and answer it.
              </p>
            </div>

            {sent ? (
              <div className="contact-feedback">
                <Banner tone="success" title="Message received">
                  Your message is now in the QuotePing support inbox. Keep the email address you
                  used — the team may reply there. We do not promise a fixed response time.
                </Banner>
              </div>
            ) : null}

            {error ? (
              <div className="contact-feedback">
                <Banner tone="error" title="Your message was not sent">
                  {error}
                </Banner>
              </div>
            ) : null}

            <form className="form-grid contact-form" onSubmit={handleSubmit} noValidate={false}>
              {/* Honeypot: hidden from people and assistive tech; bots tend to fill it. */}
              <div className="hp-field" aria-hidden="true">
                <label htmlFor="contact-website">Website</label>
                <input
                  id="contact-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.website}
                  onChange={(event) => update('website', event.target.value)}
                />
              </div>

              <div className="form-row">
                <label className="field" htmlFor="contact-name">
                  <span className="field-label">Your name *</span>
                  <input
                    id="contact-name"
                    name="name"
                    className="input"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="name"
                    placeholder="Alex Morgan"
                    value={form.name}
                    onChange={(event) => update('name', event.target.value)}
                  />
                </label>
                <label className="field" htmlFor="contact-email">
                  <span className="field-label">Email address *</span>
                  <input
                    id="contact-email"
                    name="email"
                    className="input"
                    type="email"
                    required
                    maxLength={254}
                    autoComplete="email"
                    placeholder="you@company.com"
                    value={form.email}
                    onChange={(event) => update('email', event.target.value)}
                  />
                </label>
              </div>

              <div className="form-row">
                <label className="field" htmlFor="contact-subject">
                  <span className="field-label">Subject *</span>
                  <input
                    id="contact-subject"
                    name="subject"
                    className="input"
                    type="text"
                    required
                    minLength={3}
                    maxLength={160}
                    placeholder="Question about the Pro plan"
                    value={form.subject}
                    onChange={(event) => update('subject', event.target.value)}
                  />
                </label>
                <label className="field" htmlFor="contact-category">
                  <span className="field-label">Topic</span>
                  <select
                    id="contact-category"
                    name="category"
                    className="select"
                    value={form.category}
                    onChange={(event) => update('category', event.target.value as SupportCategory)}
                  >
                    {SUPPORT_CATEGORIES.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="field" htmlFor="contact-message">
                <span className="field-label">Message *</span>
                <textarea
                  id="contact-message"
                  name="message"
                  className="textarea contact-textarea"
                  required
                  minLength={10}
                  maxLength={5000}
                  placeholder="Tell us what happened, what you expected, and anything that helps us answer faster."
                  value={form.message}
                  onChange={(event) => update('message', event.target.value)}
                />
                <span className="field-hint">10 to 5,000 characters. {form.message.length}/5000</span>
              </label>

              <div className="contact-form-foot">
                <Button type="submit" loading={busy} icon="send">
                  {busy ? 'Sending…' : 'Send message'}
                </Button>
                <span className="field-hint">
                  We use your details only to answer this request.
                </span>
              </div>
            </form>
          </div>

          <aside className="contact-aside" aria-label="Other ways to get help">
            <div className="card card-pad contact-side-card">
              <h2>What happens next</h2>
              <ul className="contact-steps">
                <li>
                  <span className="contact-step-icon" aria-hidden="true">
                    <Icon name="inbox" size={15} />
                  </span>
                  <div>
                    <strong>Your message is stored</strong>
                    <p>It appears in the QuotePing support inbox with the details you submit.</p>
                  </div>
                </li>
                <li>
                  <span className="contact-step-icon" aria-hidden="true">
                    <Icon name="mail" size={15} />
                  </span>
                  <div>
                    <strong>We reply by email when we can</strong>
                    <p>
                      There is no guaranteed response time. If you have not heard back, send a
                      follow-up with your original subject.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="contact-step-icon" aria-hidden="true">
                    <Icon name="shield" size={15} />
                  </span>
                  <div>
                    <strong>Do not send passwords or card numbers</strong>
                    <p>QuotePing never needs them. Freebuff handles sign-in and Stripe handles payments.</p>
                  </div>
                </li>
              </ul>
            </div>

            <div className="card card-pad contact-side-card">
              <h2>Find an answer faster</h2>
              <nav className="contact-links" aria-label="Help links">
                <Link to="/faq">
                  <span>
                    <strong>FAQ</strong>
                    <small>Plans, billing, reminders, teams and privacy</small>
                  </span>
                  <Icon name="chevronRight" size={16} />
                </Link>
                <Link to="/forgot-password">
                  <span>
                    <strong>Account recovery</strong>
                    <small>What to do if you cannot sign in</small>
                  </span>
                  <Icon name="chevronRight" size={16} />
                </Link>
                <Link to="/privacy">
                  <span>
                    <strong>Privacy Policy</strong>
                    <small>How your data is handled</small>
                  </span>
                  <Icon name="chevronRight" size={16} />
                </Link>
              </nav>
              <p className="contact-email-note">
                Prefer email? Write to <Ph>[EDITABLE: support email]</Ph> once the address is set
                up by the site operator. Until then, use the form above.
              </p>
            </div>
          </aside>
        </div>
      </section>
    </>
  )
}
