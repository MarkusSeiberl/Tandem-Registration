# Backlog

Features waiting to be built. Order within a section is not a priority.

Workflow per item: brainstorm → spec in `docs/superpowers/specs/` → plan in
`docs/superpowers/plans/` → feature branch → merge. Link the spec next to the
item once it exists, and tick the item when it is merged.

## Open

- [ ] **Faster manifest list** – make the manifest page quicker to use: choose
  tandem and video directly in the list row; payment possibly in a dialog
  instead of the current flow. –
  spec `docs/superpowers/specs/2026-12-17-manifest-liste-direkt-bearbeiten-design.md`
- [ ] **Manifest for solo jumpers** *(large – break down into smaller items
  before starting)*
- [ ] **Voucher price difference: one year without it** – a voucher bought
  within the last year is honoured at today's price with no difference
  warning; only older vouchers show the "Gutschein damals … Differenz" block.
  Open: which dates the year is measured between (paid date in the club's
  list → jump date?), and whether the limit should be a setting.
- [ ] **Bug: unsaved-changes question asked twice** – leaving the detail
  screen (Zurück) with unsaved edits asks twice; leaving Tarife or
  Einstellungen through the Manifest tab does the same. Cause: `setView` in
  `web/manifest/src/App.tsx` asks, then calls `history.back()`, whose
  `popstate` handler asks again. Fix: skip the second question once the first
  was answered; add a test that counts the questions.
- [ ] **Split the bill** – let a guest pay one bill with more than one
  payment method (for example part cash, part card). Open: where the split
  is entered, and how the Bar/Karte totals and the Tagesabschluss count it.

## Done

- [x] Guest photo on the Urkunde, taken on a club phone (2026-12) –
  spec `docs/superpowers/specs/2026-12-08-gast-foto-urkunde-design.md`
- [x] Email the camera flyers their guests at day close (2026-12) –
  spec `docs/superpowers/specs/2026-12-07-kameraflieger-email-design.md`
- [x] Tagesabschluss as a guided dialog with Kassensturz (2026-11)
- [x] Umsatz password and folded Verwaltung sidebar (2026-11)
- [x] Statistik yearly report with PDF export (2026-11)
