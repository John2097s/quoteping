import type {
  BillingInterval,
  PaidPlanId,
  PlanId,
  TemplateKind,
} from './plans'

export type Role = 'user' | 'admin'
export type UserStatus = 'active' | 'suspended'
export type ProposalStatus =
  | 'draft'
  | 'sent'
  | 'viewed'
  | 'accepted'
  | 'rejected'
  | 'expired'
export type ReminderStatus = 'pending' | 'completed'
export type ReminderSource = 'manual' | 'auto'
export type SubscriptionStatus =
  | 'incomplete'
  | 'incomplete_expired'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'unpaid'
  | 'paused'
export type SupportCategory =
  | 'general'
  | 'billing'
  | 'technical'
  | 'privacy'
  | 'feedback'
export type NotificationType =
  | 'reminder'
  | 'subscription'
  | 'account'
  | 'team'
  | 'proposal'
  | 'system'

export const PROPOSAL_STATUSES: ProposalStatus[] = [
  'draft',
  'sent',
  'viewed',
  'accepted',
  'rejected',
  'expired',
]

export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  viewed: 'Viewed',
  accepted: 'Accepted',
  rejected: 'Rejected',
  expired: 'Expired',
}

export const SUPPORT_CATEGORIES: {
  id: SupportCategory
  label: string
}[] = [
  { id: 'general', label: 'General question' },
  { id: 'billing', label: 'Billing and plans' },
  { id: 'technical', label: 'Technical issue' },
  { id: 'privacy', label: 'Privacy or data request' },
  { id: 'feedback', label: 'Product feedback' },
]

export type PublicConfig = {
  payments: boolean
  email: boolean
  auth: 'freebuff' | 'local' | 'setup'
}

export type SessionUser = {
  id: string
  name: string | null
  email: string | null
  picture: string | null
  role: Role
  status: UserStatus
}

export type WorkspaceInfo = {
  id: string
  name: string
  role: 'owner' | 'member'
  plan: PlanId
  planStatus: SubscriptionStatus | null
  interval: BillingInterval | null
  isOwner: boolean
  memberCount: number
}

export type Session = {
  user: SessionUser | null
  mode: 'local' | 'freebuff' | 'setup'
  database: boolean
  workspace: WorkspaceInfo | null
  unreadNotifications: number
  publicConfig: PublicConfig
}

export type Preferences = {
  inAppReminders: boolean
  inAppSubscription: boolean
  inAppAccount: boolean
  productEmails: boolean
  timezone: string | null
  updatedAt: number
}

export type AccountData = {
  user: SessionUser & {
    accountId: string
    emailVerified: boolean
    createdAt: number
    lastSeenAt: number
  }
  preferences: Preferences
  authProvider: 'freebuff' | 'local'
}

export type Client = {
  id: string
  name: string
  email: string | null
  company: string | null
  phone: string | null
  notes: string | null
  proposalCount: number
  proposalsValueCents: number
  createdAt: number
  updatedAt: number
}

export type ClientListResponse = {
  clients: Client[]
  total: number
  limit: number
  offset: number
  usage: { clients: number; clientLimit: number | null }
}

export type ClientDetail = {
  client: Client
  proposals: ProposalSummary[]
}

export type ProposalSummary = {
  id: string
  clientId: string | null
  clientName: string | null
  clientCompany: string | null
  title: string
  amountCents: number
  currency: string
  status: ProposalStatus
  issueDate: number
  expirationDate: number | null
  followUpDate: number | null
  createdAt: number
  updatedAt: number
}

export type Activity = {
  id: string
  entityType: string
  entityId: string | null
  action: string
  summary: string
  actorName: string | null
  createdAt: number
}

export type Reminder = {
  id: string
  proposalId: string | null
  proposalTitle: string | null
  clientName: string | null
  title: string
  notes: string | null
  dueAt: number
  status: ReminderStatus
  source: ReminderSource
  completedAt: number | null
  emailSentAt: number | null
  createdAt: number
  updatedAt: number
}

export type ProposalDetail = {
  proposal: ProposalSummary & {
    description: string | null
    notes: string | null
    sentAt: number | null
    viewedAt: number | null
    decidedAt: number | null
    createdByName: string | null
  }
  activities: Activity[]
  reminders: Reminder[]
}

export type ProposalListResponse = {
  proposals: ProposalSummary[]
  total: number
  limit: number
  offset: number
  statusCounts: Record<ProposalStatus, number>
  usage: { proposals: number; proposalLimit: number | null }
}

export type EmailTemplate = {
  kind: TemplateKind
  name: string
  description: string
  subject: string | null
  body: string | null
  locked: boolean
  updatedAt: number | null
}

export type Notification = {
  id: string
  type: NotificationType
  title: string
  body: string
  link: string | null
  readAt: number | null
  createdAt: number
}

export type NotificationListResponse = {
  notifications: Notification[]
  unread: number
  limit: number
  offset: number
}

export type PaymentRecord = {
  id: string
  type: 'payment_succeeded' | 'payment_failed' | 'refund' | 'subscription_change'
  amountCents: number
  currency: string
  status: string
  plan: PaidPlanId | null
  interval: BillingInterval | null
  description: string
  occurredAt: number
}

