export type PlanId = 'free' | 'pro' | 'business'
export type PaidPlanId = 'pro' | 'business'
export type BillingInterval = 'month' | 'year'

export type PlanLimits = {
  proposals: number | null
  clients: number | null
  templates: number
  members: number
}

export type PlanFeatures = {
  manualReminders: boolean
  autoScheduling: boolean
  allTemplates: boolean
  advancedAnalytics: boolean
  csvExport: boolean
  teamManagement: boolean
  sharedWorkspace: boolean
  prioritySupport: boolean
}

export type Plan = {
  id: PlanId
  name: string
  tagline: string
  priceMonthlyUsd: number
  priceYearlyUsd: number
  limits: PlanLimits
  features: PlanFeatures
  highlights: string[]
}

export const PLAN_ORDER: PlanId[] = ['free', 'pro', 'business']

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    name: 'Free',
    tagline: 'For trying QuotePing on your first few deals.',
    priceMonthlyUsd: 0,
    priceYearlyUsd: 0,
    limits: { proposals: 5, clients: 10, templates: 3, members: 1 },
    features: {
      manualReminders: true,
      autoScheduling: false,
      allTemplates: false,
      advancedAnalytics: false,
      csvExport: false,
      teamManagement: false,
      sharedWorkspace: false,
      prioritySupport: false,
    },
    highlights: [
      'Up to 5 proposals',
      'Up to 10 clients',
      'Manual follow-up reminders',
      '3 email templates',
      'Basic analytics',
      '1 user',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    tagline: 'For freelancers who want every follow-up to happen on time.',
    priceMonthlyUsd: 9,
    priceYearlyUsd: 90,
    limits: { proposals: null, clients: null, templates: 4, members: 1 },
    features: {
      manualReminders: true,
      autoScheduling: true,
      allTemplates: true,
      advancedAnalytics: true,
      csvExport: true,
      teamManagement: false,
      sharedWorkspace: false,
      prioritySupport: false,
    },
    highlights: [
      'Unlimited proposals',
      'Unlimited clients',
      'Automated reminder scheduling',
      'All email templates',
      'Advanced analytics',
      'CSV export',
      '1 user',
    ],
  },
  business: {
    id: 'business',
    name: 'Business',
    tagline: 'For small teams that share clients and proposals.',
    priceMonthlyUsd: 19,
    priceYearlyUsd: 190,
    limits: { proposals: null, clients: null, templates: 4, members: 5 },
    features: {
      manualReminders: true,
      autoScheduling: true,
      allTemplates: true,
      advancedAnalytics: true,
      csvExport: true,
      teamManagement: true,
      sharedWorkspace: true,
      prioritySupport: true,
    },
    highlights: [
      'Everything in Pro',
      'Up to 5 team members',
      'Team management',
      'Shared workspace',
      'Priority support',
    ],
  },
}

export const PLAN_RANK: Record<PlanId, number> = { free: 0, pro: 1, business: 2 }

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'SGD', 'AED', 'JPY'] as const
export type CurrencyCode = (typeof CURRENCIES)[number]

export function normalizePlan(value: unknown): PlanId {
  return value === 'pro' || value === 'business' ? value : 'free'
}

export type TemplateKind =
  | 'first_followup'
  | 'friendly_reminder'
  | 'second_followup'
  | 'final_followup'

export const TEMPLATE_KINDS: TemplateKind[] = [
  'first_followup',
  'friendly_reminder',
  'second_followup',
  'final_followup',
]

/** Kinds available on the Free plan (3 of 4). Pro and Business unlock all. */
export const FREE_TEMPLATE_KINDS: TemplateKind[] = [
  'first_followup',
  'friendly_reminder',
  'second_followup',
]

export function templateLockedForPlan(plan: PlanId, kind: TemplateKind): boolean {
  return !PLANS[plan].features.allTemplates && !FREE_TEMPLATE_KINDS.includes(kind)
}

export const STRIPE_PRICE_ENV: Record<
  PaidPlanId,
  Record<BillingInterval, string>
> = {
  pro: {
    month: 'STRIPE_PRICE_PRO_MONTHLY',
    year: 'STRIPE_PRICE_PRO_YEARLY',
  },
  business: {
    month: 'STRIPE_PRICE_BUSINESS_MONTHLY',
    year: 'STRIPE_PRICE_BUSINESS_YEARLY',
  },
}

export function formatUsd(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100)
}
