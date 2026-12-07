# Camera Flyer Email Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** At the Tagesabschluss, send every camera flyer one email listing the tandem guests they filmed, from a Gmail account set up in Einstellungen.

**Architecture:** A pure module builds each flyer's guest list and mail text; a thin nodemailer wrapper sends it; new routes record each attempt in `flyer_mails`. The day-close dialog gets a step 4 „Kameraflieger“ and, after a successful export, posts one request per ticked flyer. Mail settings live in `config.json` but the app password never leaves the server.

**Tech Stack:** TypeScript, Fastify, better-sqlite3, nodemailer (new), React + Vite (manifest), vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-07-kameraflieger-email-design.md`

## Global Constraints

- Code, comments, logs, commit messages: English. UI and mail text: German, `du`.
- Gmail SMTP: `smtp.gmail.com`, port `465`, `secure: true`; connection, greeting and socket timeouts `20_000` ms.
- Default sender name: `HFSC Skydive Freistadt`.
- `GET`/`PUT /api/settings` responses never contain `appPassword`.
- Changing `mail` and `POST /api/mail/test` only from the manifest PC (`isLocal(req.ip)`), else 403 `E-Mail-Einstellungen nur am Manifest-PC änderbar`.
- Mail failures never fail or undo the export.
- Logs never contain the password or guest data.
- Email regex (from the flyer spec): `^[^\s@]+@[^\s@]+\.[^\s@]+$`.

## Review Focus

1. A flyer's Crew email changed between attempts — the send uses the current address; covered by building the mail at POST time (Task 4 test `uses the current flyer email`).
2. Guest names with `<`, `&` or quotes — HTML must be escaped (Task 3 test `escapes html`).
3. App password pasted with spaces as Google shows it — stored without whitespace (Task 2 test `strips whitespace from the app password`).
4. A PUT of the main settings form from a tablet must still work — the form never sends `mail` (Task 6 test `main save does not send mail`), and the server only 403s when `mail` is in the body (Task 2 test `non-mail PUT from a tablet still works`).
5. Re-closing a day after more video guests were added — the flyer is ticked again (Task 7 test `sent, more guests now → ticked`).

---

### Task 1: A flyer only with a video booking

**Files:**
- Modify: `src/server/routes/registrations.ts` (PATCH, after `current` is loaded)
- Modify: `web/manifest/src/Detail.tsx:196-201`
- Test: `tests/registrations.test.ts`, `web/manifest/src/Detail.test.tsx`

**Interfaces:** none new.

- [ ] **Step 1: Failing server tests** in `tests/registrations.test.ts`:
  - `PATCH with a flyer and extra_booking none stores null` — create a row, PATCH `{ extra_booking: 'none', camera_flyer_id: <flyer> }` → stored `camera_flyer_id` is `null`.
  - `lowering the booking clears the flyer` — row with `extra_booking: 'video'`, flyer set; PATCH `{ extra_booking: 'none' }` → `null`.
  - `a video booking keeps the flyer` — PATCH `{ extra_booking: 'video_photo', camera_flyer_id: f }` → `f`.
- [ ] **Step 2:** `npx vitest run tests/registrations.test.ts` → the first two FAIL.
- [ ] **Step 3:** In the PATCH, after `current` is loaded: the booking is `body.extra_booking` if present else `current.extra_booking`; when it is not `video`/`video_photo` and either `body.camera_flyer_id` or `current.camera_flyer_id` is non-null, set `body.camera_flyer_id = null`.
- [ ] **Step 4:** Failing client test in `Detail.test.tsx`: `video voucher, booking lowered to nur Sprung disables Kameraflieger and saves null`.
- [ ] **Step 5:** `Detail.tsx`: `showCameraFlyer = extraBooking === 'video' || extraBooking === 'video_photo'`; remove `voucherCoversVideo` if unused afterwards.
- [ ] **Step 6:** Run `npx vitest run tests/registrations.test.ts` and `npm --prefix web/manifest test -- Detail` → PASS.
- [ ] **Step 7:** Commit `fix(manifest): a camera flyer only with video booked`.

### Task 2: Mail settings and keeping the password in

**Files:**
- Modify: `src/server/config.ts` (`MailConfig`, `Config.mail`, `DEFAULT_MAIL`, `loadConfig` merge, `mailConfigured`)
- Modify: `src/server/routes/settings.ts` (`publicConfig`, mail handling)
- Modify: `tests/helpers/testServer.ts` (default `mail`)
- Test: `tests/settings.test.ts`, `tests/config.test.ts`

**Interfaces:**
- Produces: `interface MailConfig { address: string; appPassword: string; senderName: string }`, `DEFAULT_MAIL: MailConfig`, `mailConfigured(m: MailConfig): boolean`, `EMAIL_RE` exported from `config.ts`.
- Produces: `registerSettingsRoutes` uses `publicConfig(cfg: Config, req): PublicConfig` where `PublicConfig = Omit<Config,'mail'> & { mail: { address; senderName; hasPassword: boolean; editable: boolean } }`.

- [ ] **Step 1: Failing tests** (`tests/settings.test.ts`; use `remoteAddress: '192.168.1.20'` for a tablet):
  - `get settings never contains the app password` — cfg with password `secret`; GET body JSON string does not contain `secret`; `mail.hasPassword === true`; `mail.editable === true` locally, `false` from a tablet.
  - `put mail stores address and password; response hides it`.
  - `empty app password keeps the stored one`.
  - `strips whitespace from the app password` — `'abcd efgh ijkl mnop'` → `'abcdefghijklmnop'`.
  - `invalid address 400 E-Mail-Adresse ungültig`.
  - `mail from a tablet 403` and cfg unchanged.
  - `non-mail PUT from a tablet still works`.
  - `clearPassword with empty address switches mail off`.
  - `empty senderName falls back to default`; `hasPassword/editable in body are ignored`.
  - `tests/config.test.ts`: `loadConfig fills mail defaults per key`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `loadConfig` merges `mail` per key like `prices`. PUT: if `'mail' in body`, 403 unless local, validate, build the new `mail` (password rules from the spec), then `delete body.mail` before the generic spread. Both GET and PUT return `publicConfig`.
- [ ] **Step 4:** Run `npx vitest run tests/settings.test.ts tests/config.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(server): store a Gmail account for mail without ever returning its password`.

### Task 3: Building a flyer's mail

**Files:**
- Create: `src/server/flyerMail.ts`
- Test: `tests/flyerMail.test.ts`

**Interfaces:**
- Produces:
  - `interface FlyerGuest { firstName: string; lastName: string; email: string | null; phone: string | null; booking: 'video' | 'video_photo'; load: number | null }`
  - `flyerGuests(db: Database, date: string, flyerId: number): FlyerGuest[]` — selection and sort from the spec.
  - `flyersOfDay(db: Database, date: string): { id: number; name: string; email: string | null; guests: FlyerGuest[] }[]` — only flyers with guests, sorted by name.
  - `buildFlyerMail(flyerName: string, guests: FlyerGuest[], date: string, senderName: string): { subject: string; text: string; html: string }`
- Labels: `Video`, `Video + Foto`; missing → `–`.

- [ ] **Step 1: Failing tests:** `selects only video and video_photo of that flyer and day`, `sorts by load (null last) then last and first name`, `flyersOfDay includes inactive flyers and skips flyers without guests`, `subject is Deine Tandemgäste vom 8.11.2026 – <senderName>`, `greets with the first word of the name`, `dash for missing email and phone`, `escapes html`, `text and html end with the no-reply paragraph` (exact copy from spec), `says (3) guest count`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Date `2026-11-08` → `8.11.2026`.
- [ ] **Step 4:** `npx vitest run tests/flyerMail.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(server): build a camera flyer's guest mail`.

