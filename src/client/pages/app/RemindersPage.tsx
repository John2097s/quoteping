import { useEffect, useState, type FormEvent } from 'react'
import { Link } from '../../router'
import { api, errorMessage, isApiError } from '../../api'
import { useAsync, useDocumentTitle } from '../../hooks'
import { useSession } from '../../session'
import {
  Badge,
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Icon,
  Modal,
  PageHeader,
  useToast,
} from '../../ui'
import {
  formatDateTime,
  formatDateTimeWithZone,
  fromDateTimeLocal,
  toDateTimeLocalValue,
} from '../../format'
import type {
  EmailTemplate,
  ProposalListResponse,
  Reminder,
  ReminderStatus,
} from '../../../shared/types'
import type { PlanId, TemplateKind } from '../../../shared/plans'
import { ListSkeleton } from './shared'

type Filter = 'upcoming' | 'overdue' | 'completed'
type RemindersResponse = {
  reminders: Reminder[]
  counts: { upcoming: number; overdue: number; completed: number; pending: number }
  filter: Filter
  limit: number
  offset: number
}
type TemplatesResponse = { templates: EmailTemplate[]; plan: PlanId; templateLimit: number }

function defaultDue(): string {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  date.setHours(9, 0, 0, 0)
  return toDateTimeLocalValue(date.getTime())
}

const FILTER_COPY: Record<Filter, { title: string; text: string }> = {
  upcoming: {
    title: 'No upcoming reminders',
    text: 'Schedule a follow-up with a date and time. It will appear here and in your in-app notifications when it is due.',
  },
  overdue: {
    title: 'Nothing is overdue',
    text: 'Every pending reminder is still in the future. Overdue reminders show up here with their original due date.',
  },
  completed: {
    title: 'No completed reminders yet',
    text: 'When you finish a follow-up, mark it complete. It moves here so you keep a record without cluttering your list.',
  },
}

