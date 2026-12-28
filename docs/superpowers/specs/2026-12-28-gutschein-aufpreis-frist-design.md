# No top-up for recent vouchers — design

## Intent

A voucher stands for a service and is honoured at today's price. When prices
rise, the manifest shows the block "Gutschein damals … Differenz" with the box
"Differenz dazurechnen", so the club can charge the guest the rise. For
vouchers issued recently the club does not want to charge that rise at all:
no block, nothing to decide, no difference on the bill. How far back this
applies is a setting, counted in whole calendar years.

## Decisions taken with the user

1. **Whole calendar years, by the voucher's date.** A voucher whose date falls
   in an exempt year pays no top-up.
2. **Which date.** The club list's `AusstellDat`. When that cell is empty,
   `EinzahlDat`. When both are empty, the voucher is treated as old (the
   difference block appears as today).
3. **A setting on the Einstellungen page**, a dropdown with five values. The
   wording is mine; the user asked for the values Nie, dieses Jahr, 2 Jahre,
   3 Jahre and added Immer, and left the labels to the dropdown's design:

   Label: **Gutschein ohne Aufpreis einlösen**

   | Value | Option text | Hint below the dropdown (example: today in 2026) |
   |---|---|---|
   | never | Nie | Bei jedem Gutschein wird die Differenz zum heutigen Preis angezeigt. |
   | 1 | Gutscheine aus diesem Jahr | Kein Aufpreis für Gutscheine, die ab 1.1.2026 ausgestellt wurden. |
   | 2 | Gutscheine der letzten 2 Jahre | Kein Aufpreis für Gutscheine, die ab 1.1.2025 ausgestellt wurden. |
   | 3 | Gutscheine der letzten 3 Jahre | Kein Aufpreis für Gutscheine, die ab 1.1.2024 ausgestellt wurden. |
   | always | Immer | Kein Gutschein zahlt einen Aufpreis, egal wie alt. |

   "Nie" behaves exactly like the app does today. "Immer" exempts every
   voucher, whatever its date (also one with no date at all).
4. **The grey amount line gets a suffix.** Where no difference block is shown,
   the detail screen and the cards' voucher dialog show a muted line
   "255 € damals · 270 € heute". For an exempt voucher it reads
   "255 € damals · 270 € heute · kein Aufpreis (Gutschein aus 2026)".
5. **Approach B (below): the voucher's date is stored on the row** and the
   shared pricing decides, so every screen and every total agrees.
6. **A changed setting applies at once to every open tandem**, also on a jump
   day that is already running. It is not frozen per day like the price
   tables. A collected tandem records, when it is collected, whether its
   voucher was exempt, so a later change of the setting never changes what a
   collected tandem shows or was charged.

## Calls I made (the user may overrule them)

- **Default: Nie.** After the update nothing changes until someone picks
  another value.
- **"This year" is the jump day's year.** A past day opened later in the
  detail screen shows what applied on that day. The hint in Einstellungen
  counts from the current year, since it describes jump days from now on.
- **An exempt voucher charges no difference even when the box was ticked.**
  A row opened before the setting changed may have `voucher_topup = 1`; the
  block that holds the box is hidden, so nobody could untick it. The pricing
  ignores the flag for an exempt voucher; the flag itself is left as stored.
- **Changing the setting reprices the open rows at once** when it is saved
  (all days, not only today), so the stored price never waits for the next
  time a row is touched. Collected rows and rows with a manual price are left
  alone, as everywhere else.
- **Placement:** directly below the "Gutscheinliste (Excel-Datei)" field in the
  "Pfade & Ort" panel, since it is about the club's voucher list.
- **Suffix with "Immer" and no date:** "· kein Aufpreis" without the year.

## Goals, non-goals, anti-goals

Goals:
- An exempt voucher shows no difference block, and no top-up is charged for
  it on any screen, total, export or day close.
- The setting with the five values and the hint text that names the cut-off.
- The suffix on the grey line.

Non-goals:
- Changing what a voucher is worth (`voucherValue`) or when a voucher is
  rejected.
- Changing what a collected row was charged when the setting changes.
- Months or rolling 12-month windows.

Anti-goals (a failure even if it works):
- Any screen or total disagreeing with another about whether a top-up is due
  (the reason approach A was rejected).
- A voucher with no usable date being exempt under any value but "Immer".
- An exempt voucher whose previously ticked top-up still lands on the bill.
- A collected tandem whose lines or price change because the setting changed
  after it was collected.

