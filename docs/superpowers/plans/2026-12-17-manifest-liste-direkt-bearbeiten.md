# Edit the Manifest List in Place — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the Betriebsleiter set Load, Tandemmaster, Leistung, Kameraflieger, Zuschlag, Zahlung and Gutschein-Leistung directly in the Offen list (behind a layout setting), with the voucher service filled in from the club's list and today's crew on top of the crew dropdowns.

**Architecture:** The detail screen's field rules move out of `Detail.tsx` into one shared module (`rowRules.ts`). The detail screen and the new list cards both build their PATCH from it. The list sends only the fields that change: a diff of the rule-built PATCH before and after the change. The server gains a best-effort voucher-service prefill, a `voucher_list_service` column for the Art-mismatch ⚠, and a `manifestLayout` setting.

**Tech Stack:** React 19 + TypeScript + Vite + Vitest/Testing Library (`web/manifest`); Fastify + better-sqlite3 + Vitest (`src/server`, `tests`).

**Spec:** `docs/superpowers/specs/2026-12-17-manifest-liste-direkt-bearbeiten-design.md`

## Global Constraints

- German UI text; identifiers, comments, logs and commit messages in English (CLAUDE.md).
- The list stays capped at 1400 px. No new runtime dependencies (native `<select>`, the existing `<dialog>` pattern from `CollectDialog.tsx`).
- With `manifestLayout` = `'table'` (the default), the list's layout and interaction are unchanged.
- The prefill and the "Heute" group apply whatever the layout setting.
- The Kassiert table stays read-only in both layouts.
- Existing tests in `web/manifest/src/Detail.test.tsx`, `web/manifest/src/List.test.tsx` and `tests/` must pass. A test may change only where an intended behavior change (prefill, "Heute" group) touches it, and the commit body names each changed test.
- Work on branch `feature/manifest-inline-edit`, created from `main` before Task 1.
- Commit messages: Conventional Commits in English, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Two quick picks on one card** (Leistung = Video, then a flyer within the same second): the stored row has both. The flyer must not be cleared because its PATCH overtook the booking's. Test in Task 6 and Task 7.
2. **A live refresh while the BL is typing a load number**: the typed digits stay in the field and nothing is saved until Enter or blur. Test in Task 7.
3. **A save that fails** (server 400 or network error): the card shows the server's message, and the field shows the stored value again. Test in Task 7.
4. **The club's voucher list is missing or locked when a guest registers**: the registration still returns 201 and the Gutschein-Leistung stays empty. Test in Task 3.
5. **The load number is cleared, or a negative number is typed**: clearing sends `load_number: null`, and a negative number shows the server's "Load-Nr. ungültig" in the card. Test in Task 7.

---

### Task 1: `manifestLayout` setting (server)

**Files:**
- Modify: `src/server/config.ts` (`Config`, `loadConfig` default)
- Modify: `src/server/routes/settings.ts` (PUT validation)
- Modify: `web/manifest/src/api.ts` (`Settings` type)
- Test: `tests/settings.test.ts`, `tests/config.test.ts`

**Interfaces:**
- Produces: `Config.manifestLayout: 'table' | 'cards'`, default `'table'`. Returned by `GET /api/settings` and accepted by `PUT /api/settings`. Client type `Settings.manifestLayout: 'table' | 'cards'`. Export `type ManifestLayout = 'table' | 'cards'` from `web/manifest/src/api.ts`.

- [ ] **Step 1: Write failing tests**
  - `config.test.ts` › `'defaults the manifest layout to the table'`: `loadConfig` on an empty dir → `manifestLayout === 'table'`. A stored config without the key → `'table'`.
  - `settings.test.ts` › `'stores the manifest layout'`: PUT `{ manifestLayout: 'cards' }` → 200, body `manifestLayout === 'cards'`, the GET afterwards also says `'cards'`.
  - `settings.test.ts` › `'refuses an unknown manifest layout'`: PUT `{ manifestLayout: 'grid' }` → 400, `{ error: 'manifestLayout ungültig' }`.
