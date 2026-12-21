import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from '../../router'
import { api, errorMessage } from '../../api'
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
  Skeleton,
  useToast,
} from '../../ui'
import { formatDateTime, formatLongDate, formatMoney } from '../../format'
import {
  TEMPLATE_PLACEHOLDERS,
  SAMPLE_TEMPLATE_VARS,
  renderTemplateText,
  type TemplateVars,
} from '../../../shared/templates'
import { PLANS, type PlanId, type TemplateKind } from '../../../shared/plans'
import type {
  EmailTemplate,
  ProposalDetail,
  ProposalListResponse,
} from '../../../shared/types'

type TemplatesResponse = { templates: EmailTemplate[]; plan: PlanId; templateLimit: number }

export function TemplatesPage() {
  useDocumentTitle('Email templates')
  const { session } = useSession()
  const toast = useToast()
  const { data, setData, loading, error, reload } = useAsync<TemplatesResponse>(
    (signal) => api<TemplatesResponse>('/api/templates', { signal }),
    [],
  )
  const proposals = useAsync<ProposalListResponse>(
    (signal) => api<ProposalListResponse>('/api/proposals?limit=50&sort=updated&dir=desc', { signal }),
    [],
  )

  const [selectedKind, setSelectedKind] = useState<TemplateKind>('first_followup')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<unknown>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [pendingKind, setPendingKind] = useState<TemplateKind | null>(null)
  const [previewProposalId, setPreviewProposalId] = useState('')
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  const templates = useMemo(() => data?.templates ?? [], [data])
  const selected = templates.find((template) => template.kind === selectedKind) ?? null

  // Load the selected template into the editor whenever the template (or its saved copy) changes.
  useEffect(() => {
    if (!selected || selected.locked) return
    setSubject(selected.subject ?? '')
    setBody(selected.body ?? '')
    setDirty(false)
    setSaveError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.kind, selected?.updatedAt, selected?.locked])

  // Default the preview to the most recent proposal once the list arrives.
  useEffect(() => {
    const first = proposals.data?.proposals[0]
    if (first && !previewProposalId) setPreviewProposalId(first.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposals.data])

  const previewDetail = useAsync<ProposalDetail | null>(
    (signal) =>
      previewProposalId
        ? api<ProposalDetail>(`/api/proposals/${previewProposalId}`, { signal })
        : Promise.resolve(null),
    [previewProposalId],
  )

  const previewVars: TemplateVars = useMemo(() => {
    const proposal = previewDetail.data?.proposal
    if (!proposal) return SAMPLE_TEMPLATE_VARS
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
  }, [previewDetail.data, session?.user?.name, session?.workspace?.name])

  const usingRealProposal = Boolean(previewDetail.data?.proposal)
  const renderedSubject = renderTemplateText(subject, previewVars)
  const renderedBody = renderTemplateText(body, previewVars)

  function selectTemplate(nextKind: TemplateKind) {
    if (nextKind === selectedKind) return
    setSelectedKind(nextKind)
    setPendingKind(null)
  }

  function requestTemplate(nextKind: TemplateKind) {
    if (nextKind === selectedKind) return
    if (dirty) setPendingKind(nextKind)
    else selectTemplate(nextKind)
  }

  function insertPlaceholder(token: string) {
    const area = bodyRef.current
    if (!area) {
      setBody((current) => `${current}${token}`)
      setDirty(true)
      return
    }
    const start = area.selectionStart ?? body.length
    const end = area.selectionEnd ?? body.length
    const next = `${body.slice(0, start)}${token}${body.slice(end)}`
    setBody(next)
    setDirty(true)
    window.setTimeout(() => {
      area.focus()
      const caret = start + token.length
      area.setSelectionRange(caret, caret)
    }, 0)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!selected || saving) return
    if (subject.trim().length < 2) {
      setSaveError(new Error('Enter a subject with at least 2 characters.'))
      return
    }
    if (body.trim().length < 10) {
      setSaveError(new Error('Enter a message with at least 10 characters.'))
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      const result = await api<{ template: EmailTemplate }>(`/api/templates/${selected.kind}`, {
        method: 'PATCH',
        body: { subject: subject.trim(), body: body.trim() },
      })
      setData((current) =>
        current
          ? {
              ...current,
              templates: current.templates.map((template) =>
                template.kind === result.template.kind ? result.template : template,
              ),
            }
          : current,
      )
      setDirty(false)
      toast.success(`${result.template.name} template saved.`)
    } catch (err) {
      setSaveError(err)
    } finally {
      setSaving(false)
    }
  }

  async function confirmReset() {
    if (!selected || resetting) return
    setResetting(true)
    try {
      const result = await api<{ template: EmailTemplate }>(
        `/api/templates/${selected.kind}/reset`,
        { method: 'POST' },
      )
      setData((current) =>
        current
          ? {
              ...current,
              templates: current.templates.map((template) =>
                template.kind === result.template.kind ? result.template : template,
              ),
            }
          : current,
      )
      setResetOpen(false)
      setDirty(false)
      toast.success(`${result.template.name} template restored to the default copy.`)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setResetting(false)
    }
  }

  async function copy(label: string, text: string) {
    if (!text) return
    const ok = await copyText(text)
    if (ok) toast.success(`${label} copied. Nothing was sent automatically.`)
    else toast.error('Could not copy. Select the text and copy it manually.')
  }

  if (loading && !data) {
    return (
      <div className="stack">
        <PageHeader title="Email templates" />
        <div className="templates-layout" aria-hidden="true">
          <div className="stack">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="card card-pad skeleton-lines">
                <Skeleton width="55%" height={14} />
                <Skeleton width="90%" height={11} />
              </div>
            ))}
          </div>
          <div className="card card-pad skeleton-lines">
            <Skeleton width="40%" height={16} />
            <Skeleton width="100%" height={38} />
            <Skeleton width="100%" height={180} />
            <Skeleton width="30%" height={34} />
          </div>
        </div>
      </div>
    )
  }
  if (error && !data) {
    return (
      <div className="stack">
        <PageHeader title="Email templates" />
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      </div>
    )
  }
  if (!data) return null

  const planInfo = PLANS[data.plan]
  const isLocked = Boolean(selected?.locked)
  const proposalChoices = proposals.data?.proposals ?? []

  return (
    <div className="stack">
      <PageHeader
        title="Email templates"
        subtitle="Write the follow-up messages you send after a proposal. Nothing is sent automatically: copy a message, or send it yourself from a reminder when email delivery is connected."
      >
        <Badge tone={data.plan === 'business' ? 'violet' : data.plan === 'pro' ? 'blue' : 'slate'}>
          {planInfo.name} · {data.templateLimit === 4 ? 'All 4 templates' : `${data.templateLimit} of 4 templates`}
        </Badge>
      </PageHeader>

      <div className="templates-layout">
        <nav className="template-list" aria-label="Templates">
          {templates.map((template) => (
            <button
              key={template.kind}
              type="button"
              className={`template-item${template.kind === selectedKind ? ' is-active' : ''}${
                template.locked ? ' is-locked' : ''
              }`}
              aria-current={template.kind === selectedKind ? 'true' : undefined}
              onClick={() => requestTemplate(template.kind)}
            >
              <span className="template-item-icon" aria-hidden="true">
                <Icon name={template.locked ? 'lock' : 'message'} size={17} />
              </span>
              <span className="template-item-text">
                <span className="template-item-head">
                  <strong>{template.name}</strong>
                  {template.locked ? (
                    <Badge tone="amber">Pro</Badge>
                  ) : template.updatedAt ? (
                    <Badge tone="slate">Edited</Badge>
                  ) : null}
                </span>
                <span className="template-item-desc">{template.description}</span>
              </span>
              <Icon name="chevronRight" size={15} />
            </button>
          ))}
          {data.plan === 'free' && session?.workspace?.isOwner ? (
            <div className="template-upsell">
              <p>
                <Icon name="sparkles" size={14} /> Unlock the Final follow-up template
              </p>
              <Link to="/app/billing" className="btn btn-secondary btn-sm btn-block">
                See Pro
              </Link>
            </div>
          ) : null}
        </nav>

        <div className="stack">
          {!selected ? null : isLocked ? (
            <section className="card card-pad">
              <div className="locked-panel">
                <span className="locked-panel-icon" aria-hidden="true">
                  <Icon name="lock" size={18} />
                </span>
                <div>
                  <h2>{selected.name} is available on Pro and Business</h2>
                  <p>
                    The Free plan includes First follow-up, Friendly reminder and Second follow-up.
                    Upgrade to unlock the Final follow-up template and all four templates for your
                    whole workspace.
                  </p>
                  {session?.workspace?.isOwner ? (
                    <Link to="/app/billing" className="btn btn-primary btn-sm">
                      Upgrade to Pro
                    </Link>
                  ) : (
                    <p className="muted">Ask the workspace owner to upgrade.</p>
                  )}
                </div>
              </div>
            </section>
          ) : (
            <>
              <form className="card card-pad" onSubmit={save} noValidate>
                <div className="card-head">
                  <div>
                    <h2 className="card-title">{selected.name}</h2>
                    <p className="card-sub">{selected.description}</p>
                  </div>
                  <span className="card-meta">
                    {selected.updatedAt
                      ? `Last edited ${formatDateTime(selected.updatedAt)}`
                      : 'Using the default copy'}
                  </span>
                </div>

                {saveError ? (
                  <div className="mb-12">
                    <Banner tone="error" title="Could not save the template">
                      {errorMessage(saveError)}
                    </Banner>
                  </div>
                ) : null}

                <div className="form-grid">
                  <div className="field form-span">
                    <label className="field-label" htmlFor="template-subject">
                      Subject
                    </label>
                    <input
                      id="template-subject"
                      className="input"
                      value={subject}
                      onChange={(event) => {
                        setSubject(event.target.value)
                        setDirty(true)
                      }}
                      maxLength={200}
                    />
                  </div>
                  <div className="field form-span">
                    <label className="field-label" htmlFor="template-body">
                      Message
                    </label>
                    <textarea
                      id="template-body"
                      ref={bodyRef}
                      className="textarea template-body"
                      rows={13}
                      value={body}
                      onChange={(event) => {
                        setBody(event.target.value)
                        setDirty(true)
                      }}
                      maxLength={5000}
                    />
                    <span className="field-hint">
                      Plain text. {body.length.toLocaleString('en-US')} of 5,000 characters.
                    </span>
                  </div>
                  <div className="field form-span">
                    <span className="field-label" id="placeholders-label">
                      Insert a placeholder
                    </span>
                    <div className="placeholder-chips" role="group" aria-labelledby="placeholders-label">
                      {TEMPLATE_PLACEHOLDERS.map((placeholder) => (
                        <button
                          key={placeholder.token}
                          type="button"
                          className="chip-btn"
                          title={placeholder.label}
                          onClick={() => insertPlaceholder(placeholder.token)}
                        >
                          {placeholder.token}
                        </button>
                      ))}
                    </div>
                    <span className="field-hint">
                      Placeholders are replaced with real values when you copy or send a message.
                      Placeholders with no value stay visible so nothing disappears.
                    </span>
                  </div>
                </div>

                <div className="form-actions">
                  <Button
                    variant="ghost"
                    icon="refresh"
                    onClick={() => setResetOpen(true)}
                    disabled={saving || !selected.updatedAt}
                    title={
                      selected.updatedAt
                        ? 'Restore the default subject and message'
                        : 'This template already uses the default copy'
                    }
                  >
                    Restore default
                  </Button>
                  <div className="row gap-8">
                    {dirty ? <span className="unsaved-note">Unsaved changes</span> : null}
                    <Button variant="primary" type="submit" loading={saving} disabled={!dirty}>
                      Save template
                    </Button>
                  </div>
                </div>
              </form>

              <section className="card card-pad" aria-labelledby="template-preview-title">
                <div className="card-head">
                  <div>
                    <h2 id="template-preview-title" className="card-title">
                      Preview
                    </h2>
                    <p className="card-sub">
                      {usingRealProposal
                        ? 'Filled with a real proposal from your workspace.'
                        : 'Filled with sample data until you have a proposal.'}
                    </p>
                  </div>
                  <div className="preview-controls">
                    {proposalChoices.length > 0 ? (
                      <label className="toolbar-select">
                        <span className="sr-only">Preview with proposal</span>
                        <select
                          className="select"
                          value={previewProposalId}
                          onChange={(event) => setPreviewProposalId(event.target.value)}
                        >
                          {proposalChoices.map((proposal) => (
                            <option key={proposal.id} value={proposal.id}>
                              {proposal.title}
                              {proposal.clientName ? ` — ${proposal.clientName}` : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    {!previewProposalId ? (
                      <Badge tone="amber">Sample data</Badge>
                    ) : null}
                  </div>
                </div>

                {dirty ? (
                  <p className="preview-note">
                    <Icon name="info" size={14} />
                    <span>Preview shows your unsaved edits.</span>
                  </p>
                ) : null}

                <div className="message-preview">
                  <div className="message-preview-head">
                    <div>
                      <span className="message-label">Subject</span>
                      <p className="message-subject">{renderedSubject || '—'}</p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="copy"
                      disabled={!renderedSubject}
                      onClick={() => void copy('Subject', renderedSubject)}
                    >
                      Copy subject
                    </Button>
                  </div>
                  <div className="message-preview-body">
                    <span className="message-label">Message</span>
                    <pre className="message-body">{renderedBody || '—'}</pre>
                  </div>
                  <div className="message-preview-foot">
                    <span className="field-hint">
                      Copying does not send anything. Paste the message into your email app, or
                      send it from a reminder when email delivery is connected.
                    </span>
                    <Button
                      variant="primary"
                      size="sm"
                      icon="copy"
                      disabled={!renderedBody}
                      onClick={() => void copy('Message', renderedBody)}
                    >
                      Copy message
                    </Button>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        title="Restore the default template?"
        confirmLabel="Restore default"
        tone="primary"
        busy={resetting}
        onCancel={() => setResetOpen(false)}
        onConfirm={confirmReset}
        message={
          <>
            The subject and message of <strong>{selected?.name}</strong> will be replaced with the
            original QuotePing copy. Your current edits for this template will be lost.
          </>
        }
      />

      <ConfirmDialog
        open={pendingKind !== null}
        title="Discard unsaved changes?"
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onCancel={() => setPendingKind(null)}
        onConfirm={() => {
          if (pendingKind) {
            setDirty(false)
            selectTemplate(pendingKind)
          }
        }}
        message={
          <>
            Your edits to <strong>{selected?.name}</strong> have not been saved. Switching templates
            now will discard them.
          </>
        }
      />
    </div>
  )
}
