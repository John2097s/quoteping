import type { Env } from './auth'

/**
 * Email delivery is optional. Without RESEND_API_KEY and EMAIL_FROM, nothing is
 * sent and the UI says so. QuotePing never records an email as sent unless the
 * provider accepted it.
 */
export function emailConfigured(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.trim())
}

export async function sendEmail(
  env: Env,
  input: { to: string; subject: string; text: string },
): Promise<{ sent: boolean; id?: string; error?: string }> {
  if (!emailConfigured(env)) {
    return { sent: false, error: 'Email delivery is not connected.' }
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [input.to],
        subject: input.subject,
        text: input.text,
      }),
    })
    const data = (await response.json().catch(() => null)) as
      | { id?: string; message?: string }
      | null
    if (!response.ok) {
      return {
        sent: false,
        error: (data?.message || `The email provider returned status ${response.status}.`).slice(0, 300),
      }
    }
    return { sent: true, id: data?.id }
  } catch {
    return { sent: false, error: 'The email provider could not be reached.' }
  }
}
