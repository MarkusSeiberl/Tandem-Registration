# Edit the manifest list in place — design

## Goal

On a jump day the Betriebsleiter (BL) works down the Offen table at the
manifest desk. Today every guest costs a round trip: click the row, set
Tandemmaster, Load, Leistung, Kameraflieger, Zuschlag and Zahlung on the detail
screen, press Speichern, go back to the list. This design lets the BL set those
fields directly in the list, so the detail screen is only needed for the rare
cases (voucher problems, a manual price, notes, documents, deleting).

**The rules do not change.** Every field written from the list is written by
the same rules the detail screen uses today: the same clearing, the same
pricing, the same restrictions. The only intended behavior changes are listed
under "Intended behavior changes".

## Goals, non-goals, anti-goals

Goals:

- In the Offen table, set Load-Nr., Tandemmaster, Leistung (extra booking),
  Kameraflieger, Gewichtszuschlag, Zahlungsart and Gutschein-Leistung without
  leaving the list.
- Each change is saved the moment it is picked. No Speichern button in the list.
- The voucher details that are rarely needed live in a dialog opened from the
  row.
- A setting switches between today's read-only list and the editable layout,
  for all devices at once.

Non-goals:

- Editing collected (Kassiert) rows in the list. They stay read-only; changes go
  through the detail screen and its "Bereits kassiert — Speichern ändert die
  Kassa" warning.
- Notes, manual price ("abweichender Preis"), documents, photo, delete: these
  stay on the detail screen only.
- A per-device layout choice, or a layout switch on the manifest page itself.
- A searchable dropdown for Tandemmaster and Kameraflieger (11–15 masters, 6–10
  flyers; native type-ahead is enough).
- A "crew on duty today" field.

Anti-goals (a failure even if it works):

- Any difference between a value saved from the list and the same value saved
  from the detail screen (price, cleared fields, contract stamp, voucher
  redemption, payouts, export).
- A single mis-click wiping data that has to be retyped (the voucher number).
- Saves racing each other so that the stored row is not what the BL picked last.
- The read-only list's layout or interaction changing while the setting is off.
  (The data shown in it may change through the intended behavior changes below,
  which apply whatever the setting.)

## Decisions taken with the user

1. **Two layouts, one setting for all devices.** A new setting on the
   Einstellungen page. Off (default, my call): today's list, unchanged. On: the
   editable layout. Stored in the server config like the other settings; every
   device reads it through `GET /api/settings`, which any device may already
   call.
2. **Save on pick.** Dropdowns save on change. The two text fields (Load-Nr.,
   voucher number in the dialog) save on Enter or when focus leaves the field,
   never per keystroke (my call: typing "12" must not first save "1" and move
   the row).
3. **Kassiert table stays read-only** in both layouts, exactly as today.
4. **Load-Nr. per row**, typed by the BL at the desk guest by guest as they
   board. After saving, the row moves to its sorted place (highest load first,
   unassigned last), as the list sorts today.
5. **Width stays at 1400 px.** Rows become cards with two lines (see Layout).
6. **Gutschein-Leistung filled in automatically from the club's voucher list**
   (server side), and also offered as a dropdown in the row for correction. See
   "Voucher service prefill".
7. **Switching Zahlung away from Gutschein asks first** when a voucher number is
   stored, because the same save clears the number and re-stamps the contract
   without it.
8. **"Heute" group at the top of the Tandemmaster and Kameraflieger dropdowns**,
   in the list and on the detail screen. See "Crew dropdowns".
9. **One shared set of rules** used by both the detail screen and the list (see
   Approaches).
10. **The prefill and the "Heute" group apply whatever the layout setting.** The
    setting only switches how the Offen list looks and whether it can be edited.
11. **A corrected voucher number does not refill the Gutschein-Leistung** (the
    "only when empty" rule stands). The Art-mismatch ⚠ then shows, and the BL
    fixes it with one pick.

## Approaches

- **A. Extract the detail screen's rules into a shared module, used by both
  screens (chosen).** The pure logic in `web/manifest/src/Detail.tsx` — what a
  payment change clears, whether a Kamera flyer is allowed, whether a
  Zuzahlung till applies, the voucher verdict, the PATCH a change produces —
  moves into a module both screens call. The detail screen's existing tests
  prove it still behaves the same; new tests cover the list. Costs a larger
  change that touches the detail screen; in return the rules exist once and
  cannot drift.
- **B. Cards with their own copy of the rules, detail screen untouched.**
  Rejected: two copies of the money and voucher rules; the next change to one
  that misses the other is exactly the behavior difference this design forbids.
- **C. Move the clearing rules to the server, clients send only the changed
  field.** Rejected for now: safest long-term, but it changes what the server
  does with a PATCH that both screens rely on, and is the largest change of the
  three. (The server already clears the camera flyer when video is dropped; that
  stays.)

