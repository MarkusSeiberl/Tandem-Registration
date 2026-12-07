# Camera flyer email at day close — design

## Goal

At the Tagesabschluss, every camera flyer gets one email listing all tandem
guests they filmed that day, so they can send each guest their video or photos.
No more writing guest contacts on paper or photographing the list.

Builds on `2026-10-07-flyer-email-design.md` (flyers already have an optional
email address in Crew) and `2026-11-09-tagesabschluss-dialog-design.md` (the
guided day-close dialog).

## Decisions

- One email per camera flyer per jump day, containing all their guests.
- Per guest: name, email, phone, what was booked (Video / Video + Foto).
- Sender is a **Gmail** account using an **app password** over SMTP
  (`smtp.gmail.com`, port 465, implicit TLS). Library: **`nodemailer`** (pure
  JS, bundles into `tandem.exe`).
- The email step is reviewed in the dialog, but mails are sent **after** the
  export succeeds. Mail failures never undo or block the Tagesabschluss.
- The app password is never sent to any client, and mail settings can only be
  changed from the manifest PC.

## A flyer only with a video booking

A guest's mail entry, payouts and statistics all go by `extra_booking`. A row
with a camera flyer but no video booked would be left out of all three, so
such a row must not be possible.

Today (`web/manifest/src/Detail.tsx:200`) the Kameraflieger field is enabled
when `extra_booking` is `video` / `video_photo` **or** the voucher covers
video, and the save sends `camera_flyer_id: null` when the field is disabled.
Two gaps remain:

- A voucher covering video raises the booking to at least that service, but
  the operator can lower the booking to „nur Sprung“ afterwards. The field
  stays enabled through `voucherCoversVideo`, so the row saves with a flyer
  and no video.
- The server (`PATCH /api/registrations/:id`) accepts any combination.

Changes:

- `Detail.tsx`: `showCameraFlyer` is `extraBooking === 'video' ||
  extraBooking === 'video_photo'` only. The voucher case is covered because
  choosing a video voucher already raises the booking.
- Server: when a PATCH leaves the row (stored values merged with the body)
  with `extra_booking` not `video` / `video_photo`, `camera_flyer_id` is
  stored as `NULL`. Clearing instead of rejecting matches what the client
  already does and keeps older clients working.
- Rows stored before this change are not migrated. The mail selection rule
  below ignores them like the payouts do.

## Out of scope

- Other providers via OAuth (Microsoft 365, Gmail API).
- Emails to guests themselves.
- Encrypting the app password at rest (see Security).
- Editing the mail text in the settings.

## Settings

### Config (`src/server/config.ts`)

`Config` gets:

```ts
mail: {
  address: string      // Gmail address, '' = not set up
  appPassword: string  // '' = not set up
  senderName: string   // default 'HFSC Skydive Freistadt'
}
```

`loadConfig` merges `mail` per key with defaults (`''`, `''`,
`'HFSC Skydive Freistadt'`), like `prices`. Mail counts as **set up** when both
`address` and `appPassword` are non-empty.

### Routes (`src/server/routes/settings.ts`)

- `GET /api/settings` returns the config with `mail.appPassword` **removed** and
  `mail.hasPassword: boolean` and `mail.editable: boolean` (`isLocal(req.ip)`)
  added. Every response that returns the config (GET and PUT) goes through the
  same `publicConfig()` helper, so the password cannot leak through PUT.
- `PUT /api/settings` with a `mail` key:
  - not from the manifest PC (`!isLocal(req.ip)`) → `403 { error: 'E-Mail-Einstellungen nur am Manifest-PC änderbar' }`
  - `address` trimmed; non-empty must match the email regex from the flyer spec
    → else `400 { error: 'E-Mail-Adresse ungültig' }`
  - `appPassword`: missing or `''` **keeps** the stored one; any other string
    replaces it after removing all whitespace (Google shows app passwords as
    `abcd efgh ijkl mnop`)
  - `senderName` trimmed, empty → default
  - an `address` of `''` together with `clearPassword: true` switches mail off
    (both fields emptied)
- The settings screen saves the whole config object. The client strips
  `hasPassword`/`editable` before sending, and the server ignores them if sent.

### Test mail

`POST /api/mail/test` (manifest PC only, else 403) sends a short mail
("Testmail vom Tandem-Manifest") from the stored account to itself.
Returns `{ ok: true }` or `{ error: <German message> }` (see error mapping).
Optional body `{ address, appPassword }` tests unsaved values, so the operator
can test before saving; missing fields fall back to the stored ones.

### Settings screen (`web/manifest/src/Settings.tsx`)

New section **E-Mail-Versand**:

- Gmail-Adresse, Absendername, App-Passwort.
- With a stored password the field shows `gespeichert ••••` and an
  **Ändern** button that turns it into an empty input.
- One help line: „App-Passwort in deinem Google-Konto unter Sicherheit →
  App-Passwörter erstellen (braucht Bestätigung in zwei Schritten).“
- **Testmail senden** button with the result inline (green „Testmail
  gesendet“ or the error in red).
