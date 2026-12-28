# No top-up for recent vouchers — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A setting exempts vouchers dated in the last N calendar years from the price-rise top-up, on every screen and total.

**Architecture:** The club list's `AusstellDat` (else `EinzahlDat`) is stored on the row as `voucher_dated_on`. The server resolves the exemption into `registrations.voucher_topup_exempt` for open rows whenever an input changes and leaves it alone once collected; the shared pricing (`voucherTopup`) reads only that column. The manifest app mirrors the rule for live checks that are not saved yet.

**Tech Stack:** TypeScript, Fastify, better-sqlite3, ExcelJS, React, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-28-gutschein-aufpreis-frist-design.md`

## Global Constraints

- Code, comments, log messages and commit messages in English; UI text in German, exactly as the spec words it.
- Config key `voucherTopupFree`, type `TopupFree = 'never' | 'this_year' | 'two_years' | 'three_years' | 'always'`, default `'never'`.
- Exempt years: `this_year` 1, `two_years` 2, `three_years` 3; a voucher is exempt when `year(datedOn) >= year(jumpDate) - (n - 1)`. `always` is exempt with or without a date; every other value needs a date.
- Effective date: `AusstellDat ?? EinzahlDat ?? null` (text in `EinzahlDat` such as "STORNO" is not a date).
- `voucher_dated_on` and `voucher_topup_exempt` are written by the server only; a client PATCH carrying them is ignored.
- A collected row's `voucher_topup_exempt` is never rewritten while it stays collected.
- Server `src/server/pricing.ts` and `web/manifest/src/pricing.ts` stay mirrors of each other.
- Run each workspace's own tests: root `npx vitest run`; `web/manifest`, `web/guest`, `web/foto` each `npx vitest run` and `npx tsc -b` inside the folder.

## Review Focus

- A row collected with a ticked, non-exempt top-up, then the setting switched to `always`: its price, lines and detail screen must keep the top-up. (Task 3 and Task 4 tests.)
- A voucher with neither date under `this_year`/`two_years`/`three_years`: never exempt; under `always`: exempt. (Task 1 tests.)
- A list without an `AusstellDat` column at all: reading must not fail, the date falls back to `EinzahlDat`. (Task 2 test.)
- Setting a collected row back to open: the exemption is resolved again from the current setting. (Task 3 test.)
- A number typed in the detail screen or the dialog whose check is back but not saved yet: block and suffix follow the live check's date, not the stored row's. (Task 5 test.)

---

### Task 1: The rule, the setting and the pricing

**Files:**
- Modify: `src/server/pricing.ts`, `web/manifest/src/pricing.ts`, `src/server/config.ts`, `src/server/routes/settings.ts`, `tests/helpers/testServer.ts`, `web/manifest/src/api.ts` (Settings type)
- Test: `tests/pricing.test.ts`, `tests/settings.test.ts`, create `web/manifest/src/pricing.test.ts`

**Interfaces:**
- Produces (both pricing files): `type TopupFree`, `TOPUP_FREE_VALUES: readonly TopupFree[]`, `topupExempt(datedOn: string | null | undefined, jumpDate: string, free: TopupFree): boolean`; `PricedFields.voucher_topup_exempt?: number | boolean | null`; `voucherTopup` returns 0 when `fields.voucher_topup_exempt` is truthy.
- Produces: `Config.voucherTopupFree: TopupFree` (default `'never'`), `api.Settings.voucherTopupFree`.

- [ ] **Step 1: Failing tests** — in `tests/pricing.test.ts` and the new `web/manifest/src/pricing.test.ts` (same cases):
  - `topupExempt('2026-03-01', '2026-07-01', 'this_year')` → true; `('2025-12-31', '2026-07-01', 'this_year')` → false; `('2025-01-01', '2026-07-01', 'two_years')` → true; `('2024-12-31', '2026-07-01', 'two_years')` → false; `('2024-01-01', '2026-07-01', 'three_years')` → true; `('2026-03-01', '2026-07-01', 'never')` → false; `(null, '2026-07-01', 'three_years')` → false; `(null, '2026-07-01', 'always')` → true.
  - `voucherTopup({ payment_method: 'voucher', voucher_service: 'jump', voucher_topup: 1, voucher_amount: 245, voucher_topup_exempt: 1 }, prices)` → 0, and with `voucher_topup_exempt: 0` → `prices.jump - 245`; `priceLines` then has no `Gutschein-Differenz` line for the exempt case.
  - `tests/settings.test.ts`: GET returns `voucherTopupFree: 'never'` by default; PUT `{ voucherTopupFree: 'two_years' }` stores it; PUT `{ voucherTopupFree: 'five' }` → 400 `{ error: 'voucherTopupFree ungültig' }`.
- [ ] **Step 2: Run** `npx vitest run tests/pricing.test.ts tests/settings.test.ts` and in `web/manifest` `npx vitest run src/pricing.test.ts` → FAIL (`topupExempt` not exported, setting missing).
- [ ] **Step 3: Implement** the rule and the field in both pricing files, the config key with its default in `loadConfig`, the validation in `PUT /api/settings` next to `manifestLayout`, `voucherTopupFree: 'never'` in the test server's config and the client `Settings` type (and the `SETTINGS` fixtures in manifest tests that need the field for type-checking).
- [ ] **Step 4: Run** the same commands → PASS; `npx tsc -b` in `web/manifest` clean.
- [ ] **Step 5: Commit** `feat(pricing): no top-up for vouchers from exempt years`

### Task 2: Read the voucher's date from the club list

**Files:**
- Modify: `src/server/voucherList.ts`, `src/server/routes/voucher.ts`, `web/manifest/src/voucher.ts` (`VoucherCheck`), `tests/helpers/voucherFile.ts` (`ausstellDat?: Date | null`, written under `AusstellDat`)
- Test: `tests/voucherList.test.ts`, `tests/voucher-route.test.ts`

**Interfaces:**
- Produces: `VoucherEntry.issuedAt: Date | null`; `voucherDatedOn(entry: VoucherEntry | null | undefined): string | null` (`YYYY-MM-DD` via the same `toISOString().slice(0, 10)` as `isoDate`); `VoucherCheck.datedOn: string | null` (server and client type; `null` in `OFF`).

- [ ] **Step 1: Failing tests** — a row with `ausstellDat 2025-12-20, einzahlDat 2026-01-08` → `datedOn '2025-12-20'`; no `ausstellDat`, `einzahlDat 2026-01-08` → `'2026-01-08'`; neither → `null`; a sheet whose headers lack `AusstellDat` still loads and falls back to `EinzahlDat`. In the route test `GET /api/voucher?number=…` answers `datedOn`.
- [ ] **Step 2: Run** `npx vitest run tests/voucherList.test.ts tests/voucher-route.test.ts` → FAIL.
- [ ] **Step 3: Implement** reading header `ausstelldat` as an optional column with `cellDate`; do not add it to `REQUIRED_HEADERS`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(voucher): read the voucher's date from the club list`

