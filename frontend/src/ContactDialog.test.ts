import { describe, expect, it } from 'vitest'
import { buildContactMailto } from './contactMailto'

describe('buildContactMailto', () => {
  it('creates an email draft with the sender details and message', () => {
    const url = new URL(
      buildContactMailto({
        name: 'Alex Example',
        email: 'alex@example.com',
        message: 'Please help with my notes.',
      }),
    )

    expect(url.protocol).toBe('mailto:')
    expect(url.searchParams.get('subject')).toBe('Cloudnote contact request')
    expect(url.searchParams.get('body')).toBe(
      'Name: Alex Example\nEmail: alex@example.com\n\nPlease help with my notes.',
    )
  })
})
