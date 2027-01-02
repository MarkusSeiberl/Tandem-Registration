# Zusatzleistung als Chips, Gutschein-Leistung mindestens Sprung

## Intent

The manifest's cards and the voucher dialog pick the extra service with two
chips, Video and Foto, as in the design canvas "Tandem: Zusatzleistung wählen"
(board "Video und Foto getrennt"). A voucher always covers at least the jump,
so a voucher row never sits at "no service" any more, and the club's list fills
in what the voucher covers.

## Decisions (the user's)

- Chips replace the pickers on the **cards** ("Leistung" → "Zusatzleistung",
  "Gutschein-Leistung" → "Gutschein-Zusatzleistung") and in the **voucher
  dialog** ("Gutschein-Leistung" → "Gutschein-Zusatzleistung"). The detail
  screen keeps its dropdowns.
- Click behaviour as in the canvas board "Was ein Klick bewirkt":
  - nothing booked: Video → Video; Foto → Video and Foto ("Video ist
    mitgebucht, Foto geht nur mit Video.")
  - Video: Video → nothing; Foto → Video and Foto
  - Video and Foto: Video → nothing ("Foto ist auch abgewählt, es geht nur mit
    Video."); Foto → Video
- No chip on means Sprung only.
- Every voucher covers at least the jump. When the club's list names the
  voucher's Art, that applies automatically.

## Decisions (mine, approved)

- The list fills the service only while nobody picked one in the manifest. A
  pick in the manifest is not overwritten; the "Laut Liste: …" line shows a
  disagreement as today. A new voucher number lets the list decide again.
- Collected rows keep their service.
- Open voucher rows without a service get the list's Art, else Sprung, when the
  new version first starts. Their open amount drops by that.
- The server remembers per row whether the service was picked
  (`voucher_service_chosen`). Export, statistics and price keep reading
  `voucher_service`.
- Chips show their price from the day's table: Video `+video`, Foto
  `+(video_photo − video)`.
- The detail screen's Gutschein-Leistung loses "— auswählen —".

## Rules

An open row paid by voucher whose service was not picked has
`voucher_service = voucher_list_service ?? 'jump'`, and its booking is raised to
at least that service unless the list rejects the voucher (as the existing
prefill does). This is resolved on registration, on every save, whenever the
list verdict is stored, and once at startup.