### Task 4: Sending, recording, and the routes

**Files:**
- `npm install nodemailer` and `npm install -D @types/nodemailer`
- Create: `src/server/mailer.ts`, `src/server/routes/flyerMails.ts`
- Modify: `src/server/db.ts` (`flyer_mails` table), `src/server/index.ts` (new trailing param `mailer?: MailerFactory`, register routes), `tests/helpers/testServer.ts` (pass a mailer)
- Check: `scripts/build-server.mjs` bundles nodemailer (no `external` needed)
- Test: `tests/flyerMails.test.ts`, `tests/db.test.ts`

**Interfaces:**
- Consumes: Task 2 `MailConfig`, `mailConfigured`, `isLocal`; Task 3 `flyersOfDay`, `flyerGuests`, `buildFlyerMail`.
- Produces:
  - `interface OutgoingMail { from: string; to: string; subject: string; text: string; html: string }`
  - `type MailerFactory = (mail: MailConfig) => { send(m: OutgoingMail): Promise<void> }`
  - `createMailer: MailerFactory` (nodemailer, default in `buildServer`)
  - `mailErrorMessage(err: unknown): string` (mapping from spec)
  - `GET /api/flyer-mails/:date`, `POST /api/flyer-mails/:date/:flyerId`, `POST /api/mail/test` — shapes from spec.