- **Not on the manifest PC** (`editable: false`): fields read-only, note „Nur
  am Manifest-PC änderbar“, no test button.

## Which guests, what the mail says

### Guest selection (`src/server/flyerMail.ts`, pure)

For a jump date, a flyer's guests are all registrations of that date with
`camera_flyer_id = flyer.id` **and** `extra_booking` of `video` or
`video_photo` — the same rule `payouts.ts` uses, so the mail lists exactly what
the flyer is paid for. Paid or not does not matter. Sorted by `load_number`
(rows without a load last), then last name, then first name.

Active and inactive flyers are treated alike: a flyer removed from Crew after
the day still appears if they filmed guests that day, with the email stored on
their row (or none).

### Mail content

`buildFlyerMail(flyer, guests, jumpDate, senderName)` → `{ subject, text, html }`:

- Subject: `Deine Tandemgäste vom 8.11.2026 – HFSC Freistadt` (date as
  `d.M.yyyy`; the club name is `senderName`).
- Body (German, `du`):

  ```
  Hallo Anna,

  hier sind deine Tandemgäste vom 8.11.2026 (3):

  Name         E-Mail          Telefon        Gebucht
  Max Muster   max@example.at  +43 664 1234   Video + Foto
  …

  Bitte schick ihnen ihre Aufnahmen. Diese Daten sind nur dafür gedacht –
  bitte nicht weitergeben.

  Diese E-Mail wurde automatisch verschickt. Bitte nicht darauf antworten –
  das Postfach wird nicht gelesen.
  ```

- Greeting uses the flyer's first word of `name`.
- Missing email or phone → `–`. The guest stays in the list.
- Gebucht: `Video` / `Video + Foto`.
- `html` is a real table: every `th`/`td` carries its own inline padding
  (`8px 16px 8px 0`) and bottom rule, because mail clients drop `<style>` and
  often `cellpadding`. The header row has a heavier rule and bold text.
  All guest values are HTML-escaped.
- `text` is the plain-text version with one block per guest, since columns
  cannot line up in a proportional font:
  ```
  Max Muster
    E-Mail:   max@example.at
    Telefon:  +43 664 1234
    Gebucht:  Video + Foto
  ```
- From: `"<senderName>" <address>`; To: the flyer's email. No Reply-To: the
  account's inbox is not read, which the mail says in its last paragraph.

## Remembering what was sent

### Table (`src/server/db.ts`)

```sql
CREATE TABLE IF NOT EXISTS flyer_mails (
  jump_date   TEXT NOT NULL,
  flyer_id    INTEGER NOT NULL,
  sent_at     TEXT,              -- NULL = last attempt failed
  guest_count INTEGER NOT NULL,
  error       TEXT,              -- German message of the last failure
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (jump_date, flyer_id)
);
```

One row per flyer and day, updated by every attempt:

- success → `sent_at = now`, `guest_count` = guests in this mail, `error = NULL`
- failure → only `error` is set; an earlier `sent_at` and `guest_count` stay,
  so a flyer who already got a mail is still shown as „gesendet“. A failure
  with no earlier success inserts the row with `sent_at = NULL` and
  `guest_count` = guests that would have been sent.

### Routes (`src/server/routes/flyerMails.ts`)

- `GET /api/flyer-mails/:date` →
  ```ts
  {
    configured: boolean,
    flyers: Array<{
      id: number, name: string, email: string | null,
      guests: Array<{ name: string }>,   // for the expandable row
      sentAt: string | null, sentGuestCount: number | null, error: string | null
    }>
  }
  ```
  Only flyers with at least one guest that day. Sorted by name.
- `POST /api/flyer-mails/:date/:flyerId` → sends that flyer's mail built from
  the **current** guest data.
  - 400 invalid date; 404 flyer has no guests that day; 409 flyer has no email
    (`'Keine E-Mail hinterlegt'`); 409 mail not set up
    (`'E-Mail-Versand ist nicht eingerichtet'`).
  - Success → writes `flyer_mails` (`sent_at = now`, `guest_count`,
    `error = NULL`) → `{ sentAt }`.
  - Send failure → writes `error` (keeping an earlier `sent_at`) →
    `502 { error: <German message> }`.
  - Open to any device, like closing the day itself. The password stays on the
    server.

### Sending (`src/server/mailer.ts`)

- `createMailer(cfg) → { send(message) }` wraps one nodemailer transport
  (`host smtp.gmail.com, port 465, secure true`, `connectionTimeout`,
  `greetingTimeout` and `socketTimeout` 20 s).
- The routes take a mailer factory as a parameter so tests inject a fake.
- Error mapping to German (`mailErrorMessage(err)`):
  - `EAUTH` / response code 535 → „Anmeldung abgelehnt – App-Passwort in
    Einstellungen prüfen“
  - `ECONNECTION`, `ETIMEDOUT`, `ESOCKET`, `EDNS`, `ENOTFOUND` → „Keine
    Verbindung zu Gmail – Internet prüfen“
  - `EENVELOPE` / response code 550–553 → „Adresse abgelehnt“
  - anything else → „Senden fehlgeschlagen: <message>“
