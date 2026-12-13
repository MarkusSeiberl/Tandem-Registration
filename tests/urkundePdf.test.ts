import { test, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { PDFDocument } from 'pdf-lib'
import { fillUrkundePdf, fitPhoto, NAME_LINE, DATE_LINE, PHOTO_BOX } from '../src/server/urkundePdf'
import { pdfText } from './helpers/pdfText'

const templateBytes = fs.readFileSync(path.join(__dirname, '..', 'assets', 'Urkunde.pdf'))

// pdf-lib positions every drawText with `1 0 0 1 <x> <y> Tm` right before the
// string's `Tj`; pdfText decodes the string, so both can be read back together.
function placement(text: string, drawn: string): { x: number; y: number } {
  const escaped = drawn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = text.match(new RegExp(`1 0 0 1 ([\\d.]+) ([\\d.]+) Tm\\s+${escaped} Tj`))
  if (!m) throw new Error(`"${drawn}" not found on the page`)
  return { x: Number(m[1]), y: Number(m[2]) }
}

test('returns a one-page PDF', async () => {
  const buf = await fillUrkundePdf(templateBytes, { name: 'Anna Muster', jumpDate: '2026-07-09' })

  expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  expect((await PDFDocument.load(buf)).getPageCount()).toBe(1)
})

test('prints the date as DD.MM.YYYY', async () => {
  const buf = await fillUrkundePdf(templateBytes, { name: 'Anna Muster', jumpDate: '2026-07-09' })

  expect(await pdfText(buf)).toContain('09.07.2026')
})

test('a name outside WinAnsi reaches the certificate as itself', async () => {
  const buf = await fillUrkundePdf(templateBytes, { name: 'Ondřej Nováček', jumpDate: '2026-07-09' })

  expect(await pdfText(buf)).toContain('Ondřej Nováček')
})

test('the name sits just above the name line, centred on it', async () => {
  const name = 'Anna Muster'
  const buf = await fillUrkundePdf(templateBytes, { name, jumpDate: '2026-07-09' })
  const doc = await PDFDocument.load(buf)
  const { x, y } = placement(await pdfText(buf), name)

  expect(y).toBeGreaterThan(NAME_LINE.y)
  expect(y).toBeLessThan(NAME_LINE.y + 15)
  // Centred: equal space left and right of the text on the line.
  const width = await textWidth(doc, name, 'bold', 24)
  expect(x - NAME_LINE.x1).toBeCloseTo(NAME_LINE.x2 - (x + width), 1)
})

test('the date sits on the date line, centred on it', async () => {
  const buf = await fillUrkundePdf(templateBytes, { name: 'Anna Muster', jumpDate: '2026-07-09' })
  const doc = await PDFDocument.load(buf)
  const { x, y } = placement(await pdfText(buf), '09.07.2026')

  expect(y).toBeGreaterThan(DATE_LINE.y)
  expect(y).toBeLessThan(DATE_LINE.y + 5)
  const width = await textWidth(doc, '09.07.2026', 'regular', 12)
  expect(x - DATE_LINE.x1).toBeCloseTo(DATE_LINE.x2 - (x + width), 1)
})

test('a very long name is shrunk to stay within the line', async () => {
  const name = 'Maximilian Alexander Konstantin von und zu Hohenberg-Schwarzenfeld'
  const buf = await fillUrkundePdf(templateBytes, { name, jumpDate: '2026-07-09' })
  const { x } = placement(await pdfText(buf), name)

  expect(x).toBeGreaterThanOrEqual(NAME_LINE.x1)
})

const photoPortrait = fs.readFileSync(path.join(__dirname, 'fixtures', 'photo-portrait.jpg'))
const photoLandscape = fs.readFileSync(path.join(__dirname, 'fixtures', 'photo-landscape.jpg'))

// pdf-lib draws an image as `1 0 0 1 <x> <y> cm`, then `<w> 0 0 <h> 0 0 cm`, then
// `/<name> Do`, with identity `cm` operators in between. The template's own logo
// is drawn differently (one `cm`), so only the photo matches.
const IMAGE_CM =
  /1 0 0 1 ([\d.]+) ([\d.]+) cm\s+1 0 0 1 0 0 cm\s+([\d.]+) 0 0 ([\d.]+) 0 0 cm\s+1 0 0 1 0 0 cm\s+\/\S+ Do/

function imagePlacement(text: string): { x: number; y: number; width: number; height: number } | null {
  const m = text.match(IMAGE_CM)
  return m ? { x: Number(m[1]), y: Number(m[2]), width: Number(m[3]), height: Number(m[4]) } : null
}

test('without a photo no image is drawn', async () => {
  const buf = await fillUrkundePdf(templateBytes, { name: 'Anna Muster', jumpDate: '2026-07-09' })

  expect(imagePlacement(await pdfText(buf))).toBeNull()
})

test('a portrait photo fills the box height, centred', async () => {
  const buf = await fillUrkundePdf(templateBytes, { name: 'Anna Muster', jumpDate: '2026-07-09', photo: photoPortrait })
  const { x, y, width, height } = imagePlacement(await pdfText(buf))!

  expect(height).toBeCloseTo(PHOTO_BOX.y2 - PHOTO_BOX.y1, 0)
  expect(width).toBeCloseTo(height * 0.75, 1)
  expect(x - PHOTO_BOX.x1).toBeCloseTo(PHOTO_BOX.x2 - (x + width), 1)
  expect(y).toBeCloseTo(PHOTO_BOX.y1, 1)
})

test('a landscape photo stays inside the box and is not cropped', async () => {
  const buf = await fillUrkundePdf(templateBytes, { name: 'Anna Muster', jumpDate: '2026-07-09', photo: photoLandscape })
  const { x, y, width, height } = imagePlacement(await pdfText(buf))!

  expect(width).toBeLessThanOrEqual(PHOTO_BOX.x2 - PHOTO_BOX.x1 + 0.01)
  expect(height).toBeLessThanOrEqual(PHOTO_BOX.y2 - PHOTO_BOX.y1 + 0.01)
  expect(width / height).toBeCloseTo(4 / 3, 2)
  expect(x - PHOTO_BOX.x1).toBeCloseTo(PHOTO_BOX.x2 - (x + width), 1)
  expect(y - PHOTO_BOX.y1).toBeCloseTo(PHOTO_BOX.y2 - (y + height), 1)
})

test('fitPhoto never scales beyond the box', () => {
  const boxWidth = PHOTO_BOX.x2 - PHOTO_BOX.x1
  const boxHeight = PHOTO_BOX.y2 - PHOTO_BOX.y1
  for (const [w, h] of [[4000, 10], [10, 4000]]) {
    const r = fitPhoto(PHOTO_BOX, w, h)
    expect(r.width).toBeLessThanOrEqual(boxWidth + 0.01)
    expect(r.height).toBeLessThanOrEqual(boxHeight + 0.01)
    expect(r.x).toBeGreaterThanOrEqual(PHOTO_BOX.x1 - 0.01)
    expect(r.y).toBeGreaterThanOrEqual(PHOTO_BOX.y1 - 0.01)
  }
})

async function textWidth(
  doc: PDFDocument,
  text: string,
  weight: 'regular' | 'bold',
  size: number,
): Promise<number> {
  const { embedFont } = await import('../src/server/contractPdf')
  return (await embedFont(doc, weight)).widthOfTextAtSize(text, size)
}
