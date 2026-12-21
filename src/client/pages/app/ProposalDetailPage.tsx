import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useRouter } from '../../router'
import { api, errorMessage, isApiError } from '../../api'
import { copyText, useAsync, useDocumentTitle } from '../../hooks'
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
  useToast,
} from '../../ui'
import {
  formatDate,
  formatDateTime,
  formatDateTimeWithZone,
  formatLongDate,
  formatMoney,
  timeAgo,
  toDateTimeLocalValue,
} from '../../format'
import {
  PROPOSAL_STATUSES,
  PROPOSAL_STATUS_LABELS,
  type EmailTemplate,
  type ProposalDetail,
  type ProposalStatus,
  type Reminder,
} from '../../../shared/types'
import type { PlanId, TemplateKind } from '../../../shared/plans'
import { renderTemplateText, type TemplateVars } from '../../../shared/templates'
import { BackLink, DetailSkeleton, StatusBadge } from './shared'

type TemplatesResponse = { templates: EmailTemplate[]; plan: PlanId; templateLimit: number }

function tomorrowMorning(): string {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  date.setHours(9, 0, 0, 0)
  return toDateTimeLocalValue(date.getTime())
}

function activityToneClass(entityType: string): string {
  if (entityType === 'client') return 'is-client'
  if (entityType === 'reminder' || entityType === 'email') return 'is-reminder'
  if (entityType === 'template') return 'is-template'
  return 'is-proposal'
}

