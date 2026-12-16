type ContactMessage = {
  name: string
  email: string
  message: string
}

export function buildContactMailto({ name, email, message }: ContactMessage) {
  const body = [`Name: ${name}`, `Email: ${email}`, '', message].join('\n')
  return `mailto:?subject=${encodeURIComponent('Cloudnote contact request')}&body=${encodeURIComponent(body)}`
}
