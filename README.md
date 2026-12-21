# QuotePing by TheAceDev

**Never lose a client because you forgot to follow up.**

QuotePing is a multi-tenant SaaS application for freelancers, agencies, consultants and small
businesses. It keeps clients, proposals and follow-up reminders in one workspace, with real
authentication, server-side authorization, persistent storage, subscription billing and a
separate admin console.

- **Live product:** https://quoteping-og30lq.freebuff.site (production, not published yet)
- **Preview:** https://quoteping-og30lq-preview.freebuff.site
- **Stack:** Cloudflare Worker + Hono API + Vite 8 + React 19 single-page app + D1 (SQLite)
- **Auth:** Sign in with Freebuff (`@freebuff/auth`, OpenID Connect)
- **Payments:** Stripe Checkout, Billing Portal and signed webhooks (server-side REST)
- **Email:** optional Resend REST integration (explicit user action only)

## 1. Start and check locally

```sh
bun install
bun run dev         # Vite + local Worker + local D1 on 0.0.0.0:3000
bun run typecheck   # client + worker TypeScript
bun run build       # worker bundle + client assets in dist/
bun test            # Miniflare D1 API tests (tests/app.test.ts)
```

On a loopback origin without auth configuration, a clearly labelled local preview identity is used
so you can click through the product. Hosted origins never use that fallback.

## 2. Environment variables

All secrets are server-side only. The browser never receives them. On Freebuff Sites, add secrets in
**Sites → Secrets** for the chosen environment (preview or production). Local development can use an
untracked `.dev.vars` file. See `.env.example` for the name list.

| Name | Required | Where it comes from | Purpose |
| --- | --- | --- | --- |
| `FREEBUFF_CLIENT_ID` | Yes (deployed) | Added by Sites when auth is enabled | OIDC client ID for Sign in with Freebuff |
| `FREEBUFF_ISSUER` | Yes (deployed) | Added by Sites when auth is enabled | OIDC issuer (`https://freebuff.com/oidc`) |
| `APP_ORIGIN` | Yes (deployed) | Added by Sites when auth is enabled | Canonical site origin for redirects, CSP, OG tags and checkout return URLs |
| `STRIPE_SECRET_KEY` | For payments | Stripe → Developers → API keys (`sk_test_…` first) | Server-side Stripe API calls (checkout, portal, cancel on account deletion) |
| `STRIPE_WEBHOOK_SECRET` | For payments | Stripe → Webhooks → endpoint signing secret (`whsec_…`) | Verifies every webhook before it can change a plan |
| `STRIPE_PRICE_PRO_MONTHLY` | For payments | Stripe product/price ID for Pro $9/month | Checkout price for Pro monthly |
| `STRIPE_PRICE_PRO_YEARLY` | For payments | Stripe price ID for Pro $90/year | Checkout price for Pro yearly |
| `STRIPE_PRICE_BUSINESS_MONTHLY` | For payments | Stripe price ID for Business $19/month | Checkout price for Business monthly |
| `STRIPE_PRICE_BUSINESS_YEARLY` | For payments | Stripe price ID for Business $190/year | Checkout price for Business yearly |
| `RESEND_API_KEY` | Optional | Resend dashboard | Sends follow-up emails and team invites when you explicitly click send |
| `EMAIL_FROM` | Optional | Verified sender in Resend, e.g. `QuotePing <reminders@yourdomain.com>` | From address for Resend |
| `ADMIN_SUBS` | Optional | Freebuff subject IDs of administrators, comma-separated | Promotes those accounts to the Admin role; removes admin from accounts that were promoted this way when omitted |

D1 is bound as `env.DB` by Sites (separate database for preview and production). No database URL is
needed.

### What stays off without keys

- No Stripe keys → `/api/billing/checkout` and `/api/billing/portal` return `503`, upgrade buttons are
  disabled and the billing page says payments are not connected. No payment is simulated.
- No `RESEND_API_KEY` / `EMAIL_FROM` → “Send email” buttons are hidden and the email endpoint returns
  `503 email_not_configured`. QuotePing never claims an email was sent.