- [ ] **Step 2: Run** `npx vitest run tests/settings.test.ts tests/config.test.ts`. Expected: the 3 new tests FAIL.
- [ ] **Step 3: Implement.** Add the field and default. In the PUT handler, reject when `'manifestLayout' in body` and the value is not `'table'` or `'cards'`. Add the field to the client `Settings` type.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then run `npx vitest run`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(settings): manifest list layout setting`.

### Task 2: Store the club list's service on the row; server `atLeast`

**Files:**
- Modify: `src/server/pricing.ts` (add `serviceOfVoucher`, `atLeast`, mirroring `web/manifest/src/pricing.ts`)
- Modify: `src/server/db.ts` (add column `['voucher_list_service', 'TEXT']` to `added`)
- Modify: `src/server/voucherFlag.ts` (`VoucherFlag` gains `service`; `store` writes it)
- Modify: `web/manifest/src/api.ts` (`Registration.voucher_list_service: VoucherService | null`)
- Test: `tests/pricing.test.ts`, `tests/voucherFlag.test.ts`, `tests/db.test.ts`

**Interfaces:**
- Produces (server): `serviceOfVoucher(s: VoucherService | null | undefined): ExtraBooking` and `atLeast(b: ExtraBooking, min: ExtraBooking): ExtraBooking`, the same as the client versions.
- Produces: column `registrations.voucher_list_service`. It holds the service the club list's Art maps to (`entry.service`), whatever the status. It is `NULL` when there is no number, no list, no matching entry, or an Art that maps to nothing. It is written wherever `voucher_check_status` is written, and never changed on a collected row (same rule as the verdict).

- [ ] **Step 1: Write failing tests**
  - `pricing.test.ts` › `'atLeast never lowers a booking'`: `atLeast('video_photo','video') === 'video_photo'`, `atLeast('none','video') === 'video'`. Also `serviceOfVoucher('jump_video') === 'video'`.
  - `voucherFlag.test.ts` › `'the list load stores what the Art covers'`: list rows `26-001` with Art `'Tandem + Video'` (paid), `26-004` STORNO with Art `'Tandem'`. Register both. After GET, the first row has `voucher_list_service === 'jump_video'` and `voucher_check_status === null`. The second has `'jump'` and `'cancelled'`. A guest without a number has `null`.
  - `db.test.ts`: the migrated column set includes `voucher_list_service`.
- [ ] **Step 2: Run** `npx vitest run tests/pricing.test.ts tests/voucherFlag.test.ts tests/db.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `flagFor` returns `{ status, detail, service: entry?.service ?? null }` (`ok` included). `NO_FLAG` gets `service: null`. `store` writes `voucher_list_service`.
- [ ] **Step 4: Run** the same command, then `npx vitest run`. Expected: all pass. A test asserting `toEqual(NO_FLAG)`-shaped objects may need `service` added; name it in the commit.
- [ ] **Step 5: Commit** `feat(voucher): keep the service the club list names on the row`.

### Task 3: Prefill the Gutschein-Leistung from the club's list (server)

**Files:**
- Create: `src/server/voucherPrefill.ts`
- Modify: `src/server/routes/registrations.ts` (POST after insert; PATCH when the number changed)
- Test: create `tests/voucherPrefill.test.ts`

**Interfaces:**
- Consumes: `atLeast`, `serviceOfVoucher`, `computePrice` (Task 2 / existing), `loadVoucherList`, `lookupVoucher`, `tablesForDay`.
- Produces: `prefillVoucherService(db: Database, cfg: Config, id: number): Promise<boolean>`. It returns whether anything was written, and throws when the list cannot be read (callers catch and log, like `refreshVoucherFlag`).

Rule (spec, "Voucher service prefill"). Write only when **all** of these hold: `payment_method === 'voucher'`, `voucher_number` is non-empty, `voucher_service IS NULL`, `paid_at IS NULL`, `cfg.voucherListPath.trim()` is non-empty, `lookupVoucher` gives an `entry` with `entry.service !== null` and `!entry.isAddOn`. Any status qualifies, rejected ones included. Then in one UPDATE:
- `voucher_service = entry.service`
- `extra_booking = atLeast(row.extra_booking ?? 'none', serviceOfVoucher(entry.service))`
- `voucher_amount = entry.amount` if the row's `voucher_amount IS NULL`
- `price = computePrice({...row, ...those}, tablesForDay(db, row.jump_date, cfg).prices)` unless `price_override`

