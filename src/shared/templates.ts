import type { TemplateKind } from './plans'

export type TemplateDefinition = {
  kind: TemplateKind
  name: string
  description: string
  subject: string
  body: string
  /** Days after the first follow-up to suggest when auto-scheduling reminders. */
  offsetDays: number
}

export const TEMPLATE_PLACEHOLDERS: { token: string; label: string }[] = [
  { token: '{{client_name}}', label: 'Client name' },
  { token: '{{client_company}}', label: 'Client company' },
  { token: '{{proposal_title}}', label: 'Proposal title' },
  { token: '{{proposal_amount}}', label: 'Proposal amount' },
  { token: '{{expiration_date}}', label: 'Proposal expiration date' },
  { token: '{{follow_up_date}}', label: 'Follow-up date' },
  { token: '{{sender_name}}', label: 'Your name' },
  { token: '{{workspace_name}}', label: 'Workspace name' },
]

export const DEFAULT_TEMPLATES: Record<TemplateKind, TemplateDefinition> = {
  first_followup: {
    kind: 'first_followup',
    name: 'First follow-up',
    description: 'A short check-in a few days after you send the proposal.',
    offsetDays: 3,
    subject: 'Quick check-in on {{proposal_title}}',
    body: `Hi {{client_name}},

I wanted to make sure my proposal "{{proposal_title}}" ({{proposal_amount}}) reached you safely. I would be glad to answer any questions or adjust the scope to fit what you need.

If it helps, I can walk you through the details in a short call this week. Just reply with a time that suits you.

Best regards,
{{sender_name}}
{{workspace_name}}`,
  },
  friendly_reminder: {
    kind: 'friendly_reminder',
    name: 'Friendly reminder',
    description: 'A gentle nudge that brings the proposal back to the top of their inbox.',
    offsetDays: 7,
    subject: 'Just floating this back to the top of your inbox',
    body: `Hi {{client_name}},

A friendly reminder about the proposal for "{{proposal_title}}" ({{proposal_amount}}). I know things get busy, so I am keeping this short.

The proposal is valid until {{expiration_date}}. Let me know if you would like me to hold it a little longer or change anything.

Warm regards,
{{sender_name}}
{{workspace_name}}`,
  },
  second_followup: {
    kind: 'second_followup',
    name: 'Second follow-up',
    description: 'A clear follow-up that asks for a simple yes or no.',
    offsetDays: 12,
    subject: 'Checking in again on {{proposal_title}}',
    body: `Hi {{client_name}},

I am following up once more on "{{proposal_title}}". If the timing is not right, that is completely fine. A quick reply is enough, and I will plan around your answer.

Would a short call next week help settle any open questions?

Best regards,
{{sender_name}}
{{workspace_name}}`,
  },
  final_followup: {
    kind: 'final_followup',
    name: 'Final follow-up',
    description: 'A polite closing note that leaves the door open.',
    offsetDays: 18,
    subject: 'Last note about {{proposal_title}}',
    body: `Hi {{client_name}},

This is my last note about "{{proposal_title}}", so I will not crowd your inbox. The proposal is valid until {{expiration_date}}.

If you would like to move forward, reply to this message and I will take care of the next steps. If not, I will leave the door open for when the timing is better.

Kind regards,
{{sender_name}}
{{workspace_name}}`,
  },
}

export type TemplateVars = Record<string, string>

/** Replace known {{tokens}}. Unknown tokens stay visible so nothing is lost. */
export function renderTemplateText(text: string, vars: TemplateVars): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) && vars[key]
      ? vars[key]!
      : match,
  )
}

export const SAMPLE_TEMPLATE_VARS: TemplateVars = {
  client_name: 'Jordan Blake',
  client_company: 'Northwind Studio',
  proposal_title: 'Website redesign',
  proposal_amount: '$4,500.00',
  expiration_date: 'March 31, 2026',
  follow_up_date: 'March 24, 2026',
  sender_name: 'Alex Morgan',
  workspace_name: 'Alex Morgan Design',
}
