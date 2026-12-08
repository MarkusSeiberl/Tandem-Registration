import { test, expect } from 'vitest'
import fs from 'fs'
import { testServer } from './helpers/testServer'
import { today } from '../src/server/day'

const validBody = (first = 'Anna', last = 'Muster') => ({
  first_name: first, last_name: last, gender: 'female', age: 30,
  height_cm: 170, weight_kg: 80,
  street: 'X 1', postal_code: '4240', city: 'Freistadt',
  email: 'a@b.de', phone: '0660',
  signature_png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  accepted_terms: true, privacy_ack: true,
})

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const JPEG_2 = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x01, 0x02, 0x03])
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

async function register(app: ReturnType<typeof testServer>['app'], first = 'Anna', last = 'Muster') {
  const res = await app.inject({ method: 'POST', url: '/api/registrations', payload: validBody(first, last) })
  expect(res.statusCode).toBe(201)
  return res.json().id as number
}

const putPhoto = (app: ReturnType<typeof testServer>['app'], id: number | string, body: Buffer) =>
  app.inject({
    method: 'PUT', url: `/api/registrations/${id}/photo`,
    headers: { 'content-type': 'image/jpeg' }, payload: body,
  })

const getPhoto = (app: ReturnType<typeof testServer>['app'], id: number | string) =>
  app.inject({ method: 'GET', url: `/api/registrations/${id}/photo.jpg` })

async function waitForSseChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  needle: string,
  timeoutMs = 3000,
): Promise<string> {
  const decoder = new TextDecoder()
  const deadline = Date.now() + timeoutMs
  let buf = ''
  while (Date.now() < deadline) {
    const remaining = deadline - Date.now()
    const result = await Promise.race([
      reader.read(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('sse read timeout')), remaining)),
    ])
    if (result.done) throw new Error('SSE stream closed before event arrived')
    buf += decoder.decode(result.value)
    if (buf.includes(needle)) return buf
  }
  throw new Error(`timed out waiting for "${needle}"; got so far: ${buf}`)
}

test('stores an uploaded photo and serves it back', async () => {
  const { app, photosDir } = testServer()
  const id = await register(app)

  const put = await putPhoto(app, id, JPEG)
  expect(put.statusCode).toBe(204)

  const get = await getPhoto(app, id)
  expect(get.statusCode).toBe(200)
  expect(get.headers['content-type']).toBe('image/jpeg')
  expect(get.headers['cache-control']).toBe('no-store')
  expect(Buffer.compare(get.rawPayload, JPEG)).toBe(0)
  expect(fs.readdirSync(photosDir)).toEqual([`${today()} Anna Muster (${id}).jpg`])
  await app.close()
})

test('a retake replaces the photo and leaves one file', async () => {
  const { app, photosDir } = testServer()
  const id = await register(app)

  expect((await putPhoto(app, id, JPEG)).statusCode).toBe(204)
  expect((await putPhoto(app, id, JPEG_2)).statusCode).toBe(204)

  const get = await getPhoto(app, id)
  expect(Buffer.compare(get.rawPayload, JPEG_2)).toBe(0)
  expect(fs.readdirSync(photosDir)).toHaveLength(1)
  await app.close()
})

test('refuses a body that is not a JPEG and keeps the old photo', async () => {
  const { app } = testServer()
  const id = await register(app)
  await putPhoto(app, id, JPEG)

  const bad = await putPhoto(app, id, PNG)

  expect(bad.statusCode).toBe(400)
  expect(bad.json()).toEqual({ error: 'Kein JPEG' })
  const get = await getPhoto(app, id)
  expect(get.statusCode).toBe(200)
  expect(Buffer.compare(get.rawPayload, JPEG)).toBe(0)
  await app.close()
})

test('404 for a photo of an unknown registration', async () => {
  const { app, photosDir } = testServer()

  expect((await putPhoto(app, 999, JPEG)).statusCode).toBe(404)
  expect((await getPhoto(app, 999)).statusCode).toBe(404)
  expect(fs.readdirSync(photosDir)).toEqual([])
  await app.close()
})

