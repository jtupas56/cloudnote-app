import { expect, test } from '@playwright/test'

test('opens the sign-in screen and switches to account creation', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Sign in to Cloudnote' })).toBeVisible()
  await page
    .getByRole('group', { name: 'Authentication mode' })
    .getByRole('button', { name: 'Create account' })
    .click()
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
})

test('opens the compact contact form without leaving the sign-in screen', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Contact' }).click()

  const dialog = page.getByRole('dialog', { name: 'Contact Cloudnote' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Your name')).toBeVisible()
  await expect(dialog.getByLabel('Email address')).toBeVisible()
  await expect(dialog.getByLabel('Message')).toBeVisible()
  await expect(dialog.getByText('This demo form does not send or store messages.')).toBeVisible()

  const pageUrl = page.url()
  await dialog.getByLabel('Your name').fill('Alex Example')
  await dialog.getByLabel('Email address').fill('alex@example.com')
  await dialog.getByLabel('Message').fill('A quick test message.')
  await dialog.getByRole('button', { name: 'Submit' }).click()

  await expect(dialog.getByRole('heading', { name: 'Thank you, Alex Example.' })).toBeVisible()
  await expect(dialog.getByText('Your message was not sent or stored.')).toBeVisible()
  expect(page.url()).toBe(pageUrl)
  expect(page.context().pages()).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).not.toBeVisible()
})
