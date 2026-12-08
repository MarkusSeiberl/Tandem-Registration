# Guest Photo on the Urkunde Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff photograph each guest with a club phone; the photo is stored with the registration and printed inside the Urkunde.

**Architecture:** The server gets photo routes and stores JPEGs in `<dir>/fotos/` (next to `tandem.db`), deletes them on start-up once their day is exported, and draws the photo into the empty area of `assets/Urkunde.pdf`. A third React app, `web/foto`, served at `/foto/`, lists today's guests and uploads a shrunk photo taken with the phone's camera app. The manifest detail shows the photo and can remove it.

**Tech Stack:** Fastify 5, better-sqlite3, pdf-lib, React 19 + Vite 8 + Vitest 4 (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-gast-foto-urkunde-design.md`

## Global Constraints

- Code, identifiers, comments, logs and commit messages in English; UI text in German (CLAUDE.md).
- Photos live in `<dir>/fotos/`, `<dir>` = folder of `tandem.db` (`process.env.DIR || installDir`). Never under `exportDir` (OneDrive).
- Photo file name: `<jump_date> <first_name> <last_name> (<id>).jpg`, name parts through `safeNamePart`.
- Photos are deleted only on server start (registrations whose `jump_date` has a `day_exports` row, plus orphan files). The Tagesabschluss does not touch photos.
- Phone shrink: long edge 2000 px (never upscaled), JPEG quality 0.85.
- Photo app: phone portrait, about 360–430 px wide, light only, big tap targets. It shows guests' first and last names and photos only — no money, no contact data.
- Without a photo the Urkunde prints exactly as today.
- No automatic migration of a stored `privacyText`.

## Review Focus

- A body that is not a JPEG (or empty) → 400 and nothing stored; the old photo stays. → Task 1.
- Retaking replaces the photo and nobody sees the old one from cache (`Cache-Control: no-store`). → Tasks 1 and 5.
- The guest is deleted in the manifest while staff are on the photo screen → upload gets 404, the app says „Diesen Gast gibt es nicht mehr.“ and returns to the list. → Task 5.
- WLAN drops during upload → error shown, photo stays on screen, Speichern retries. → Task 5.
- Start-up sweep with a missing `fotos/` folder or a file already gone → no crash, column still cleared. → Task 3.

---

### Task 1: Photo storage and routes on the server

**Files:**
- Create: `src/server/photos.ts`, `src/server/routes/photos.ts`
- Modify: `src/server/db.ts` (migration list), `src/server/routes/registrations.ts` (export `safeNamePart`; delete the photo with the row), `src/server/index.ts` (new parameter, register routes), `tests/helpers/testServer.ts`, `src/server/main.ts` (pass the folder)
- Test: `tests/photos-route.test.ts`, `tests/db.test.ts`

**Interfaces:**
- Produces (`src/server/photos.ts`):
  - `photoFileName(row: { id: number; jump_date: string; first_name: string; last_name: string }): string`
  - `isJpeg(buf: Buffer): boolean` — true when the first three bytes are `FF D8 FF`.
  - `deletePhotoFile(photosDir: string, filename: string): Promise<void>` — ignores `ENOENT`.
- Produces (`src/server/routes/photos.ts`): `registerPhotoRoutes(app: FastifyInstance, db: Database, sse: SseHub, photosDir: string): void`
- Produces: `buildServer(..., mailer = createMailer, photosDir: string = path.join(os.tmpdir(), 'tandem-fotos'))` — new last parameter. `testServer()` passes a fresh `fs.mkdtempSync` folder and returns it as `photosDir`.
- Produces: `registerRegistrationRoutes(..., notify?, photosDir?: string)`; `export function safeNamePart` from `routes/registrations.ts`.
- HTTP:
  - `PUT /api/registrations/:id/photo` — body `image/jpeg` → 204. 404 unknown row, 400 `{ error: 'Kein JPEG' }` when `!isJpeg`. Broadcasts SSE `changed` `{ id }`.
  - `GET /api/registrations/:id/photo.jpg` → `image/jpeg`, header `Cache-Control: no-store`; 404 when no row, no photo or file missing.
  - `DELETE /api/registrations/:id/photo` → 204 (also when there was no photo); 404 unknown row. Broadcasts `changed`.
  - `GET /api/photo-guests?date=YYYY-MM-DD` (default `today()`) → `{ id, first_name, last_name, has_photo: boolean }[]`, guests without photo first, each group by `id`. Slimmer than the spec's `GET /api/registrations`: it sends no contact or money fields to the phone and skips the voucher-list check that endpoint runs.

- [ ] **Step 1: Write the failing tests**

In `tests/db.test.ts`, append `'photo_filename'` to `expectedColumns`.

`tests/photos-route.test.ts` (use the `validBody()` pattern from `tests/urkunde-route.test.ts`; `JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...])` is enough for the routes, they do not decode):

```ts
test('stores an uploaded photo and serves it back', async () => {
  // PUT with content-type image/jpeg → 204
  // GET photo.jpg → 200, content-type image/jpeg, cache-control no-store, body equals JPEG
  // the file exists in photosDir as `${today()} Anna Muster (${id}).jpg`
})
test('a retake replaces the photo and leaves one file', async () => { /* two PUTs, GET returns the second body, photosDir holds 1 file */ })
test('refuses a body that is not a JPEG and keeps the old photo', async () => { /* PUT JPEG, PUT PNG bytes → 400 {error:'Kein JPEG'}, GET still returns the JPEG */ })
test('404 for a photo of an unknown registration', async () => { /* PUT and GET on id 999 → 404 */ })
test('404 for a guest without a photo', async () => {})
test('DELETE removes file and column', async () => { /* → 204, GET → 404, photosDir empty */ })
test('deleting the registration deletes its photo', async () => { /* DELETE /api/registrations/:id → photosDir empty */ })
test('a photo upload tells the manifest through SSE', async () => { /* reuse waitForSseChunk pattern from tests/registrations.test.ts, expect 'changed' */ })
test('photo-guests lists today with the missing photos first', async () => {
  // register A, B, C; photo for A
  // expect body toEqual [{id:B,...,has_photo:false},{id:C,...,has_photo:false},{id:A,...,has_photo:true}]
  // and no key besides id, first_name, last_name, has_photo
})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/photos-route.test.ts tests/db.test.ts`
Expected: FAIL (404 on the new routes, missing column)

- [ ] **Step 3: Implement**

- `db.ts`: add `['photo_filename', 'TEXT']` at the end of `added`, with a comment (NULL = no photo).
- `routes/photos.ts`: register the JPEG body parser inside the routes function with `app.addContentTypeParser('image/jpeg', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))` (the server's 5 MB `bodyLimit` applies). Write to `<name>.tmp`, then `fs.rename` over the final name, then update the column; if the old file name differs, `deletePhotoFile` it. `fs.mkdir(photosDir, { recursive: true })` before writing.
- `registrations.ts` DELETE: read `photo_filename` before deleting the row; after deleting, `deletePhotoFile` when set. Keep the contract comment.
- `main.ts`: pass `path.join(dir, 'fotos')` as `photosDir` (pass `undefined` for `now` and `mailer`).

- [ ] **Step 4: Run the server suite**

Run: `npx vitest run`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add src/server tests
git commit -m "feat(server): store a guest photo per registration"
```

