import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { pdfText } from '../helpers/pdfText'

// Phone-sized screen, as on the club phone the photo app is made for.
test.use({ viewport: { width: 412, height: 915 }, hasTouch: true })

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const guestBody = (first_name: string) => ({
  first_name, last_name: 'Fotogast', gender: 'female', age: 28,
  height_cm: 168, weight_kg: 60, street: 'Teststraße 1', postal_code: '4240', city: 'Freistadt',
  email: 'foto@example.at', phone: '0660 111', signature_png: SIGNATURE,
  accepted_terms: true, privacy_ack: true,
})

// The template draws its own logo, so images are counted, not just looked for.
const doCount = (text: string) => (text.match(/ Do\b/g) ?? []).length

// A JPEG made in the page, as big as a phone photo.
async function makeJpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(({ width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#3366cc'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#ffcc00'
    ctx.fillRect(width / 4, height / 4, width / 2, height / 2)
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
  }, { width, height })
  return Buffer.from(base64, 'base64')
}

test('a phone photo lands on the Urkunde, shrunk to 2000 px', async ({ page, request }) => {
  const created = await request.post('/api/registrations', { data: guestBody('Paula') })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  // Staff find the guest by who flew them, so the row names the Tandemmaster.
  const master = await (await request.post('/api/masters', { data: { name: 'Fritz Fotomaster' } })).json()
  await request.patch(`/api/registrations/${id}`, { data: { tandem_master_id: master.id } })
  const plain = await request.post('/api/registrations', { data: guestBody('Pia') })
  const plainPdf = await request.get(`/api/registrations/${(await plain.json()).id}/urkunde.pdf`)
  const baseline = doCount(await pdfText(await plainPdf.body()))

  await page.goto('/foto/')
  const row = page.getByRole('button', { name: 'Paula Fotogast TM Fritz Fotomaster kein Foto' })
  await expect(row).toBeVisible()

  const buffer = await makeJpeg(page, 4000, 3000)

  const chooser = page.waitForEvent('filechooser')
  await row.tap()
  await (await chooser).setFiles({ name: 'big.jpg', mimeType: 'image/jpeg', buffer })

  await expect(page.getByRole('heading', { name: 'Paula Fotogast' })).toBeVisible()
  await expect(page.getByRole('img')).toBeVisible()
  await page.getByRole('button', { name: 'Speichern' }).tap()
  await expect(page.getByRole('button', { name: 'Paula Fotogast TM Fritz Fotomaster Foto ✓' })).toBeVisible()

  const size = await page.evaluate(async (url) => {
    const img = new Image()
    img.src = url
    await img.decode()
    return { width: img.naturalWidth, height: img.naturalHeight }
  }, `/api/registrations/${id}/photo.jpg`)
  expect(size).toEqual({ width: 2000, height: 1500 })

  const pdf = await request.get(`/api/registrations/${id}/urkunde.pdf`)
  expect(pdf.status()).toBe(200)
  expect(doCount(await pdfText(await pdf.body()))).toBe(baseline + 1)

  // A retake: a portrait photo is refused, then a 16:9 one is saved. Reopening
  // the guest must show the new photo, not the one the page already decoded.
  const guest = page.getByRole('button', { name: 'Paula Fotogast TM Fritz Fotomaster Foto ✓' })
  await guest.tap()
  await expect(page.getByRole('heading', { name: 'Paula Fotogast' })).toBeVisible()
  const retakeChooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Neu aufnehmen' }).tap()
  await (await retakeChooser).setFiles({
    name: 'tall.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(page, 3000, 4000),
  })
  await expect(page.getByRole('alert')).toHaveText('Hochformat: bitte das Handy quer halten und neu aufnehmen.')
  await expect(page.getByRole('button', { name: 'Speichern' })).toHaveCount(0)
  const wideChooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Neu aufnehmen' }).tap()
  await (await wideChooser).setFiles({
    name: 'wide.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(page, 4000, 2250),
  })
  await page.getByRole('button', { name: 'Speichern' }).tap()
  await expect(guest).toBeVisible()

  await guest.tap()
  const shown = page.locator('.preview img')
  await expect(shown).toBeVisible()
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => ({
    width: img.naturalWidth, height: img.naturalHeight,
  }))).toEqual({ width: 2000, height: 1125 })
})