## Approaches

- **A: the manifest app decides alone.** The voucher check returns the date;
  the detail screen and the dialog hide the block and save the box unticked.
  Few changes, but an open row whose box was already ticked keeps the top-up
  in its stored price until someone opens it, so Kassieren, export and day
  close would charge it. Rejected by the user.
- **B: the date is stored on the row, the shared pricing decides.** Chosen by
  the user. More work (a DB column written where the list's verdict is
  written), but price, cards, detail, Kassieren, export and day close all
  compute the same amount from the row.

## How it works (approach B)

**Reading the list.** `src/server/voucherList.ts` reads `AusstellDat` as an
optional column (not added to `REQUIRED_HEADERS`; a list without it falls back
to `EinzahlDat`). `VoucherEntry` gains the issue date. The effective date for
this feature is `AusstellDat ?? EinzahlDat ?? null`; `EinzahlDat` text such as
"STORNO" is not a date and counts as empty.

**The voucher check.** `VoucherCheck` (`src/server/routes/voucher.ts`, mirrored
in the manifest's `api.ts`) gains the effective date as `YYYY-MM-DD`, so the
dialog and the detail screen can show the right line while a number is being
typed, before the row is saved.

**On the row.** New column `registrations.voucher_dated_on TEXT` (the effective
date, `YYYY-MM-DD`, null when the list gives none). It is written by the
server only, never accepted from a client PATCH, wherever the list's verdict
and `voucher_list_service` are written today: `refreshVoucherFlags` /
`refreshVoucherFlag` / `store` in `src/server/voucherFlag.ts` (cleared with the
rest of the flag when the number is removed or the list is switched off) and
the prefill in `src/server/voucherPrefill.ts`. A change of the stored date
reprices the open row, like a change of the verdict does today. Existing rows
start with null and are filled the next time their verdict is refreshed.

**The rule.** One pure function in the shared pricing, written once on the
server (`src/server/pricing.ts`) and mirrored in `web/manifest/src/pricing.ts`
like the rest of the pricing:

```
topupExempt(datedOn, jumpDate, setting):
  never  -> false
  always -> true
  n      -> datedOn != null && year(datedOn) >= year(jumpDate) - (n - 1)
```

`voucherTopup` returns 0 when the row's voucher is exempt. Everything built on
it (`priceLines`, `computePrice`, the detail screen's difference block) follows.
The setting reaches the pricing alongside the prices; how it is passed is left
to the builder, as long as server and manifest app use the same value. It is
read from the current config, never from the frozen day tables.

**Collected rows keep their verdict.** New column
`registrations.voucher_topup_exempt INTEGER` (0/1), the resolved verdict the
pricing reads, so a price stays reproducible from the row alone. Never accepted
from a client. The server keeps it current on every open row, from the rule
above, wherever one of its inputs changes: the stored date (verdict refresh),
the setting (settings save), a PATCH of an open row (including the PATCH that
collects it, before that PATCH computes the price, and the one that sets a row
back to open). Once a row is collected nothing rewrites it:

```
voucher_topup_exempt = row is collected ? (left as it was when collected)
                                        : topupExempt(row.voucher_dated_on, row.jump_date, setting)
```

So a collected row's lines, the detail screen of a collected row, a later edit
of a collected row ("Bereits kassiert — Speichern ändert die Kassa") and
"Preise übernehmen" (`repriceDay`, which reprices collected rows too) all use
the verdict the row was collected under. Rows collected before this feature
have null there and count as not exempt, which is what they were charged
under.

**Saving the setting.** When `PUT /api/settings` changes the value, the open
rows without a manual price are repriced from their day's tables, the same way
`reprice` in `src/server/voucherFlag.ts` does for one row.

**Detail screen and voucher dialog.** `showVoucherDifference` /
`showDifference` is false for an exempt voucher. The grey amount line then
appears and carries the suffix. The date used is the live check's while a
check is shown, otherwise the row's stored `voucher_dated_on`.

**Settings.** New config key in `src/server/config.ts` (default `never`),
validated in `src/server/routes/settings.ts`, edited in
`web/manifest/src/Settings.tsx` with the hint computed from the current year.

## Left to the builder

- Names of the config key and its stored values.
- How the setting reaches the manifest app's pricing.
- Whether the date or only its year travels to the client.
- Test layout, following the existing test files for each module.
