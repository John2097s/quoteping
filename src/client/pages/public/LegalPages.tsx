import { useEffect, useState } from 'react'
import { Link } from '../../router'
import { useSession } from '../../session'
import { useDocumentTitle } from '../../hooks'
import { Button, Switch, useToast } from '../../ui'
import { Icon } from '../../ui/icons'
import { LegalLayout, PageHero, Ph } from './shared'

const NOTICE_KEY = 'quoteping.cookie-notice'
const PREFS_KEY = 'quoteping.cookie-preferences'

type CookiePrefs = { productEmails: boolean; analytics: boolean }
const DEFAULT_PREFS: CookiePrefs = { productEmails: false, analytics: false }

function CookiePreferences() {
  const toast = useToast()
  const [prefs, setPrefs] = useState<CookiePrefs>(DEFAULT_PREFS)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CookiePrefs>
        setPrefs({
          productEmails: parsed.productEmails === true,
          analytics: parsed.analytics === true,
        })
      }
    } catch {
      // Unreadable or blocked storage: keep the safe defaults.
    }
    setLoaded(true)
  }, [])

  function save() {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
      toast.success('Cookie preferences saved in this browser.')
    } catch {
      toast.error('This browser blocked local storage, so the choice could not be saved.')
    }
  }

  function resetNotice() {
    try {
      window.localStorage.removeItem(NOTICE_KEY)
      toast.success('The cookie notice will show again on your next public page visit.')
    } catch {
      toast.error('This browser blocked local storage, so the notice setting could not be reset.')
    }
  }

  return (
    <>
      <div className="cookie-prefs card">
        <div className="cookie-prefs-head">
          <h2>Optional preferences for this browser</h2>
          <p className="muted">
            These choices are stored only in this browser’s local storage. They are not cookies and
            they are not sent to QuotePing. Both are off unless you turn them on.
          </p>
        </div>
        <div className="cookie-prefs-body">
          <Switch
            checked={prefs.productEmails}
            onChange={(next) => setPrefs((current) => ({ ...current, productEmails: next }))}
            label="Product update emails"
            description="Records that you are open to occasional product news. QuotePing only sends such email if the site operator connects an email provider — and account notification preferences in Settings still apply."
          />
          <Switch
            checked={prefs.analytics}
            onChange={(next) => setPrefs((current) => ({ ...current, analytics: next }))}
            label="Anonymous product analytics"
            description="Not currently loaded. QuotePing does not run any analytics or tracking script today; this switch only records your choice for a future version."
          />
        </div>
        <div className="cookie-actions">
          <Button onClick={save} icon="check" disabled={!loaded}>
            Save preferences
          </Button>
          <Button variant="secondary" icon="refresh" onClick={resetNotice}>
            Reset cookie notice
          </Button>
        </div>
      </div>
    </>
  )
}

function LegalContact() {
  return (
    <div className="card card-pad legal-contact-card">
      <h2>Questions about this policy?</h2>
      <p className="muted">
        Email <Ph>[EDITABLE: privacy contact email]</Ph> or send a message through the{' '}
        <Link to="/contact">Contact page</Link>. For data requests, mention “Privacy request” in
        the subject so it is routed correctly.
      </p>
    </div>
  )
}