- No `ADMIN_SUBS` → no account has the Admin role.

## 3. Stripe: test mode, then production

1. In Stripe (test mode first), create two products with recurring prices:
   - Pro: $9 USD monthly and $90 USD yearly
   - Business: $19 USD monthly and $190 USD yearly
2. Copy the four price IDs into `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`,
   `STRIPE_PRICE_BUSINESS_MONTHLY`, `STRIPE_PRICE_BUSINESS_YEARLY` for the environment you deploy.
3. Add the secret key as `STRIPE_SECRET_KEY`.
4. Add a webhook endpoint in Stripe pointing to `<APP_ORIGIN>/api/billing/webhook` with these events:
   - `checkout.session.completed`
   - `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
   - `invoice.paid`, `invoice.payment_succeeded`, `invoice.payment_failed`
   - `charge.refunded`
   Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
5. Enable the **customer portal** in Stripe (Settings → Billing → Customer portal) and allow
   switching between the Pro and Business prices and between monthly and yearly, plus cancellation.
   The portal is how existing subscribers upgrade, downgrade, change interval or cancel. New
   workspaces start a subscription through Checkout.
6. Test with Stripe test cards. Confirm that the plan changes only after the webhook arrives, that a
   repeated webhook delivery changes nothing, and that the billing history shows the payment.
7. **Activate production:** repeat steps 1–5 in Stripe live mode using live keys and live price IDs,
   set them in the **production** environment of the site, and set the webhook endpoint to the
   production URL. Never reuse test keys in production.

Duplicate webhooks are safe: each event ID is claimed once in `stripe_events` before processing, and
state for a subscription is replaced from the latest verified event.

## 4. Email (optional)

Set `RESEND_API_KEY` and `EMAIL_FROM` (a sender verified in Resend). Email is used in only two places,
always started by a user click: sending a follow-up for a reminder linked to a proposal, and sending a
team invite. Sent emails are recorded in `email_deliveries` only after the provider accepts them.
Reminders themselves only create in-app notifications; no scheduler sends email.

## 5. Admin access

1. Find the Freebuff subject ID (`sub`) for the administrator.
2. Add `ADMIN_SUBS=<sub1>,<sub2>` in Sites → Secrets.
3. Sign in again. The account role becomes `admin` and the Admin console link appears in the sidebar
   at `/admin`. Removing a subject from `ADMIN_SUBS` demotes that account on its next session sync.
   Manual role changes made directly in the database are never overwritten (`role_source = 'manual'`).
4. Admin actions (suspend, reactivate, support status changes) are written to `admin_audit_logs`.
   Admins cannot suspend other admins or themselves.

## 6. Preview and production

The site has two independent environments. Each has its own Worker, D1 database, secrets and URL.
Deploying to preview never touches production data. Production needs an explicit publish action and
its own Stripe/Resend/admin secrets.

### Deploy with Freebuff Sites

```sh
bun install
bun run build
```

Then use the Sites tools (or the Publish button) with the manifest `deploy.json`:

1. `sites deploy` with `environment: "preview"` and `manifestPath: "./deploy.json"`.
2. Check `sites inspect` shows the preview as published, then test the preview URL: public pages,
   Sign in with Freebuff, two accounts, plan limits, billing page and admin access.
3. When the preview passes, deploy with `environment: "production"`, then publish production.
4. Set production secrets in Sites → Secrets before taking real payments.

`deploy.json` uploads only `dist/web_app/index.js` and the static `dist/client` folder. The build
removes source maps and hidden files from `dist/`.

## 7. Database schema (D1)

Schema creation and migrations live in `src/worker/db.ts` (`ensureSchema`, migration version 1).
Every user-owned row carries `workspace_id` or `user_id` and every query binds both the ID from the
session and the record ID.

| Table | Purpose |
| --- | --- |
| `users` | Account profile synced from Freebuff (`sub`, name, email, picture, role, role_source, status, active_workspace_id, prefs editable flag) |
| `user_preferences` | In-app notification switches, product email switch, optional time zone |
| `workspaces` | Personal workspace per user and Business shared workspaces |
| `workspace_members` | Membership and role (`owner`, `member`) per workspace |
| `team_invites` | Email invites with SHA-256 token hash, status, expiry (7 days) |
| `clients` | Name, email, company, phone, notes; workspace scoped |
| `proposals` | Client link, title, description, amount (integer cents), currency, dates, status, follow-up date, notes, status timestamps |
| `reminders` | Title, notes, due time, status, source (`manual`/`auto`), optional proposal link, completion and email timestamps |
| `email_templates` | Four editable templates per workspace (`first_followup`, `friendly_reminder`, `second_followup`, `final_followup`) |
| `activities` | Activity timeline for proposals, clients, reminders, templates and team events |
| `notifications` | In-app notifications with read time and dedupe key |
| `subscriptions` | Authoritative subscription state per workspace, written only by verified Stripe webhooks |
| `payment_events` | Read-only record of payments, failures, refunds and subscription changes |
| `billing_customers` | Maps a user to their Stripe customer ID |
| `stripe_events` | Processed webhook event IDs (dedupe), kept after account deletion |
| `email_deliveries` | Log of accepted or failed provider sends |
| `support_messages` | Contact form messages for the admin support inbox |
| `admin_audit_logs` | Append-only log of privileged admin actions, kept after account deletion |
| `rate_limits` | Fixed-window counters for abuse-prone endpoints (contact, checkout, email sends, invites) |
| `schema_migrations` | Applied migration versions |

## 8. Auth and security summary

- Sessions are signed, encrypted, HttpOnly, SameSite=Lax cookies issued by `@freebuff/auth`. Every
  `/api/*` request except health, public config, contact and the Stripe webhook validates the session
  on the server.
- All workspace queries filter by the active workspace resolved from the authenticated user, not by
  a client-supplied workspace ID. Record IDs from another workspace return `404`.
- Plan limits (Free: 5 proposals, 10 clients, 3 templates, 1 seat) are enforced inside the SQL insert
  path and on every paid endpoint; the client cannot pass a plan value. Stripe prices and plans are
  mapped server-side from environment price IDs.
- Non-GET API requests require a same-origin `Origin`/`Referer` (besides signature-verified Stripe
  webhooks). Input is validated by strict allowlists of keys and length/format checks; SQL uses bound
  parameters; React escapes output.
- Rate limits apply to contact messages, checkout creation, reminder emails, team invites and login
  attempts at the auth layer. Security headers (CSP, frame, referrer, nosniff, permissions) are added
  when `APP_ORIGIN` is set.

## 9. Product notes and editable placeholders

- **Legal pages:** Privacy Policy, Terms of Service and Cookie settings are editable placeholders.
  Company name, registered address, jurisdiction, support email and effective dates are clearly marked
  and must be completed and reviewed by a qualified professional before launch. QuotePing claims no
  compliance certifications.
- **Testimonials:** Clearly labelled placeholders. No reviews are invented.
- **Authentication methods:** Sign in with Freebuff offers Google, GitHub and Apple through its own
  sign-in page. Email magic links and a QuotePing-specific password are not offered natively; the
  Login, Register and Password recovery pages explain this honestly.
- **“Viewed” status** is set by the user, not by automatic email-open tracking.
- **Proposal totals** sum USD, non-draft proposals only; other currencies and draft values are
  counted separately. Conversion rate = accepted ÷ (accepted + rejected).

## 10. Tests

`tests/app.test.ts` runs the Worker against Miniflare D1 with an injected identity header and a
signed Stripe webhook helper. It covers registration/session sync, protected routes, data isolation
between two users, client/proposal/reminder/template CRUD, Free plan limits through direct API calls,
subscription state from webhooks (including duplicate delivery, upgrades, cancellation, payments),
admin permissions and audit logs, team invites and seats, contact form rate limiting, export and
account deletion.