---

### Task 2: Draw the photo into the Urkunde

**Files:**
- Modify: `src/server/urkundePdf.ts`, `src/server/routes/urkunde.ts`, `src/server/index.ts` (pass `photosDir`)
- Create: `tests/fixtures/photo-portrait.jpg` (300×400), `tests/fixtures/photo-landscape.jpg` (400×300)
- Test: `tests/urkundePdf.test.ts`, `tests/urkunde-route.test.ts`

**Interfaces:**
- Consumes: `photo_filename` column, `photosDir` from Task 1.
- Produces: `UrkundeData.photo?: Uint8Array` (JPEG bytes); `export const PHOTO_BOX = { x1: 151.39, x2: 560.89, y1: 475, y2: 779 }`; `export function fitPhoto(box: typeof PHOTO_BOX, width: number, height: number): { x: number; y: number; width: number; height: number }`; `registerUrkundeRoutes(app, db, urkundeTemplate, photosDir: string)`.

PHOTO_BOX: x from `NAME_LINE`. Bottom 475 leaves about 20 pt above the 24 pt name. Top 779 is the top of the outer red bar. Check both against the template the way `NAME_LINE` was measured, and adjust if the measurement disagrees.

- [ ] **Step 1: Create the fixtures**

Make the two JPEGs once with Playwright's Chromium (canvas filled with a colour, `toDataURL('image/jpeg', 0.85)`, base64-decoded into the file) and commit them.