### Task 3: Store the date and the exemption on the row

**Files:**
- Modify: `src/server/db.ts` (columns `voucher_dated_on TEXT`, `voucher_topup_exempt INTEGER` in the migration list), `src/server/pricing.ts`, `src/server/voucherFlag.ts`, `src/server/routes/registrations.ts`, `web/manifest/src/api.ts` (`Registration` gains both fields), manifest test fixtures building a `Registration`
- Test: `tests/voucherFlag.test.ts`, `tests/manifest-update.test.ts`, `tests/db.test.ts`

**Interfaces:**
- Consumes: `topupExempt` (Task 1), `voucherDatedOn` (Task 2).
- Produces: `resolveTopupExempt(row: { paid_at: string | null; voucher_dated_on: string | null; jump_date: string; voucher_topup_exempt: number | null }, free: TopupFree): 0 | 1` in `src/server/pricing.ts` — collected rows return their stored value (null → 0), open rows the rule.
- Produces: `VoucherFlag.datedOn: string | null`; `store()` writes `voucher_dated_on` and, for an open row, `voucher_topup_exempt`, then the existing `reprice` runs. `refreshVoucherFlags` also stores when `datedOn` differs from the row's `voucher_dated_on`; switching the list off clears the date like the other flag fields.

- [ ] **Step 1: Failing tests** (server, `voucherTopupFree: 'this_year'`, voucher `26-001` with `ausstellDat 2026-01-10`, `betrag 245`, jump day today in 2026 — use `today()` and build dates from its year):
  - list load stores `voucher_dated_on` and `voucher_topup_exempt = 1`; a ticked top-up (`voucher_topup: 1`) adds nothing to `price`.
  - the same with `ausstellDat` in the previous year → `voucher_topup_exempt = 0` and the top-up is in `price`.
  - PATCH `{ paid: true }` on an exempt row keeps `voucher_topup_exempt = 1`; a later change of `cfgRef.current.voucherTopupFree` to `'never'` followed by a list load leaves the collected row's `voucher_topup_exempt` and `price` unchanged.
  - PATCH with `voucher_topup_exempt: 0` or `voucher_dated_on: '1999-01-01'` from the client changes neither column.
  - PATCH `{ paid: false }` on a collected row resolves the exemption again from the current setting and reprices.
  - `tests/db.test.ts`: both columns exist after `openDb`.