export function PrivacyPage() {
  useDocumentTitle('Privacy Policy')

  return (
    <LegalLayout
      title="Privacy Policy"
      lead="How QuotePing collects, uses, stores and deletes personal data — written in plain language, with editable placeholders where your launch details belong."
    >
      <p className="legal-meta">
        Effective date: <Ph>[EDITABLE: effective date]</Ph> · Last template update: December 2026
      </p>

      <h2>1. Who we are</h2>
      <p>
        QuotePing is a proposal and follow-up management service operated under the brand
        “QuotePing by TheAceDev”. For the purposes of data protection law, the controller of your
        personal data is <Ph>[EDITABLE: legal entity name]</Ph>, registered at{' '}
        <Ph>[EDITABLE: registered address]</Ph>, in <Ph>[EDITABLE: jurisdiction]</Ph>. You can
        reach us about privacy at <Ph>[EDITABLE: privacy contact email]</Ph>.
      </p>
      <p>
        This policy describes the data practices of the QuotePing application as built today. It
        is a template: complete the placeholders and have it reviewed for your jurisdiction before
        launch.
      </p>

      <h2>2. Data we process</h2>
      <ul>
        <li>
          <strong>Account data from Freebuff sign-in:</strong> your Freebuff account identifier
          (a stable subject ID), and, when Freebuff provides it, your name, email address, profile
          picture URL and whether your email is verified. QuotePing never receives your password.
        </li>
        <li>
          <strong>Workspace content you enter:</strong> clients (name, email, company, phone,
          notes), proposals (title, description, amount, currency, dates, status, notes), follow-up
          reminders, email templates, team invitations and memberships, and an activity history of
          changes in the workspace.
        </li>
        <li>
          <strong>Preferences:</strong> in-app notification choices, optional product email
          preference, time zone if you set one, and your profile display name.
        </li>
        <li>
          <strong>Subscription and payment records:</strong> plan, billing interval, subscription
          status, Stripe customer and subscription identifiers, and payment event records (amount,
          currency, status, date). Card numbers and bank details are entered on Stripe’s checkout
          pages and are never stored by QuotePing.
        </li>
        <li>
          <strong>Support messages:</strong> the name, email, subject, topic and message you submit
          through the Contact page.
        </li>
        <li>
          <strong>Technical and security data:</strong> server logs needed to run and protect the
          service, rate-limit counters keyed by IP address for abuse-prone forms, administrator
          audit log entries, and records of reminders processed to avoid duplicate notifications.
        </li>
        <li>
          <strong>Email delivery records (only if an email provider is connected):</strong> the
          recipient address, subject, template used, provider message ID and delivery status for
          messages you explicitly send.
        </li>
      </ul>

      <h2>3. Why we use it</h2>
      <ul>
        <li>To create and run your account and workspace, and to store the records you enter.</li>
        <li>To show reminders, in-app notifications and analytics about your own proposals.</li>
        <li>To apply plan limits and entitlements, and to process subscriptions and payments.</li>
        <li>To answer support requests and respond to privacy requests.</li>
        <li>To protect the service against abuse, fraud and unauthorized access.</li>
        <li>To meet legal, tax and accounting obligations that apply to the operator.</li>
      </ul>
      <p>
        We do not sell personal data, and we do not use it for third-party advertising or
        cross-site tracking.
      </p>

      <h2>4. Legal bases</h2>
      <p>
        <Ph>[EDITABLE: list the legal bases that apply in your jurisdiction — for example, performance of a contract, legitimate interests, consent, and legal obligation]</Ph>
        . Where processing relies on consent, you can withdraw that consent at any time without
        affecting processing that already took place.
      </p>

      <h2>5. Who we share it with</h2>
      <p>QuotePing uses service providers (“processors”) to operate the product:</p>
      <ul>
        <li>
          <strong>Freebuff</strong> — sign-in and account authentication. Freebuff issues the
          session cookie and tells QuotePing who you are.
        </li>
        <li>
          <strong>Cloudflare</strong> — hosting and the managed database that stores workspace
          data.
        </li>
        <li>
          <strong>Stripe</strong> — checkout, subscriptions, invoices and the billing portal, when
          payments are enabled by the operator. Stripe receives your payment details directly.
        </li>
        <li>
          <strong>An email delivery provider</strong> (such as Resend) — only when the operator
          configures one, and only for messages you explicitly send or invitations you create.
        </li>
        <li>
          Professional advisers, authorities or courts where required by law, or to protect rights
          and safety.
        </li>
      </ul>
      <p>
        Team workspaces are shared by design: members of a Business workspace can see the clients,
        proposals, reminders and templates stored in that workspace.
      </p>

      <h2>6. Cookies and local storage</h2>
      <p>
        QuotePing uses one essential cookie set by Freebuff sign-in to keep you logged in. We do
        not use advertising or analytics cookies. A few non-cookie browser storage keys remember
        interface choices, such as whether you dismissed the cookie notice. See{' '}
        <Link to="/cookie-settings">Cookie settings</Link> for details.
      </p>

      <h2>7. How long we keep it</h2>
      <p>
        Workspace content is kept for as long as your account exists. When you delete a client,
        its proposals remain with the client field cleared. When you delete your account, the
        workspace content, preferences, notifications, subscriptions and payment event records tied
        to your account are deleted, and any active Stripe subscription is canceled first. A few
        records are kept for a limited time where needed:
      </p>
      <ul>
        <li>
          Administrator audit logs and minimal security records, to protect the service against
          abuse and to meet accountability requirements.
        </li>
        <li>
          Support messages you sent are kept without a link to your account after deletion.
        </li>
        <li>
          Records of processed payment-notification IDs are kept without personal data so
          duplicate events cannot be re-applied.
        </li>
        <li>
          <Ph>[EDITABLE: retention periods required in your jurisdiction]</Ph>
        </li>
      </ul>

      <h2>8. Your rights</h2>
      <p>Depending on where you live, you may have the right to:</p>
      <ul>
        <li>
          <strong>Access and export</strong> your data — download a JSON copy from Settings → Data
          &amp; privacy on any plan. Pro and Business also include CSV export.
        </li>
        <li>
          <strong>Correct</strong> inaccurate data — edit your profile name in Settings and your
          clients and proposals directly in the workspace. Account email and sign-in details are
          managed by Freebuff.
        </li>
        <li>
          <strong>Delete</strong> your account and its workspace data from Settings → Data &amp;
          privacy.
        </li>
        <li>
          <strong>Object or restrict</strong> certain processing, or withdraw consent where
          processing is based on consent.
        </li>
        <li>
          <strong>Complain</strong> to your local data protection authority —{' '}
          <Ph>[EDITABLE: supervisory authority and contact details]</Ph>.
        </li>
      </ul>
      <p>
        To exercise a right that is not available in the app, contact us at{' '}
        <Ph>[EDITABLE: privacy contact email]</Ph>. We may need to verify that the request comes
        from the account holder.
      </p>

      <h2>9. International transfers</h2>
      <p>
        QuotePing and its providers may process data in countries other than your own, including
        the United States. <Ph>[EDITABLE: international transfer safeguards, for example standard contractual clauses]</Ph>
      </p>

      <h2>10. Security</h2>
      <p>
        Access to workspace data is checked on the server for every request and scoped to your
        workspace. Traffic is encrypted in transit. We keep the amount of data we collect to what
        the product needs. No method of transmission or storage is completely secure, so we cannot
        guarantee absolute security.
      </p>

      <h2>11. Children</h2>
      <p>
        QuotePing is a business tool and is not directed to children under{' '}
        <Ph>[EDITABLE: minimum age]</Ph>. Do not create an account for a child below that age.
      </p>

      <h2>12. Changes to this policy</h2>
      <p>
        We may update this policy as the product changes. We will revise the effective date above
        and, for material changes, provide a notice in the app or by email where appropriate.
      </p>

      <h2>13. Contact</h2>
      <p>
        Privacy questions and requests: <Ph>[EDITABLE: privacy contact email]</Ph>, or through the{' '}
        <Link to="/contact">Contact page</Link>. Postal address:{' '}
        <Ph>[EDITABLE: registered address]</Ph>.
      </p>

      <LegalContact />
    </LegalLayout>
  )
}