- [ ] **Step 2: Write the failing tests**

In `tests/urkundePdf.test.ts`, read the drawn image back from the content stream. pdf-lib draws `<w> 0 0 <h> <x> <y> cm /<name> Do`, so a regex on `pdfText(buf)` works like `placement()`:

```ts
test('without a photo no image is drawn', async () => { /* no ' Do' match */ })
test('a portrait photo fills the box height, centred', async () => {
  // photo-portrait.jpg → h === PHOTO_BOX.y2 - PHOTO_BOX.y1 (±0.5), w === h * 0.75
  // x - PHOTO_BOX.x1 ≈ PHOTO_BOX.x2 - (x + w); y === PHOTO_BOX.y1
})
test('a landscape photo stays inside the box and is not cropped', async () => {
  // w <= box width, h <= box height, w/h ≈ 4/3, centred both ways
})
test('fitPhoto never scales beyond the box', () => { /* 4000x10 and 10x4000 inputs */ })
```

In `tests/urkunde-route.test.ts`: `'prints the stored photo on the certificate'` (PUT the fixture, GET urkunde.pdf, a `Do` is in the content) and `'a photo file gone missing still prints the certificate'` (delete the file by hand → 200 without an image).

- [ ] **Step 3: Run and see them fail**

Run: `npx vitest run tests/urkundePdf.test.ts tests/urkunde-route.test.ts`
Expected: FAIL

- [ ] **Step 4: Implement**

`fitPhoto`: scale = min(box width / width, box height / height); centre in the box both ways. `fillUrkundePdf`: when `data.photo` is set, `doc.embedJpg` and `page.drawImage` at `fitPhoto(...)`. Route: read `photo_filename`, read the file; on a read error log it with `req.log.warn` and print without the photo.

- [ ] **Step 5: Run the server suite**

Run: `npx vitest run`
Expected: all PASS

- [ ] **Step 6: Commit**

```bash
git add src/server tests
git commit -m "feat(urkunde): print the guest photo above the name"
```

---

### Task 3: Delete closed days' photos on start-up

**Files:**
- Modify: `src/server/photos.ts`, `src/server/main.ts`
- Test: `tests/photos.test.ts`

**Interfaces:**
- Consumes: `deletePhotoFile`, `photo_filename`, table `day_exports(jump_date, exported_at)`.
- Produces: `sweepPhotos(db: Database, photosDir: string, log: (msg: string, err?: unknown) => void): number` — synchronous, returns the number of files deleted.

- [ ] **Step 1: Write the failing tests** (`openDb(':memory:')`, a temp `photosDir`, rows inserted directly)

```ts
test('deletes photos of exported days and clears the column', () => {})
test('keeps photos of days not exported yet', () => {})
test('deletes files no registration points to', () => {})
test('deletes .tmp files a crashed upload left behind', () => {})  // the sweep runs before listen, so no upload is in flight
test('a missing fotos folder is not an error', () => { /* returns 0, no throw */ })
test('a file already gone still clears the column', () => {})
test('a failed deletion is logged and the sweep goes on', () => { /* make one path a directory → log called, others still deleted */ })
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/photos.test.ts`
Expected: FAIL (`sweepPhotos` not exported)

