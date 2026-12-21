import type { ProposalStatus, ProposalSummary } from '../shared/types'

export type ProposalSummaryRow = {
  id: string
  client_id: string | null
  client_name: string | null
  client_company: string | null
  title: string
  amount_cents: number
  currency: string
  status: ProposalStatus
  issue_date: number
  expiration_date: number | null
  follow_up_date: number | null
  created_at: number
  updated_at: number
}

export const PROPOSAL_SUMMARY_SELECT = `
  p.id, p.client_id, c.name AS client_name, c.company AS client_company, p.title,
  p.amount_cents, p.currency, p.status, p.issue_date, p.expiration_date,
  p.follow_up_date, p.created_at, p.updated_at
`

export function mapProposalSummary(row: ProposalSummaryRow): ProposalSummary {
  return {
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name,
    clientCompany: row.client_company,
    title: row.title,
    amountCents: row.amount_cents,
    currency: row.currency,
    status: row.status,
    issueDate: row.issue_date,
    expirationDate: row.expiration_date,
    followUpDate: row.follow_up_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
