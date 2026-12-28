# Manifest cards: a calmer look

**Why:** the card layout of the Offen list (Einstellungen → "Layout der
Manifest-Liste" → Karten) looks very ugly. Every card repeats six field labels.
Unused fields stay on screen as grey boxes. Six identical white dropdowns leave
no hierarchy. Only about 6½ guests fit at 1920×1080.

**Goal:** the same cards and the same behavior, only a calmer look and more
guests on screen. Same fields, saved on every pick, same rules, same dialogs.

**Non-goals:** no change to the table layout, the detail screen, the Kassiert
table or the page header.

## Approaches

- **A — restyle the cards (picked).** No label row. Quiet dropdowns. Unused
  fields hidden. A tighter line 1. CSS plus small markup changes in the card.
- **B — read-only text that turns into a dropdown on click.** Even calmer, but
  it changes how a field is used (two clicks instead of one) and would need
  rules about when a field goes back to text. Rejected: the behavior has to
  stay the same.
- **C — keep the boxes, only shrink spacing and the font.** Cheapest, but the
  repeated labels and the dead grey boxes remain, and those are most of the
  noise.

## Design (approved 2026-12-18)

```
☐  [3]  Iris Pichler  31 J. · 64 kg                                270 €  [Kassieren]
        Gabriel Danninger ▾   nur Sprung ▾   ·   kein Zuschlag ▾   Bar ▾
☐  [2]  Clara Steiner  27 J. · 58 kg                               270 €  [Kassieren]
        Stefan Hofstadler ▾   nur Sprung ▾   ·   kein Zuschlag ▾   Gutschein ▾   Leistung wählen ▾  [Gutschein…]
```

- **No label row.** A filled field explains itself. An empty field shows its
  label in grey as its empty option: "Tandemmaster wählen", "Kameraflieger
  wählen", "Zahlung wählen", "Leistung wählen" (the voucher service). The labels
  stay for screen readers (visually hidden).
- **Quiet dropdowns:** no border and no fill. The text and the native ▾ show.
  The border comes back on hover, and the focus ring on focus. Warnings (no
  flyer for a Video booking, a surcharge that disagrees with the weight) keep a
  visible orange border and orange text, with the reason in the tooltip as
  before.
- **Hidden, not greyed out:** Kamera only when the booking allows a flyer. The
  Gutschein service dropdown and the "Gutschein…" button only when paying by
  voucher. Every field keeps its own column, so the fields still line up from
  card to card. While the prices are loading, the shown fields are locked, as
  before.
- **Line 1:** a small Load box (placeholder "Load") right next to the bold
  name, then the age and weight. The price and Kassieren stay on the right.
- **Denser:** less padding and smaller controls, about 10–11 guests at
  1920×1080.

## Left to the builder (my calls)

- The Load box keeps a light border: it has no ▾, and without a border an empty
  box would read as the word "Load".
- The detail screen keeps "— auswählen —" in its tandem master and flyer
  dropdowns. The card passes its own empty text to the shared dropdown.