- Logs (English) record flyer id, date and error code — never the password and
  never guest data.

## Day-close dialog

Steps become: 1 Tandems · 2 Kasse · 3 Betriebsleiter · **4 Kameraflieger** ·
5 Abschluss.

### Step 4 Kameraflieger (`web/manifest/src/dayClose/StepFlyers.tsx`)

Loads `GET /api/flyer-mails/:date` when the dialog opens.

- One row per flyer: checkbox, name, „3 Gäste“, email address. The row expands
  to show the guest names.
- Default tick (`flyerMailDefault()` in `flyerMailMath.ts`, pure):
  - no email → not tickable, greyed, „Keine E-Mail hinterlegt – in Crew
    eintragen“
  - never sent → ticked
  - sent, and guest count unchanged → unticked, „gesendet am 8.11., 18:42
    (3 Gäste)“
  - sent, and the guest count differs → ticked, „gesendet am 8.11., 18:42
    (3 Gäste) · jetzt 4 Gäste“
- No flyers with guests: „Heute keine Kameraflieger-Gäste“.
- Mail not set up: „E-Mail-Versand ist nicht eingerichtet“ with a link to
  Einstellungen; nothing tickable.
- Load error: red line in the step, Weiter still works, nothing will be sent.
- Weiter always works. Ticks live in dialog state only and are recomputed on
  the next open.
- Step bar status: „3 E-Mails“ or „keine“.

### Step 5 Abschluss

Summary gains a line „E-Mails an: Anna, Ben, Chris“ (or „E-Mails: keine“).

### Export running

Phase 4 **E-Mails an Kameraflieger** — „1 von 3“ with progress bar — only when
at least one flyer is ticked, and only after the export response succeeded.
The client posts one request per ticked flyer, in order. A failed flyer does
not stop the next one. The dialog stays locked until all requests answered.

### Done

- Unchanged „Tag abgeschlossen“ block.
- New **E-Mails** block (only when any were sent or attempted): ✓ name per
  sent flyer, ✗ name + error per failed flyer, and **Erneut senden** for the
  failed ones (re-runs only those, same progress display inline).
- If at least one mail failed, the block heading is ember („2 von 3 E-Mails
  gesendet“); otherwise green („3 E-Mails gesendet“). Either way the day shows
  as closed.

## Security

- The app password only exists in `config.json` on the manifest PC and in the
  server's memory. No route returns it.
- Stored as plain text: the same folder holds `tandem.db` with all guest data
  in plain text, so encryption would not protect anything the folder does not
  already expose. If the account is compromised, revoke the app password in
  Google and enter a new one.
- Mail settings and the test mail are manifest-PC only (`isLocal`), so another
  device cannot redirect the sender.
- Guest data goes only to the flyer's own address, and the mail asks them not
  to pass it on. The contract already names HFSC staff acting for the club.

## Tests

Unit and component tests inject a fake mailer (no network). The E2E test sends
real mail.

- `tests/flyerMail.test.ts`: guest selection (video / video_photo only, other
  dates and flyers excluded), sorting, `–` for missing values, labels, subject,
  HTML escaping, greeting, the no-reply paragraph in text and html.
- `tests/registrations.test.ts`: PATCH with a flyer and `extra_booking`
  `none` stores `NULL`; PATCH lowering the booking of a row with a flyer clears
  it; a video booking keeps the flyer.
- `web/manifest/src/Detail.test.tsx`: video voucher, booking lowered to „nur
  Sprung“ → Kameraflieger disabled and saved as `null`.
- `tests/settings.test.ts`: GET and PUT never contain `appPassword`;
  `hasPassword`; empty password keeps the stored one; whitespace removed;
  invalid address 400; `mail` from a non-local IP 403; `clearPassword`.
- `tests/flyerMails.test.ts`: GET shape and sorting; POST success writes
  `flyer_mails`; failure keeps earlier `sent_at` and sets `error`; 404 / 409
  cases; error mapping; test-mail route local only.
- `tests/db.test.ts`: `flyer_mails` exists after migrate.
- `web/manifest/src/dayClose/flyerMailMath.test.ts`: default tick rules.
- `web/manifest/src/dayClose/DayCloseDialog.test.tsx`: step 4 states (normal,
  no email, not set up, already sent, more guests), summary line, send phase
  progress, done block with partial failure and Erneut senden.
- `web/manifest/src/Settings.test.tsx`: mail section, Ändern, read-only off the
  manifest PC, test mail result.
- E2E: the day-close test gets one flyer with one video guest and sends through
  the **real** Gmail account. Credentials come from the environment
  (`TANDEM_E2E_MAIL_ADDRESS`, `TANDEM_E2E_MAIL_APP_PASSWORD`; the developer's
  own account) and are written into the test server's config. The flyer's
  email is that same address, so the mail lands in the developer's inbox.
  Asserts the done screen lists the flyer as sent. Without the variables the
  mail part of the test is skipped with a message saying which ones are
  missing. There is no fake-mailer switch in the production server.
- Production gets its own Gmail address. Manual check: one test mail from
  Einstellungen before the first jump day.