export function RemindersPage() {
  useDocumentTitle('Reminders')
  const { session, refresh } = useSession()
  const toast = useToast()
  const [filter, setFilter] = useState<Filter>('upcoming')
  const emailConfigured = Boolean(session?.publicConfig.email)

  const { data, loading, error, reload } = useAsync<RemindersResponse>(
    (signal) => api<RemindersResponse>(`/api/reminders?filter=${filter}&limit=100`, { signal }),
    [filter],
  )
  const proposals = useAsync<ProposalListResponse>(
    (signal) => api<ProposalListResponse>('/api/proposals?limit=100&sort=updated&dir=desc', { signal }),
    [],
  )
  const templates = useAsync<TemplatesResponse>(
    (signal) => api<TemplatesResponse>('/api/templates', { signal }),
    [],
  )

  // Create / edit modal
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Reminder | null>(null)
  const [title, setTitle] = useState('')
  const [dueAt, setDueAt] = useState(defaultDue())
  const [proposalId, setProposalId] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<unknown>(null)

  // Postpone modal
  const [postponing, setPostponing] = useState<Reminder | null>(null)
  const [postponeDue, setPostponeDue] = useState('')
  const [postponeBusy, setPostponeBusy] = useState(false)
  const [postponeError, setPostponeError] = useState<unknown>(null)

  // Delete + complete
  const [deleting, setDeleting] = useState<Reminder | null>(null)
  const [busyDelete, setBusyDelete] = useState(false)
  const [rowBusy, setRowBusy] = useState<string | null>(null)

  // Email modal
  const [emailReminder, setEmailReminder] = useState<Reminder | null>(null)
  const [emailKind, setEmailKind] = useState<TemplateKind>('friendly_reminder')
  const [emailError, setEmailError] = useState<unknown>(null)
  const [sendingEmail, setSendingEmail] = useState(false)

  function openCreate() {
    setEditing(null)
    setTitle('')
    setDueAt(defaultDue())
    setProposalId('')
    setNotes('')
    setSaveError(null)
    setFormOpen(true)
  }

  function openEdit(reminder: Reminder) {
    setEditing(reminder)
    setTitle(reminder.title)
    setDueAt(toDateTimeLocalValue(reminder.dueAt))
    setProposalId(reminder.proposalId ?? '')
    setNotes(reminder.notes ?? '')
    setSaveError(null)
    setFormOpen(true)
  }

  function openPostpone(reminder: Reminder) {
    const next = new Date(reminder.dueAt)
    next.setDate(next.getDate() + 1)
    next.setHours(9, 0, 0, 0)
    setPostponeDue(toDateTimeLocalValue(next.getTime()))
    setPostponeError(null)
    setPostponing(reminder)
  }

  async function saveReminder(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    if (title.trim().length < 2) {
      setSaveError(new Error('Enter a reminder title with at least 2 characters.'))
      return
    }
    const dueIso = fromDateTimeLocal(dueAt)
    if (!dueIso) {
      setSaveError(new Error('Choose a date and time for the reminder.'))
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      if (editing) {
        await api(`/api/reminders/${editing.id}`, {
          method: 'PATCH',
          body: { title: title.trim(), dueAt: dueIso, notes: notes.trim() || null },
        })
        toast.success('Reminder updated.')
      } else {
        await api('/api/reminders', {
          method: 'POST',
          body: {
            title: title.trim(),
            dueAt: dueIso,
            notes: notes.trim() || null,
            proposalId: proposalId || null,
          },
        })
        toast.success('Reminder scheduled.')
      }
      setFormOpen(false)
      setEditing(null)
      reload()
      void refresh()
    } catch (err) {
      setSaveError(err)
    } finally {
      setSaving(false)
    }
  }

  async function submitPostpone(event: FormEvent) {
    event.preventDefault()
    if (!postponing || postponeBusy) return
    const dueIso = fromDateTimeLocal(postponeDue)
    if (!dueIso) {
      setPostponeError(new Error('Choose a new date and time.'))
      return
    }
    if (new Date(dueIso).getTime() === postponing.dueAt) {
      setPostponeError(new Error('Pick a different date or time to postpone this reminder.'))
      return
    }
    setPostponeBusy(true)
    setPostponeError(null)
    try {
      await api(`/api/reminders/${postponing.id}`, { method: 'PATCH', body: { dueAt: dueIso } })
      toast.success('Reminder postponed.')
      setPostponing(null)
      reload()
    } catch (err) {
      setPostponeError(err)
    } finally {
      setPostponeBusy(false)
    }
  }

  async function toggleComplete(reminder: Reminder) {
    if (rowBusy) return
    setRowBusy(reminder.id)
    const next: ReminderStatus = reminder.status === 'completed' ? 'pending' : 'completed'
    try {
      await api(`/api/reminders/${reminder.id}`, { method: 'PATCH', body: { status: next } })
      toast.success(next === 'completed' ? 'Reminder completed.' : 'Reminder reopened.')
      reload()
      void refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setRowBusy(null)
    }
  }

  async function confirmDelete() {
    if (!deleting || busyDelete) return
    setBusyDelete(true)
    try {
      await api(`/api/reminders/${deleting.id}`, { method: 'DELETE' })
      toast.success('Reminder deleted.')
      setDeleting(null)
      reload()
      void refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusyDelete(false)
    }
  }

  async function sendEmail(event: FormEvent) {
    event.preventDefault()
    if (!emailReminder || sendingEmail) return
    setSendingEmail(true)
    setEmailError(null)
    try {
      await api(`/api/reminders/${emailReminder.id}/email`, {
        method: 'POST',
        body: { kind: emailKind },
      })
      toast.success('The email provider accepted the message.')
      setEmailReminder(null)
      reload()
    } catch (err) {
      setEmailError(err)
    } finally {
      setSendingEmail(false)
    }
  }

  const counts = data?.counts
  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: 'upcoming', label: 'Upcoming', count: counts?.upcoming ?? 0 },
    { id: 'overdue', label: 'Overdue', count: counts?.overdue ?? 0 },
    { id: 'completed', label: 'Completed', count: counts?.completed ?? 0 },
  ]
  const allTemplates = templates.data?.templates ?? []
  const proposalOptions = proposals.data?.proposals ?? []

  return (
    <div className="stack">
      <PageHeader
        title="Reminders"
        subtitle="Your follow-ups, ordered by date. Reminders notify you inside QuotePing; no email goes out unless you send it yourself."
      >
        <Button variant="primary" icon="plus" onClick={openCreate}>
          New reminder
        </Button>
      </PageHeader>

      {!emailConfigured ? (
        <p className="info-note">
          <Icon name="info" size={15} />
          <span>
            Email delivery is not connected on this deployment. Reminders and notifications stay
            inside QuotePing. Use{' '}
            <Link to="/app/templates" className="link">
              Email templates
            </Link>{' '}
            to copy a message and send it from your own email app.
          </span>
        </p>
      ) : null}

      <div className="status-tabs" role="tablist" aria-label="Reminder list">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            className={`status-tab${filter === tab.id ? ' is-active' : ''}${
              tab.id === 'overdue' && tab.count > 0 ? ' is-alert' : ''
            }`}
            onClick={() => setFilter(tab.id)}
          >
            {tab.label}
            <span className="status-tab-count">{tab.count}</span>
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="card card-pad">
          <ListSkeleton rows={5} />
        </div>
      ) : error && !data ? (
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      ) : data && data.reminders.length === 0 ? (
        <div className="card card-pad">
          <EmptyState
            icon={filter === 'overdue' ? 'check' : filter === 'completed' ? 'inbox' : 'clock'}
            title={FILTER_COPY[filter].title}
            action={
              filter === 'upcoming' ? (
                <Button variant="primary" icon="plus" onClick={openCreate}>
                  Schedule a reminder
                </Button>
              ) : filter === 'overdue' ? (
                <Link to="/app/proposals" className="btn btn-secondary btn-sm">
                  Review open proposals
                </Link>
              ) : undefined
            }
          >
            {FILTER_COPY[filter].text}
          </EmptyState>
        </div>
      ) : data ? (
        <ul className={`reminder-list${loading ? ' is-updating' : ''}`} aria-busy={loading}>
          {data.reminders.map((reminder) => {
            const isCompleted = reminder.status === 'completed'
            const overdue = !isCompleted && reminder.dueAt < Date.now()
            return (
              <li
                key={reminder.id}
                className={`card reminder-item${overdue ? ' is-overdue' : ''}${
                  isCompleted ? ' is-completed' : ''
                }`}
              >
                <span
                  className={`reminder-item-icon${overdue ? ' is-overdue' : ''}${
                    isCompleted ? ' is-completed' : ''
                  }`}
                  aria-hidden="true"
                >
                  <Icon name={isCompleted ? 'check' : overdue ? 'alert' : 'clock'} size={18} />
                </span>
                <div className="reminder-item-main">
                  <div className="reminder-item-title-row">
                    <h2 className="reminder-item-title">{reminder.title}</h2>
                    {overdue ? <Badge tone="red">Overdue</Badge> : null}
                    {isCompleted ? <Badge tone="green">Completed</Badge> : null}
                    {reminder.source === 'auto' ? <Badge tone="blue">Auto-scheduled</Badge> : null}
                  </div>
                  <p className={`reminder-item-due${overdue ? ' text-red' : ''}`}>
                    <Icon name="calendar" size={14} />
                    <span>
                      {formatDateTimeWithZone(reminder.dueAt)}
                      {overdue ? ` · overdue since ${formatDateTime(reminder.dueAt)}` : ''}
                    </span>
                  </p>
                  {reminder.proposalId ? (
                    <p className="reminder-item-link">
                      <Icon name="file" size={14} />
                      <span>
                        <Link to={`/app/proposals/${reminder.proposalId}`} className="link">
                          {reminder.proposalTitle || 'Linked proposal'}
                        </Link>
                        {reminder.clientName ? ` · ${reminder.clientName}` : ''}
                      </span>
                    </p>
                  ) : (
                    <p className="reminder-item-link faint">
                      <Icon name="info" size={14} />
                      <span>Not linked to a proposal</span>
                    </p>
                  )}
                  {reminder.notes ? <p className="reminder-item-notes">{reminder.notes}</p> : null}
                  {reminder.emailSentAt ? (
                    <p className="reminder-item-meta">
                      <Icon name="mail" size={13} />
                      <span>Email accepted by the provider on {formatDateTime(reminder.emailSentAt)}</span>
                    </p>
                  ) : null}
                  {isCompleted && reminder.completedAt ? (
                    <p className="reminder-item-meta">
                      <Icon name="check" size={13} />
                      <span>Completed {formatDateTime(reminder.completedAt)}</span>
                    </p>
                  ) : null}

                  <div className="reminder-item-actions">
                    <Button
                      variant={isCompleted ? 'ghost' : 'primary'}
                      size="sm"
                      icon={isCompleted ? 'refresh' : 'check'}
                      loading={rowBusy === reminder.id}
                      onClick={() => void toggleComplete(reminder)}
                    >
                      {isCompleted ? 'Reopen' : 'Mark complete'}
                    </Button>
                    {!isCompleted ? (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon="calendar"
                          onClick={() => openPostpone(reminder)}
                        >
                          Postpone
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon="edit"
                          onClick={() => openEdit(reminder)}
                        >
                          Edit
                        </Button>
                        {emailConfigured && reminder.proposalId ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon="send"
                            onClick={() => {
                              setEmailKind('friendly_reminder')
                              setEmailError(null)
                              setEmailReminder(reminder)
                            }}
                          >
                            Send email
                          </Button>
                        ) : null}
                      </>
                    ) : null}
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      aria-label={`Delete reminder ${reminder.title}`}
                      title="Delete reminder"
                      onClick={() => setDeleting(reminder)}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}

      {/* Create / edit */}
      <Modal
        open={formOpen}
        onClose={() => {
          if (!saving) setFormOpen(false)
        }}
        title={editing ? 'Edit reminder' : 'New reminder'}
        description={
          editing
            ? 'Change the title, due date, time or notes.'
            : 'Pick a date and time. You will see an in-app notification when it is due.'
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="reminder-form" loading={saving}>
              {editing ? 'Save changes' : 'Schedule reminder'}
            </Button>
          </>
        }
      >
        <form id="reminder-form" className="form-grid" onSubmit={saveReminder} noValidate>
          {saveError ? (
            <div className="form-span">
              <Banner tone="error" title="Could not save the reminder">
                {errorMessage(saveError)}
              </Banner>
            </div>
          ) : null}
          <div className="field form-span">
            <label className="field-label" htmlFor="reminder-form-title">
              Title <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="reminder-form-title"
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={160}
              placeholder="e.g. Call Jordan about the proposal"
              data-autofocus
            />
          </div>
          <div className="field form-span">
            <label className="field-label" htmlFor="reminder-form-due">
              Due date and time <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="reminder-form-due"
              className="input"
              type="datetime-local"
              value={dueAt}
              onChange={(event) => setDueAt(event.target.value)}
            />
            <span className="field-hint">Shown in your local time zone.</span>
          </div>
          {!editing ? (
            <div className="field form-span">
              <label className="field-label" htmlFor="reminder-form-proposal">
                Link to a proposal
              </label>
              <select
                id="reminder-form-proposal"
                className="select"
                value={proposalId}
                onChange={(event) => setProposalId(event.target.value)}
              >
                <option value="">No linked proposal</option>
                {proposalOptions.map((proposal) => (
                  <option key={proposal.id} value={proposal.id}>
                    {proposal.title}
                    {proposal.clientName ? ` — ${proposal.clientName}` : ''}
                  </option>
                ))}
              </select>
              <span className="field-hint">
                Linked reminders show the proposal and client here, and can send a follow-up email
                when email delivery is connected.
              </span>
            </div>
          ) : editing.proposalId ? (
            <div className="form-span">
              <p className="field-hint">
                Linked to{' '}
                <Link to={`/app/proposals/${editing.proposalId}`} className="link">
                  {editing.proposalTitle || 'a proposal'}
                </Link>
                . Links cannot be changed after a reminder is created.
              </p>
            </div>
          ) : null}
          <div className="field form-span">
            <label className="field-label" htmlFor="reminder-form-notes">
              Notes
            </label>
            <textarea
              id="reminder-form-notes"
              className="textarea"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1000}
              placeholder="What do you want to ask or mention?"
            />
          </div>
        </form>
      </Modal>

      {/* Postpone */}
      <Modal
        open={postponing !== null}
        onClose={() => {
          if (!postponeBusy) setPostponing(null)
        }}
        title="Postpone reminder"
        description={postponing ? `“${postponing.title}” is due ${formatDateTimeWithZone(postponing.dueAt)}.` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPostponing(null)} disabled={postponeBusy}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="postpone-form" loading={postponeBusy}>
              Postpone
            </Button>
          </>
        }
      >
        <form id="postpone-form" className="form-grid" onSubmit={submitPostpone} noValidate>
          {postponeError ? (
            <div className="form-span">
              <Banner tone="error">{errorMessage(postponeError)}</Banner>
            </div>
          ) : null}
          <div className="field form-span">
            <label className="field-label" htmlFor="postpone-due">
              New due date and time
            </label>
            <input
              id="postpone-due"
              className="input"
              type="datetime-local"
              value={postponeDue}
              onChange={(event) => setPostponeDue(event.target.value)}
              data-autofocus
            />
          </div>
        </form>
      </Modal>

      {/* Send email */}
      <Modal
        open={emailReminder !== null}
        onClose={() => {
          if (!sendingEmail) setEmailReminder(null)
        }}
        title="Send this follow-up by email"
        description="This sends one email now to the client email on the linked proposal. Nothing is sent on a schedule."
        footer={
          <>
            <Button variant="ghost" onClick={() => setEmailReminder(null)} disabled={sendingEmail}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="reminder-email-form" icon="send" loading={sendingEmail}>
              Send email
            </Button>
          </>
        }
      >
        <form id="reminder-email-form" className="form-grid" onSubmit={sendEmail} noValidate>
          {emailError ? (
            <div className="form-span">
              <Banner
                tone="error"
                title={
                  isApiError(emailError) && emailError.code === 'email_not_configured'
                    ? 'Email delivery is not connected'
                    : 'The email was not sent'
                }
              >
                {errorMessage(emailError)}
              </Banner>
            </div>
          ) : null}
          <div className="field form-span">
            <label className="field-label" htmlFor="reminder-email-template">
              Template
            </label>
            <select
              id="reminder-email-template"
              className="select"
              value={emailKind}
              onChange={(event) => setEmailKind(event.target.value as TemplateKind)}
            >
              {allTemplates.map((template) => (
                <option key={template.kind} value={template.kind} disabled={template.locked}>
                  {template.name}
                  {template.locked ? ' (Pro and Business)' : ''}
                </option>
              ))}
            </select>
          </div>
          <p className="form-span field-hint">
            The saved subject and message of that template are filled with the proposal and client
            details before sending.
          </p>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this reminder?"
        confirmLabel="Delete reminder"
        busy={busyDelete}
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
        message={
          deleting ? (
            <>
              <strong>{deleting.title}</strong> will be removed. This cannot be undone.
            </>
          ) : null
        }
      />
    </div>
  )
}