`paid_at IS NULL` is my addition to the spec: a collected row is money already counted, the same rule `reprice` in `voucherFlag.ts` follows.

**Where it is called:**
- POST: after the INSERT and before the `changed` broadcast, in a try/catch that logs `'Gutschein-Leistung konnte nicht übernommen werden'`. The 201 response must not wait on a failure.
- PATCH: inside the existing best-effort block, when `voucher_number` changed. Call it **before** `refreshVoucherFlag`, so the flag's reprice sees the filled service.
- Not in `refreshVoucherFlags` (list load).

- [ ] **Step 1: Write failing tests** in `tests/voucherPrefill.test.ts`. Use the `setup()` and `register()` pattern from `tests/voucherFlag.test.ts`, with list rows: `26-001` paid Art `'Tandem + Video'` Betrag 200, `26-002` unpaid Art `'Tandem'`, `26-005` paid Art `'Video'` (add-on), `26-006` paid Art `'Gutschein'` (unmapped).
  - `'a guest who registers with a voucher arrives with its service'`: register `26-001` → row `voucher_service 'jump_video'`, `extra_booking 'video'`, `voucher_amount 200`, `price` equals `computePrice` of those fields with the day's prices (the Video line is covered by the voucher).
  - `'a rejected voucher still gets its service but takes nothing off'`: register `26-002` → `voucher_service 'jump'`, `voucher_check_status 'unpaid'`, price unchanged from a guest without a voucher.
  - `'an add-on or unmapped Art leaves the field empty'`: `26-005` and `26-006` → `voucher_service null`, `extra_booking 'none'`.
  - `'a chosen service is never overwritten'`: register without a number. PATCH `{payment_method:'voucher', voucher_number:'26-001', voucher_service:'jump'}` → `voucher_service 'jump'`.
  - `'a new number fills an empty service'`: register without a number. PATCH `{payment_method:'voucher', voucher_number:'26-001'}` → `'jump_video'`.
  - `'a corrected number keeps the first service'`: register `26-001`. PATCH `{voucher_number:'26-002'}` → `voucher_service` still `'jump_video'`, `voucher_list_service 'jump'`.
  - `'a collected row is not filled'`: register without a number, PATCH `{paid:true}`, then PATCH `{payment_method:'voucher', voucher_number:'26-001'}` → `voucher_service null`.
  - `'a missing list does not fail the registration'` (Review Focus 4): `voucherListPath` points to a file that doesn't exist → POST 201, `voucher_service null`. A second case with `voucherListPath ''` gives the same result.
- [ ] **Step 2: Run** `npx vitest run tests/voucherPrefill.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `prefillVoucherService` and the two call sites.
- [ ] **Step 4: Run** the new file, then `npx vitest run`. Expected: all pass. Tests that register with a mapped voucher and assert the full price now see the prefilled price. Update only those, and name them in the commit body.
- [ ] **Step 5: Commit** `feat(voucher): fill in the voucher service from the club's list`.

### Task 4: Shared row rules; the detail screen uses them

**Files:**
- Create: `web/manifest/src/rowRules.ts`, `web/manifest/src/useVoucherCheck.ts`
- Modify: `web/manifest/src/Detail.tsx`
- Test: create `web/manifest/src/rowRules.test.ts`; `web/manifest/src/Detail.test.tsx` (one new test only)

