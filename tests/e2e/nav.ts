import type { Page } from '@playwright/test'

/**
 * Opens one of the pages folded under "Verwaltung" in the manifest sidebar
 * (Statistik, Tarife, Crew, Einstellungen, Update). The fold is closed on the
 * jump-day screens, so its buttons are not there to click until it opens.
 */
export async function openAdminPage(page: Page, label: string) {
  const toggle = page.getByRole('button', { name: 'Verwaltung' })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await page.locator('#admin-tabs').getByRole('button', { name: label }).click()
}