export function ProposalDetailPage({ params }: { params: Record<string, string> }) {
  const proposalId = params.id ?? ''
  const { navigate } = useRouter()
  const { session, refresh } = useSession()
  const toast = useToast()
  useDocumentTitle('Proposal details')

  const { data, loading, error, reload } = useAsync<ProposalDetail>(
    (signal) => api<ProposalDetail>(`/api/proposals/${proposalId}`, { signal }),
    [proposalId],
  )
  const templates = useAsync<TemplatesResponse>(
    (signal) => api<TemplatesResponse>('/api/templates', { signal }),
    [],
  )

  const [kind, setKind] = useState<TemplateKind>('friendly_reminder')
  const [statusBusy, setStatusBusy] = useState<ProposalStatus | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [busyDelete, setBusyDelete] = useState(false)
  const [reminderBusy, setReminderBusy] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [reminderTitle, setReminderTitle] = useState('')
  const [reminderDue, setReminderDue] = useState(tomorrowMorning())
  const [reminderNotes, setReminderNotes] = useState('')
  const [reminderError, setReminderError] = useState<unknown>(null)
  const [savingReminder, setSavingReminder] = useState(false)
  const [emailReminder, setEmailReminder] = useState<Reminder | null>(null)
  const [emailKind, setEmailKind] = useState<TemplateKind>('friendly_reminder')
  const [emailError, setEmailError] = useState<unknown>(null)
  const [sendingEmail, setSendingEmail] = useState(false)

  useEffect(() => {
    if (data && !reminderTitle) setReminderTitle(`Follow up on ${data.proposal.title}`)
    // Only seed the default title once per proposal load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.proposal.id])

  const proposal = data?.proposal
  const allTemplates = useMemo(() => templates.data?.templates ?? [], [templates.data])
  const selectedTemplate =
    allTemplates.find((template) => template.kind === kind) ?? allTemplates[0] ?? null
  const emailConfigured = Boolean(session?.publicConfig.email)

  const vars: TemplateVars = useMemo<TemplateVars>(() => {
    if (!proposal) return {} as TemplateVars
    return {
      client_name: proposal.clientName ?? 'there',
      client_company: proposal.clientCompany ?? '',
      proposal_title: proposal.title,
      proposal_amount: formatMoney(proposal.amountCents, proposal.currency),
      expiration_date: proposal.expirationDate
        ? formatLongDate(proposal.expirationDate)
        : 'the date shown in the proposal',
      follow_up_date: proposal.followUpDate
        ? formatLongDate(proposal.followUpDate)
        : 'the agreed date',
      sender_name: session?.user?.name || 'Your name',
      workspace_name: session?.workspace?.name || 'Your workspace',
    }
  }, [proposal, session?.user?.name, session?.workspace?.name])

  const renderedSubject = selectedTemplate?.subject
    ? renderTemplateText(selectedTemplate.subject, vars)
    : ''
  const renderedBody = selectedTemplate?.body ? renderTemplateText(selectedTemplate.body, vars) : ''

  async function changeStatus(next: ProposalStatus) {
    if (statusBusy) return
    setStatusBusy(next)
    try {
      await api(`/api/proposals/${proposalId}`, { method: 'PATCH', body: { status: next } })
      toast.success(`Status changed to ${PROPOSAL_STATUS_LABELS[next]}.`)
      reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setStatusBusy(null)
    }
  }

  async function confirmDelete() {
    if (busyDelete) return
    setBusyDelete(true)
    try {
      await api(`/api/proposals/${proposalId}`, { method: 'DELETE' })
      toast.success('Proposal deleted.')
      navigate('/app/proposals', { replace: true })
    } catch (err) {
      toast.error(errorMessage(err))
      setBusyDelete(false)
      setDeleteOpen(false)
    }
  }

  async function copy(label: string, text: string) {
    if (!text) return
    const ok = await copyText(text)
    if (ok) toast.success(`${label} copied. Nothing was sent automatically.`)
    else toast.error('Could not copy. Select the text and copy it manually.')
  }

  async function toggleReminder(reminder: Reminder) {
    if (reminderBusy) return
    setReminderBusy(reminder.id)
    try {
      await api(`/api/reminders/${reminder.id}`, {
        method: 'PATCH',
        body: { status: reminder.status === 'completed' ? 'pending' : 'completed' },
      })
      toast.success(reminder.status === 'completed' ? 'Reminder reopened.' : 'Reminder completed.')
      reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setReminderBusy(null)
    }
  }

  async function addReminder(event: FormEvent) {
    event.preventDefault()
    if (savingReminder) return
    setSavingReminder(true)
    setReminderError(null)
    try {
      const due = new Date(reminderDue)
      if (!reminderDue || Number.isNaN(due.getTime())) {
        throw new Error('Choose a date and time for the reminder.')
      }
      await api('/api/reminders', {
        method: 'POST',
        body: {
          title: reminderTitle.trim(),
          notes: reminderNotes.trim() || null,
          dueAt: due.toISOString(),
          proposalId,
        },
      })
      toast.success('Reminder scheduled.')
      setAddOpen(false)
      setReminderNotes('')
      setReminderDue(tomorrowMorning())
      reload()
      void refresh()
    } catch (err) {
      setReminderError(err)
    } finally {
      setSavingReminder(false)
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

  if (loading && !data) {
    return (
      <div className="stack">
        <BackLink to="/app/proposals">Proposals</BackLink>
        <DetailSkeleton />
      </div>
    )
  }
  if (error && !data) {
    return (
      <div className="stack">
        <BackLink to="/app/proposals">Proposals</BackLink>
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      </div>
    )
  }
  if (!data || !proposal) return null

  const isOpen = proposal.status === 'sent' || proposal.status === 'viewed'
  const followUpOverdue = proposal.followUpDate !== null && proposal.followUpDate < Date.now() && isOpen
  const otherStatuses = PROPOSAL_STATUSES.filter((value) => value !== proposal.status)
  const activeReminders = data.reminders.filter((reminder) => reminder.status === 'pending')
  const doneReminders = data.reminders.filter((reminder) => reminder.status === 'completed')

  return (
    <div className="stack">
      <BackLink to="/app/proposals">Proposals</BackLink>

      <header className="page-head">
        <div className="page-head-text">
          <div className="row gap-8 wrap">
            <StatusBadge status={proposal.status} />
            {followUpOverdue ? <Badge tone="amber">Follow-up overdue</Badge> : null}
          </div>
          <h1 className="page-title">{proposal.title}</h1>
          <p className="page-sub">
            {proposal.clientId && proposal.clientName ? (
              <Link to={`/app/clients/${proposal.clientId}`} className="link">
                {proposal.clientName}
              </Link>
            ) : (
              'Unassigned client'
            )}
            {proposal.clientCompany ? ` · ${proposal.clientCompany}` : ''} · Updated{' '}
            {timeAgo(proposal.updatedAt)}
          </p>
        </div>
        <div className="page-actions">
          <Link to={`/app/proposals/${proposal.id}/edit`} className="btn btn-primary">
            <Icon name="edit" size={16} />
            <span>Edit proposal</span>
          </Link>
          <Button variant="danger-ghost" icon="trash" onClick={() => setDeleteOpen(true)}>
            Delete
          </Button>
        </div>
      </header>

      <div className="detail-grid">
        <div className="stack">
          <section className="card card-pad" aria-labelledby="proposal-overview-title">
            <div className="card-head">
              <div>
                <h2 id="proposal-overview-title" className="card-title">
                  Proposal overview
                </h2>
                <p className="card-sub">The details you entered and the latest status dates.</p>
              </div>
              <span className="proposal-amount">
                {formatMoney(proposal.amountCents, proposal.currency)}
              </span>
            </div>
            <dl className="kv kv-grid">
              <div className="kv-row">
                <dt>Status</dt>
                <dd>
                  <StatusBadge status={proposal.status} />
                </dd>
              </div>
              <div className="kv-row">
                <dt>Currency</dt>
                <dd>{proposal.currency}</dd>
              </div>
              <div className="kv-row">
                <dt>Creation date</dt>
                <dd>{formatDate(proposal.issueDate)}</dd>
              </div>
              <div className="kv-row">
                <dt>Expiration date</dt>
                <dd>
                  {formatDate(proposal.expirationDate, 'No expiration date')}
                  {proposal.expirationDate && proposal.expirationDate < Date.now() && isOpen ? (
                    <span className="cell-sub text-amber">Past the expiration date</span>
                  ) : null}
                </dd>
              </div>
              <div className="kv-row">
                <dt>Follow-up date</dt>
                <dd className={followUpOverdue ? 'text-amber' : undefined}>
                  {formatDate(proposal.followUpDate, 'Not set')}
                </dd>
              </div>
              <div className="kv-row">
                <dt>Created by</dt>
                <dd>{proposal.createdByName || 'Workspace member'}</dd>
              </div>
              {proposal.sentAt ? (
                <div className="kv-row">
                  <dt>Marked as sent</dt>
                  <dd>{formatDateTime(proposal.sentAt)}</dd>
                </div>
              ) : null}
              {proposal.viewedAt ? (
                <div className="kv-row">
                  <dt>Marked as viewed</dt>
                  <dd>{formatDateTime(proposal.viewedAt)}</dd>
                </div>
              ) : null}
              {proposal.decidedAt ? (
                <div className="kv-row">
                  <dt>Decision recorded</dt>
                  <dd>{formatDateTime(proposal.decidedAt)}</dd>
                </div>
              ) : null}
            </dl>

            <div className="proposal-sections">
              <div>
                <h3 className="sub-title">Description</h3>
                {proposal.description ? (
                  <p className="prose-pre">{proposal.description}</p>
                ) : (
                  <p className="faint">No description added.</p>
                )}
              </div>
              <div>
                <h3 className="sub-title">Private notes</h3>
                {proposal.notes ? (
                  <p className="prose-pre">{proposal.notes}</p>
                ) : (
                  <p className="faint">No private notes added.</p>
                )}
              </div>
            </div>
          </section>

          <section className="card card-pad" aria-labelledby="followup-message-title">
            <div className="card-head">
              <div>
                <h2 id="followup-message-title" className="card-title">
                  Follow-up message
                </h2>
                <p className="card-sub">
                  Pick a template, check the filled-in message, then copy it or send it from a
                  reminder. Nothing is sent automatically.
                </p>
              </div>
              <Link to="/app/templates" className="btn btn-ghost btn-sm">
                Edit templates
              </Link>
            </div>

            {templates.error && !templates.data ? (
              <Banner tone="warning" title="Templates could not be loaded">
                {errorMessage(templates.error)} You can still write to the client from your own
                email app.
              </Banner>
            ) : (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="template-picker">
                    Template
                  </label>
                  <select
                    id="template-picker"
                    className="select"
                    value={selectedTemplate?.kind ?? kind}
                    onChange={(event) => setKind(event.target.value as TemplateKind)}
                  >
                    {allTemplates.map((template) => (
                      <option key={template.kind} value={template.kind}>
                        {template.name}
                        {template.locked ? ' (Pro and Business)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedTemplate?.locked ? (
                  <div className="locked-panel">
                    <span className="locked-panel-icon" aria-hidden="true">
                      <Icon name="lock" size={18} />
                    </span>
                    <div>
                      <h3>{selectedTemplate.name} is a Pro template</h3>
                      <p>
                        Free includes three templates: First follow-up, Friendly reminder and Second
                        follow-up. Pro and Business add the Final follow-up template.
                      </p>
                      {session?.workspace?.isOwner ? (
                        <Link to="/app/billing" className="btn btn-primary btn-sm">
                          See plans
                        </Link>
                      ) : (
                        <p className="muted">Ask the workspace owner to upgrade.</p>
                      )}
                    </div>
                  </div>
                ) : selectedTemplate?.subject && selectedTemplate.body ? (
                  <div className="message-preview">
                    <div className="message-preview-head">
                      <div>
                        <span className="message-label">Subject</span>
                        <p className="message-subject">{renderedSubject}</p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="copy"
                        onClick={() => void copy('Subject', renderedSubject)}
                      >
                        Copy subject
                      </Button>
                    </div>
                    <div className="message-preview-body">
                      <span className="message-label">Message</span>
                      <pre className="message-body">{renderedBody}</pre>
                    </div>
                    <div className="message-preview-foot">
                      <span className="field-hint">
                        Filled with this proposal, client and your name. Placeholders without a
                        value stay visible.
                      </span>
                      <div className="row wrap">
                        <Button
                          variant="primary"
                          size="sm"
                          icon="copy"
                          onClick={() => void copy('Message', renderedBody)}
                        >
                          Copy message
                        </Button>
                        {activeReminders.length > 0 && emailConfigured ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon="send"
                            onClick={() => {
                              setEmailKind(selectedTemplate.kind)
                              setEmailError(null)
                              setEmailReminder(activeReminders[0] ?? null)
                            }}
                          >
                            Send by email
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : null}

                {!emailConfigured ? (
                  <p className="email-note">
                    <Icon name="info" size={14} />
                    <span>
                      Email delivery is not connected on this deployment. Copy the message and send
                      it from your own email app. QuotePing will not claim an email was sent.
                    </span>
                  </p>
                ) : null}
              </>
            )}
          </section>

          <section className="card card-pad" aria-labelledby="timeline-title">
            <div className="card-head">
              <div>
                <h2 id="timeline-title" className="card-title">
                  Activity timeline
                </h2>
                <p className="card-sub">Every change to this proposal, newest first.</p>
              </div>
            </div>
            {data.activities.length === 0 ? (
              <p className="muted">No activity recorded yet.</p>
            ) : (
              <ol className="timeline">
                {data.activities.map((activity) => (
                  <li key={activity.id} className="timeline-item">
                    <span
                      className={`timeline-dot ${activityToneClass(activity.entityType)}`}
                      aria-hidden="true"
                    >
                      <Icon
                        name={
                          activity.entityType === 'reminder'
                            ? 'clock'
                            : activity.entityType === 'email'
                              ? 'mail'
                              : 'file'
                        }
                        size={13}
                      />
                    </span>
                    <div className="timeline-text">
                      <p>{activity.summary}</p>
                      <span className="activity-meta">
                        {activity.actorName ? `${activity.actorName} · ` : ''}
                        {formatDateTime(activity.createdAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="stack">
          <section className="card card-pad" aria-labelledby="status-title">
            <h2 id="status-title" className="card-title">
              Update status
            </h2>
            <p className="card-sub">
              Current status: <strong>{PROPOSAL_STATUS_LABELS[proposal.status]}</strong>. Marking a
              proposal as Sent, Viewed, Accepted or Rejected records the date in the timeline.
            </p>
            <div className="status-actions">
              {otherStatuses.map((next) => (
                <Button
                  key={next}
                  variant={next === 'accepted' ? 'primary' : 'secondary'}
                  size="sm"
                  loading={statusBusy === next}
                  disabled={statusBusy !== null && statusBusy !== next}
                  onClick={() => void changeStatus(next)}
                >
                  Mark as {PROPOSAL_STATUS_LABELS[next].toLowerCase()}
                </Button>
              ))}
            </div>
            <p className="field-hint mt-12">
              QuotePing does not track email opens automatically. “Viewed” means you marked it so.
            </p>
          </section>

          <section className="card card-pad" aria-labelledby="proposal-reminders-title">
            <div className="card-head">
              <div>
                <h2 id="proposal-reminders-title" className="card-title">
                  Follow-up reminders
                </h2>
                <p className="card-sub">
                  {activeReminders.length} pending · {doneReminders.length} completed
                </p>
              </div>
              <Button variant="secondary" size="sm" icon="plus" onClick={() => setAddOpen(true)}>
                Add
              </Button>
            </div>

            {data.reminders.length === 0 ? (
              <p className="muted">
                No reminders for this proposal yet. Add one so the follow-up does not slip.
              </p>
            ) : (
              <ul className="reminder-cards">
                {[...activeReminders, ...doneReminders].map((reminder) => {
                  const overdue = reminder.status === 'pending' && reminder.dueAt < Date.now()
                  return (
                    <li
                      key={reminder.id}
                      className={`reminder-card${reminder.status === 'completed' ? ' is-done' : ''}`}
                    >
                      <div className="reminder-card-head">
                        <strong>{reminder.title}</strong>
                        <div className="row gap-4 wrap">
                          {overdue ? <Badge tone="red">Overdue</Badge> : null}
                          {reminder.source === 'auto' ? <Badge tone="blue">Auto</Badge> : null}
                          <Badge tone={reminder.status === 'completed' ? 'green' : 'slate'}>
                            {reminder.status === 'completed' ? 'Completed' : 'Pending'}
                          </Badge>
                        </div>
                      </div>
                      <span className={`reminder-card-due${overdue ? ' text-red' : ''}`}>
                        <Icon name="clock" size={13} />
                        {formatDateTimeWithZone(reminder.dueAt)}
                      </span>
                      {reminder.notes ? <p className="reminder-card-notes">{reminder.notes}</p> : null}
                      <div className="row wrap gap-6">
                        <Button
                          variant={reminder.status === 'completed' ? 'ghost' : 'secondary'}
                          size="sm"
                          loading={reminderBusy === reminder.id}
                          onClick={() => void toggleReminder(reminder)}
                        >
                          {reminder.status === 'completed' ? 'Reopen' : 'Mark complete'}
                        </Button>
                        {reminder.status === 'pending' && emailConfigured ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon="send"
                            onClick={() => {
                              setEmailKind(kind)
                              setEmailError(null)
                              setEmailReminder(reminder)
                            }}
                          >
                            Send email
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <Link to="/app/reminders" className="btn btn-ghost btn-sm btn-block mt-12">
              Open all reminders
            </Link>
          </section>
        </aside>
      </div>

      {/* Add reminder */}
      <Modal
        open={addOpen}
        onClose={() => {
          if (!savingReminder) setAddOpen(false)
        }}
        title="Add a reminder"
        description={`Linked to “${proposal.title}”.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)} disabled={savingReminder}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="proposal-reminder-form" loading={savingReminder}>
              Schedule reminder
            </Button>
          </>
        }
      >
        <form id="proposal-reminder-form" className="form-grid" onSubmit={addReminder} noValidate>
          {reminderError ? (
            <div className="form-span">
              <Banner tone="error" title="Could not schedule the reminder">
                {errorMessage(reminderError)}
              </Banner>
            </div>
          ) : null}
          <div className="field form-span">
            <label className="field-label" htmlFor="reminder-title">
              Title <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="reminder-title"
              className="input"
              value={reminderTitle}
              onChange={(event) => setReminderTitle(event.target.value)}
              maxLength={160}
              data-autofocus
            />
          </div>
          <div className="field form-span">
            <label className="field-label" htmlFor="reminder-due">
              Due date and time <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="reminder-due"
              className="input"
              type="datetime-local"
              value={reminderDue}
              onChange={(event) => setReminderDue(event.target.value)}
            />
            <span className="field-hint">Shown in your local time zone.</span>
          </div>
          <div className="field form-span">
            <label className="field-label" htmlFor="reminder-notes">
              Notes
            </label>
            <textarea
              id="reminder-notes"
              className="textarea"
              rows={2}
              value={reminderNotes}
              onChange={(event) => setReminderNotes(event.target.value)}
              maxLength={1000}
              placeholder="What do you want to ask or mention?"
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
        description={
          emailReminder
            ? `The message goes to the client email on file from the template you pick. This is a one-time send you start yourself.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setEmailReminder(null)} disabled={sendingEmail}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="send-email-form" icon="send" loading={sendingEmail}>
              Send email
            </Button>
          </>
        }
      >
        <form id="send-email-form" className="form-grid" onSubmit={sendEmail} noValidate>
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
            <label className="field-label" htmlFor="email-template">
              Template
            </label>
            <select
              id="email-template"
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
            The email uses the saved subject and message of that template. The provider only sends
            it when email delivery is connected; otherwise QuotePing shows an error and sends
            nothing.
          </p>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this proposal?"
        confirmLabel="Delete proposal"
        busy={busyDelete}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={confirmDelete}
        message={
          <>
            <strong>{proposal.title}</strong> and its follow-up reminders and activity timeline
            will be removed. This cannot be undone.
          </>
        }
      />
    </div>
  )
}
