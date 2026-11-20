import { Resend } from 'resend'

/** Domain verified in Resend: https://resend.com/domains — see README "Email (Resend)". */
const MAIL_DOMAIN = 'marocshop.jp'
const DEFAULT_FROM_ADDRESS = `contact@${MAIL_DOMAIN}`

let resend: Resend | undefined

function getResend(): Resend {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not set. Add it to .env.local (see .env.example).')
  }
  resend ??= new Resend(apiKey)
  return resend
}

/** Accepts either `contact@marocshop.jp` or `MarocShop <contact@marocshop.jp>`. */
function formatFrom(value: string): string {
  return value.includes('<') ? value : `MarocShop <${value}>`
}

export interface SendContactEmailParams {
  name: string
  email: string
  message: string
}

export async function sendContactEmail({ name, email, message }: SendContactEmailParams) {
  const fromAddress = process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_ADDRESS
  const toAddress =
    process.env.RESEND_TO_EMAIL?.trim() || fromAddress.replace(/^.*<|>.*$/g, '') || DEFAULT_FROM_ADDRESS

  const { data, error } = await getResend().emails.send({
    from: formatFrom(fromAddress),
    to: [toAddress],
    subject: `Nouveau message de contact — ${name}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2 style="color: #1a1a1a; border-bottom: 2px solid #f97316; padding-bottom: 10px;">
          Nouveau message de contact
        </h2>
        <table style="width: 100%; margin-top: 20px;">
          <tr>
            <td style="font-weight: bold; padding: 8px 0; width: 120px;">Nom</td>
            <td style="padding: 8px 0;">${escapeHtml(name)}</td>
          </tr>
          <tr>
            <td style="font-weight: bold; padding: 8px 0;">Email</td>
            <td style="padding: 8px 0;">
              <a href="mailto:${escapeHtml(email)}" style="color: #f97316;">
                ${escapeHtml(email)}
              </a>
            </td>
          </tr>
          <tr>
            <td style="font-weight: bold; padding: 8px 0; vertical-align: top;">Message</td>
            <td style="padding: 8px 0; white-space: pre-wrap;">${escapeHtml(message)}</td>
          </tr>
        </table>
        <hr style="margin: 30px 0; border: none; border-top: 1px solid #e5e5e5;" />
        <p style="font-size: 12px; color: #888;">
          Ce message a été envoyé depuis le site MarocShop.
        </p>
      </div>
    `,
    text: `
Nouveau message de contact — MarocShop

Nom: ${name}
Email: ${email}

Message:
${message}

---
Ce message a été envoyé depuis le site MarocShop.
    `.trim(),
    replyTo: email,
  })

  if (error) {
    throw new Error(`Failed to send email: ${error.message}`)
  }

  return data
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
