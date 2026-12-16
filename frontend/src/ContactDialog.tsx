import { useEffect, useRef, useState } from 'react'
import { buildContactMailto } from './contactMailto'

type ContactDialogProps = {
  placement: 'auth' | 'sidebar'
}

type ContactMessage = {
  name: string
  email: string
  message: string
}

function ContactDialog({ placement }: ContactDialogProps) {
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [contact, setContact] = useState<ContactMessage>({
    name: '',
    email: '',
    message: '',
  })

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  function updateContact(field: keyof ContactMessage, value: string) {
    setContact((current) => ({ ...current, [field]: value }))
  }

  return (
    <>
      <button
        className={`contact-trigger contact-trigger-${placement}`}
        type="button"
        onClick={() => setOpen(true)}
      >
        Contact
      </button>
      <dialog
        aria-labelledby="contact-dialog-title"
        className="contact-dialog"
        onClose={() => setOpen(false)}
        ref={dialogRef}
      >
        <div className="contact-dialog-heading">
          <div>
            <p className="eyebrow">WE’RE HERE TO HELP</p>
            <h2 id="contact-dialog-title">Contact Cloudnote</h2>
          </div>
          <button
            aria-label="Close contact form"
            className="contact-close"
            onClick={() => setOpen(false)}
            type="button"
          >
            ×
          </button>
        </div>
        <p className="contact-description">
          Share a question or feedback and we’ll help you get pointed in the right direction.
        </p>
        <form
          className="contact-form"
          onSubmit={(event) => {
            event.preventDefault()
            window.location.href = buildContactMailto(contact)
          }}
        >
          <label>
            Your name
            <input
              autoComplete="name"
              onChange={(event) => updateContact('name', event.target.value)}
              required
              value={contact.name}
            />
          </label>
          <label>
            Email address
            <input
              autoComplete="email"
              onChange={(event) => updateContact('email', event.target.value)}
              required
              type="email"
              value={contact.email}
            />
          </label>
          <label>
            Message
            <textarea
              onChange={(event) => updateContact('message', event.target.value)}
              required
              rows={4}
              value={contact.message}
            />
          </label>
          <p className="contact-note">
            This opens your email app with a draft. Choose a recipient and send it there.
          </p>
          <button
            className="contact-submit"
            type="submit"
          >
            Open email app <span aria-hidden="true">→</span>
          </button>
        </form>
      </dialog>
    </>
  )
}

export default ContactDialog
