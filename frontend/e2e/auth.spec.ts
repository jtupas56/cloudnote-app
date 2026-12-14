import { expect, test } from '@playwright/test'

test('opens the sign-in screen and switches to account creation', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page
    .getByRole('group', { name: 'Authentication mode' })
    .getByRole('button', { name: 'Create account' })
    .click()
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
})
