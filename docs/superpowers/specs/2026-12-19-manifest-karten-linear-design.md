# Manifest cards in the Linear style

**Why:** the cards still look ugly. The look to aim for is Linear: clean and
modern. The behavior stays as it is: the same fields, a save on every pick,
the same rules.

**Scope:** the Offen list in card layout. The table layout, the detail screen
and the page header are unchanged.

## Approaches

- **A: restyle in place.** Rows in one panel, slimmer native dropdowns,
  initials avatars. Quick, but the browser's own dropdown lists cannot be
  styled and keep the page looking like a form.
- **B: Linear chips with their own menus (picked).** Tandemmaster, Kamera
  and Zuschlag become chips that open a small styled menu. The sliders stay
  sliders, restyled to match.

## Design (approved 2026-12-19)

```
Offen  8
───────────────────────────────────────────────────────────────────────────
 ☐  3  Iris Pichler      (GD) Gabriel Danninger  [🪂│📹│📹📷]  kein Zuschlag   270 €  Kassieren
       31 J. · 64 kg     ○ Kameraflieger wählen  [🪂│📹│📹📷]  [💵│💳]         🎁 T-114 ×
───────────────────────────────────────────────────────────────────────────
```

- **One panel.** The open guests are rows in one panel under a group header
  ("Offen" and the count), split by fine lines, with a quiet hover tint. A
  flagged voucher keeps its tint.
- **Chips.** Tandemmaster and Kamera show an initials avatar and the name.
  The avatar colour comes from the name, so each person always has the same
  colour. Zuschlag shows its text. An empty chip reads "Tandemmaster wählen"
  or "Kameraflieger wählen" in grey. The warnings (a Video booking without a
  flyer, a surcharge that disagrees with the weight) stay orange, with the
  reason as the tooltip.
- **Menus.** Each chip opens a small floating menu. For the crew it has
  "Heute" first, then "Alle" (the same rule as the detail screen), and a
  first entry to clear the pick ("Kein Tandemmaster", "Kein Kameraflieger"),
  as the dropdown's empty option did. The picked entry is ticked. It works
  by keyboard: ↑/↓, Home/End, Enter, Esc, and Tab closes. A click outside
  closes it too.
- **Quiet type.** 13–14px. Grey for secondary text. Colour only for meaning.
- **Everything else in the same style:** the sliders, the Load box,
  Kassieren as a slim secondary button, the voucher chip. Fine 1px lines are
  back where Linear uses them (the panel, the row dividers, the slider thumb).
- **Still one click to open and one to pick.** The fields keep their cells.

## Left to the builder (my calls)

- No new font: the system UI font (Segoe UI) stays.
- A floating menu gets a shadow: it truly floats.

## Follow-up (2026-12-19): the look of the user's reference

The user pointed to a reference design ("Team pairing", a canvas of
person rows), and the cards follow it now in place of the Linear list:

- One white card per guest again: a fine border, radius 16, a soft shadow
  (none in dark mode). A flagged voucher gets an orange border and a light
  tint.
- The guest leads the card with a large initials avatar, the name and
  "age · weight" under it.
- Every field has a small uppercase label over it, and the controls are
  40px boxes. Tandemmaster and Kamera show the person's avatar and a ▾,
  and Zuschlag shows a ▾ too. Load is a box of its own.
- Top row: Load, Tandemmaster, Kamera, Zuschlag, Preis, and Kassieren as a
  pill with an accent knob and an arrow. It is still one click and does
  the same as before.
- Under a divider: Leistung, Gutschein-Leistung, Zahlung (all icon
  sliders, white thumb on a grey track) and the Gutschein box. "+ Gutschein"
  is a dashed box.
- The avatars use soft tints of a hue taken from the name.
- Kept from before: the chip menus, the save on every pick, the icons with
  text on hover (the reference has text segments; "Sprung+Video+Foto" does
  not fit a segment at this width).

## Follow-up: removing a voucher puts the card back

The user found the struck-through voucher chip (waiting for Bar or Karte) read
as a removal that did not work, and chose to let the card go back to how it
stood before the voucher was added:

- × on the voucher chip removes it at once (after the question when a number
  is entered). A till already picked for the rest becomes the payment; with
  none picked the row goes back to no payment yet, like a freshly registered
  guest, and Zahlung shows Bar/Karte with neither picked.
- For that the server's PATCH now accepts `payment_method: null`. The list's
  save sends it only when a payment is taken away; the detail screen's save is
  unchanged.
- The struck-through state, its undo button and its style are gone.

## Follow-up: taste review of the reference cards

Picked by the user from the review's list (layout, labels, shadows, divider and
the guest avatar stay as in the reference):

- Zahlung in words, "Bar" and "Karte", instead of icons: the segments take an
  option without an icon as text, without a tooltip.