- [ ] **Step 1: Failing tests** (fake mailer records calls or throws an error with `code`):
  - `db: flyer_mails exists`.
  - `GET returns configured and flyers with sent state`.
  - `POST sends to the flyer and records sent_at and guest_count`.
  - `uses the current flyer email` (change email via PATCH /api/flyers before POST).
  - `failure after success keeps sent_at and sets error; 502 with message`.
  - `first failure stores sent_at null`.
  - `404 no guests; 409 no email; 409 not configured; 400 bad date`.
  - `mailErrorMessage`: `EAUTH`→ Anmeldung abgelehnt…, `ETIMEDOUT`→ Keine Verbindung…, responseCode 550 → Adresse abgelehnt, other → Senden fehlgeschlagen: msg.
  - `test mail from tablet 403`; `test mail uses body values over stored ones`; `test mail result ok`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. From header `"<senderName>" <address>`, no Reply-To. Log `flyer mail failed: flyer=<id> date=<date> code=<code>` only.
- [ ] **Step 4:** `npx vitest run` (whole server suite) → PASS; `npm run build:server` succeeds.
- [ ] **Step 5:** Commit `feat(server): send camera flyer mails and remember each attempt`.

### Task 5: Client API

**Files:**
- Modify: `web/manifest/src/api.ts`

**Interfaces:**
- Produces:
  - `Settings.mail: { address: string; senderName: string; hasPassword: boolean; editable: boolean }`
  - `saveMailSettings(mail: { address: string; senderName: string; appPassword?: string; clearPassword?: boolean }): Promise<Settings>` — throws the server's error text.
  - `sendTestMail(values?: { address?: string; appPassword?: string }): Promise<void>` — throws the server's error text.
  - `interface FlyerMailState { id: number; name: string; email: string | null; guests: { name: string }[]; sentAt: string | null; sentGuestCount: number | null; error: string | null }`
  - `flyerMails(date: string): Promise<{ configured: boolean; flyers: FlyerMailState[] }>`
  - `sendFlyerMail(date: string, flyerId: number): Promise<{ sentAt: string }>` — throws the server's error text.

Folded into Tasks 6 and 7 for testing; commit with Task 6.

### Task 6: Einstellungen „E-Mail-Versand“

**Files:**
- Create: `web/manifest/src/MailSettings.tsx` (own panel, own Speichern, mounted by `Settings.tsx` under Datenbank-Backup)
- Modify: `web/manifest/src/Settings.tsx`, `web/manifest/src/index.css`
- Test: `web/manifest/src/MailSettings.test.tsx`, `web/manifest/src/Settings.test.tsx`

**Interfaces:** Consumes Task 5 `saveMailSettings`, `sendTestMail`, `Settings.mail`. `MailSettings` props: `{ mail: Settings['mail']; onSaved: (s: Settings) => void }`.