test('404 for a guest without a photo', async () => {
  const { app } = testServer()
  const id = await register(app)

  expect((await getPhoto(app, id)).statusCode).toBe(404)
  await app.close()
})

test('DELETE removes file and column', async () => {
  const { app, db, photosDir } = testServer()
  const id = await register(app)
  await putPhoto(app, id, JPEG)

  const del = await app.inject({ method: 'DELETE', url: `/api/registrations/${id}/photo` })

  expect(del.statusCode).toBe(204)
  expect((await getPhoto(app, id)).statusCode).toBe(404)
  expect(fs.readdirSync(photosDir)).toEqual([])
  const row = db.prepare('SELECT photo_filename FROM registrations WHERE id=?').get(id) as any
  expect(row.photo_filename).toBeNull()

  const again = await app.inject({ method: 'DELETE', url: `/api/registrations/${id}/photo` })
  expect(again.statusCode).toBe(204)
  const unknown = await app.inject({ method: 'DELETE', url: '/api/registrations/999/photo' })
  expect(unknown.statusCode).toBe(404)
  await app.close()
})

test('deleting the registration deletes its photo', async () => {
  const { app, photosDir } = testServer()
  const id = await register(app)
  await putPhoto(app, id, JPEG)
  expect(fs.readdirSync(photosDir)).toHaveLength(1)

  const del = await app.inject({ method: 'DELETE', url: `/api/registrations/${id}` })

  expect(del.statusCode).toBe(204)
  expect(fs.readdirSync(photosDir)).toEqual([])
  await app.close()
})

test('a photo upload tells the manifest through SSE', async () => {
  const { app } = testServer()
  const id = await register(app)
  await app.listen({ port: 0, host: '127.0.0.1' })
  const addr = app.server.address()
  const base = typeof addr === 'string' ? addr : `http://127.0.0.1:${addr!.port}`

  const res = await fetch(`${base}/api/events`)
  const reader = res.body!.getReader()
  try {
    expect((await putPhoto(app, id, JPEG)).statusCode).toBe(204)

    const chunk = await waitForSseChunk(reader, 'event: changed')
    expect(chunk).toContain('event: changed')
    expect(chunk).toContain(`"id":${id}`)
  } finally {
    await reader.cancel().catch(() => {})
    await app.close()
  }
})

test('photo-guests lists today with the missing photos first', async () => {
  const { app } = testServer()
  const a = await register(app, 'Anna', 'Muster')
  const b = await register(app, 'Bert', 'Beispiel')
  const c = await register(app, 'Cora', 'Clever')
  await putPhoto(app, a, JPEG)

  const res = await app.inject({ method: 'GET', url: '/api/photo-guests' })

  expect(res.statusCode).toBe(200)
  expect(res.json()).toEqual([
    { id: b, first_name: 'Bert', last_name: 'Beispiel', has_photo: false },
    { id: c, first_name: 'Cora', last_name: 'Clever', has_photo: false },
    { id: a, first_name: 'Anna', last_name: 'Muster', has_photo: true },
  ])

  const other = await app.inject({ method: 'GET', url: '/api/photo-guests?date=2000-01-01' })
  expect(other.json()).toEqual([])
  await app.close()
})

test('refuses an empty body and keeps the old photo', async () => {
  const { app, photosDir } = testServer()
  const id = await register(app)
  await putPhoto(app, id, JPEG)

  const bad = await putPhoto(app, id, Buffer.alloc(0))

  expect(bad.statusCode).toBe(400)
  const get = await getPhoto(app, id)
  expect(get.statusCode).toBe(200)
  expect(Buffer.compare(get.rawPayload, JPEG)).toBe(0)
  expect(fs.readdirSync(photosDir)).toHaveLength(1)
  await app.close()
})
