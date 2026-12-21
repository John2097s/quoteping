import type { IconName } from '../../ui/icons'

export type FaqItem = { q: string; a: string }

export const FAQ_ITEMS: FaqItem[] = [
  {
    q: 'What is QuotePing?',
    a: 'QuotePing is a workspace for freelancers, agencies, consultants and small businesses. It keeps your clients, proposals and follow-ups in one place so a deal never slips away because a reminder got buried. Track every proposal from Draft to Sent, Viewed, Accepted, Rejected or Expired, and see what needs attention on one dashboard.',
  },
  {
    q: 'How do I sign in? Do I need a password?',
    a: 'QuotePing uses Sign in with Freebuff. You can continue with Google, GitHub or Apple through Freebuff. There is no separate QuotePing password, and email magic links are not currently supported. Your first sign-in creates your QuotePing account and a personal workspace on the Free plan.',
  },
  {
    q: 'Is the Free plan really free?',
    a: 'Yes. The Free plan includes up to 5 proposals, 10 clients, manual follow-up reminders, 3 email templates, basic analytics and 1 user, with no time limit. When you reach a limit, QuotePing refuses the extra record and shows upgrade options. Nothing you already saved is removed.',
  },
  {
    q: 'What do Pro and Business include?',
    a: 'Pro costs $9 per month or $90 per year (USD) and adds unlimited proposals and clients, automated reminder scheduling, all 4 email templates, advanced analytics, CSV export and 1 user. Business costs $19 per month or $190 per year and adds up to 5 team members in total, team management, a shared workspace and priority support.',
  },
  {
    q: 'How does billing and cancellation work?',
    a: 'Prices are in USD. When online checkout is connected on this deployment, payments are handled by Stripe on Stripe’s secure checkout page, so QuotePing never sees or stores your card number. Yearly plans are billed once per year. You can cancel, upgrade or downgrade from the billing portal on the Billing page; your paid plan stays active until the end of the period you paid for, then the workspace returns to Free. Plan status is updated only from Stripe’s verified payment notifications. If checkout is not connected, no payment can be taken and paid plans cannot be activated.',
  },
  {
    q: 'How do follow-up reminders work? Will QuotePing email my clients?',
    a: 'Create reminders with a date and time, optionally linked to a proposal. Upcoming, overdue and completed reminders live on the Reminders page, and a reminder that becomes due adds an in-app notification. You can mark reminders complete, postpone or edit them at any time. QuotePing never emails clients on its own: an email is sent only when the site operator has connected an email provider and you explicitly click to send a specific message. Otherwise you copy the message and send it from your own email app.',
  },
  {
    q: 'What are the email templates?',
    a: 'QuotePing includes four editable templates: First follow-up, Friendly reminder, Second follow-up and Final follow-up. They use placeholders such as client name, proposal title, amount and expiration date. Pick a proposal, preview the message with real values and copy it. The Free plan includes 3 templates; Pro and Business unlock all 4, including the final follow-up.',
  },
  {
    q: 'What is automated reminder scheduling?',
    a: 'On Pro and Business, you can ask QuotePing to schedule a follow-up sequence when you create a proposal. It adds three reminders linked to that proposal: the first on your follow-up date, or 3, 7 and 14 days after creation when no date is set. Every reminder can be edited or deleted like a manual one.',
  },
  {
    q: 'Can my team share one workspace?',
    a: 'On Business, the workspace owner can invite up to 5 team members in total, including the owner. Invites are tied to the invited email address and expire after 7 days. Members share the workspace’s clients, proposals, reminders and templates. Only the owner manages billing and the team. Removing a member, or a workspace returning to Free or Pro, ends shared access.',
  },
  {
    q: 'Can I export or delete my data?',
    a: 'You can download a JSON copy of your account data at any time from Settings. Deleting a client keeps its proposals as “Unassigned client”. In Settings → Data & privacy you can delete your account: QuotePing cancels any active subscription first, removes your workspace data and signs you out on the next request. Security logs keep only the minimum needed. Pro and Business also include CSV export for clients and proposals.',
  },
  {
    q: 'Does QuotePing use cookies or track me?',
    a: 'Only one essential session cookie, set by Sign in with Freebuff, is used to keep you signed in. QuotePing does not set advertising or analytics cookies and does not sell data. The Cookie settings page explains the cookie and the optional preferences you can store in your browser.',
  },
  {
    q: 'How is my data protected?',
    a: 'Every request is checked on the server. Records belong to a workspace and are queried only within that workspace, so one account cannot read another’s clients or proposals. Admin tools require an administrator role, and every admin action is written to an audit log. Card details never reach QuotePing. No system is perfectly secure, so use a strong Freebuff account and sign out on shared devices.',
  },
  {
    q: 'How do I get help?',
    a: 'Use the Contact page. Your message goes to the QuotePing support inbox, and we do not promise a fixed response time. For account access problems, include the email address linked to your QuotePing account so we can find it.',
  },
]