export type SubscriptionInfo = {
  plan: PaidPlanId
  interval: BillingInterval
  status: SubscriptionStatus
  amountCents: number
  currency: string
  currentPeriodEnd: number | null
  cancelAtPeriodEnd: boolean
  canceledAt: number | null
  createdAt: number
  updatedAt: number
}

export type UsageInfo = {
  proposals: number
  clients: number
  members: number
  plan: PlanId
  limits: {
    proposals: number | null
    clients: number | null
    templates: number
    members: number
  }
}

export type BillingData = {
  configured: boolean
  portalAvailable: boolean
  plan: PlanId
  planSource: 'free' | 'stripe'
  subscription: SubscriptionInfo | null
  payments: PaymentRecord[]
  usage: UsageInfo
  webhookConfigured: boolean
}

export type DashboardStats = {
  totalProposals: number
  draftProposals: number
  openProposals: number
  acceptedProposals: number
  rejectedProposals: number
  expiredProposals: number
  pendingFollowUps: number
  overdueFollowUps: number
  pendingReminders: number
  overdueReminders: number
  completedReminders: number
  totalValueCents: number
  acceptedValueCents: number
  openValueCents: number
  conversionRate: number | null
  otherCurrencyProposals: number
}

export type AdvancedAnalytics = {
  avgAcceptedValueCents: number | null
  winRate: number | null
  avgDecisionDays: number | null
  byStatus: { status: ProposalStatus; count: number; valueCents: number }[]
  monthly: {
    month: string
    proposals: number
    valueCents: number
    acceptedValueCents: number
  }[]
  topClients: {
    clientId: string | null
    name: string
    proposals: number
    valueCents: number
    acceptedValueCents: number
  }[]
  reminderCompletionRate: number | null
}

export type DashboardData = {
  stats: DashboardStats
  recentActivity: Activity[]
  upcomingReminders: Reminder[]
  advanced: AdvancedAnalytics | null
  plan: PlanId
  usage: UsageInfo
}

export type AdminAuditRow = {
  id: string
  adminName: string | null
  adminEmail: string | null
  action: string
  targetType: string
  targetId: string | null
  details: string | null
  createdAt: number
}

export type SystemHealth = {
  database: 'ok' | 'error'
  authConfigured: boolean
  stripeSecret: boolean
  stripeWebhookSecret: boolean
  stripePrices: {
    proMonthly: boolean
    proYearly: boolean
    businessMonthly: boolean
    businessYearly: boolean
  }
  email: boolean
  adminAllowlist: boolean
}

export type AdminOverview = {
  totals: {
    users: number
    newUsers7d: number
    newUsers30d: number
    suspendedUsers: number
    admins: number
    activeSubscriptions: number
    trialing: number
    pastDue: number
    canceled: number
    paidWorkspaces: number
    freeWorkspaces: number
    mrrCents: number
    arrCents: number
    openSupport: number
  }
  distribution: {
    free: number
    proMonthly: number
    proYearly: number
    businessMonthly: number
    businessYearly: number
  }
  health: SystemHealth
  recentAudit: AdminAuditRow[]
}

export type AdminUserRow = {
  id: string
  name: string | null
  email: string | null
  role: Role
  status: UserStatus
  plan: PlanId
  subscriptionStatus: SubscriptionStatus | null
  interval: BillingInterval | null
  createdAt: number
  lastSeenAt: number
  proposals: number
  clients: number
}

export type AdminUserDetail = {
  user: AdminUserRow & {
    picture: string | null
    emailVerified: boolean
    workspaceId: string | null
    workspaceName: string | null
    suspendedAt: number | null
    suspendedReason: string | null
  }
  subscription: SubscriptionInfo | null
  payments: PaymentRecord[]
  teamMembers: { id: string; name: string | null; email: string | null; role: string }[]
  counts: {
    clients: number
    proposals: number
    reminders: number
    templates: number
    notifications: number
  }
  recentAudit: AdminAuditRow[]
}

export type AdminSubscriptionRow = {
  id: string
  userId: string
  userName: string | null
  userEmail: string | null
  plan: PaidPlanId
  interval: BillingInterval
  status: SubscriptionStatus
  amountCents: number
  currency: string
  currentPeriodEnd: number | null
  cancelAtPeriodEnd: boolean
  createdAt: number
  updatedAt: number
}

export type SupportMessage = {
  id: string
  userId: string | null
  name: string
  email: string
  subject: string
  category: SupportCategory
  message: string
  status: 'open' | 'resolved'
  createdAt: number
  resolvedAt: number | null
}

export type TeamMember = {
  userId: string
  name: string | null
  email: string | null
  role: 'owner' | 'member'
  joinedAt: number
  isYou: boolean
}

export type TeamInvite = {
  id: string
  email: string
  status: 'pending' | 'accepted' | 'revoked' | 'expired'
  createdAt: number
  expiresAt: number
}

export type TeamData = {
  allowed: boolean
  plan: PlanId
  maxMembers: number
  memberCount: number
  pendingInvites: number
  members: TeamMember[]
  invites: TeamInvite[]
  isOwner: boolean
  workspaceName: string
}

export type InviteInfo = {
  workspaceName: string
  email: string
  status: string
  expiresAt: number
  canAccept: boolean
  reason: string | null
}

export type ApiError = { error: string; code?: string }
