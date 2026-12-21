import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useRouter } from '../../router'
import { api, errorMessage, isApiError } from '../../api'
import { useAsync, useDocumentTitle } from '../../hooks'
import { useSession } from '../../session'
import {
  Banner,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PageHeader,
  Switch,
  useToast,
} from '../../ui'
import { toDateInput } from '../../format'
import {
  CURRENCIES,
  PLANS,
  type CurrencyCode,
  type PlanId,
} from '../../../shared/plans'
import {
  PROPOSAL_STATUSES,
  PROPOSAL_STATUS_LABELS,
  type ClientListResponse,
  type ProposalDetail,
  type ProposalStatus,
  type ProposalSummary,
} from '../../../shared/types'
import { BackLink, DetailSkeleton } from './shared'

function todayInput(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

type FieldErrors = Partial<
  Record<'clientId' | 'title' | 'amount' | 'issueDate' | 'expirationDate' | 'followUpDate', string>
>

export function ProposalFormPage({ params }: { params: Record<string, string> }) {
  const isEdit = Boolean(params.id)
  const proposalId = params.id ?? ''
  const { query } = useLocation()
  const { navigate } = useRouter()
  const { session } = useSession()
  const toast = useToast()
  useDocumentTitle(isEdit ? 'Edit proposal' : 'New proposal')

  const plan = (session?.workspace?.plan ?? 'free') as PlanId
  const planInfo = PLANS[plan]
  const canAutoSchedule = planInfo.features.autoScheduling

  const clients = useAsync<ClientListResponse>(
    (signal) => api<ClientListResponse>('/api/clients?limit=100&sort=name&dir=asc', { signal }),
    [],
  )
  const existing = useAsync<ProposalDetail>(
    (signal) =>
      isEdit ? api<ProposalDetail>(`/api/proposals/${proposalId}`, { signal }) : Promise.resolve(null as never),
    [isEdit, proposalId],
  )

  const [clientId, setClientId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<CurrencyCode>('USD')
  const [issueDate, setIssueDate] = useState(todayInput())
  const [expirationDate, setExpirationDate] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const [status, setStatus] = useState<ProposalStatus>('draft')
  const [notes, setNotes] = useState('')
  const [autoSchedule, setAutoSchedule] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)
  const filled = useRef(false)

  // Prefill for edit, or preselect a client from ?clientId=... on create.
  useEffect(() => {
    if (isEdit) {
      if (filled.current || !existing.data) return
      filled.current = true
      const proposal = existing.data.proposal
      setClientId(proposal.clientId ?? '')
      setTitle(proposal.title)
      setDescription(proposal.description ?? '')
      setAmount((proposal.amountCents / 100).toFixed(2))
      setCurrency((CURRENCIES as readonly string[]).includes(proposal.currency)
        ? (proposal.currency as CurrencyCode)
        : 'USD')
      setIssueDate(toDateInput(proposal.issueDate) || todayInput())
      setExpirationDate(toDateInput(proposal.expirationDate))
      setFollowUpDate(toDateInput(proposal.followUpDate))
      setStatus(proposal.status)
      setNotes(proposal.notes ?? '')
    } else {
      const preset = query.get('clientId')
      if (preset) setClientId((current) => current || preset)
    }
  }, [isEdit, existing.data, query])

  const clientOptions = useMemo(() => {
    const list = clients.data?.clients ?? []
    const current = existing.data?.proposal
    if (current?.clientId && !list.some((client) => client.id === current.clientId)) {
      return [
        {
          id: current.clientId,
          name: current.clientName ?? 'Current client',
          company: current.clientCompany,
        } as ClientListResponse['clients'][number],
        ...list,
      ]
    }
    return list
  }, [clients.data, existing.data])
  const loading = clients.loading || (isEdit && existing.loading)

  function validate(): FieldErrors {
    const errors: FieldErrors = {}
    if (!clientId) errors.clientId = 'Choose a client for this proposal.'
    else if (!clientOptions.some((client) => client.id === clientId)) {
      errors.clientId = 'Choose a client from your workspace.'
    }
    const trimmedTitle = title.trim()
    if (trimmedTitle.length < 2) errors.title = 'Enter a title with at least 2 characters.'
    else if (trimmedTitle.length > 160) errors.title = 'Keep the title to 160 characters or fewer.'
    const numeric = Number(amount)
    if (amount.trim() === '' || !Number.isFinite(numeric) || numeric < 0) {
      errors.amount = 'Enter an amount of 0 or more.'
    } else if (numeric > 1_000_000_000) {
      errors.amount = 'That amount is too large.'
    }
    if (!issueDate) errors.issueDate = 'Choose a creation date.'
    if (expirationDate && issueDate && expirationDate < issueDate) {
      errors.expirationDate = 'The expiration date must be on or after the creation date.'
    }
    return errors
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const errors = validate()
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      setSubmitError(null)
      return
    }
    setSaving(true)
    setSubmitError(null)
    const payload = {
      clientId,
      title: title.trim(),
      description: description.trim() || null,
      amount: Number(amount),
      currency,
      issueDate,
      expirationDate: expirationDate || null,
      followUpDate: followUpDate || null,
      status,
      notes: notes.trim() || null,
    }
    try {
      if (isEdit) {
        const result = await api<{ proposal: ProposalSummary }>(`/api/proposals/${proposalId}`, {
          method: 'PATCH',
          body: payload,
        })
        toast.success('Proposal updated.')
        navigate(`/app/proposals/${result.proposal.id}`)
      } else {
        const result = await api<{ proposal: ProposalSummary; createdReminders: number }>(
          '/api/proposals',
          { method: 'POST', body: { ...payload, autoSchedule: canAutoSchedule && autoSchedule } },
        )
        toast.success(
          result.createdReminders > 0
            ? `Proposal created with ${result.createdReminders} follow-up reminders scheduled.`
            : 'Proposal created.',
        )
        navigate(`/app/proposals/${result.proposal.id}`)
      }
    } catch (err) {
      setSubmitError(err)
      setSaving(false)
    }
  }

  if (loading && !isEdit) {
    return (
      <div className="stack">
        <BackLink to="/app/proposals">Proposals</BackLink>
        <div className="skeleton-lines">
          <span className="skeleton" style={{ width: 220, height: 28 }} />
          <span className="skeleton" style={{ width: 320, height: 12 }} />
        </div>
        <DetailSkeleton />
      </div>
    )
  }

  if (clients.error && !isEdit) {
    return (
      <div className="stack">
        <BackLink to="/app/proposals">Proposals</BackLink>
        <ErrorState message={errorMessage(clients.error)} onRetry={clients.reload} />
      </div>
    )
  }

  if (isEdit && existing.error) {
    return (
      <div className="stack">
        <BackLink to="/app/proposals">Proposals</BackLink>
        <ErrorState message={errorMessage(existing.error)} onRetry={existing.reload} />
      </div>
    )
  }

  if (isEdit && existing.loading && !existing.data) {
    return (
      <div className="stack">
        <BackLink to="/app/proposals">Proposals</BackLink>
        <DetailSkeleton />
      </div>
    )
  }

  if (!isEdit && clientOptions.length === 0) {
    return (
      <div className="stack">
        <BackLink to="/app/proposals">Proposals</BackLink>
        <PageHeader title="New proposal" />
        <div className="card card-pad">
          <EmptyState
            icon="users"
            title="Add a client first"
            action={
              <Link to="/app/clients?new=1" className="btn btn-primary">
                <Icon name="plus" size={16} />
                <span>Add a client</span>
              </Link>
            }
          >
            Every proposal belongs to a client. Add one client, then come back to create the
            proposal.
          </EmptyState>
        </div>
      </div>
    )
  }

  const planLimitHit = isApiError(submitError) && submitError.code === 'plan_limit'
  const backTo = isEdit ? `/app/proposals/${proposalId}` : '/app/proposals'

  return (
    <div className="stack">
      <BackLink to={backTo}>{isEdit ? 'Proposal' : 'Proposals'}</BackLink>
      <PageHeader
        title={isEdit ? 'Edit proposal' : 'New proposal'}
        subtitle={
          isEdit
            ? 'Update the details. Status changes and edits are recorded in the activity timeline.'
            : 'Add the essentials now. You can edit anything later and schedule follow-ups from the proposal page.'
        }
      />

      {submitError ? (
        <Banner
          tone={planLimitHit ? 'warning' : 'error'}
          title={planLimitHit ? 'Plan limit reached' : 'Could not save the proposal'}
          action={
            planLimitHit ? (
              <Link to="/app/billing" className="btn btn-primary btn-sm">
                See plans
              </Link>
            ) : undefined
          }
        >
          {errorMessage(submitError)}
        </Banner>
      ) : null}

      <form className="card card-pad form-card" onSubmit={submit} noValidate>
        <div className="form-grid">
          <div className="field">
            <label className="field-label" htmlFor="proposal-client">
              Client <span className="req" aria-hidden="true">*</span>
            </label>
            <select
              id="proposal-client"
              className={`select${fieldErrors.clientId ? ' is-invalid' : ''}`}
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              aria-invalid={Boolean(fieldErrors.clientId)}
              aria-describedby={fieldErrors.clientId ? 'proposal-client-error' : undefined}
            >
              <option value="">Choose a client…</option>
              {clientOptions.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                  {client.company ? ` — ${client.company}` : ''}
                </option>
              ))}
            </select>
            {fieldErrors.clientId ? (
              <span id="proposal-client-error" className="field-error">
                {fieldErrors.clientId}
              </span>
            ) : (
              <span className="field-hint">
                Not listed? <Link to="/app/clients?new=1" className="link">Add a client</Link> first.
              </span>
            )}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="proposal-status">
              Status
            </label>
            <select
              id="proposal-status"
              className="select"
              value={status}
              onChange={(event) => setStatus(event.target.value as ProposalStatus)}
            >
              {PROPOSAL_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {PROPOSAL_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
            <span className="field-hint">Use Draft until you send the proposal.</span>
          </div>

          <div className="field form-span">
            <label className="field-label" htmlFor="proposal-title">
              Title <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="proposal-title"
              className={`input${fieldErrors.title ? ' is-invalid' : ''}`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={160}
              placeholder="e.g. Website redesign for Northwind Studio"
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby={fieldErrors.title ? 'proposal-title-error' : undefined}
            />
            {fieldErrors.title ? (
              <span id="proposal-title-error" className="field-error">
                {fieldErrors.title}
              </span>
            ) : null}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="proposal-amount">
              Amount <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="proposal-amount"
              className={`input${fieldErrors.amount ? ' is-invalid' : ''}`}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="4500.00"
              aria-invalid={Boolean(fieldErrors.amount)}
              aria-describedby={fieldErrors.amount ? 'proposal-amount-error' : 'proposal-amount-hint'}
            />
            {fieldErrors.amount ? (
              <span id="proposal-amount-error" className="field-error">
                {fieldErrors.amount}
              </span>
            ) : (
              <span id="proposal-amount-hint" className="field-hint">
                Total value of the proposal, before tax if you charge tax.
              </span>
            )}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="proposal-currency">
              Currency
            </label>
            <select
              id="proposal-currency"
              className="select"
              value={currency}
              onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            <span className="field-hint">
              Dashboard value totals in USD only include USD proposals.
            </span>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="proposal-issue-date">
              Creation date <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="proposal-issue-date"
              className={`input${fieldErrors.issueDate ? ' is-invalid' : ''}`}
              type="date"
              value={issueDate}
              onChange={(event) => setIssueDate(event.target.value)}
              aria-invalid={Boolean(fieldErrors.issueDate)}
            />
            {fieldErrors.issueDate ? (
              <span className="field-error">{fieldErrors.issueDate}</span>
            ) : null}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="proposal-expiration-date">
              Expiration date
            </label>
            <input
              id="proposal-expiration-date"
              className={`input${fieldErrors.expirationDate ? ' is-invalid' : ''}`}
              type="date"
              value={expirationDate}
              onChange={(event) => setExpirationDate(event.target.value)}
              aria-invalid={Boolean(fieldErrors.expirationDate)}
              aria-describedby={fieldErrors.expirationDate ? 'proposal-expiration-error' : 'proposal-expiration-hint'}
            />
            {fieldErrors.expirationDate ? (
              <span id="proposal-expiration-error" className="field-error">
                {fieldErrors.expirationDate}
              </span>
            ) : (
              <span id="proposal-expiration-hint" className="field-hint">
                Optional. Open proposals expire automatically one day after this date.
              </span>
            )}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="proposal-followup-date">
              Follow-up date
            </label>
            <input
              id="proposal-followup-date"
              className="input"
              type="date"
              value={followUpDate}
              onChange={(event) => setFollowUpDate(event.target.value)}
              aria-describedby="proposal-followup-hint"
            />
            <span id="proposal-followup-hint" className="field-hint">
              Optional. The date you plan to check in with this client.
            </span>
          </div>

          <div className="field form-span">
            <label className="field-label" htmlFor="proposal-description">
              Description
            </label>
            <textarea
              id="proposal-description"
              className="textarea"
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={5000}
              placeholder="What you will deliver, scope, timeline, payment terms…"
            />
          </div>

          <div className="field form-span">
            <label className="field-label" htmlFor="proposal-notes">
              Private notes
            </label>
            <textarea
              id="proposal-notes"
              className="textarea"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={5000}
              placeholder="Internal notes: decision maker, budget signals, next steps…"
            />
            <span className="field-hint">Only your workspace can see these notes.</span>
          </div>

          {!isEdit ? (
            <div className="field form-span">
              {canAutoSchedule ? (
                <div className="auto-schedule">
                  <Switch
                    checked={autoSchedule}
                    onChange={setAutoSchedule}
                    label="Automatically schedule 3 follow-up reminders"
                    description={
                      followUpDate
                        ? 'Creates reminders at the follow-up date, then 4 and 9 days later at 09:00 UTC.'
                        : 'With no follow-up date set, creates reminders 3, 7 and 14 days after the creation date at 09:00 UTC.'
                    }
                  />
                  {autoSchedule ? (
                    <p className="auto-schedule-note">
                      <Icon name="info" size={14} />
                      <span>
                        These reminders appear in your Reminders list. They notify you inside
                        QuotePing only. No email is sent automatically.
                      </span>
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="auto-schedule auto-schedule-locked">
                  <span className="auto-schedule-lock" aria-hidden="true">
                    <Icon name="lock" size={16} />
                  </span>
                  <div>
                    <strong>Automated reminder scheduling is a Pro feature</strong>
                    <p>
                      On Free, add reminders by hand from the proposal page or the Reminders list.
                      Pro adds automatic schedules when you create a proposal.
                    </p>
                  </div>
                  {session?.workspace?.isOwner ? (
                    <Link to="/app/billing" className="btn btn-secondary btn-sm">
                      See plans
                    </Link>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="form-actions">
          <Link to={backTo} className="btn btn-ghost">
            Cancel
          </Link>
          <Button variant="primary" type="submit" loading={saving}>
            {isEdit ? 'Save changes' : 'Create proposal'}
          </Button>
        </div>
      </form>
    </div>
  )
}