- [ ] **Step 2: Run** `npx vitest run tests/voucherFlag.test.ts tests/manifest-update.test.ts tests/db.test.ts` → FAIL.
- [ ] **Step 3: Implement.** In the PATCH: `delete body.voucher_topup_exempt` and `delete body.voucher_dated_on` with the other client-ignored fields; after `paid_at` is decided, when the row is open after this PATCH or is being collected by it, set `body.voucher_topup_exempt = resolveTopupExempt({ ...current, paid_at: null }, cfg.voucherTopupFree)` if it differs from `current.voucher_topup_exempt`; add `voucher_topup_exempt` to `ALLOWED` and `PRICING_FIELDS`.
- [ ] **Step 4: Run** → PASS; then the whole root suite `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `feat(voucher): keep the voucher's date and top-up exemption on the row`

### Task 4: A changed setting reprices the open rows; the day tables carry it

**Files:**
- Modify: `src/server/routes/settings.ts` (optional `onSettingsChanged?: (before: Config, after: Config) => void` parameter), `src/server/index.ts` (passes a callback that re-resolves and reprices, then `sse.broadcast('changed', {})`), `src/server/voucherFlag.ts` (export `resolveOpenRows(db: Database, cfg: Config): number` — every row with `paid_at IS NULL`: write `voucher_topup_exempt` from `resolveTopupExempt`, then `reprice`; returns how many changed), `src/server/routes/registrations.ts` (`GET /api/day-tables/:date` adds `voucherTopupFree: cfgRef.current.voucherTopupFree`), `web/manifest/src/api.ts` (`DayTables.voucherTopupFree: TopupFree`)
- Test: `tests/settings.test.ts`, `tests/dayTables.test.ts` or the registrations test that covers the day-tables route

**Interfaces:**
- Consumes: `resolveTopupExempt` (Task 3).
- Produces: `resolveOpenRows`; `DayTables.voucherTopupFree` for the manifest app (Task 5).

- [ ] **Step 1: Failing tests** — an open voucher row from 2026 with a ticked top-up: PUT `{ voucherTopupFree: 'this_year' }` → the row's `price` drops by the top-up and `voucher_topup_exempt = 1`; a collected row and a row with `price_override = 1` keep their `price`; PUT back to `'never'` restores the open row's top-up. `GET /api/day-tables/<today>` answers `voucherTopupFree`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; the callback runs only when `voucherTopupFree` changed.
- [ ] **Step 4: Run** → PASS; root suite → PASS.
- [ ] **Step 5: Commit** `feat(settings): a changed top-up rule reprices the open tandems`

### Task 5: Detail screen and voucher dialog

**Files:**
- Modify: `web/manifest/src/rowRules.ts`, `web/manifest/src/voucher.ts`, `web/manifest/src/Detail.tsx`, `web/manifest/src/VoucherDialog.tsx`, `web/manifest/src/OpenCard.tsx` / `OpenCards.tsx` / `List.tsx` (pass `topupFree` down beside `prices`)
- Test: `web/manifest/src/rowRules.test.ts`, `web/manifest/src/Detail.test.tsx`, `web/manifest/src/VoucherDialog.test.tsx`