**Interfaces (produced, used by Tasks 7 and 8):**
```ts
// rowRules.ts
export interface RowEdit {
  tandemMasterId: number | ''; loadNumber: number | ''; price: number | ''
  priceOverride: boolean; paymentMethod: PaymentMethod | ''
  voucherPaymentMethod: CollectedVia | ''; voucherNumber: string
  voucherService: VoucherService | ''; voucherAmount: number | null
  voucherTopup: boolean; voucherAccepted: boolean; extraBooking: ExtraBooking
  weightSurcharge: WeightSurcharge; cameraFlyerId: number | ''; notes: string
}
export function editOf(r: Registration): RowEdit            // Detail's useState initialisers
export function showsVoucher(e: RowEdit): boolean            // paymentMethod === 'voucher'
export function cameraFlyerAllowed(e: Pick<RowEdit, 'extraBooking'>): boolean
export function pricedFieldsOf(e: RowEdit, verdict: string | null): PricedFields  // Detail's `pricedFields`
export function dueOf(e: RowEdit, verdict: string | null, prices: Prices): number // override ?? computed
export function voucherTillApplies(e: RowEdit, due: number): boolean // Detail's `showVoucherPayment`
export function patchOf(e: RowEdit, due: number): ManifestPatch       // Detail's `changes()`, unchanged
export function changedFields(before: ManifestPatch, after: ManifestPatch): ManifestPatch
export function withVoucherService(e: RowEdit, s: VoucherService | ''): RowEdit // sets it, raises extraBooking via atLeast
export function withVoucherNumber(e: RowEdit, n: string): RowEdit               // sets it, voucherAccepted = false
export function storedVerdict(r: Registration): string | null // the row's voucher_check_status while payment is voucher, else null
export function verdictOf(args: { edit: RowEdit; row: Registration; check: VoucherCheck | null }): string | null // Detail's `verdict`
// useVoucherCheck.ts
export function useVoucherCheck(number: string, enabled: boolean): VoucherCheck | null // Detail's debounced effect, 350 ms, cleared on change
```
`changedFields` returns every key whose value differs between the two patches, including a key that is `undefined` on one side. Values are compared by `===`.

- [ ] **Step 1: Write failing tests** in `rowRules.test.ts`:
  - `'patchOf matches what the detail screen sends'`: for a voucher row and a cash row, `patchOf(editOf(row), due)` equals the literal PATCH Detail's `changes()` produces today. Copy the expected objects from the existing Detail tests that assert `api.patch` calls.
  - `'leaving the voucher clears everything voucher'`: start from a voucher row with number, service, topup, amount, accepted and till. Diff it with the same edit with `paymentMethod:'cash'` → exactly `{payment_method:'cash', voucher_number:null, voucher_service:null, voucher_topup:0, voucher_amount:null, voucher_accepted:0, voucher_payment_method:null}`.
  - `'lowering the booking drops the flyer'`: `extraBooking 'video'` with flyer 3 → `'none'`. Diff → `{extra_booking:'none', camera_flyer_id:null}`.
  - `'a voucher service raises the booking'`: `withVoucherService(edit with extraBooking 'none', 'jump_video')` → `extraBooking 'video'`. With `'video_photo'` it stays `'video_photo'`.
  - `'a new number withdraws the acceptance'`: `withVoucherNumber(edit with voucherAccepted true, 'X').voucherAccepted === false`.
  - `'changedFields is empty for no change'`.
- [ ] **Step 2: Run** `npm --prefix web/manifest test -- src/rowRules.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `rowRules.ts` and `useVoucherCheck.ts`** by moving the logic out of `Detail.tsx`, word for word: the comments move with the code. Then make `Detail.tsx` use them. Its `useState` fields stay; `changes()` becomes `patchOf({...current fields}, due)`; the voucher-service and voucher-number handlers use `withVoucherService` / `withVoucherNumber`; `verdict`, `showCameraFlyer` and `showVoucherPayment` call the shared functions.
- [ ] **Step 4: Run** `npm --prefix web/manifest test -- src/Detail.test.tsx src/rowRules.test.ts`. Expected: all existing Detail tests pass **unchanged**.
- [ ] **Step 5: Write a failing Detail test** `'shows the voucher service the server filled in after saving'`: a voucher row with no service; `api.patch` resolves with `voucher_service:'jump_video', extra_booking:'video', voucher_amount:200`. After Speichern, the Gutschein-Leistung select shows `Sprung+Video` and Gebuchte Leistung shows `Video`, with no "Ungespeicherte Änderungen".
- [ ] **Step 6: Implement** in `adopt()`: also take `voucher_service`, `extra_booking` and `voucher_amount` from the server's answer.
- [ ] **Step 7: Run** `npm --prefix web/manifest test`. Expected: all pass. Then `npm --prefix web/manifest run lint`. Expected: no errors.
- [ ] **Step 8: Commit** `refactor(manifest): share the detail screen's field rules`. The body names the one new Detail test and says that no existing Detail test changed.