- [ ] **Step 3: Implement** with `fs` sync calls: clear the column with one `UPDATE … WHERE jump_date IN (SELECT jump_date FROM day_exports)`, after collecting those file names. Then delete them, and every file in the folder that no remaining row names. In `main.ts`, call it right after `openDb`, logging through `console.warn` with the `[tandem]` prefix.

- [ ] **Step 4: Run the server suite**

Run: `npx vitest run`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add src/server tests
git commit -m "feat(server): delete photos of closed days on start"
```

---

### Task 4: Privacy notice names the photo

**Files:**
- Modify: `src/server/config.ts` (`PRIVACY_TEXT`)
- Test: `tests/config.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
test('the default privacy text covers the guest photo', async () => {
  const dir = await makeDir({})   // existing helper; or an empty dir
  const text = loadConfig(dir).privacyText
  expect(text).toContain('ein Foto von dir nach dem Sprung, wenn du eines möchtest')
  expect(text).toContain('Art. 6 Abs. 1 lit. f DSGVO')
  expect(text).toContain('löschen es nach dem Sprungtag')
})
```

- [ ] **Step 2: Run and see it fail**: `npx vitest run tests/config.test.ts` → FAIL

- [ ] **Step 3: Edit `PRIVACY_TEXT`** — exact copy from the spec:
  - In "Welche Daten wir verarbeiten:", before „sowie die Angaben zu deinem Sprung“, insert „, ein Foto von dir nach dem Sprung, wenn du eines möchtest,“ so the sentence still reads correctly.
  - New paragraph after "Wozu wir sie verarbeiten": „Das Foto machen wir für deine Urkunde. Rechtsgrundlage ist unser berechtigtes Interesse (Art. 6 Abs. 1 lit. f DSGVO), dir eine Urkunde mit Foto mitzugeben. Willst du kein Foto, sag es uns einfach. Das Foto verwenden wir nur für den Druck der Urkunde und löschen es nach dem Sprungtag.“
  - Extend the comment above it (lines 131–134): the photo rests on lit. f, not on consent, for the same reason.

- [ ] **Step 4: Run**: `npx vitest run` → all PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/config.ts tests/config.test.ts
git commit -m "feat(server): name the guest photo in the privacy notice"
```

---

### Task 5: The photo app

