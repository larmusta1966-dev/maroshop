import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ContactForm } from './ContactForm'

describe('ContactForm', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends the form and shows a success message', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<ContactForm />)

    await user.type(screen.getByLabelText('Nom complet *'), 'Maro Test')
    await user.type(screen.getByLabelText('Email *'), 'maro@example.com')
    await user.type(screen.getByLabelText('Message *'), 'Bonjour, ceci est un message de test.')
    await user.click(screen.getByRole('button', { name: 'Envoyer le message' }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Votre message a été envoyé')
    })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/contact',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  })
})