export function TermsPage() {
  useDocumentTitle('Terms of Service')

  return (
    <LegalLayout
      title="Terms of Service"
      lead="The rules that apply when you use QuotePing. Plain-language template with editable placeholders for your legal details."
    >
      <p className="legal-meta">
        Effective date: <Ph>[EDITABLE: effective date]</Ph> · Last template update: December 2026
      </p>

      <h2>1. Agreement</h2>
      <p>
        These Terms of Service (“Terms”) govern your use of QuotePing (the “Service”), operated
        under the brand “QuotePing by TheAceDev” by <Ph>[EDITABLE: legal entity name]</Ph>, located
        at <Ph>[EDITABLE: registered address]</Ph> (“we”, “us”). By creating an account or using
        the Service, you agree to these Terms. If you use the Service for an organization, you
        confirm that you have authority to accept these Terms for it.
      </p>

      <h2>2. The Service</h2>
      <p>
        QuotePing helps you keep a record of clients, track proposals and their statuses, schedule
        follow-up reminders, prepare follow-up messages and view analytics about your own
        proposals. QuotePing is a record-keeping and reminder tool. It does not deliver proposals,
        negotiate contracts or provide legal, financial or tax advice.
      </p>
      <p>
        <strong>Email is never sent automatically.</strong> Templates produce text that you copy
        into your own email app. If the site operator connects an email provider, you may choose to
        send a specific message yourself; in that case the message is submitted to that provider
        and is marked as sent only if the provider accepts it.
      </p>

      <h2>3. Accounts</h2>
      <ul>
        <li>You sign in through Freebuff. You must keep your Freebuff account secure.</li>
        <li>Provide accurate information and keep your profile details up to date.</li>
        <li>
          One account per person. Do not share your sign-in or let others use your account.
        </li>
        <li>
          You are responsible for activity in your workspace and for the people you invite to it.
        </li>
        <li>
          Tell us through the <Link to="/contact">Contact page</Link> if you believe your account
          has been compromised.
        </li>
      </ul>

      <h2>4. Plans and billing</h2>
      <ul>
        <li>
          <strong>Free plan:</strong> up to 5 proposals, 10 clients, manual reminders, 3 email
          templates, basic analytics and 1 user, at no charge.
        </li>
        <li>
          <strong>Pro plan:</strong> $9 per month or $90 per year in USD. Unlimited proposals and
          clients, automated reminder scheduling, all email templates, advanced analytics, CSV
          export and 1 user.
        </li>
        <li>
          <strong>Business plan:</strong> $19 per month or $190 per year in USD. Everything in Pro
          plus up to 5 team members in total, team management, a shared workspace and priority
          support.
        </li>
        <li>
          Paid subscriptions renew automatically at the interval you chose until you cancel in the
          billing portal. Payment is handled by Stripe when online checkout is connected. QuotePing
          does not store your card details.
        </li>
        <li>
          If online checkout is not connected on a deployment, no payment can be taken and paid
          features cannot be activated there.
        </li>
        <li>
          You can cancel, upgrade or downgrade from the billing portal. A cancellation takes effect
          at the end of the period you already paid for, unless the portal or applicable law
          requires otherwise. Plan status changes only after Stripe confirms them.
        </li>
        <li>
          Refunds: <Ph>[EDITABLE: refund policy]</Ph>. Taxes: <Ph>[EDITABLE: tax policy]</Ph>.
        </li>
        <li>
          We may change plan prices or features with notice before your next renewal. If you do not
          agree, cancel before the renewal date.
        </li>
      </ul>

      <h2>5. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>use the Service for unlawful, deceptive, infringing or harmful activity;</li>
        <li>
          upload another person’s data without the permission needed in your jurisdiction;
        </li>
        <li>
          send unsolicited or misleading messages using the templates, or violate anti-spam laws;
        </li>
        <li>
          bypass plan limits, probe, scan, overload or disrupt the Service, or access another
          workspace’s data;
        </li>
        <li>
          resell, sublicense or white-label the Service without our written permission, or reverse
          engineer it except where the law expressly allows it.
        </li>
      </ul>

      <h2>6. Your content</h2>
      <p>
        You keep all rights to the client, proposal and other content you enter (“Your Content”).
        You give us a limited license to host, process, back up and display Your Content only as
        needed to provide and protect the Service. You are responsible for Your Content and for
        having a lawful basis to store your clients’ details.
      </p>

      <h2>7. Team workspaces</h2>
      <p>
        On the Business plan, the workspace owner can invite members to a shared workspace. Shared
        content is visible to all members of that workspace. The owner controls membership and
        billing and is responsible for who is invited. Removing a member, or the workspace leaving
        the Business plan, ends shared access.
      </p>

      <h2>8. Third-party services</h2>
      <p>
        The Service relies on third-party providers, including Freebuff for sign-in, Cloudflare for
        hosting and database services, Stripe for payments when enabled, and an email provider if
        the operator configures one. Their own terms and privacy policies apply to their services.
        We are not responsible for third-party services we do not control.
      </p>

      <h2>9. Availability, changes and disclaimers</h2>
      <p>
        The Service is provided “as is” and “as available”. We do not promise any specific uptime
        or response time and do not offer a service-level agreement unless a separate written
        agreement says so. We may add, change or remove features, and may suspend the Service for
        maintenance or security reasons. To the fullest extent permitted by law, we disclaim all
        implied warranties, including merchantability, fitness for a particular purpose and
        non-infringement.
      </p>

      <h2>10. Limitation of liability</h2>
      <p>
        To the fullest extent permitted by law, we are not liable for indirect, incidental,
        special, consequential or punitive damages, or for lost profits, revenue, clients, data or
        goodwill, even if advised of the possibility. Our total aggregate liability for all claims
        relating to the Service is limited to <Ph>[EDITABLE: liability cap; for example, the amount you paid us in the 12 months before the claim]</Ph>.
        Nothing in these Terms excludes or limits liability that cannot be excluded or limited
        under applicable law, and mandatory consumer rights remain unaffected.
      </p>

      <h2>11. Termination</h2>
      <p>
        You may stop using the Service at any time and delete your account in Settings → Data
        &amp; privacy. We may suspend or terminate access if you materially breach these Terms,
        if payment fails, or if we reasonably believe there is a security or legal risk. Where
        appropriate, we will give notice and a chance to export your data. You can contact support
        to ask about reactivation.
      </p>

      <h2>12. Governing law and disputes</h2>
      <p>
        These Terms are governed by the laws of <Ph>[EDITABLE: governing law]</Ph>, without regard
        to conflict-of-law rules. Courts at <Ph>[EDITABLE: courts / venue]</Ph> have jurisdiction,
        except where mandatory consumer law gives you the right to bring proceedings in your own
        country of residence. <Ph>[EDITABLE: dispute resolution or arbitration terms, if any]</Ph>
      </p>

      <h2>13. Changes to these Terms</h2>
      <p>
        We may update these Terms from time to time. We will post the updated version with a new
        effective date and, for material changes, give reasonable notice in the app or by email.
        Continued use after the effective date means you accept the updated Terms.
      </p>

      <h2>14. Contact</h2>
      <p>
        Questions about these Terms: <Ph>[EDITABLE: contact email]</Ph> or the{' '}
        <Link to="/contact">Contact page</Link>. Operator:{' '}
        <Ph>[EDITABLE: legal entity name]</Ph>, <Ph>[EDITABLE: registered address]</Ph>.
      </p>

      <div className="card card-pad legal-contact-card">
        <h2>Not legal advice</h2>
        <p className="muted">
          These Terms are a template for QuotePing and are not legal advice. Have a qualified
          lawyer review and adapt them, including every placeholder marked in amber, before you
          rely on them or launch publicly.
        </p>
      </div>
    </LegalLayout>
  )
}