**Interfaces:**
- Consumes: `topupExempt`, `TopupFree` (Task 1), `VoucherCheck.datedOn` (Task 2), `Registration.voucher_topup_exempt` / `voucher_dated_on` (Task 3), `DayTables.voucherTopupFree` (Task 4).
- Produces: `RowEdit.voucherTopupExempt: boolean` (from `editOf`; never sent by `patchOf`); `pricedFieldsOf` passes it as `voucher_topup_exempt`; `exemptOf({ edit, row, check, free }: { edit: RowEdit; row: Registration; check: VoucherCheck | null; free: TopupFree | null }): boolean` — collected row or number as saved without a readable check → `!!row.voucher_topup_exempt`; a readable check for the current number → `topupExempt(check.datedOn, row.jump_date, free ?? 'never')`; `voucherAmountText(check, valueToday, formatEuro, exempt?: { year: string | null })` appends ` · kein Aufpreis (Gutschein aus ${year})`, or ` · kein Aufpreis` when `year` is null.

- [ ] **Step 1: Failing tests:**
  - `rowRules.test.ts`: `exemptOf` for a collected row ignores a check; for an open row a readable check decides; `patchOf` has no `voucher_topup_exempt` key.
  - `Detail.test.tsx`: day tables with `voucherTopupFree: 'this_year'`, check `{ amount: 245, datedOn: '<this year>-01-10', … }`, prices with `jump: 270` → no text `Differenz dazurechnen`, text `245,00 € damals · 270,00 € heute · kein Aufpreis (Gutschein aus <this year>)` (match the existing `formatEuro` output); with `datedOn` from last year the block is shown as today.
  - `VoucherDialog.test.tsx`: the same two cases in the dialog.
- [ ] **Step 2: Run** in `web/manifest` `npx vitest run src/rowRules.test.ts src/Detail.test.tsx src/VoucherDialog.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** Detail and dialog set `voucherTopupExempt` on the edit they price from `exemptOf(...)`; `showVoucherDifference` / `showDifference` is false when exempt; the year in the suffix is the check's `datedOn` while a readable check is shown, otherwise the row's `voucher_dated_on`, sliced to 4 characters.
- [ ] **Step 4: Run** → PASS; whole `web/manifest` suite and `npx tsc -b` → clean.
- [ ] **Step 5: Commit** `feat(manifest): no difference block for vouchers from exempt years`

### Task 6: The setting on the Einstellungen page

**Files:**
- Modify: `web/manifest/src/Settings.tsx` (form field, `FIELDS` list, defaults), `web/manifest/src/voucher.ts` or a small helper beside the Settings code: `topupFreeHint(free: TopupFree, year: number): string`
- Test: `web/manifest/src/Settings.test.tsx`

**Interfaces:**
- Consumes: `TopupFree`, `TOPUP_FREE_VALUES` (Task 1).

Copy (verbatim from the spec): label `Gutschein ohne Aufpreis einlösen`; options `Nie`, `Gutscheine aus diesem Jahr`, `Gutscheine der letzten 2 Jahre`, `Gutscheine der letzten 3 Jahre`, `Immer`; hints `Bei jedem Gutschein wird die Differenz zum heutigen Preis angezeigt.`, `Kein Aufpreis für Gutscheine, die ab 1.1.<year - n + 1> ausgestellt wurden.`, `Kein Gutschein zahlt einen Aufpreis, egal wie alt.` Placed directly below the "Gutscheinliste (Excel-Datei)" field.

- [ ] **Step 1: Failing tests** — the select is labelled `Gutschein ohne Aufpreis einlösen` and shows the stored value; picking `Gutscheine der letzten 2 Jahre` shows `Kein Aufpreis für Gutscheine, die ab 1.1.<current year - 1> ausgestellt wurden.`; saving sends `voucherTopupFree: 'two_years'`; `Nie` and `Immer` show their hints.
- [ ] **Step 2: Run** `npx vitest run src/Settings.test.tsx` in `web/manifest` → FAIL.
- [ ] **Step 3: Implement** with the existing `field-hint` span and `aria-describedby`, like the other hinted fields.
- [ ] **Step 4: Run** → PASS; whole `web/manifest` suite and `npx tsc -b` → clean.
- [ ] **Step 5: Commit** `feat(settings): choose how far back vouchers pay no top-up`

### Task 7: Finish

- [ ] **Step 1:** All four suites, the three `tsc -b` runs and `npx playwright test` → green.
- [ ] **Step 2:** `BACKLOG.md`: move the item to Done with its spec link. Commit `docs(backlog): tick no top-up for recent vouchers`.
