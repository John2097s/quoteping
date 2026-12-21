import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useLocation, useRouter } from '../../router'
import { api, downloadFile, errorMessage, isApiError } from '../../api'
import { copyText, useAsync, useDocumentTitle } from '../../hooks'
import { useSession } from '../../session'
import {
  Badge,
  Banner,
  Button,
  ConfirmDialog,
  ErrorState,
  Icon,
  PageHeader,
  Switch,
  useToast,
} from '../../ui'
import { formatDate, formatDateTime } from '../../format'
import { PLANS } from '../../../shared/plans'
import type { AccountData, Preferences } from '../../../shared/types'

const TABS = [
  { id: 'profile', label: 'Profile', icon: 'user' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'security', label: 'Security', icon: 'shield' },
  { id: 'data', label: 'Data & privacy', icon: 'download' },
] as const

type TabId = (typeof TABS)[number]['id']

function timeZoneList(): string[] {
  try {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
    const zones = intl.supportedValuesOf?.('timeZone')
    if (zones && zones.length > 0) return ['UTC', ...zones.filter((zone) => zone !== 'UTC')]
  } catch {
    // fall through to the short list
  }
  return [
    'UTC',
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Los_Angeles',
    'Europe/London',
    'Europe/Berlin',
    'Europe/Paris',
    'Asia/Dubai',
    'Asia/Kolkata',
    'Asia/Singapore',
    'Asia/Tokyo',
    'Australia/Sydney',
  ]
}

