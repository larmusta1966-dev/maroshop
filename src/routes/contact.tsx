import { createFileRoute } from '@tanstack/react-router'

import { ContactForm } from '@/components/ContactForm'

export const Route = createFileRoute('/contact')({
  component: ContactPage,
})

function ContactPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-16">
      <div className="text-center mb-10">
        <h1 className="text-4xl font-bold mb-4">Contactez-nous</h1>
        <p className="text-lg text-muted-foreground">
          Une question, un projet ou une demande particulière ? Écrivez-nous, nous vous répondrons rapidement.
        </p>
      </div>
      <div className="rounded-xl border bg-card p-6 sm:p-8 shadow-sm">
        <ContactForm />
      </div>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Ou écrivez-nous directement à{' '}
        <a
          href="mailto:contact@marocshop.jp"
          className="text-primary underline-offset-4 hover:underline"
        >
          contact@marocshop.jp
        </a>
      </p>
    </main>
  )
}