## Layout (setting on)

The Offen table becomes a list of cards. Each card has two lines, and every
field sits at the same horizontal position in every card, so the eye can still
run down one field across guests. Every input carries its own small label,
because there is no table header any more.

```
┌───────────────────────────────────────────────────────────────────────────┐
│ ☐  Load [ 7 ]  Anna Huber  34 J. · 82 kg  ⚠             259,00 €  [Kassieren] │
│    Tandemmaster   Leistung     Kamera       Zuschlag    Zahlung    Gutschein    │
│    [Gruber   ▾]   [Video   ▾]  [Maier   ▾]  [ab 90 ▾]   [Gutsch. ▾] [Sprung+V ▾] [⋯] │
└───────────────────────────────────────────────────────────────────────────┘
```

Line 1: checkbox, Load-Nr. input, name with age and weight, the existing ⚠
voucher flag, price, Kassieren. Line 2: Tandemmaster, Leistung, Kamera,
Zuschlag, Zahlung, Gutschein-Leistung, and the button that opens the voucher
dialog.

- **Name opens the detail screen**, as the row click does today. Inputs,
  checkbox and buttons never do.
- **Kamera** is disabled unless Leistung is Video or Video + Foto, as on the
  detail screen. It is marked (warn tone) when video is booked and no flyer is
  set ("Video gebucht — noch kein Kameraflieger").
- **Gutschein-Leistung** and the voucher-dialog button are disabled unless
  Zahlung is Gutschein. Picking a Gutschein-Leistung raises Leistung to match
  (`atLeast(current, serviceOfVoucher(next))`), as on the detail screen.
- **Zuschlag** options carry their price, as on the detail screen. The field is
  marked (warn tone) when it disagrees with the weight (`surchargeForWeight`),
  with the same wording as the detail hint in its tooltip.
- **Price** is the server's answer after each save. A row with a manual price
  (`price_override`) is marked, because a booking change will not move it.
- **Save errors** appear in the card they belong to; the field returns to the
  stored value.