export const LANDING_FAQ = FAQ_ITEMS.slice(0, 6)

export const BENEFITS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'target',
    title: 'Every proposal in view',
    text: 'Draft, Sent, Viewed, Accepted, Rejected or Expired. Filter, sort and see exactly where each deal stands.',
  },
  {
    icon: 'clock',
    title: 'Follow-ups that actually happen',
    text: 'Schedule reminders with a date and time. Upcoming and overdue items sit at the top of your dashboard.',
  },
  {
    icon: 'message',
    title: 'The right words, ready to send',
    text: 'Four editable follow-up templates fill in client and proposal details so you can copy and send in seconds.',
  },
  {
    icon: 'chart',
    title: 'Know what your pipeline is worth',
    text: 'See total proposal value, accepted value and conversion rate without exporting a spreadsheet.',
  },
]

export const FEATURE_SECTIONS: {
  id: string
  icon: IconName
  eyebrow: string
  title: string
  text: string
  points: string[]
  demo: { label: string; rows: { main: string; sub: string; right: string; tone: 'blue' | 'green' | 'violet' | 'amber' | 'slate' }[] }
}[] = [
  {
    id: 'clients',
    icon: 'users',
    eyebrow: 'Clients',
    title: 'A tidy record of everyone you work with',
    text: 'Store the name, company, email, phone and notes for each client in one searchable list. Open a client to see every proposal you have created for them.',
    points: [
      'Create, edit, search and delete clients',
      'Each client shows its proposal count and pipeline value',
      'Deleting a client keeps its proposals as “Unassigned client”',
    ],
    demo: {
      label: 'Clients · 3 of 10 on Free',
      rows: [
        { main: 'Northwind Studio', sub: 'Jordan Blake · hello@northwind.example', right: '2 proposals', tone: 'blue' },
        { main: 'Cedar & Co.', sub: 'Sam Rivera · sam@cedar.example', right: '1 proposal', tone: 'blue' },
        { main: 'Harbor Supply', sub: 'Lee Chen · purchasing@harbor.example', right: '3 proposals', tone: 'blue' },
      ],
    },
  },
  {
    id: 'proposals',
    icon: 'file',
    eyebrow: 'Proposals',
    title: 'Track every proposal from draft to decision',
    text: 'Record the client, title, amount, currency, dates and notes. Move a proposal through its statuses and QuotePing keeps a timestamped activity timeline of what changed and when.',
    points: [
      'Six clear statuses: Draft, Sent, Viewed, Accepted, Rejected, Expired',
      'Follow-up date on every proposal so nothing is forgotten',
      'Search, filter by status or client, and sort by amount, date or title',
    ],
    demo: {
      label: 'Proposals · This month',
      rows: [
        { main: 'Website redesign', sub: 'Northwind Studio · expires Mar 31', right: '$4,800', tone: 'blue' },
        { main: 'Brand identity', sub: 'Cedar & Co. · follow up today', right: '$2,400', tone: 'amber' },
        { main: 'Monthly retainer', sub: 'Bright Labs · accepted', right: '$1,800', tone: 'green' },
      ],
    },
  },
  {
    id: 'followups',
    icon: 'clock',
    eyebrow: 'Follow-ups',
    title: 'Never wonder who you forgot to chase',
    text: 'Set reminders with a date and time, link them to a proposal and let the dashboard show what is upcoming and what is overdue. In-app notifications appear when a reminder is due.',
    points: [
      'Mark reminders complete, postpone them or edit the details',
      'Overdue items are highlighted so they are hard to miss',
      'On Pro and Business, add a three-step reminder sequence automatically',
    ],
    demo: {
      label: 'Reminders · Today',
      rows: [
        { main: 'Follow up with Cedar & Co.', sub: 'Brand identity · due today, 4:00 PM', right: 'Overdue in 2h', tone: 'amber' },
        { main: 'Check in on Northwind', sub: 'Website redesign · tomorrow, 9:00 AM', right: 'Upcoming', tone: 'blue' },
        { main: 'Send contract to Bright Labs', sub: 'Monthly retainer · completed', right: 'Done', tone: 'green' },
      ],
    },
  },
  {
    id: 'templates',
    icon: 'message',
    eyebrow: 'Email templates',
    title: 'Follow-up messages without staring at a blank page',
    text: 'Four editable templates cover the whole follow-up arc. Placeholders fill in the client name, proposal title, amount, dates, your name and workspace, and you copy the finished message into your own email app.',
    points: [
      'First follow-up, Friendly reminder, Second follow-up and Final follow-up',
      'Free includes 3 templates; Pro and Business unlock all 4',
      'Messages are copied on request — nothing is ever sent automatically',
    ],
    demo: {
      label: 'Template · Friendly reminder',
      rows: [
        { main: 'Subject: Just floating this back to the top of your inbox', sub: 'Hi {{client_name}}, a friendly reminder about “{{proposal_title}}”…', right: 'Copy', tone: 'violet' },
        { main: 'Final follow-up', sub: 'Unlocked on Pro and Business', right: 'All 4', tone: 'blue' },
      ],
    },
  },
  {
    id: 'analytics',
    icon: 'chart',
    eyebrow: 'Analytics',
    title: 'See what your proposal pipeline is really worth',
    text: 'The dashboard shows total proposals, open items, accepted and rejected counts, pending follow-ups, total proposal value, accepted value and your conversion rate. Advanced analytics adds trends, averages and top clients.',
    points: [
      'Basic analytics on every plan, including Free',
      'Advanced analytics on Pro and Business: monthly trend, average deal size, win rate, top clients',
      'Totals are shown in USD; proposals in other currencies are counted separately',
    ],
    demo: {
      label: 'Advanced analytics · Last 6 months',
      rows: [
        { main: 'Proposal value by month', sub: 'Accepted value tracked alongside total value', right: '6-month trend', tone: 'blue' },
        { main: 'Average accepted deal', sub: 'Calculated from your accepted USD proposals', right: 'Auto', tone: 'green' },
      ],
    },
  },
  {
    id: 'export',
    icon: 'download',
    eyebrow: 'CSV export',
    title: 'Your pipeline, ready for your accountant or spreadsheet',
    text: 'Pro and Business plans can export clients and proposals as CSV files with amounts, statuses, dates, contact details and notes. Separate from CSV, a full JSON export of your account data is available on every plan from Settings.',
    points: [
      'Download clients.csv or proposals.csv at any time',
      'Amounts, dates and statuses included in a spreadsheet-friendly layout',
      'Full JSON privacy export available on every plan',
    ],
    demo: {
      label: 'Export · proposals.csv',
      rows: [
        { main: 'title, client_name, amount, currency, status, follow_up_date', sub: 'Website redesign, Northwind Studio, 4800.00, USD, sent, 2026-04-02', right: 'CSV', tone: 'green' },
        { main: 'Brand identity, Cedar & Co., 2400.00, USD, viewed, 2026-04-05', sub: 'Monthly retainer, Bright Labs, 1800.00, USD, accepted', right: 'CSV', tone: 'green' },
      ],
    },
  },
  {
    id: 'team',
    icon: 'layers',
    eyebrow: 'Team workspace',
    title: 'One shared pipeline for a small team',
    text: 'On Business, invite up to five team members in total to a shared workspace. Everyone sees the same clients, proposals, reminders and templates, while the owner keeps control of billing and membership.',
    points: [
      'Invite by email; invites are tied to the invited address and expire after 7 days',
      'Owner manages members and billing; members see the shared workspace',
      'Removing a member ends their access to shared data immediately',
    ],
    demo: {
      label: 'Team · Business plan',
      rows: [
        { main: 'owner@studio.example', sub: 'Workspace owner · billing and team', right: 'Owner', tone: 'violet' },
        { main: 'carol@studio.example', sub: 'Team member · shared workspace', right: 'Member', tone: 'blue' },
        { main: 'dan@studio.example', sub: 'Invite pending · expires in 7 days', right: 'Pending', tone: 'amber' },
      ],
    },
  },
  {
    id: 'security',
    icon: 'shield',
    eyebrow: 'Security & privacy',
    title: 'Built so your client data stays yours',
    text: 'Access is checked on the server for every request. Your workspace data is scoped to your workspace, passwords are never stored by QuotePing, and payments run through Stripe when enabled.',
    points: [
      'Server-side plan limits and workspace isolation',
      'Account data export and account deletion in Settings',
      'One essential session cookie; no advertising or tracking cookies',
    ],
    demo: {
      label: 'Privacy & security',
      rows: [
        { main: 'Workspace isolation', sub: 'Every query is scoped to the signed-in workspace', right: 'On', tone: 'green' },
        { main: 'Card data', sub: 'Handled by Stripe; never stored by QuotePing', right: 'Never stored', tone: 'green' },
      ],
    },
  },
]

