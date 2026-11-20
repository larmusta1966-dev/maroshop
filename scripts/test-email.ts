// Smoke test for the Resend setup: sends a sample contact-form email.
// Usage: npm run email:test
import { config } from 'dotenv'

config({ path: '.env.local' })

const { sendContactEmail } = await import('#/lib/email')

const from = process.env.RESEND_FROM_EMAIL || '(default contact@marocshop.jp)'
const to = process.env.RESEND_TO_EMAIL || from
console.log(`Sending test email from ${from} to ${to} ...`)

try {
  const data = await sendContactEmail({
    name: 'Test MarocShop',
    email: process.env.RESEND_TO_EMAIL || 'contact@marocshop.jp',
    message: `Ceci est un email de test envoyé depuis le script email:test le ${new Date().toISOString()}.`,
  })
  console.log(`OK — Resend accepted the message. id: ${data?.id}`)
} catch (error) {
  console.error('FAILED —', error instanceof Error ? error.message : error)
  process.exitCode = 1
}
