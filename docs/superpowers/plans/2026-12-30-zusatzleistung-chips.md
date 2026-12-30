# Zusatzleistung als Chips Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Video/Foto chips on the cards and in the voucher dialog; a voucher always covers at least the jump, filled from the club's list unless picked.

**Architecture:** The server resolves an unpicked voucher row's service (`voucher_list_service ?? 'jump'`) wherever the row or its list verdict changes, remembering picks in `voucher_service_chosen`. The manifest gets one `ServiceChips` component used by the card and the dialog.

**Tech Stack:** Fastify + better-sqlite3 (server), React 19 + Vitest/jsdom (manifest).

**Spec:** `docs/superpowers/specs/2026-12-30-zusatzleistung-chips-design.md`

## Global Constraints

- UI text in German exactly as in the spec; code and comments in English.
- Collected rows (`paid_at` set) never change service or price.
- A manual price (`price_override`) is never recomputed.

## Review Focus

- A guest registration with a voucher number and no list gets Sprung and its price deducts the jump.
- A pick in the manifest survives a later list load that names another Art.
- A new number on an unpicked row takes the new number's Art, not the old one's.
- Switching a row back to voucher with its number kept gets the list's Art.
- A rejected voucher does not raise the booking.

---

### Task 1: Server resolves the voucher service

**Files:** `src/server/db.ts`, `src/server/voucherFlag.ts`, `src/server/voucherPrefill.ts`, `src/server/routes/registrations.ts`, `src/server/index.ts`; Test: `tests/voucherServiceDefault.test.ts`, `tests/db.test.ts`

**Interfaces — Produces:** column `voucher_service_chosen INTEGER` (migration sets 1 where `voucher_service IS NOT NULL`); `syncVoucherService(db, id): void` and `settleVoucherServices(db, cfg): number` in `voucherFlag.ts`.

- [ ] Failing tests: registration with number and no list → `voucher_service 'jump'`, price deducts jump; with a list naming Sprung+Video → `jump_video`, booking raised; PATCH `voucher_service` → chosen 1 and a later list load leaves it; PATCH a new number on an unpicked row → the new number's Art; PATCH `payment_method 'voucher'` with the kept number → list Art; PATCH `voucher_service: null` on a voucher row → back to list Art/Sprung; collected row untouched by `settleVoucherServices`; startup settles an open voucher row with null service and reprices it; rejected voucher keeps its booking.
- [ ] Implement; run `npx vitest run tests/voucherServiceDefault.test.ts tests/voucherPrefill.test.ts tests/db.test.ts` → PASS; full root suite green.
- [ ] Commit `feat(voucher): a voucher covers at least the jump, as the list says`.

### Task 2: ServiceChips component

**Files:** Create `web/manifest/src/ServiceChips.tsx`, `web/manifest/src/ServiceChips.test.tsx`; Modify `web/manifest/src/index.css`

**Interfaces — Produces:** `ServiceChips({ label: string; level: 0 | 1 | 2; onChange(level): void; prices: Prices | null; disabled?: boolean; name?: string })`, a `fieldset` with `legend` = label and two checkboxes named "Video" and "Foto".

- [ ] Failing tests: the six transitions of the spec's table; the two messages in a `status` region; prices `+100 €`/`+30 €` from a 100/130 table; disabled disables both.
- [ ] Implement; `npx vitest run src/ServiceChips.test.tsx` → PASS. Commit `feat(manifest): Video and Foto chips`.

### Task 3: Cards and dialog use the chips

**Files:** `web/manifest/src/OpenCard.tsx`, `web/manifest/src/VoucherDialog.tsx`, `web/manifest/src/Detail.tsx`, `web/manifest/src/rowRules.ts`, `web/manifest/src/api.ts`; Tests: `OpenCards.test.tsx`, `VoucherDialog.test.tsx`, `Detail.test.tsx`, `rowRules.test.ts`

- [ ] Failing tests: card cells "Zusatzleistung"/"Gutschein-Zusatzleistung" are chip groups that save `extra_booking`/`voucher_service`; dialog's "Gutschein-Zusatzleistung" saves `voucher_service`; detail's Gutschein-Leistung has no empty option; `pricedFieldsOf` on a voucher row with '' prices as Sprung.
- [ ] Implement; manifest suite and `tsc -b` green. Commit `feat(manifest): cards and voucher dialog pick the extra service with chips`.

### Task 4: Whole-branch checks

- [ ] Root, manifest, guest, foto suites, `tsc` ×4 and `npx playwright test` green.