- "kein Zuschlag" reads as the quiet default (regular weight, quiet colour)
  unless the weight calls for a surcharge, where the warning wins. The price
  is set at 20px.
- A flagged card says why: the reason under the age and weight, in the warning
  colour, at most two lines. The orange border stays, the tint is gone, and the
  sign beside the name is drawn only, as the words say it.
- Kassieren is a plain button the shape of the boxes (radius 10): the knob and
  its nudging arrow suggested it could be dragged, which it cannot. A tint of
  the accent at rest, full accent on hover.

## Follow-up: the moment of collecting (impeccable critique, 2026-12-20)

Picked by the user after the critique (23/40); collecting itself is unchanged:

- The amount is labelled "Zu zahlen": it is what the guest still pays, with a
  voucher only the rest.
- The button names what it books, read off the row the way startCollect does:
  "Bar kassieren" / "Karte kassieren" with a till named, "Einlösen" when a
  voucher leaves nothing to pay, "Kassieren" when nothing is owed otherwise,
  and "Kassieren…" when the dialog will ask for the till. Its accessible name
  is "<guest>: <label>".
- A card collected without the dialog leaves a receipt in its place for 8 s
  (paused while hovered or focused): "Iris Pichler kassiert · 0 € · Gutschein
  asdf" with "Rückgängig", the same uncollect as ↩ in the Kassiert table. A
  failed undo keeps the receipt. Card layout only; the table is unchanged.

## Follow-up: the critique's P2 items (2026-12-20)

- Saving shows: over Kassieren, where a label would stand, "Speichert…" while
  a card's saves are on the way and "✓ Gespeichert" for 1.5 s after (an
  aria-live region).
- A failed save outlines the field it was about in the error colour and says
  so under the card: "Zahlung nicht gespeichert: <server message>. Der vorige
  Wert steht wieder da." The mark goes with the next save that goes through.
- While the day's prices load the fields are locked as before; one line above
  the cards now says why, or that loading failed and is tried again. A
  voucher's Zahlung waits for the prices instead of showing and vanishing.
  Kassieren is not locked meanwhile (collecting stays as it was).
- Bright light (darker field borders, a border on the sliders, an edge on
  the picked segment) was tried and taken back at the user's request: the
  borders and the picked segment are as before.
- Keyboard and screen reader: Kassieren is last in the markup (the card is a
  two-column grid that keeps it top right), the chips' hover reasons and the
  orange flag reason are accessible descriptions, a manual price says so,
  Delete/Backspace clears Gutschein-Leistung, the checkbox has the green ring.

## Follow-up: + Gutschein without a number (2026-12-20)

- + Gutschein on a row without a number only opens the dialog; nothing is
  stored. The first save with a number makes the row a voucher, with a Bar or
  Karte already picked kept for the rest and a service picked before the
  number sent along with it.
- Closed (Schließen or Escape) with no number, the row stays as it was: no
  voucher. A number stored and then cleared before closing is taken back.
- A row that still holds a number becomes a voucher at once, as before. A
  voucher row without a number opened from its chip is not touched.

## Follow-up: the cards as flight tickets (2026-12-20)

From the Tandem-Ticket artboard of the reference canvas
(https://claude.ai/artifact/SzTuTq9rV5tCyBYVQpSqyV). Look only; every field
saves and behaves as before.

- A ticket and its stub: passenger and flight left, behind a dashed
  perforation with a notch at either edge the stub with Zu zahlen, Zahlung and
  Kassieren. The stub is last in the markup, so Tab reaches Kassieren last.
- Barlow and Barlow Condensed (bundled via @fontsource, Latin only, so the
  exe needs no network); navy ink #13233a, quiet #5a6b80.
- Name in condensed capitals, Load large top right on an underline.
  Tandemmaster, Kamera, Zuschlag and Gutschein are underlined fields on one
  four-column grid; Leistung and Gutschein-Leistung are round pills with the
  pick in words beside them, on the same grid.
- Kassieren stays green (the app's action colour; orange stays the warning),
  as an outlined pill, filled on hover. The reference's sliding knob is not
  taken over (the user rejected a knob earlier). No Load stepper, no
  "Passagier · Tandem" line, no guest avatar; crew chips keep their initials.

## Follow-up: Barlow for the whole manifest app (2026-12-21)

- The tickets' Barlow became the manifest app's text face (--sans) on every
  screen: Übersicht, Manifest, Gast-Detail, Statistik, Tarife, Crew,
  Einstellungen, Update and the dialogs. Barlow Condensed stays for the
  tickets' large figures; the monospaced amounts stay monospaced.
- Bundled weights: Barlow 400, 500, 600, 700 and 400 italic (rich text),
  Barlow Condensed 600 and 700; Latin only.
- Form controls inherit the face (font-family only).
- The guest app (web/guest) and the photo app (web/foto) keep their faces.
