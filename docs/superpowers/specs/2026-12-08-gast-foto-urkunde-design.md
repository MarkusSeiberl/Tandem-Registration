# Guest photo on the Urkunde — design

## Goal

Staff photograph each tandem guest after the jump with a club phone, and the
photo is printed as part of the Urkunde. This replaces today's routine: a
pocket camera takes the picture, the SD card goes into a separate photo
printer, the photo is printed and glued onto the certificate by hand. The
pocket camera, the SD card and the gluing go away.

The guest gets nothing new. Staff get a faster, cleaner version of a step they
already do on every jump day.

## Goals, non-goals, anti-goals

Goals:

- One photo per guest, taken on a club phone, stored with the registration.
- "Urkunde drucken" in the manifest prints the certificate with the photo in
  it, on the club's high-end colour printer, in one go.
- Taking a photo works while both guest tablets are busy with registrations.

Non-goals:

- Sending photos to guests (email, download, QR code).
- More than one photo per guest, albums, or the camera flyer's photos.
- Cropping, filters or other editing beyond retaking.
- Kiosk mode on the phone.
- Running the photo screen on the guest tablets or on staff's own phones.

Anti-goals (a failure even if it technically works):

- A photo ending up on the wrong guest's certificate.
- The new routine being slower than walking an SD card to the photo printer.
- The photo screen showing anything beyond names and photos (no money, no
  contact data), because it is used in the landing area.

## Constraints

- **Device:** a club-owned Android phone with Chrome, used only for photos. Not
  staff's private phones: the manifest has no login, so any device on the club
  WLAN can reach everything, money included. The club phone is as trusted as
  the guest tablets.
- **Plain HTTP:** the server runs on HTTP on the LAN (port 80). Chrome blocks
  `getUserMedia` (live camera inside the page) outside a secure context, so the
  page cannot show its own viewfinder. A file input with
  `accept="image/*" capture="environment"` works over HTTP: it opens the
  phone's camera app and hands the picture back.
- **WLAN:** photos travel over the club WLAN, so they are shrunk on the phone
  before upload (a phone photo is 3–12 MB).
- **Paper trail stays real** (PRODUCT.md): the Urkunde stays the club's own
  `assets/Urkunde.pdf`; the photo is drawn into its existing empty area, the
  layout is not redesigned.
- **Personal data:** a photo of a guest is personal data. It is kept only for
  the jump day, never leaves the manifest PC, and is covered by a new line in
  the privacy notice (see "Privacy and retention").

## Approaches

1. **A separate photo app** (`web/foto`), a third web app beside `web/guest`
   and `web/manifest`, built for a phone screen and added to the phone's home
   screen like the guest app on the tablets. **Chosen.** Each app stays bound to
   one device and size (guest: tablet, manifest: 1920×1080 and up, foto:
   phone), and the build already embeds every `web/*/dist`.
2. **A photo page inside the manifest**, opened on the phone. No new app, but
   the manifest is laid out for 1920×1080 and up and would need phone layouts,
   and staff in the landing area would carry the full manifest. Rejected.
3. **A photo mode on the guest tablets.** Rejected: both tablets are often busy
   with registrations, which is the problem this feature must not have.
4. **A native Android app.** Could show a live viewfinder over HTTP, but adds a
   second technology and its own distribution for little gain. Rejected.

## Design

### Photo app (`web/foto`)

A small React + Vite app like `web/guest` (same stack, same test setup),
served by the Tandem server at `/foto/` (`base: '/foto/'`). It talks to the
server on the same origin, so it needs no `apiBase` setting or Bonjour lookup:
staff open `http://<manifest-pc>/foto` once on the phone and add it to the
home screen (own `manifest.webmanifest`, name "Tandem Foto", club icon).

Layout for a phone in portrait (about 360–430 px wide). Big tap targets,
readable outdoors, German UI.

**List screen** — today's guests:

```
Fotos – Di 08.12.
┌──────────────────────────────┐
│ Tom Huber                    │
│ TM Hans Gruber   ○ kein Foto │
│ Lisa Mayr                    │
│ ohne TM          ○ kein Foto │
│ Anna Berger                  │
│ TM Eva Berger    ● Foto ✓    │
└──────────────────────────────┘
```

- Guests of today's jump date (`GET /api/photo-guests`, which defaults to
  today): first name, last name and the Tandemmaster's name, nothing else.
  Staff do not know every guest's face, but they know which Tandemmaster a
  guest landed with; "ohne TM" when the manifest has not assigned one yet.
- Guests without a photo come first, then guests with one; each group in
  registration order (the order the manifest uses).
- Updates live through the existing SSE stream (`/api/events`, event
  `changed`), so a guest who registers or is deleted appears or disappears
  without reload, and a photo saved shows as done.
- Tapping a guest without a photo opens the phone's camera app right away
  (the file input is triggered by that tap). Tapping a guest with a photo opens
  the guest screen showing the stored photo, with "Neu aufnehmen".

**Guest screen** — after the camera returns:

```
Tom Huber
TM Hans Gruber
┌──────────────────────────────┐
│                              │
│        [ photo preview ]     │
│                              │
└──────────────────────────────┘
[ Neu aufnehmen ]   [ Speichern ]
```

- The guest's name is shown large above the photo, with the Tandemmaster
  below it, so staff can check the match before saving.
- "Speichern" uploads; on success the app returns to the list. On failure
  (WLAN gone, server error) the photo stays on screen with a German error and
  the button stays available to retry. Nothing is lost silently.
- "Neu aufnehmen" opens the camera again.
- Saving a photo for a guest who already has one replaces it.
- **Landscape only.** The Urkunde's photo box is landscape. A web page cannot
  lock the orientation of the phone's camera app, so the app checks the
  shrunk photo: a portrait or square one shows „Hochformat: bitte das Handy
  quer halten und neu aufnehmen.“ and offers only "Neu aufnehmen" and
  "Zurück", never "Speichern". The list says „Handy quer halten.“ under its
  title. The server does not check; the phone app is the only uploader.

**Shrinking:** before upload the app draws the picture onto a canvas with its
long edge at 2000 px and encodes it as JPEG (quality 0.85, roughly
300–600 KB). Re-encoding through the canvas also applies the EXIF rotation, so
the stored JPEG is upright and carries no EXIF metadata (location etc.). At
the Urkunde's photo box (~410 pt wide), 2000 px gives well over 300 dpi.

### Server

- **Storage:** photos are files in `<dir>/fotos/`, where `<dir>` is the folder
  holding `tandem.db` (`process.env.DIR || installDir` in `main.ts`). **Not**
  under `exportDir`: that is the club's OneDrive folder, and guest photos must
  not be synced to the cloud. The file name is kept in a new nullable column
  `registrations.photo_filename` (added through the existing column migration
  in `src/server/db.ts`). File name: `<jump_date> <first> <last> (<id>).jpg`,
  name parts through `safeNamePart`; the id keeps it unique. The database
  backup (`/api/backup`) copies only `tandem.db`, so photos never reach the
  backup folder either.
- **`PUT /api/registrations/:id/photo`** — body is the JPEG (`image/jpeg`,
  limit about 5 MB). Checks the row exists (404 otherwise) and that the body
  starts with the JPEG magic bytes (400 otherwise). Writes to a temp file and
  renames it into place, then stores the file name and removes the previous
  photo file if the name changed. Broadcasts SSE `changed` with the id.
- **`GET /api/registrations/:id/photo.jpg`** — serves the file, 404 when there
  is none. Used by the photo app and the manifest.
- **`DELETE /api/registrations/:id/photo`** — removes the file and clears the
  column, broadcasts `changed`.
- **Deleting a registration** also deletes its photo file. Unlike the contract
  PDF it is not a legal record.
- **Static serving:** `src/server/static.ts` registers `web/foto/dist` under
  `/foto` like the other two apps. `pkg.config.json` embeds
  `web/foto/dist/**/*`, `build:web` builds it.