export function CookieSettingsPage() {
  useDocumentTitle('Cookie settings')
  const { session } = useSession()

  return (
    <>
      <PageHero
        eyebrow="Privacy"
        title="Cookie settings"
        lead="QuotePing keeps cookies to a minimum: one essential cookie so you can stay signed in, and nothing for advertising or tracking. Here is exactly what is stored and how to change your choices."
      />

      <section className="section cookie-section" aria-label="Cookie information and preferences">
        <div className="container cookie-layout">
          <div className="card card-pad cookie-card">
            <h2>1. Cookies QuotePing sets</h2>
            <div className="table-wrap cookie-table-wrap">
              <table className="data-table cookie-table">
                <caption className="sr-only">Cookies and similar storage used by QuotePing</caption>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Type</th>
                    <th scope="col">Purpose</th>
                    <th scope="col">Duration</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="cell-main mono">__Host-freebuff_session</td>
                    <td>
                      <span className="badge badge-blue">Essential</span>
                    </td>
                    <td>
                      Keeps you signed in after “Sign in with Freebuff”. It is HttpOnly, Secure and
                      SameSite=Lax, so page scripts cannot read it.
                    </td>
                    <td>Up to 30 days of inactivity, and at most 90 days</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="cookie-note">
              That is the only cookie QuotePing needs. We do not set analytics, advertising or
              cross-site tracking cookies, and we do not sell data.
            </p>
          </div>

          <div className="card card-pad cookie-card">
            <h2>2. Browser storage that is not a cookie</h2>
            <p className="muted">
              Two small keys may be saved in your browser’s local storage. They stay on your device
              and are not sent to QuotePing:
            </p>
            <ul className="cookie-list">
              <li>
                <code>quoteping.cookie-notice</code> — remembers that you dismissed the cookie
                notice at the bottom of public pages.
              </li>
              <li>
                <code>quoteping.cookie-preferences</code> — remembers the optional choices you make
                below.
              </li>
            </ul>
          </div>

          <CookiePreferences />

          <div className="card card-pad cookie-card">
            <h2>3. Your choices</h2>
            <ul className="cookie-list">
              <li>
                <strong>Essential cookie:</strong> it cannot be switched off while you use a
                signed-in workspace, because sign-in would stop working. You can sign out from the
                dashboard to end the session.
              </li>
              <li>
                <strong>Browser controls:</strong> every browser lets you block or delete cookies
                and site data. If you block the essential session cookie, you will not be able to
                sign in to QuotePing.
              </li>
              <li>
                <strong>Optional analytics:</strong> QuotePing does not load any analytics script
                today. The switch above only records your preference for a future version.
              </li>
              <li>
                <strong>Signed-in preferences:</strong> in-app notifications and optional product
                emails are managed in your account, not in this browser.
              </li>
            </ul>
            {session?.user ? (
              <div className="cookie-actions">
                <Link to="/app/settings" className="btn btn-secondary">
                  <Icon name="sliders" size={16} />
                  Manage account notification preferences
                </Link>
              </div>
            ) : null}
            <div className="cookie-actions">
              <Link to="/privacy" className="btn btn-ghost">
                Read the Privacy Policy
                <Icon name="arrowRight" size={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