- [ ] **Step 1: Failing tests:** `shows gespeichert ••••  and Ändern when a password is stored`, `saves address, sender and password`, `Ändern then empty save keeps password (no appPassword sent)`, `read-only with Nur am Manifest-PC änderbar when not editable`, `Testmail senden shows Testmail gesendet / the error`, `main save does not send mail` (Settings.test).
- [ ] **Step 2:** Run `npm --prefix web/manifest test -- MailSettings Settings` → FAIL.
- [ ] **Step 3:** Implement per spec (help line text verbatim).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(manifest): set up the Gmail account in Einstellungen`.

### Task 7: Day-close step and send phase

**Files:**
- Create: `web/manifest/src/dayClose/flyerMailMath.ts`, `StepFlyers.tsx`, `FlyerMailResults.tsx`
- Modify: `DayCloseDialog.tsx`, `StepSummary.tsx`, `ExportRunning.tsx`, `ExportDone.tsx`, `index.css`
- Test: `flyerMailMath.test.ts`, `DayCloseDialog.test.tsx`

**Interfaces:**
- Consumes: Task 5 `flyerMails`, `sendFlyerMail`, `FlyerMailState`.
- Produces:
  - `flyerMailDefault(f: FlyerMailState): { tickable: boolean; ticked: boolean }`
  - `type MailOutcome = { id: number; name: string; ok: true } | { id: number; name: string; ok: false; error: string }`
  - `ExportRunning` prop `mails?: { done: number; total: number }` → phase 4 „E-Mails an Kameraflieger“.
  - `ExportDone` prop `mails: MailOutcome[]` and `onResend: () => void`, `resending: boolean`.

- [ ] **Step 1: Failing unit tests** (`flyerMailMath.test.ts`): `no email → not tickable`, `never sent → ticked`, `sent, same count → unticked`, `sent, more guests now → ticked`.
- [ ] **Step 2: Failing dialog tests** (mock `flyerMails`/`sendFlyerMail`): step 4 shows rows with „3 Gäste“ and email; no-email row disabled with hint; not configured message; „Heute keine Kameraflieger-Gäste“; already-sent text „gesendet am …“; summary „E-Mails an: Anna, Ben“; after export, one `sendFlyerMail` per ticked flyer in order; partial failure shows „1 von 2 E-Mails gesendet“ and Erneut senden re-sends only the failed; no ticked flyers → no mail phase; export failure → no mail sent.
- [ ] **Step 3:** Run → FAIL.
- [ ] **Step 4:** Implement. Insert step `{ id: 'flyers', label: 'Kameraflieger' }` at index 3; fix index-based checks in `status()` (`stepIndex < 3` for flyers). Loading the flyer state on open; ticks in dialog state. `runExport` sends mails after `exportDay` resolves, inside the locked period, then sets `result`.
- [ ] **Step 5:** Run `npm --prefix web/manifest test` → PASS; `npm --prefix web/manifest run build` succeeds.
- [ ] **Step 6:** Commit `feat(manifest): send camera flyers their guests at day close`.

### Task 8: E2E and wrap-up

**Files:**
- Modify: `tests/e2e/flow.spec.ts` (day-close test), `tests/e2e/serve.ts` (write `mail` into the e2e `config.json` from `TANDEM_E2E_MAIL_ADDRESS` / `TANDEM_E2E_MAIL_APP_PASSWORD` when set)
- Modify: `BACKLOG.md` (tick item)

- [ ] **Step 1:** In the day-close test: create a flyer with the e2e address, give one guest video and that flyer; walk step 4; after closing assert the done screen lists the flyer as sent. `test.skip` that part with a message naming the missing variables when they are unset.
- [ ] **Step 2:** `npm run build:web && npm run test:e2e` → PASS (mail part skipped or sent).
- [ ] **Step 3:** Full `npm test` and `npm --prefix web/manifest test` → PASS.
- [ ] **Step 4:** Commit `test(e2e): send a real camera flyer mail at day close`; tick backlog item in a `docs:` commit after merge.