### Urkunde

`fillUrkundePdf` (`src/server/urkundePdf.ts`) gets an optional photo (JPEG
bytes). The route reads `photo_filename` and passes the file when present.

- The photo goes into the empty area of `assets/Urkunde.pdf` above the name
  line: between the red bars and the right margin (x ≈ 151–561 pt), from above
  the name text (y ≈ 470 pt) up to the top margin (y ≈ 800 pt). The exact box
  is measured off the template like `NAME_LINE` and `DATE_LINE`.
- The photo is scaled to fit inside that box keeping its aspect ratio, and
  centred horizontally. Portrait and landscape photos both fit; nothing is
  cropped.
- Without a photo the Urkunde prints exactly as it does today.

### Privacy and retention

Decided by the user:

- **No consent step in the guest app.** The photo rests on the club's
  legitimate interest (Art. 6 Abs. 1 lit. f DSGVO), as the glued-on photo does
  today. A guest who does not want a photo says so in the landing area and
  staff simply do not take one. The guest flow does not change.
- **Photos are deleted on server start only, not at the Tagesabschluss**
  (user's decision). The Tagesabschluss itself does not touch photos, so an
  Urkunde can still be printed with its photo after the day is closed, until
  the server next starts.
- **The sweep:** on every start, before it serves requests, the server deletes
  the photo files of registrations whose jump date has a row in `day_exports`
  and clears their `photo_filename`. It also deletes files in `fotos/` that no
  row points to. A failed deletion is logged and does not stop the start.
- A day that was never closed keeps its photos until it is closed and the
  server restarts after that.
- After the sweep, an Urkunde prints without the photo, like today's
  certificate without one. The manifest detail shows the gray placeholder.

**Privacy notice:** `PRIVACY_TEXT` in `src/server/config.ts` gets the photo:
in "Welche Daten" add „ein Foto von dir nach dem Sprung, wenn du eines
möchtest“, and a new paragraph:

> Das Foto machen wir für deine Urkunde. Rechtsgrundlage ist unser
> berechtigtes Interesse (Art. 6 Abs. 1 lit. f DSGVO), dir eine Urkunde mit
> Foto mitzugeben. Willst du kein Foto, sag es uns einfach. Das Foto
> verwenden wir nur für den Druck der Urkunde und löschen es nach dem
> Sprungtag.

This changes only the default for new installs. `privacyText` is stored in
`config.json`, and an install whose settings were ever saved keeps its own
text, which the club may have edited. There is **no** automatic migration of
stored text; the release notes tell the club to add the paragraph in
Einstellungen. The "[Aufbewahrungsdauer eintragen …]" placeholder is not part
of this work.

### Manifest

In the guest detail (`web/manifest/src/Detail.tsx`), at the left of the
guest facts:

- The photo, shown whole (not cropped), with "Foto entfernen" below it. Photo
  and button together are exactly as tall as the facts beside them; at 1920
  px wide that makes the photo frame 4:3.
- Without a photo, the frame shows a gray person on a gray background instead,
  one of three by gender (male, female, diverse; a guest without gender gets
  the diverse one). It is named „Kein Foto“ for screen readers.
- "Foto entfernen" (with confirmation) is for a photo taken of the wrong
  person that should not be replaced by a new one.

The manifest list does not change.

## Calls made by Claude (open to correction)

- The photo app shows only today's guests.
- Sort order: without photo first, then with photo, each in registration order.
- 2000 px long edge, JPEG quality 0.85.
- Photo fitted into the box uncropped, no frame drawn around it.
- Deleting a registration deletes its photo; the contract PDF stays as today.
- "Foto entfernen" lives in the manifest, not in the photo app.
- Uploads for a day already closed are accepted (the photo stays usable until
  the next server start).
- The start-up sweep also removes files no registration points to.
- The wording of the privacy paragraph, and no migration of stored text.

## Left to the builder

- Component structure, styling details and test split, following the existing
  apps.
- Exact Urkunde photo box coordinates, measured off the template.
