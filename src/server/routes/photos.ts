import { FastifyInstance } from 'fastify'
import type { Database } from 'better-sqlite3'
import { promises as fs } from 'fs'
import path from 'path'
import { SseHub } from '../sse'
import { today } from '../day'
import { deletePhotoFile, isJpeg, photoFileName } from '../photos'

type PhotoRow = {
  id: number; jump_date: string; first_name: string; last_name: string
  photo_filename: string | null
}

export function registerPhotoRoutes(
  app: FastifyInstance,
  db: Database,
  sse: SseHub,
  photosDir: string,
) {
  // Registered inside this plugin-less function on the root instance: Fastify
  // has no parser for image/jpeg, and the server's 5 MB bodyLimit applies.
  app.addContentTypeParser('image/jpeg', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))

  const findRow = (id: unknown) =>
    db.prepare('SELECT id, jump_date, first_name, last_name, photo_filename FROM registrations WHERE id=?')
      .get(id) as PhotoRow | undefined

  app.put('/api/registrations/:id/photo', async (req, reply) => {
    const row = findRow((req.params as any).id)
    if (!row) return reply.code(404).send()
    const body = req.body
    if (!Buffer.isBuffer(body) || !isJpeg(body)) return reply.code(400).send({ error: 'Kein JPEG' })

    const filename = photoFileName(row, Date.now())
    await fs.mkdir(photosDir, { recursive: true })
    const finalPath = path.join(photosDir, filename)
    // Written beside the target and renamed over it, so a reader never sees half a photo.
    await fs.writeFile(`${finalPath}.tmp`, body)
    await fs.rename(`${finalPath}.tmp`, finalPath)
    db.prepare('UPDATE registrations SET photo_filename=? WHERE id=?').run(filename, row.id)
    if (row.photo_filename && row.photo_filename !== filename) {
      try {
        await deletePhotoFile(photosDir, row.photo_filename)
      } catch (err) {
        req.log.warn({ err, filename: row.photo_filename }, 'Could not delete the previous photo')
      }
    }

    sse.broadcast('changed', { id: row.id })
    return reply.code(204).send()
  })

  app.get('/api/registrations/:id/photo.jpg', async (req, reply) => {
    const row = findRow((req.params as any).id)
    if (!row || !row.photo_filename) return reply.code(404).send()
    let bytes: Buffer
    try {
      bytes = await fs.readFile(path.join(photosDir, row.photo_filename))
    } catch (err: any) {
      if (err.code === 'ENOENT') return reply.code(404).send()
      throw err
    }
    return reply.type('image/jpeg').header('Cache-Control', 'no-store').send(bytes)
  })

  app.delete('/api/registrations/:id/photo', async (req, reply) => {
    const row = findRow((req.params as any).id)
    if (!row) return reply.code(404).send()
    db.prepare('UPDATE registrations SET photo_filename=NULL WHERE id=?').run(row.id)
    if (row.photo_filename) {
      try {
        await deletePhotoFile(photosDir, row.photo_filename)
      } catch (err) {
        // The column is already cleared; the start-up sweep removes the orphan.
        req.log.warn({ err, filename: row.photo_filename }, 'Could not delete the photo')
      }
    }
    sse.broadcast('changed', { id: row.id })
    return reply.code(204).send()
  })

  // Deliberately slimmer than GET /api/registrations: the phone gets no contact
  // or money fields, and no voucher-list check runs. The Tandemmaster is there
  // because staff know who flew with whom, not every guest's face.
  app.get('/api/photo-guests', async (req) => {
    const date = (req.query as any).date || today()
    const rows = db.prepare(
      `SELECT r.id, r.first_name, r.last_name, m.name AS tandem_master,
              r.photo_filename IS NOT NULL AS has_photo, r.photo_filename AS photo_version
       FROM registrations r LEFT JOIN tandem_masters m ON m.id = r.tandem_master_id
       WHERE r.jump_date=?
       ORDER BY has_photo, r.id`,
    ).all(date) as {
      id: number; first_name: string; last_name: string; tandem_master: string | null
      has_photo: number; photo_version: string | null
    }[]
    return rows.map((r) => ({ ...r, has_photo: r.has_photo === 1 }))
  })
}