### Task 5: Crew dropdown with a "Heute" group

**Files:**
- Create: `web/manifest/src/CrewSelect.tsx`
- Modify: `web/manifest/src/Detail.tsx` (Tandemmaster and Kameraflieger selects; load the day's rows)
- Test: create `web/manifest/src/CrewSelect.test.tsx`; `web/manifest/src/Detail.test.tsx`

**Interfaces:**
```ts
export function crewOfDay(rows: Registration[], key: 'tandem_master_id' | 'camera_flyer_id'): Set<number>
export interface CrewSelectProps {
  id?: string; value: number | ''; items: StammdatenItem[]
  dayIds: Set<number>; dayLabel: string          // 'Heute' or 'An diesem Tag'
  disabled?: boolean; 'aria-describedby'?: string; 'aria-label'?: string
  onChange: (value: number | '') => void
}
export default function CrewSelect(props: CrewSelectProps): JSX.Element
```
Rendering: first the `— auswählen —` option with value `''`. Then, when `dayIds` contains at least one id that is in `items`, `<optgroup label={dayLabel}>` with those items, followed by `<optgroup label="Alle">` with all items. With no day ids, no optgroups: just the flat list as today. Items keep the order they come in.
`dayLabel` is `'Heute'` when the shown day equals `today()`, otherwise `'An diesem Tag'` (my call, the spec leaves it open).

- [ ] **Step 1: Write failing tests** in `CrewSelect.test.tsx`:
  - `'puts the day crew first'`: items Bauer(1), Gruber(2), Huber(3); `dayIds {2}` → groups `Heute: [Gruber]`, `Alle: [Bauer, Gruber, Huber]`.
  - `'is a plain list without day crew'`: no `optgroup` elements.
  - `'ignores day ids no longer in the crew list'`: `dayIds {9}` → no optgroups.
  - `'crewOfDay collects set ids only'`: rows with master 2, null, 2, 3 → `{2,3}`.
- [ ] **Step 2: Run** `npm --prefix web/manifest test -- src/CrewSelect.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** `CrewSelect`. In Detail, load `listDay(registration.jump_date)` once on mount into `dayRows` state, and update `dayRows` from the existing `useEvents` read. Replace both crew selects with `CrewSelect`; the ids and `aria-describedby` stay as they are.
- [ ] **Step 4: Add a Detail test** `'offers the day crew first'`: mocked `list` returns another row with `tandem_master_id: 2` → the Tandemmaster select has a `Heute` group containing Gruber.
- [ ] **Step 5: Run** `npm --prefix web/manifest test`. Expected: all pass. If an existing Detail test reads options by index and breaks only because of the group, update it and name it in the commit.
- [ ] **Step 6: Commit** `feat(manifest): today's crew on top of the crew dropdowns`.

### Task 6: Ordered per-row saves

**Files:**
- Create: `web/manifest/src/useRowSaver.ts`
- Test: create `web/manifest/src/useRowSaver.test.ts`

**Interfaces:**
```ts
export interface RowSaver {
  save(id: number, fields: ManifestPatch): Promise<Registration | null> // null when it failed
  pending(id: number): boolean
  error(id: number): string | null        // last failure for this row; cleared by its next successful save
}
export function useRowSaver(onSaved: (row: Registration) => void): RowSaver
```
Saves for one id run strictly one after another, through a per-id promise chain that calls `api.patch`. Different ids don't wait on each other. An empty `fields` object is not sent: it resolves to `null`, with no error.

- [ ] **Step 1: Write failing tests** (`renderHook`, `api.patch` mocked with manually resolved promises):
  - `'runs one row's saves in order'` (Review Focus 1): save A then B for id 1. Resolve nothing yet → `patch` called once. Resolve A → called a second time with B's fields. `onSaved` sees A's row, then B's.
  - `'does not hold other rows back'`: id 1 pending, a save for id 2 → `patch` called for id 2 at once.
  - `'reports pending until the chain is empty'`.
  - `'keeps a failure on its row and goes on with the next save'`: A rejects with `Error('Load-Nr. ungültig')` → `error(1) === 'Load-Nr. ungültig'`, B still runs, and after B succeeds `error(1) === null`.
- [ ] **Step 2: Run** `npm --prefix web/manifest test -- src/useRowSaver.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(manifest): ordered saves per list row`.

### Task 7: Editable cards in the Offen list

**Files:**
- Create: `web/manifest/src/OpenCard.tsx`, `web/manifest/src/OpenCards.tsx`
- Modify: `web/manifest/src/List.tsx`, `web/manifest/src/index.css`
- Test: create `web/manifest/src/OpenCards.test.tsx`; `web/manifest/src/List.test.tsx` (setting switch only)

**Interfaces:**
- Consumes: `rowRules` (Task 4), `CrewSelect`/`crewOfDay` (Task 5), `useRowSaver` (Task 6), `getSettings` / `Settings.manifestLayout` (Task 1), `flyers` from `api.ts`.
- Produces:
```ts
export interface OpenCardsProps {
  rows: Registration[]              // open rows, already sorted as today
  allRows: Registration[]           // the whole day, for crewOfDay
  date: string; prices: Prices | null
  masters: StammdatenItem[]; flyers: StammdatenItem[]
  checkedIds: Set<number>; onToggleChecked: (id: number) => void
  onSelect: (r: Registration) => void
  onCollect: (r: Registration) => void
  onSaved: (r: Registration) => void
  onOpenVoucher: (r: Registration) => void   // Task 8 wires the dialog; until then a no-op
  busy: boolean
}
```
**List.tsx:** on mount, read `getSettings().manifestLayout`. A failure falls back to `'table'`. When the value is `'cards'`, render `<OpenCards>` instead of the Offen `RegistrationTable`. The caption "Offen (n)", the empty text, the SelectionBar and the Kassiert table stay. List now also loads `flyers()` and keeps the master and flyer lists, not only the names map.

**One card** (spec, "Layout"). Line 1: checkbox, `Load` number input, the name as a button that calls `onSelect`, `(age J. · weight kg)`, the ⚠ as today, the price (`formatEuro`) marked `title="Abweichender Preis"` when `price_override`, and Kassieren. Line 2: labelled controls `Tandemmaster`, `Leistung`, `Kamera`, `Zuschlag`, `Zahlung`, `Gutschein`, plus a `Gutschein…` button. All controls use the label texts and option labels from `labels.ts`. Zuschlag options carry the price, as in Detail.

Tandemmaster and Kamera are `CrewSelect`s with `dayIds = crewOfDay(allRows, …)` and `dayLabel` from `date` (Task 5).

**Saving:** each control computes `changedFields(patchOf(before, dueBefore), patchOf(after, dueAfter))` with `before = editOf(row)`, the verdict from `storedVerdict(row)`, and the day's prices. Then it calls `saver.save(row.id, diff)`. Selects show the picked value until the save answers, then the row's value. Kassieren is disabled while `saver.pending(row.id)`. All of a card's controls are disabled while the day's `prices` is null (same reason Detail locks money actions before the price table arrives). A save error is shown in the card (`role="alert"`).

**Load input:** keeps a local draft while focused and ignores incoming row values meanwhile. It saves on Enter or blur only when the draft differs. Empty saves `null`.

**Zahlung:** moving from `voucher` to cash or card when `row.voucher_number` is set first asks `window.confirm(\`Gutschein ${number} von ${first} ${last} entfernen und auf ${label} umstellen?\`)`. Cancel leaves Zahlung on Gutschein. Picking `voucher` on a row without a number saves and calls `onOpenVoucher(row)`.

**Disabled states:** Kamera when `!cameraFlyerAllowed`. Gutschein and `Gutschein…` unless `showsVoucher`.

**Warn tones** (class `warn`, wording from Detail as `title`):
- Kamera: video booked and no flyer ("Video gebucht — noch kein Kameraflieger.").
- Zuschlag: differs from `surchargeForWeight(weight_kg)`.

- [ ] **Step 1: Write failing tests** in `OpenCards.test.tsx` (mock `./api` as `List.test.tsx` does, plus `getSettings`, `flyers`):
  - `'saves a picked tandem master at once'`: pick Gruber → `patch(1, { tandem_master_id: 2 })`.
  - `'lowering the booking sends the flyer with it'`: row video and flyer 3, pick `nur Sprung` → `patch(1, { extra_booking:'none', camera_flyer_id:null })`.
  - `'a voucher service raises the booking in the same save'`: voucher row, pick `Sprung+Video` → `patch(1, { voucher_service:'jump_video', extra_booking:'video' })`.
  - `'booking then flyer arrive in that order'` (Review Focus 1): pick Video, then a flyer before the first patch resolves → the second `patch` call is made only after the first resolves, and carries `{camera_flyer_id: 3}`.
  - `'asks before dropping a voucher'`: voucher row with number `12345` and `confirm` mocked to false. Pick Bar → the confirm text is `Gutschein 12345 von Anna Muster entfernen und auf Bar umstellen?`, there's no `patch`, and Zahlung still shows Gutschein. With confirm true → `patch` gets the full clearing set from Task 4's test.
  - `'no question without a number'`: voucher row with no number, pick Karte → no confirm, `patch(1,{payment_method:'card'})`.
  - `'picking Gutschein opens the voucher dialog'`: `onOpenVoucher` called with the row.
  - `'load saves on Enter, not per keystroke'`: type `12` → no `patch`. Press Enter → `patch(1,{load_number:12})`.
  - `'a live refresh keeps a load being typed'` (Review Focus 2): focus Load, type `1`, rerender with a new `rows` array (same row, `load_number: 4`) → the field still shows `1` and no `patch` is made.
  - `'clearing the load sends null'` (Review Focus 5).
  - `'a failed save shows its message and the stored value'` (Review Focus 3, 5): `patch` rejects with `Error('Load-Nr. ungültig')` → an alert with that text in the card, and after blur the field shows the row's stored value.
  - `'Kassieren waits for the row's save'`: while a patch is pending, Kassieren is disabled.
  - `'the name opens the detail screen, the controls do not'`.
  - `'Kamera is locked without video'`, and `'Gutschein is locked unless paying by voucher'`.
  - In `List.test.tsx`: `'shows cards when the setting says so'` (`getSettings` → `'cards'` → no Offen table, a card per open row, the Kassiert table still there). Also `'keeps the table when settings cannot be read'`.
- [ ] **Step 2: Run** `npm --prefix web/manifest test -- src/OpenCards.test.tsx src/List.test.tsx`. Expected: the new tests FAIL, and the existing List tests pass.
- [ ] **Step 3: Implement** `OpenCard`, `OpenCards` and the List switch. CSS: a card grid with the same `grid-template-columns` on every card, inside the existing 1400 px cap. Use existing tokens and classes (`pill`, `btn small`, `field-hint warn`).
- [ ] **Step 4: Run** `npm --prefix web/manifest test`, then `npm --prefix web/manifest run lint`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(manifest): edit open tandems directly in the list`.

### Task 8: Voucher dialog and the Art-mismatch ⚠

**Files:**
- Create: `web/manifest/src/VoucherDialog.tsx`
- Modify: `web/manifest/src/OpenCard.tsx` (⚠ reasons), `web/manifest/src/List.tsx` (dialog state)
- Test: create `web/manifest/src/VoucherDialog.test.tsx`; `web/manifest/src/OpenCards.test.tsx`

**Interfaces:**
```ts
export interface VoucherDialogProps {
  row: Registration                 // re-read from List's rows on every render, so saves show up
  prices: Prices | null
  save: (fields: ManifestPatch) => Promise<Registration | null>  // RowSaver.save bound to row.id
  onClose: () => void
}
```
Uses `<dialog>` with `showModal()` on mount, as `CollectDialog` does. The content and wording are copied from Detail's voucher block and Kassa voucher parts: Gutschein-Nr. (live check lines through `useVoucherCheck`), Gutschein-Leistung, the redemption line, the rejected block with `trotzdem anerkennen`, and the difference block with `Differenz dazurechnen`. It does **not** include the Zuzahlung till (Kassieren asks for it) or the price breakdown.

Every change saves through `changedFields(patchOf(before, dueOf(before, verdict, prices)), patchOf(after, dueOf(after, verdict, prices)))`, as in the card, with `verdict` from `verdictOf` (live check). Controls stay disabled while `prices` is null. `voucherAmount` in the edit takes `check.amount` once the check returns, as on Detail, so the next save carries it. The number saves on Enter or blur, with `withVoucherNumber`. The dialog has a `Schließen` button; Escape closes it too.

**⚠ on the card:** the existing `voucher_check_status` reasons, plus a mismatch: `payment_method === 'voucher'`, both `voucher_list_service` and `voucher_service` set, and different. Its text is `Laut Liste: <voucherServiceLabel(voucher_list_service)>`. There's no ⚠ for the price difference.

- [ ] **Step 1: Write failing tests:**
  - `'saves a new number on Enter and shows the club list's verdict'`: `checkVoucher` mocked → status line text from `voucherStatusText`, and `patch` with `{voucher_number:'26-002', voucher_accepted: 0, …}` as `changedFields` yields.
  - `'honouring a rejected voucher saves at once'`: row `voucher_check_status 'unpaid'`, tick `trotzdem anerkennen` → `patch(…{voucher_accepted:1})`.
  - `'charging the difference saves at once'`: check amount 200 and covered 259 → difference block, tick → `patch(…{voucher_topup:1, voucher_amount:200})`.
  - `'closes without saving anything pending'`: Schließen → `onClose`, and no `patch` made after the close.
  - `OpenCards.test.tsx` › `'flags a service that differs from the club list'` (⚠ with `Laut Liste: Sprung+Video`) and `'no flag for a matching service'`.
- [ ] **Step 2: Run** `npm --prefix web/manifest test -- src/VoucherDialog.test.tsx src/OpenCards.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the dialog. Wire `onOpenVoucher` in List to a `voucherRowId` state, and render the dialog with the live row from `rows`. If the row has left the Offen list (collected elsewhere), close the dialog.
- [ ] **Step 4: Run** `npm --prefix web/manifest test`, then lint. Expected: all pass.
- [ ] **Step 5: Commit** `feat(manifest): voucher dialog from the list row`.

### Task 9: Layout switch on the Einstellungen page

**Files:**
- Modify: `web/manifest/src/Settings.tsx` (add `'manifestLayout'` to `Form`, `formOf` and `FORM_KEYS`, and a control)
- Test: `web/manifest/src/Settings.test.tsx`

The control (user's rule: minimal label that only names the layout, nothing about devices) is a `<select>` in a new panel titled `Manifest`, labelled `Layout der Manifest-Liste`, with the options `Tabelle` (`'table'`) and `Karten` (`'cards'`), and no hint text. It is saved by Speichern like the other fields, and counts as an unsaved edit.

- [ ] **Step 1: Write failing tests:** `'switches the manifest list layout'`: pick `Karten` and press Speichern → `putSettings` called with `manifestLayout:'cards'`. `'reads the stored layout'`: `getSettings` → `'cards'` → the select shows `Karten`.
- [ ] **Step 2: Run** `npm --prefix web/manifest test -- src/Settings.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm --prefix web/manifest test`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(settings): switch the manifest list to editable cards`.

### Task 10: Whole-branch verification

- [ ] **Step 1:** `npx vitest run`. Expected: all server tests pass.
- [ ] **Step 2:** `npm --prefix web/manifest test` and `npm --prefix web/manifest run lint`. Expected: all pass, no lint errors.
- [ ] **Step 3:** `npm --prefix web/manifest run build` (runs `tsc -b`) and `npm run build:server`. Expected: both succeed.
- [ ] **Step 4:** `npm run test:e2e`. Expected: pass. The existing manifest e2e specs run with the default `'table'` layout.
- [ ] **Step 5:** Run the app (`npm start`, manifest in the browser at 1920×1080). With the setting off, check the list looks as on `main`. Turn it on and work through one cash guest and one voucher guest from registration to Kassieren. Take screenshots of both layouts for the user.
- [ ] **Step 6:** In `BACKLOG.md`, tick "Faster manifest list" only after the merge, not on the branch.
