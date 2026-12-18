# Manifest cards: icon sliders for Leistung and Zahlung

**Why:** on the cards, Leistung and Zahlung have three choices each and are
picked all day. Three icons that can be seen at a glance read faster than a
dropdown that has to be opened.

**Scope:** the Leistung and Zahlung fields on the cards (card layout only).
Gutschein-Leistung stays a dropdown. The detail screen, the table layout and
the Kassiert table are unchanged.

## Approaches

- **A: a segmented slider (picked).** Three icon buttons in a row. The picked
  one sits on a thumb that slides over to a new pick. Radios underneath, so the
  arrow keys work.
- **B: three separate toggle buttons.** The same icons with no shared track.
  Rejected: the picked one stands out less, and it reads as three actions
  rather than one choice.
- **C: an icon in front of the dropdown.** Keeps the one-click-plus-open cost
  that the change is meant to remove.

## Design (approved 2026-12-18)

```
Gabriel Danninger ▾   [🪂│📹│📹📷]   ·   kein Zuschlag ▾   [💵│💳│🎁]
```

- **Leistung:** nur Sprung = canopy, Video = video camera, Video + Foto = video
  camera and still camera side by side.
- **Zahlung, in this order:** Bar = banknote with coins, Karte = credit card,
  Gutschein = gift card ("redeem").
- **Text only on hover** (and on keyboard focus): a small tooltip that appears
  at once, not after the browser's delay. Screen readers get the text as the
  radio's name, and the group is named "Leistung" / "Zahlung".
- **Icons** are drawn in-house as line icons in the style of the existing
  ones (currentColor, round caps). No icon library.
- **Rules unchanged:**
  - A row with no payment shows none of the three as picked.
  - Picking Gutschein opens the voucher dialog when there is no number.
  - Leaving a voucher with a number asks first; cancelling keeps Gutschein.
  - Every pick saves at once. Clicking the already-picked one sends nothing.
  - While the prices load, the slider is locked.
- The fields keep their columns.

## Follow-up (approved 2026-12-18): stacked pairs and the voucher slider

```
☐ [2] Clara Steiner     Stefan Hofstadler ▾   [🪂│📹│📹📷]   kein Zuschlag ▾   270 €  [Kassieren]
      27 J. · 58 kg     Kameraflieger ▾       [🪂│📹│📹📷]   [💵│💳│🎁]               [Gutschein…]
```

- Tandemmaster moves to line 1, with Kamera straight below it.
- Gutschein-Leistung sits straight below Leistung. It is now a slider too,
  with the same pictures as Leistung (Sprung = canopy, Sprung+Video = video
  camera, Sprung+Video+Foto = both cameras), so what is booked and what the
  voucher covers can be compared at a glance.
- Zuschlag on line 1 and Zahlung below it. Zahlung always shows, so line 2 is
  never empty. Age and weight move under the name.
- The dropdown's empty option could clear the voucher service. To keep that,
  clicking the picked Gutschein-Leistung again clears it. In the other two
  sliders that click does nothing.

## Follow-up (approved 2026-12-18): the voucher as a chip

```
… kein Zuschlag ▾   270 €  [Kassieren]
  [💵│💳]                  [+ Gutschein]          ← no voucher
… kein Zuschlag ▾     0 €  [Kassieren]
                           [🎁 T-2026-114  ×]     ← voucher, fully covered
```

- Zahlung keeps only Bar and Karte: where the money goes. Without a voucher
  that is the whole bill (`payment_method`). With one it is the till for
  what the voucher leaves (`voucher_payment_method`, as on the detail
  screen). It is hidden while the voucher covers everything.
- "+ Gutschein" switches the row to voucher. A Bar or Karte already picked
  becomes the till for the rest, and the dialog opens when there is no
  number yet.
- The chip shows the number and opens the dialog. Its × removes the voucher:
  - With a till picked, it asks "… entfernen und auf Bar umstellen?" and
    falls back to that till.
  - Without one, the Bar/Karte slider appears. The pick there removes the
    voucher, after the same question. The × turns into "Entfernen
    abbrechen" meanwhile.

  The server takes no "no payment", so a voucher never goes without a till.
- Kassieren still asks for the till only when none is picked.
- Rejected: a gift-icon switch beside Bar/Karte (a checkbox in disguise,
  without the number), and keeping Gutschein in the slider (no split).
