import { useEffect, useRef, useState } from 'react'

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
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  function closeDialog() {
    setOpen(false)
    setSubmitted(false)
    setContact({ name: '', email: '', message: '' })
  }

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
        onClose={closeDialog}
        ref={dialogRef}
      >
        <div className="contact-dialog-heading">
          <div className="contact-dialog-title">
            <span className="contact-dialog-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M4.5 6.75h15v10.5h-15zM5 7.5l7 5.25 7-5.25"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.6"
                />
              </svg>
            </span>
            <div>
              <p className="eyebrow">QUESTIONS &amp; FEEDBACK</p>
              <h2 id="contact-dialog-title">Contact Cloudnote</h2>
            </div>
          </div>
          <button
            aria-label="Close contact form"
            className="contact-close"
            onClick={closeDialog}
            type="button"
          >
            ×
          </button>
        </div>
        {submitted ? (
          <div className="contact-success" role="status">
            <span className="contact-success-icon" aria-hidden="true">✓</span>
            <h3>Thank you, {contact.name}.</h3>
            <p>Your message was not sent or stored.</p>
            <button
              className="contact-submit"
              onClick={closeDialog}
              type="button"
            >
              Close
            </button>
          </div>
        ) : (
          <>
            <p className="contact-description">
              Have a question or suggestion? Share it below.
            </p>
            <form
              className="contact-form"
              onSubmit={(event) => {
                event.preventDefault()
                setSubmitted(true)
              }}
            >
              <div className="contact-fields-row">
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
              </div>
              <label>
                Message
                <textarea
                  onChange={(event) => updateContact('message', event.target.value)}
                  required
                  rows={3}
                  value={contact.message}
                />
              </label>
              <p className="contact-note">
                This demo form does not send or store messages.
              </p>
              <button className="contact-submit" type="submit">
                Submit <span aria-hidden="true">→</span>
              </button>
            </form>
          </>
        )}
      </dialog>
    </>
  )
}

export default ContactDialog
