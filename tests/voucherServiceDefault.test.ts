import { test, expect } from 'vitest'
import { testServer } from './helpers/testServer'
import { writeVoucherFile } from './helpers/voucherFile'
import { clearVoucherListCache } from '../src/server/voucherList'
import { settleVoucherServices } from '../src/server/voucherFlag'
import { computePrice } from '../src/server/pricing'
import { tablesForDay } from '../src/server/dayTables'

// A voucher covers at least the jump. What the club's list says it covers
// applies on its own, until somebody in the manifest picks a service.

const validBody = (voucher_number?: string) => ({
  first_name: 'A', last_name: 'B', gender: 'female', age: 30,
  height_cm: 170, weight_kg: 80,
  street: 'X 1', postal_code: '4240', city: 'Freistadt',
  email: 'a@b.de', phone: '0660',
  signature_png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', accepted_terms: true, privacy_ack: true,
  ...(voucher_number ? { voucher_number } : {}),
})

const PAID = new Date(Date.UTC(2026, 0, 14))

async function setup(withList = true) {
  clearVoucherListCache()
  const voucherListPath = withList
    ? await writeVoucherFile([
      { lfdNr: '26-001', einzahlDat: PAID, art: 'Tandem + Video', betrag: 370 },
      { lfdNr: '26-003', einzahlDat: PAID, art: 'Tandem + Video + Foto', betrag: 400 },
      { lfdNr: '26-004', einzahlDat: PAID, art: 'Tandem', betrag: 270 },
      { lfdNr: '26-002', einzahlDat: null, art: 'Tandem + Video' },
    ])
    : ''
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

test('a guest voucher without a list covers the jump and is priced so', async () => {
  const { app, db, cfgRef } = await setup(false)
  const plain = await row(app, await register(app))
  const r = await row(app, await register(app, '26-001'))
  expect(r.voucher_service).toBe('jump')
  expect(r.voucher_service_chosen).toBe(0)
  const prices = tablesForDay(db, r.jump_date, cfgRef.current).prices
  expect(r.price).toBe(plain.price - prices.jump)
  await app.close()
})

test('a guest voucher takes the Art from the list and raises the booking', async () => {
  const { app } = await setup()
  const r = await row(app, await register(app, '26-001'))
  expect(r.voucher_service).toBe('jump_video')
  expect(r.extra_booking).toBe('video')
  await app.close()
})

test('a service picked in the manifest survives the list', async () => {
  const { app } = await setup()
  const id = await register(app, '26-001')
  await patch(app, id, { voucher_service: 'jump' })
  const r = await row(app, id)
  expect(r.voucher_service).toBe('jump')
  expect(r.voucher_service_chosen).toBe(1)
  await app.close()
})

test('a new number on an unpicked row takes the new number\'s Art', async () => {
  const { app } = await setup()
  const id = await register(app, '26-001')
  await patch(app, id, { voucher_number: '26-003' })
  expect((await row(app, id)).voucher_service).toBe('jump_video_photo')
  await patch(app, id, { voucher_number: '26-004' })
  expect((await row(app, id)).voucher_service).toBe('jump')
  await app.close()
})

test('a new number on a picked row lets the list decide again', async () => {
  const { app } = await setup()
  const id = await register(app, '26-004')
  await patch(app, id, { voucher_service: 'jump' })
  await patch(app, id, { voucher_number: '26-001' })
  const r = await row(app, id)
  expect(r.voucher_service).toBe('jump_video')
  expect(r.voucher_service_chosen).toBe(0)
  await app.close()
})

test('back on voucher with the number kept, the list\'s Art applies again', async () => {
  const { app } = await setup()
  const id = await register(app, '26-001')
  await patch(app, id, { payment_method: 'cash', voucher_service: null })
  expect((await row(app, id)).voucher_service).toBeNull()
  await patch(app, id, { payment_method: 'voucher' })
  expect((await row(app, id)).voucher_service).toBe('jump_video')
  await app.close()
})

test('clearing the service on a voucher row hands it back to the list', async () => {
  const { app } = await setup()
  const id = await register(app, '26-001')
  await patch(app, id, { voucher_service: 'jump' })
  await patch(app, id, { voucher_service: null })
  const r = await row(app, id)
  expect(r.voucher_service).toBe('jump_video')
  expect(r.voucher_service_chosen).toBe(0)
  await app.close()
})

test('a rejected voucher gets its Art but leaves the booking alone', async () => {
  const { app } = await setup()
  const r = await row(app, await register(app, '26-002'))
  expect(r.voucher_check_status).toBe('unpaid')
  expect(r.voucher_service).toBe('jump_video')
  expect(r.extra_booking).toBe('none')
  await app.close()
})

test('a client cannot claim a pick by sending the flag', async () => {
  const { app } = await setup()
  const id = await register(app, '26-001')
  await patch(app, id, { voucher_service_chosen: 1 })
  expect((await row(app, id)).voucher_service_chosen).toBe(0)
  await app.close()
})

// A row from before this version: on voucher, no service, priced without one.
function legacyRow(db: Server['db'], paidAt: string | null) {
  const info = db.prepare(`INSERT INTO registrations
    (first_name,last_name,gender,age,height_cm,weight_kg,street,postal_code,city,email,phone,
     accepted_terms,created_at,jump_date,payment_method,voucher_number,voucher_list_service,
     extra_booking,weight_surcharge,price,price_override,paid_at)
    VALUES ('A','B','female',30,170,80,'X','1','Y','a@b.de','0',1,'2026-07-01T08:00:00Z','2026-07-01',
     'voucher','26-001','jump_video','none','none',270,0,@paidAt)`).run({ paidAt })
  return Number(info.lastInsertRowid)
}

test('startup settles open voucher rows without a service and reprices them', async () => {
  const { app, db, cfgRef } = await setup(false)
  const open = legacyRow(db, null)
  const paid = legacyRow(db, '2026-07-01T10:00:00Z')
  expect(settleVoucherServices(db, cfgRef.current)).toBe(1)
  const r = db.prepare('SELECT * FROM registrations WHERE id=?').get(open) as any
  expect(r.voucher_service).toBe('jump_video')
  expect(r.extra_booking).toBe('video')
  expect(r.price).toBe(computePrice(r, tablesForDay(db, r.jump_date, cfgRef.current).prices))
  const p = db.prepare('SELECT * FROM registrations WHERE id=?').get(paid) as any
  expect(p.voucher_service).toBeNull()
  expect(p.price).toBe(270)
  await app.close()
})
