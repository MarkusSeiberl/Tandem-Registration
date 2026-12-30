import { test, expect } from 'vitest'
import { testServer } from './helpers/testServer'
import { writeVoucherFile } from './helpers/voucherFile'
import { clearVoucherListCache } from '../src/server/voucherList'
import { prefillVoucherService } from '../src/server/voucherPrefill'
import { computePrice } from '../src/server/pricing'
import { tablesForDay } from '../src/server/dayTables'

const validBody = (voucher_number?: string) => ({
  first_name: 'A', last_name: 'B', gender: 'female', age: 30,
  height_cm: 170, weight_kg: 80,
  street: 'X 1', postal_code: '4240', city: 'Freistadt',
  email: 'a@b.de', phone: '0660',
  signature_png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', accepted_terms: true, privacy_ack: true,
  ...(voucher_number ? { voucher_number } : {}),
})

const PAID = new Date(Date.UTC(2026, 0, 14))

async function setup() {
  clearVoucherListCache()
  const voucherListPath = await writeVoucherFile([
    { lfdNr: '26-001', einzahlDat: PAID, art: 'Tandem + Video', betrag: 200 },
    { lfdNr: '26-002', einzahlDat: null, art: 'Tandem' },
    { lfdNr: '26-007', einzahlDat: null, art: 'Tandem + Video' },
    { lfdNr: '26-005', einzahlDat: PAID, art: 'Video' },
    { lfdNr: '26-006', einzahlDat: PAID, art: 'Gutschein' },
  ])
  return testServer({ voucherListPath })
}

type Server = Awaited<ReturnType<typeof setup>>

async function register(app: Server['app'], number?: string) {
  const res = await app.inject({ method: 'POST', url: '/api/registrations', payload: validBody(number) })
  return res.json().id as number
}

async function row(app: Server['app'], id: number) {
  const all = (await app.inject({ method: 'GET', url: '/api/registrations' })).json() as any[]
  return all.find((r) => r.id === id)
}

const patch = (app: Server['app'], id: number, payload: object) =>
  app.inject({ method: 'PATCH', url: `/api/registrations/${id}`, payload })

test('a guest who registers with a voucher arrives with its service', async () => {
  const { app, db, cfgRef } = await setup()
  const id = await register(app, '26-001')
  const r = await row(app, id)
  expect(r.voucher_service).toBe('jump_video')
  expect(r.extra_booking).toBe('video')
  expect(r.voucher_amount).toBe(200)
  const prices = tablesForDay(db, r.jump_date, cfgRef.current).prices
  expect(r.price).toBe(computePrice(r, prices))
  // The Video line is covered by the voucher: only the jump-and-video voucher value is taken off.
  expect(r.price).toBe(0)
  await app.close()
})

test('a rejected voucher still gets its service but takes nothing off', async () => {
  const { app } = await setup()
  const plain = await row(app, await register(app))
  const id = await register(app, '26-002')
  const r = await row(app, id)
  expect(r.voucher_service).toBe('jump')
  expect(r.voucher_check_status).toBe('unpaid')
  expect(r.price).toBe(plain.price)
  await app.close()
})

test('an add-on or unmapped Art leaves the voucher on Sprung', async () => {
  const { app } = await setup()
  for (const number of ['26-005', '26-006']) {
    const r = await row(app, await register(app, number))
    expect(r.voucher_service).toBe('jump')
    expect(r.extra_booking).toBe('none')
  }
  await app.close()
})

test('a chosen service is never overwritten', async () => {
  const { app } = await setup()
  const id = await register(app)
  await patch(app, id, { payment_method: 'voucher', voucher_number: '26-001', voucher_service: 'jump' })
  expect((await row(app, id)).voucher_service).toBe('jump')
  await app.close()
})

test('a new number fills an empty service', async () => {
  const { app } = await setup()
  const id = await register(app)
  await patch(app, id, { payment_method: 'voucher', voucher_number: '26-001' })
  expect((await row(app, id)).voucher_service).toBe('jump_video')
  await app.close()
})

test('a corrected number takes the new number\'s Art', async () => {
  const { app } = await setup()
  const id = await register(app, '26-001')
  await patch(app, id, { voucher_number: '26-002' })
  const r = await row(app, id)
  expect(r.voucher_service).toBe('jump')
  expect(r.voucher_list_service).toBe('jump')
  await app.close()
})

test('a collected row is not filled', async () => {
  const { app, cfgRef } = await setup()
  const listPath = cfgRef.current.voucherListPath
  // Registered with a voucher while the list cannot be read, so the row is
  // collected on Sprung, the least a voucher covers.
  cfgRef.current.voucherListPath = 'C:/does/not/exist.xlsx'
  const id = await register(app, '26-001')
  await patch(app, id, { paid: true })
  cfgRef.current.voucherListPath = listPath
  await patch(app, id, { voucher_number: '26-007' })
  expect((await row(app, id)).voucher_service).toBe('jump')
  await app.close()
})

test('a row collected while the list loads is not filled', async () => {
  const { app, db, cfgRef } = await setup()
  const listPath = cfgRef.current.voucherListPath
  cfgRef.current.voucherListPath = 'C:/does/not/exist.xlsx'
  const id = await register(app, '26-001')
  cfgRef.current.voucherListPath = listPath
  const before = await row(app, id)
  // Another device collects the row while the prefill waits for the list.
  const pending = prefillVoucherService(db, cfgRef.current, id)
  db.prepare("UPDATE registrations SET paid_at='2026-07-09T12:00:00.000Z' WHERE id=?").run(id)
  expect(await pending).toBe(false)
  const r = await row(app, id)
  expect(r.voucher_service).toBe(before.voucher_service)
  expect(r.price).toBe(before.price)
  await app.close()
})

test('a manual price is kept', async () => {
  const { app } = await setup()
  const id = await register(app)
  await patch(app, id, { price: 123 })
  await patch(app, id, { payment_method: 'voucher', voucher_number: '26-001' })
  const r = await row(app, id)
  expect(r.voucher_service).toBe('jump_video')
  expect(r.price).toBe(123)
  await app.close()
})

test('an existing voucher amount is kept', async () => {
  const { app } = await setup()
  const id = await register(app)
  await patch(app, id, { payment_method: 'voucher', voucher_amount: 150 })
  await patch(app, id, { voucher_number: '26-001' })
  const r = await row(app, id)
  expect(r.voucher_service).toBe('jump_video')
  expect(r.voucher_amount).toBe(150)
  await app.close()
})

test('a missing list does not fail the registration', async () => {
  for (const voucherListPath of ['C:/does/not/exist.xlsx', '']) {
    clearVoucherListCache()
    const { app, cfgRef } = testServer({ voucherListPath })
    cfgRef.current.voucherListPath = voucherListPath
    const res = await app.inject({ method: 'POST', url: '/api/registrations', payload: validBody('26-001') })
    expect(res.statusCode).toBe(201)
    expect((await row(app, res.json().id)).voucher_service).toBe('jump')
    await app.close()
  }
})

test('a rejected video voucher leaves the booking and the price alone', async () => {
  const { app } = await setup()
  const plain = await row(app, await register(app))
  const r = await row(app, await register(app, '26-007'))
  expect(r.voucher_service).toBe('jump_video')
  expect(r.voucher_check_status).toBe('unpaid')
  expect(r.extra_booking).toBe('none')
  expect(r.price).toBe(plain.price)
  await app.close()
})