export const STEPS: { icon: IconName; title: string; text: string; chips: string[] }[] = [
  {
    icon: 'users',
    title: 'Add your client',
    text: 'Save a client’s name, company, email, phone and any notes. It takes a few seconds and keeps every future proposal linked to the right person.',
    chips: ['Client name', 'Company', 'Email & phone', 'Private notes'],
  },
  {
    icon: 'file',
    title: 'Create the proposal',
    text: 'Enter the title, description, amount, currency, creation date and expiration date. Add a follow-up date so the proposal comes back to your attention even if the client goes quiet.',
    chips: ['Amount in USD or another currency', 'Expiration date', 'Follow-up date', 'Status: Draft → Sent'],
  },
  {
    icon: 'clock',
    title: 'Schedule your follow-ups',
    text: 'Set reminders with a date and time, or let Pro schedule a three-step sequence for you. When a reminder is due, you get an in-app notification. Pick a template, preview it with the real client and proposal details, and copy the message to send.',
    chips: ['Manual reminder', '3-step auto sequence on Pro', 'In-app notification', 'Copy-ready message'],
  },
  {
    icon: 'check',
    title: 'Track the decision',
    text: 'Move the proposal to Viewed, Accepted or Rejected as things progress. The dashboard updates your pipeline value, accepted value and conversion rate, and the proposal timeline shows the full history.',
    chips: ['Accepted / Rejected', 'Conversion rate', 'Activity timeline', 'Dashboard totals'],
  },
  {
    icon: 'sparkles',
    title: 'Grow when you need to',
    text: 'Start free with 5 proposals and 10 clients. Upgrade to Pro when you need unlimited records, all templates and automated schedules, or to Business when your team shares the pipeline.',
    chips: ['Free: $0', 'Pro: $9/mo or $90/yr', 'Business: $19/mo or $190/yr', 'Cancel from the billing portal'],
  },
]

export const PLACEHOLDER_TESTIMONIALS: { heading: string; body: string }[] = [
  {
    heading: 'Placeholder for customer story 01',
    body: 'Reserved for a real quote from a freelancer. Replace this card with their own words, name, role and permission to publish before launch.',
  },
  {
    heading: 'Placeholder for customer story 02',
    body: 'Reserved for a real quote from an agency. QuotePing does not publish invented reviews, logos or ratings.',
  },
  {
    heading: 'Placeholder for customer story 03',
    body: 'Reserved for a real quote from a consultant or small business. Add a verified testimonial here when one is available.',
  },
]
