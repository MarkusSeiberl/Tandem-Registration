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
