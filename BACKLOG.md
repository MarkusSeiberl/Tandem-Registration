# Backlog

Features waiting to be built. Order within a section is not a priority.

Workflow per item: brainstorm → spec in `docs/superpowers/specs/` → plan in
`docs/superpowers/plans/` → feature branch → merge. Link the spec next to the
item once it exists, and tick the item when it is merged.

## Open

- [ ] **Faster manifest list** – make the manifest page quicker to use: choose
  tandem and video directly in the list row; payment possibly in a dialog
  instead of the current flow.
- [ ] **Manifest for solo jumpers** *(large – break down into smaller items
  before starting)*
- [ ] **Portrait photos on the phone: crop instead of refuse** – the photo app
  refuses portrait and square photos ("Hochformat: bitte das Handy quer halten
  und neu aufnehmen."), because a web page cannot lock the camera app's
  orientation and a plain centre crop to landscape cuts off heads or feet.
  Every portrait shot costs a retake while guest and Tandemmaster wait. Look
  for a way to keep it: e.g. a crop frame on the photo screen that staff drag
  into place before "Speichern", so the stored photo is still landscape for
  the Urkunde's photo box.

## Done

- [x] Guest photo on the Urkunde, taken on a club phone (2026-12) –
  spec `docs/superpowers/specs/2026-12-08-gast-foto-urkunde-design.md`
- [x] Email the camera flyers their guests at day close (2026-12) –
  spec `docs/superpowers/specs/2026-12-07-kameraflieger-email-design.md`
- [x] Tagesabschluss as a guided dialog with Kassensturz (2026-11)
- [x] Umsatz password and folded Verwaltung sidebar (2026-11)
- [x] Statistik yearly report with PDF export (2026-11)