**Files:**
- Create `web/foto/` mirroring `web/guest`: `package.json` (name `foto`, same scripts and versions, no extra deps), `index.html` (title „Tandem Foto“, `apple-mobile-web-app-title` „Foto“, same viewport meta), `vite.config.ts` (`base: '/foto/'`), `vitest.config.ts`, `tsconfig*.json`, `public/manifest.webmanifest` (name „Tandem Foto“, short_name „Foto“, `display: standalone`, `orientation: portrait`, same icons and colours), `public/icon*.png` (copies), `src/main.tsx`, `src/setupTests.ts` (with a `FakeEventSource` like `web/manifest/src/setupTests.ts`), `src/index.css` (start from guest's `:root` tokens).
- Create: `src/api.ts`, `src/shrink.ts`, `src/useChanged.ts`, `src/App.tsx`, `src/GuestList.tsx`, `src/GuestPhoto.tsx`
- Modify: `src/server/static.ts` (serve `web/foto/dist` at `/foto`), `package.json` (`build:web` also builds foto), `pkg.config.json` (`web/foto/dist/**/*`), `src/server/main.ts` (start-up console lists `http://<ip>/foto` too), `build.md` (mention the third app wherever the other two are listed)
- Test: `web/foto/src/App.test.tsx`, `tests/static.test.ts`

**Interfaces:**
- Consumes: the HTTP routes from Task 1.
- Produces (`web/foto/src/api.ts`): `interface PhotoGuest { id: number; first_name: string; last_name: string; has_photo: boolean }`; `listPhotoGuests(): Promise<PhotoGuest[]>`; `photoUrl(id: number): string` (`/api/registrations/${id}/photo.jpg`; the server's `no-store` keeps a retake from showing the old photo); `uploadPhoto(id: number, jpeg: Blob): Promise<{ ok: true } | { ok: false; gone: boolean; message: string }>`. Messages: 404 → `gone: true`, „Diesen Gast gibt es nicht mehr.“; anything else, including a rejected fetch → „Speichern fehlgeschlagen. Prüfe das WLAN und versuche es noch einmal.“ The app uses same-origin root paths and has no `apiBase` setting.
- Produces (`shrink.ts`): `shrinkPhoto(file: Blob, longEdge = 2000, quality = 0.85): Promise<Blob>` — `createImageBitmap(file, { imageOrientation: 'from-image' })`, canvas never larger than the source, `canvas.toBlob(…, 'image/jpeg', quality)`. No unit test (jsdom has no canvas); the E2E in Task 7 covers it.
- Produces (`useChanged.ts`): `useChanged(onChanged: () => void): void` — `EventSource('/api/events')`, event `changed`.

Behaviour (spec "Photo app"):
- List header „Fotos – “ + today as `Intl.DateTimeFormat('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit' })`. Rows show „Vorname Nachname“ and „Foto ✓“ or „kein Foto“. Order comes from the server. The list reloads on `changed`. With no guests, show „Heute noch keine Anmeldungen.“
- One hidden `<input type="file" accept="image/*" capture="environment">`. A tap on a guest without a photo calls its `click()` inside the tap handler (it must stay a user gesture). A tap on a guest with a photo opens the guest screen with the stored photo, „Neu aufnehmen“ and „Zurück“.
- After the camera returns a file: `shrinkPhoto`, then the guest screen with the name large above the preview, „Neu aufnehmen“ and „Speichern“. Cancelling the camera (no file) changes nothing.
- Speichern: the button reads „Speichert…“ and is disabled while running. On success go back to the list. On failure show the message (role `alert`) and keep the preview. If `gone`, go back to the list after showing it.

- [ ] **Step 1: Scaffold** `web/foto` and run `npm --prefix web/foto install`. `npm --prefix web/foto run build` should produce `web/foto/dist/index.html`.

- [ ] **Step 2: Write the failing tests** (`vi.mock('./api')`, `vi.mock('./shrink')` returning `new Blob(['x'], { type: 'image/jpeg' })`, `URL.createObjectURL` stubbed)

```tsx
it('lists the guests the server sends, with their photo state', async () => {})
it('a tap on a guest without photo opens the camera', async () => { /* spy on HTMLInputElement.prototype.click */ })
it('shows the shrunk photo under the guest name before saving', async () => { /* user.upload(input, file) → shrinkPhoto called with file; heading 'Anna Muster'; img */ })
it('saves and returns to the list', async () => { /* uploadPhoto called with (id, blob); list visible */ })
it('keeps the photo and says why when saving fails', async () => { /* WLAN message in alert; img still there; Speichern enabled */ })
it('a guest deleted meanwhile sends staff back to the list', async () => { /* gone:true → message, list */ })
it('a guest with a photo opens it with Neu aufnehmen', async () => {})
it('reloads the list when the server reports a change', async () => { /* FakeEventSource emit 'changed' → listPhotoGuests called twice */ })
```

`tests/static.test.ts`: add `foto` to both existing tests (`/foto/` → 200).

- [ ] **Step 3: Run and see them fail**

Run: `npm --prefix web/foto test` and `npx vitest run tests/static.test.ts`
Expected: FAIL

- [ ] **Step 4: Implement** the files above. Styles: phone portrait, rows at least 56 px high, buttons full width at the bottom, guest's light-only tokens.

- [ ] **Step 5: Run everything**

Run: `npm --prefix web/foto test`, `npx vitest run`, `npm run build:web`
Expected: all PASS, three `dist` folders

- [ ] **Step 6: Commit**

```bash
git add web/foto src/server package.json pkg.config.json build.md tests/static.test.ts
git commit -m "feat(foto): take a guest photo on the club phone"
```

---

### Task 6: Photo in the manifest detail

**Files:**
- Modify: `web/manifest/src/api.ts`, `web/manifest/src/Detail.tsx`, `web/manifest/src/index.css`
- Test: `web/manifest/src/Detail.test.tsx`

**Interfaces:**
- Consumes: `GET …/photo.jpg`, `DELETE …/photo` from Task 1.
- Produces: `Registration.photo_filename: string | null`; `photoUrl(id: number): string` (`apiUrl('/api/registrations/${id}/photo.jpg')`); `removePhoto(id: number): Promise<void>` (throws on non-2xx).

Behaviour: a small „Foto“ block in the detail (placement and size are the builder's call; it must sit close enough to „Urkunde drucken“ that staff see it before printing). With a photo: thumbnail `img` with alt „Foto von Vorname Nachname“ and the button „Foto entfernen“. That button asks `window.confirm('Foto von Vorname Nachname entfernen?')` and on yes calls `removePhoto`, then shows „Kein Foto“. On failure it shows an error in the existing `save-feedback` style. Without a photo: the text „Kein Foto“.

- [ ] **Step 1: Write the failing tests** — add `photo_filename: null` to `makeRegistration`, then:

```tsx
it('says Kein Foto when the guest has none', async () => {})
it('shows the photo when there is one', async () => { /* img alt 'Foto von …' src contains '/api/registrations/1/photo.jpg' */ })
it('removes the photo after confirmation', async () => { /* confirm → true; removePhoto(1); 'Kein Foto' */ })
it('keeps the photo when removal is not confirmed', async () => {})
```

- [ ] **Step 2: Run and see them fail**: `npm --prefix web/manifest test -- Detail` → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run**: `npm --prefix web/manifest test` → all PASS
- [ ] **Step 5: Commit**

```bash
git add web/manifest/src
git commit -m "feat(manifest): show and remove the guest photo in the detail"
```

---

### Task 7: End-to-end, docs and backlog

**Files:**
- Create: `tests/e2e/guest-photo.spec.ts`
- Modify: `PRODUCT.md` (users and capabilities: the photo app on the club phone; "Documents": Urkunde with photo; photos deleted on start after the day is closed), `BACKLOG.md` (tick the item, move to Done with the spec path, `(2026-12)`)

- [ ] **Step 1: Write the spec**

```ts
test.use({ viewport: { width: 412, height: 915 }, hasTouch: true })

test('a phone photo lands on the Urkunde, shrunk to 2000 px', async ({ page, request }) => {
  // register a guest via POST /api/registrations (validBody like the unit tests)
  // page.goto('/foto/'); the guest's name and 'kein Foto' are visible
  // build a 4000x3000 JPEG in the page (canvas.toDataURL('image/jpeg')) and turn it into a Buffer
  // const chooser = page.waitForEvent('filechooser'); tap the guest; (await chooser).setFiles({ name: 'big.jpg', mimeType: 'image/jpeg', buffer })
  // name heading and preview visible → tap 'Speichern' → list shows 'Foto ✓'
  // in the page: load /api/registrations/<id>/photo.jpg into an Image → naturalWidth 2000, naturalHeight 1500
  // request.get urkunde.pdf → 200, body contains ' Do'
})
```

- [ ] **Step 2: Run it**

Run: `npm run build:web && npx playwright test tests/e2e/guest-photo.spec.ts`
Expected: PASS

- [ ] **Step 3: Update PRODUCT.md and BACKLOG.md**

- [ ] **Step 4: Run every suite**

Run: `npx vitest run`, `npm --prefix web/guest test`, `npm --prefix web/manifest test`, `npm --prefix web/foto test`, `npx playwright test`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add tests/e2e/guest-photo.spec.ts PRODUCT.md BACKLOG.md
git commit -m "test(e2e): a phone photo reaches the Urkunde"
```

**Release note** for the version that ships this (GitHub release text, not a repo file): „Neuer Absatz in der Datenschutzinformation für das Gastfoto. Bestehende Installationen behalten ihren Text: bitte in Einstellungen → Datenschutztext den Absatz aus der Vorlage ergänzen.“ (quote the paragraph itself in the note). Put it in the merge/PR description so it is not lost.
