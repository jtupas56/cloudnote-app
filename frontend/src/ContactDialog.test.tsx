import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import ContactDialog from './ContactDialog'

describe('ContactDialog submission', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    HTMLDialogElement.prototype.close = function () {
      this.open = false
      this.dispatchEvent(new Event('close'))
    }
  })

  it('shows an in-page confirmation without opening an email app', () => {
    render(<ContactDialog placement="auth" />)
    fireEvent.click(screen.getByRole('button', { name: 'Contact' }))

    fireEvent.change(screen.getByLabelText('Your name'), {
      target: { value: 'Alex Example' },
    })
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'alex@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'A quick test message.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))

    expect(screen.getByRole('status').textContent).toContain('Thanks, Alex Example!')
    expect(screen.getByText('Your message wasn’t sent or saved.')).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog', { name: 'Contact Cloudnote' })).toBeNull()
  })
})