- Kassiert stays the existing read-only table below the cards. The column
  alignment between Offen and Kassiert is given up in this layout (accepted:
  Kassiert is the day's archive).
- Toolbar, day totals, selection bar, Tagesabschluss, the day-outdated banner
  and the empty-day line are unchanged.

## Zahlung in the card

- Picking **Bar** or **Karte** on a row without a voucher number: saved
  directly.
- Picking Bar or Karte on a row **with a voucher number**: confirm first (in the
  card only: the detail screen keeps its Speichern step and gets no new
  question, so the confirmation is not part of the shared rules; my call),
  naming the guest and the number ("Gutschein 12345 von Anna Huber entfernen
  und auf Bar umstellen?"). Cancel leaves Zahlung on Gutschein. Confirm saves
  the same PATCH the detail screen's Speichern would send for that change
  (number, Gutschein-Leistung, top-up, amount, accepted and Zuzahlung till all
  cleared).
- Picking **Gutschein** on a row without a number: saved, and the voucher dialog
  opens with the number field focused.
- Kassieren is unchanged: a row whose till is known (Bar/Karte, or a voucher
  top-up's till) or that owes nothing is collected without the dialog; otherwise
  the existing CollectDialog asks Bar or Karte. That also covers the Zuzahlung
  till for voucher rows, so the card has no field for it.

## Voucher dialog

Opened from the card's voucher button (and automatically, see above). It holds
what the detail screen's voucher block and Kassa voucher parts hold today, with
the same rules and wording:

- Gutschein-Nr. with the live check lines (status, "Laut Liste: …", amount
  line), debounced as on the detail screen. Saved on Enter or leaving the field.
  A new number resets "trotzdem anerkennen" (the server already does this).
- Gutschein-Leistung (the same value as the card's dropdown).
- The redemption line ("Einlösung am … in die Gutscheinliste eingetragen …").
- "Gutschein laut Liste ungültig" with **trotzdem anerkennen**, when the list
  rejects it.
- The price difference block with **Differenz dazurechnen**, when there is one.
  Default stays off.

Every change saves immediately, as in the card. The dialog can be closed at
any time; nothing in it is pending.

**The card's ⚠** shows when the list rejects the voucher (today's flag) and
also when the Gutschein-Leistung disagrees with the list's Art. It does not
show for the price difference: nearly every voucher bought before the last
price rise has one, so it would mean nothing. (My call.) Showing the Art
mismatch in the list needs the list's service stored on the row when the flag
is refreshed; how is left to the builder.

## Voucher service prefill (server)

The one intended rule change. Today the server leaves `voucher_service` empty
and the BL picks it, so a guest who registers with a voucher number arrives at
full price.

- **When:** when a guest registers with a voucher number (`POST
  /api/registrations`), and when a save sets a new voucher number (from the
  dialog or the detail screen).
- **Only when the row's Gutschein-Leistung is empty.** A chosen one is never
  overwritten; a mismatch is shown, not corrected. The server does not track
  whether a value was filled in or picked, so this also holds when the number
  is corrected later: a guest registered with number A and corrected to B keeps
  A's service, Leistung and amount, and the row shows the mismatch ⚠ (decided
  with the user).
- **Not on list reloads.** `refreshVoucherFlags` (run on every list load) fills
  nothing in. If the club's list cannot be read at the two moments above, the
  field stays empty as today and the BL picks it. (My call.)
- **From:** `serviceFromArt` on the list entry (`src/server/voucherList.ts`).
  Nothing is filled when the Art maps to no service, the voucher is an add-on
  (covers no jump), the number is not in the list, or the list cannot be read.
- **Also for rejected vouchers** (unpaid, storniert, already redeemed): a
  rejected voucher takes nothing off the bill until "trotzdem anerkennen" is
  ticked, so filling the service changes no money.
- **Raises Leistung** to at least the voucher's service, the same rule as
  picking it by hand. A "Sprung+Video" voucher makes Leistung Video.
  **Not for a rejected voucher** (ruling during implementation): raising the
  booking there would add the Video line to a bill the voucher takes nothing
  off, which breaks "changes no money" above. The service is filled, the
  booking is left alone; a BL who honours it anyway sets Leistung by hand.
- The price is recomputed in the same save (`voucher_service` is a pricing
  field), unless the row has a manual price.
- The amount the list says was paid (`voucher_amount`) is stored with it, so
  the dialog can show the difference without a fresh check. (My call.)
- The registration must not fail or slow down because the list is locked or
  slow: the prefill is best-effort, like the voucher flag today.
- The detail screen must adopt `voucher_service`, `extra_booking` and
  `voucher_amount` from the server's answer after a save, so it shows what the
  server filled in.

## Crew dropdowns

Tandemmaster and Kameraflieger dropdowns, in the cards and on the detail screen:

```
 ── Heute ──
   Gruber
   Huber
 ── Alle ──
   Bauer
   Gruber
   Huber
   …
```

- "Heute" lists the masters (or flyers) already set on any row of the day being
  shown. Empty at the start of the day, so only "Alle" shows.
- Native `<select>` with `<optgroup>`; first-letter type-ahead keeps working.
- Only the order changes; the stored value is the same id.
- On a past day the group is that day's crew; its label for a day other than
  today is left to the builder.

## Saving from the list

- **One PATCH per change**, built by the shared rules, so it equals what the
  detail screen would send for the same change.
- **Saves of one row run in order.** Picking Leistung = Video and then a flyer
  in quick succession must reach the server in that order; otherwise the flyer
  arrives first and the server clears it (no video yet). How (a per-row queue,
  or disabling the row while a save runs) is left to the builder.
- **Kassieren waits** for a row's pending saves; it must never collect a row
  whose last change has not been stored.
- **Live updates** (SSE `changed`) refresh the list as today, but must not
  close a dropdown the BL has open or overwrite a field being typed in.
- Two devices editing the same row: the last save wins, as today.

## Constraints

- German UI text; code, comments, commits in English (CLAUDE.md).
- Manifest targets 1920×1080 and up; the list stays capped at 1400 px.
- No new runtime dependencies (native selects, existing dialog patterns).
- The read-only layout stays exactly as today while the setting is off.
- The existing detail-screen tests (`Detail.test.tsx`) and list tests
  (`List.test.tsx`) must pass. A test changes only where an intended behavior
  change (prefill, "Heute" group) touches it, and the change is named in the
  commit.

## Intended behavior changes

1. The server fills in Gutschein-Leistung (and raises Leistung, stores the
   amount) from the club's voucher list, as described above, whatever the
   layout setting.
2. Tandemmaster and Kameraflieger dropdowns get a "Heute" group, list and
   detail screen, whatever the layout setting.
3. In the editable layout, fields save on pick, and switching away from
   Gutschein with a stored number asks first.

Everything else behaves as it does today.

## Left to the builder

- Name and shape of the setting, and where it sits on the Einstellungen page.
- Name and shape of the shared rules module, and how much of `Detail.tsx`'s
  logic moves into it (at least: the PATCH a change produces, the payment-change
  clearing, the Kamera and Zuzahlung-till conditions, the voucher verdict).
- The card's visual styling within the existing design system (`index.css`).
- How the Art mismatch is stored for the ⚠.
- How row saves are kept in order, and how the list avoids disturbing open
  inputs during a live refresh.
- Whether the list picks up a changed layout setting live or on next load.