export function SettingsPage() {
  useDocumentTitle('Settings')
  const { query } = useLocation()
  const { navigate } = useRouter()
  const { session, refresh } = useSession()
  const toast = useToast()
  const initialTab = (TABS.some((tab) => tab.id === query.get('tab')) ? query.get('tab') : 'profile') as TabId
  const [tab, setTab] = useState<TabId>(initialTab)

  const { data, setData, loading, error, reload } = useAsync<AccountData>(
    (signal) => api<AccountData>('/api/account', { signal }),
    [],
  )

  // Profile
  const [name, setName] = useState('')
  const [nameReady, setNameReady] = useState(false)
  const [savingName, setSavingName] = useState(false)
  const [nameError, setNameError] = useState<unknown>(null)

  // Preferences
  const [prefs, setPrefs] = useState<Preferences | null>(null)
  const [savingPrefs, setSavingPrefs] = useState(false)
  const [prefsError, setPrefsError] = useState<unknown>(null)

  // Security copy
  const [copiedId, setCopiedId] = useState(false)

  // Data
  const [exportBusy, setExportBusy] = useState<string | null>(null)
  const [deleteInput, setDeleteInput] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<unknown>(null)

  useEffect(() => {
    if (!data) return
    if (!nameReady) {
      setName(data.user.name ?? '')
      setNameReady(true)
    }
    if (!prefs) setPrefs(data.preferences)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  useEffect(() => {
    const wanted = query.get('tab')
    if (wanted && TABS.some((item) => item.id === wanted) && wanted !== tab) {
      setTab(wanted as TabId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  const zones = useMemo(() => timeZoneList(), [])
  const plan = session?.workspace?.plan ?? 'free'
  const planInfo = PLANS[plan]
  const isOwner = Boolean(session?.workspace?.isOwner)
  const emailConfigured = Boolean(session?.publicConfig.email)

  function switchTab(next: TabId) {
    setTab(next)
    navigate(`/app/settings${next === 'profile' ? '' : `?tab=${next}`}`, { replace: true })
  }

  function updatePref<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setPrefs((current) => (current ? { ...current, [key]: value } : current))
  }

  async function saveName(event: FormEvent) {
    event.preventDefault()
    if (savingName) return
    const trimmed = name.trim()
    if (trimmed.length < 1) {
      setNameError(new Error('Enter your name.'))
      return
    }
    setSavingName(true)
    setNameError(null)
    try {
      await api('/api/account/profile', { method: 'PATCH', body: { name: trimmed } })
      setData((current) =>
        current ? { ...current, user: { ...current.user, name: trimmed } } : current,
      )
      await refresh()
      toast.success('Profile updated.')
    } catch (err) {
      setNameError(err)
    } finally {
      setSavingName(false)
    }
  }

  async function savePrefs(event: FormEvent) {
    event.preventDefault()
    if (!prefs || savingPrefs) return
    setSavingPrefs(true)
    setPrefsError(null)
    try {
      const result = await api<{ preferences: Preferences }>('/api/account/preferences', {
        method: 'PATCH',
        body: {
          inAppReminders: prefs.inAppReminders,
          inAppSubscription: prefs.inAppSubscription,
          inAppAccount: prefs.inAppAccount,
          productEmails: prefs.productEmails,
          timezone: prefs.timezone || null,
        },
      })
      setPrefs(result.preferences)
      setData((current) => (current ? { ...current, preferences: result.preferences } : current))
      toast.success('Notification preferences saved.')
    } catch (err) {
      setPrefsError(err)
    } finally {
      setSavingPrefs(false)
    }
  }

  async function copyAccountId() {
    if (!data) return
    const ok = await copyText(data.user.accountId)
    if (ok) {
      setCopiedId(true)
      window.setTimeout(() => setCopiedId(false), 2000)
    } else {
      toast.error('Could not copy. Select the ID and copy it manually.')
    }
  }

  async function runExport(kind: 'json' | 'proposals' | 'clients') {
    if (exportBusy) return
    setExportBusy(kind)
    try {
      if (kind === 'json') {
        await downloadFile('/api/account/export', 'quoteping-account-export.json')
        toast.success('Your data export was downloaded.')
      } else {
        await downloadFile(`/api/account/export/csv?type=${kind}`, `quoteping-${kind}.csv`)
        toast.success(`Your ${kind} CSV was downloaded.`)
      }
    } catch (err) {
      if (isApiError(err) && err.code === 'plan_limit') {
        toast.error(err.message)
      } else {
        toast.error(errorMessage(err))
      }
    } finally {
      setExportBusy(null)
    }
  }

  async function confirmDelete() {
    if (deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await api('/api/account', { method: 'DELETE', body: { confirm: 'DELETE' } })
      window.location.assign('/')
    } catch (err) {
      setDeleteError(err)
      setDeleting(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="stack">
        <PageHeader title="Settings" />
        <div className="settings-layout" aria-hidden="true">
          <div className="settings-nav">
            {TABS.map((item) => (
              <span key={item.id} className="skeleton" style={{ height: 38, borderRadius: 10 }} />
            ))}
          </div>
          <div className="card card-pad skeleton-lines">
            <span className="skeleton" style={{ width: '35%', height: 18 }} />
            <span className="skeleton" style={{ width: '100%', height: 38 }} />
            <span className="skeleton" style={{ width: '100%', height: 38 }} />
            <span className="skeleton" style={{ width: '25%', height: 36 }} />
          </div>
        </div>
      </div>
    )
  }
  if (error && !data) {
    return (
      <div className="stack">
        <PageHeader title="Settings" />
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      </div>
    )
  }
  if (!data || !prefs) return null

  const prefsDirty = JSON.stringify(prefs) !== JSON.stringify(data.preferences)
  const nameDirty = name.trim() !== (data.user.name ?? '')

  return (
    <div className="stack">
      <PageHeader
        title="Settings"
        subtitle="Manage your profile, notification preferences, security and personal data."
      />

      <div className="settings-layout">
        <nav className="settings-nav" role="tablist" aria-label="Settings sections" aria-orientation="vertical">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`settings-nav-item${tab === item.id ? ' is-active' : ''}`}
              onClick={() => switchTab(item.id)}
            >
              <Icon name={item.icon} size={17} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="stack settings-panels">
          {tab === 'profile' ? (
            <section className="card card-pad" role="tabpanel" aria-labelledby="profile-title">
              <h2 id="profile-title" className="card-title">
                Profile
              </h2>
              <p className="card-sub">
                This name appears on activity you record and on emailed follow-ups sent from your
                workspace.
              </p>
              <form className="form-grid mt-16" onSubmit={saveName} noValidate>
                {nameError ? (
                  <div className="form-span">
                    <Banner tone="error" title="Could not update your profile">
                      {errorMessage(nameError)}
                    </Banner>
                  </div>
                ) : null}
                <div className="field form-span">
                  <label className="field-label" htmlFor="profile-name">
                    Full name
                  </label>
                  <input
                    id="profile-name"
                    className="input"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={80}
                    autoComplete="name"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="profile-email">
                    Email address
                  </label>
                  <input
                    id="profile-email"
                    className="input"
                    value={data.user.email ?? ''}
                    readOnly
                    aria-readonly="true"
                  />
                  <span className="field-hint">
                    Your email comes from your Freebuff sign-in and cannot be changed here.
                  </span>
                </div>
                <div className="field">
                  <span className="field-label">Sign-in provider</span>
                  <div className="readonly-box">
                    <Icon name="shield" size={15} />
                    <span>
                      {data.authProvider === 'freebuff' ? 'Freebuff (OpenID Connect)' : 'Local preview session'}
                    </span>
                  </div>
                </div>
                <div className="field">
                  <span className="field-label">Account ID</span>
                  <div className="readonly-box readonly-box-mono">
                    <span className="truncate">{data.user.accountId}</span>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      aria-label="Copy account ID"
                      title="Copy account ID"
                      onClick={() => void copyAccountId()}
                    >
                      <Icon name={copiedId ? 'check' : 'copy'} size={14} />
                    </button>
                  </div>
                  <span className="field-hint">Use this ID when you contact support about your account.</span>
                </div>
                <div className="field">
                  <span className="field-label">Member since</span>
                  <div className="readonly-box">
                    <Icon name="calendar" size={15} />
                    <span>{formatDate(data.user.createdAt)}</span>
                  </div>
                </div>
                <div className="form-span form-actions">
                  <span className="field-hint">
                    Status: <Badge tone={data.user.status === 'active' ? 'green' : 'red'}>{data.user.status}</Badge>{' '}
                    Role: <Badge tone={data.user.role === 'admin' ? 'violet' : 'slate'}>{data.user.role}</Badge>
                  </span>
                  <Button variant="primary" type="submit" loading={savingName} disabled={!nameDirty}>
                    Save profile
                  </Button>
                </div>
              </form>
            </section>
          ) : null}

          {tab === 'notifications' ? (
            <section className="card card-pad" role="tabpanel" aria-labelledby="notifications-title">
              <h2 id="notifications-title" className="card-title">
                Notification preferences
              </h2>
              <p className="card-sub">
                Choose what QuotePing tells you about inside the app. These switches never turn on
                outside email or push delivery.
              </p>
              <form onSubmit={savePrefs} noValidate>
                {prefsError ? (
                  <div className="mt-16">
                    <Banner tone="error" title="Could not save your preferences">
                      {errorMessage(prefsError)}
                    </Banner>
                  </div>
                ) : null}
                <div className="switch-list mt-16">
                  <Switch
                    checked={prefs.inAppReminders}
                    onChange={(value) => updatePref('inAppReminders', value)}
                    label="Reminder notifications"
                    description="Tell me in the app when a follow-up reminder is due and when a proposal follow-up needs attention."
                  />
                  <Switch
                    checked={prefs.inAppSubscription}
                    onChange={(value) => updatePref('inAppSubscription', value)}
                    label="Subscription notifications"
                    description="Tell me in the app when my plan changes, a payment fails or a subscription is canceled."
                  />
                  <Switch
                    checked={prefs.inAppAccount}
                    onChange={(value) => updatePref('inAppAccount', value)}
                    label="Account notifications"
                    description="Security and account updates, such as team membership changes."
                  />
                  <Switch
                    checked={prefs.productEmails}
                    onChange={(value) => updatePref('productEmails', value)}
                    label="Product updates by email"
                    description={
                      emailConfigured
                        ? 'Allow occasional product news by email. Transactional messages you send yourself are not affected.'
                        : 'Allow occasional product news by email. Email delivery is not connected on this deployment yet, so no product email can be sent at this time.'
                    }
                  />
                </div>
                <div className="field mt-16 settings-tz">
                  <label className="field-label" htmlFor="prefs-timezone">
                    Time zone
                  </label>
                  <select
                    id="prefs-timezone"
                    className="select"
                    value={prefs.timezone ?? ''}
                    onChange={(event) => updatePref('timezone', event.target.value || null)}
                  >
                    <option value="">Not set (use my device time zone)</option>
                    {zones.map((zone) => (
                      <option key={zone} value={zone}>
                        {zone}
                      </option>
                    ))}
                  </select>
                  <span className="field-hint">
                    Reminder times are stored in UTC and shown in your device time zone. This
                    preference is saved with your profile.
                  </span>
                </div>
                <div className="form-actions">
                  <span className="field-hint">
                    {prefs.updatedAt ? `Last saved ${formatDateTime(prefs.updatedAt)}` : ''}
                  </span>
                  <Button variant="primary" type="submit" loading={savingPrefs} disabled={!prefsDirty}>
                    Save preferences
                  </Button>
                </div>
              </form>
            </section>
          ) : null}

          {tab === 'security' ? (
            <section className="card card-pad" role="tabpanel" aria-labelledby="security-title">
              <h2 id="security-title" className="card-title">
                Security
              </h2>
              <p className="card-sub">
                How sign-in and sessions work for your QuotePing account.
              </p>
              <div className="security-list mt-16">
                <div className="security-item">
                  <span className="security-icon" aria-hidden="true">
                    <Icon name="shield" size={18} />
                  </span>
                  <div>
                    <h3>Sign-in method</h3>
                    <p>
                      {data.authProvider === 'freebuff'
                        ? 'You sign in through Freebuff (OpenID Connect), which supports Google, GitHub and Apple sign-in on its sign-in page. QuotePing never sees or stores a password for your account. Email magic links and a QuotePing-specific password are not offered natively.'
                        : 'You are using a local preview session. Real sign-in is handled through Freebuff when the site is deployed.'}
                    </p>
                  </div>
                </div>
                <div className="security-item">
                  <span className="security-icon" aria-hidden="true">
                    <Icon name="lock" size={18} />
                  </span>
                  <div>
                    <h3>Session cookie</h3>
                    <p>
                      Your session uses a signed, encrypted cookie set by the authentication layer.
                      It is HttpOnly, so browser scripts cannot read it, and SameSite=Lax, so other
                      sites cannot make changes on your behalf. Every API request checks the
                      session on the server before it returns any workspace data.
                    </p>
                  </div>
                </div>
                <div className="security-item">
                  <span className="security-icon" aria-hidden="true">
                    <Icon name="users" size={18} />
                  </span>
                  <div>
                    <h3>Workspace access</h3>
                    <p>
                      Your clients, proposals, reminders and templates are stored in your workspace
                      and are visible only to its members. Every record lookup is filtered by your
                      workspace on the server, so changing an ID in a request cannot reach another
                      workspace. Admin permissions are checked on the server, and admin actions are
                      logged.
                    </p>
                  </div>
                </div>
                <div className="security-item">
                  <span className="security-icon" aria-hidden="true">
                    <Icon name="help" size={18} />
                  </span>
                  <div>
                    <h3>Account recovery</h3>
                    <p>
                      Because there is no QuotePing password, recovery works through your Freebuff
                      sign-in (Google, GitHub or Apple account recovery).{' '}
                      <Link to="/forgot-password" className="link">
                        Read the recovery steps
                      </Link>
                      .
                    </p>
                  </div>
                </div>
              </div>

              <div className="security-signout mt-16">
                {session?.mode === 'local' ? (
                  <p className="info-note">
                    <Icon name="info" size={15} />
                    <span>Local preview session: sign-out is handled by the deployed site.</span>
                  </p>
                ) : (
                  <form method="post" action="/auth/freebuff/signout">
                    <Button variant="secondary" type="submit" icon="logout">
                      Sign out of QuotePing
                    </Button>
                  </form>
                )}
                <Link to="/app/billing" className="btn btn-ghost">
                  Plan and billing
                </Link>
              </div>
            </section>
          ) : null}

          {tab === 'data' ? (
            <>
              <section className="card card-pad" role="tabpanel" aria-labelledby="data-title">
                <h2 id="data-title" className="card-title">
                  Export your data
                </h2>
                <p className="card-sub">
                  Download a copy of the personal data in your account. Exports are generated on the
                  server for your signed-in account only.
                </p>
                <div className="export-grid mt-16">
                  <div className="export-item">
                    <div>
                      <h3>
                        Account export (JSON) <Badge tone="green">Included on Free</Badge>
                      </h3>
                      <p>
                        Profile, preferences, clients, proposals, reminders, templates, activity
                        history, notifications, payment events and workspace membership.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      icon="download"
                      loading={exportBusy === 'json'}
                      disabled={exportBusy !== null && exportBusy !== 'json'}
                      onClick={() => void runExport('json')}
                    >
                      Download JSON
                    </Button>
                  </div>
                  <div className="export-item">
                    <div>
                      <h3>
                        Proposals (CSV) <Badge tone="blue">Pro and Business</Badge>
                      </h3>
                      <p>All proposals with client, status, amount, currency and key dates for spreadsheets.</p>
                    </div>
                    {plan === 'free' ? (
                      <Link to="/app/billing" className="btn btn-secondary">
                        <Icon name="lock" size={15} />
                        <span>Upgrade to export</span>
                      </Link>
                    ) : (
                      <Button
                        variant="secondary"
                        icon="download"
                        loading={exportBusy === 'proposals'}
                        disabled={exportBusy !== null && exportBusy !== 'proposals'}
                        onClick={() => void runExport('proposals')}
                      >
                        Download CSV
                      </Button>
                    )}
                  </div>
                  <div className="export-item">
                    <div>
                      <h3>
                        Clients (CSV) <Badge tone="blue">Pro and Business</Badge>
                      </h3>
                      <p>All clients with company, email, phone and proposal totals.</p>
                    </div>
                    {plan === 'free' ? (
                      <Link to="/app/billing" className="btn btn-secondary">
                        <Icon name="lock" size={15} />
                        <span>Upgrade to export</span>
                      </Link>
                    ) : (
                      <Button
                        variant="secondary"
                        icon="download"
                        loading={exportBusy === 'clients'}
                        disabled={exportBusy !== null && exportBusy !== 'clients'}
                        onClick={() => void runExport('clients')}
                      >
                        Download CSV
                      </Button>
                    )}
                  </div>
                </div>
              </section>

              <section className="card card-pad danger-card" aria-labelledby="delete-title">
                <h2 id="delete-title" className="card-title">
                  Delete your account
                </h2>
                <p className="card-sub">
                  This permanently deletes your account and workspace data. It cannot be undone.
                </p>
                <div className="danger-body">
                  <ul className="danger-list">
                    <li>Your clients, proposals, reminders, templates, notifications and activity history are deleted.</li>
                    <li>
                      Your personal workspace is removed. If you own a team workspace, other members
                      lose access to it.
                    </li>
                    <li>
                      Any active paid subscription is canceled in Stripe first. If the cancellation
                      fails, the account is not deleted and you can try again.
                    </li>
                    <li>Anonymous security records (processed payment events and admin audit logs) are kept for integrity.</li>
                    <li>
                      Your Freebuff sign-in stays active. If you sign in again later, a new, empty
                      workspace is created.
                    </li>
                  </ul>
                  {deleteError ? (
                    <div className="mt-12">
                      <Banner tone="error" title="Your account was not deleted">
                        {errorMessage(deleteError)}
                      </Banner>
                    </div>
                  ) : null}
                  <div className="danger-action">
                    <div className="field">
                      <label className="field-label" htmlFor="delete-confirm">
                        Type DELETE to confirm
                      </label>
                      <input
                        id="delete-confirm"
                        className="input"
                        value={deleteInput}
                        onChange={(event) => setDeleteInput(event.target.value)}
                        placeholder="DELETE"
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </div>
                    <Button
                      variant="danger"
                      icon="trash"
                      disabled={deleteInput !== 'DELETE'}
                      onClick={() => {
                        setDeleteError(null)
                        setDeleteOpen(true)
                      }}
                    >
                      Delete my account
                    </Button>
                  </div>
                  {plan !== 'free' ? (
                    <p className="field-hint mt-12">
                      You are on the {planInfo.name} plan. Deleting your account cancels the paid
                      subscription. You may also want to{' '}
                      <Link to="/app/billing" className="link">
                        manage billing
                      </Link>{' '}
                      first.
                    </p>
                  ) : null}
                </div>
              </section>
            </>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete your account permanently?"
        confirmLabel="Delete account"
        tone="danger"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setDeleteOpen(false)
        }}
        onConfirm={() => void confirmDelete()}
        message={
          <>
            All clients, proposals, reminders and history in your workspace will be deleted. Any
            paid subscription is canceled first. This action cannot be undone.
          </>
        }
      />
    </div>
  )
}
