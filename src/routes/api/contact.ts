import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { sendContactEmail } from '#/lib/email'

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères').max(100),
  email: z.email('Adresse email invalide').max(254),
  message: z.string().trim().min(10, 'Le message doit contenir au moins 10 caractères').max(5000),
})

export const Route = createFileRoute('/api/contact')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await request.json()
          const result = contactSchema.safeParse(body)

          if (!result.success) {
            return Response.json(
              {
                message: 'Données invalides',
                errors: result.error.flatten().fieldErrors,
              },
              { status: 400 },
            )
          }

          const { name, email, message } = result.data
          const data = await sendContactEmail({ name, email, message })

          return Response.json({ success: true, id: data?.id })
        } catch (error) {
          console.error('Contact email error:', error)
          return Response.json(
            { message: 'Erreur lors de l’envoi du message. Veuillez réessayer.' },
            { status: 500 },
          )
        }
      },
    },
  },
})