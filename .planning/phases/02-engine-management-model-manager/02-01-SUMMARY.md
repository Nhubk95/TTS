---
phase: 02-engine-management-model-manager
plan: 01
subsystem: testing
tags: [vitest, jest-dom, zustand, persist-migration, typescript, engine-capability-table]

# Dependency graph
requires:
  - phase: 01-supertonic-integration-spike
    provides: "Measured RTF 0.242 + per-language s/char (source of the provisional supertonic streaming threshold of 60), and the 7-language Supertonic coverage set with zh/th confirmed unsupported"
provides:
  - "jest-dom matchers registered for vitest — every component test in the repo is unblocked"
  - "src/lib/engines.ts: EngineId type, ENGINE_LABELS, ENGINE_LANGUAGES + engineSupportsLanguage, SPEED_RANGE/SPEED_OPTIONS + clampSpeedForEngine, STREAMING_THRESHOLD_CHARS, SHORT_LANGUAGE_NAME, isOfflineEngine"
  - "src/stores/migrations.ts: pure total migrateAppState(persisted, version) -> PersistedV2 plus DEFAULT_PERSISTED_V2 and isFlatStringMap"
  - "71 new unit tests covering ENG-02, UI-03, UI-04 and STATE-01"
affects: [02-07-appStore-v2-wiring, 02-09-QualityIndicator-language-gap, 02-11-speed-selector-clamp, 02-12-streaming-threshold-measurement, any-plan-writing-a-component-test]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Pure capability table in src/lib/engines.ts as the single source of per-engine truth"
    - "Zustand migration as a pure exported function, not an inline lambda, so it is unit-testable without localStorage"
    - "Total (never-throwing) migrator with a blanket try/catch and defensive per-field reads"

key-files:
  created:
    - src/lib/engines.ts
    - src/lib/engines.test.ts
    - src/stores/migrations.ts
    - src/stores/migrations.test.ts
  modified:
    - src/test/setup.ts
    - src/lib/languages.test.ts

key-decisions:
  - "clampSpeedForEngine takes a single speed value, keeping D-30 satisfied by construction — callers apply it to only the language in view, never sweeping all nine"
  - "Migrator gated on `version >= 2` (legacy path is anything below 2) because the v1.0 store never set `version`, so the stored literal is 0"
  - "Migrator returns freshly built objects only; DEFAULT_PERSISTED_V2 and its nested maps are never handed out by reference"
  - "v2 pass-through re-derives every field rather than spreading the payload, which makes the function idempotent and drops unknown slices"
  - "speeds copies only finite numeric entries, so the Record<string, number> type is not a lie"
  - "Non-finite speed falls back to 1.0 rather than propagating NaN into synthesis"

patterns-established:
  - "Engine capability lookups go through src/lib/engines.ts, never through inline literals in components"
  - "ENGINE_LANGUAGES uses the sentinel 'all' so adding a 10th app language needs no edit for google/kokoro"
  - "Cross-module drift guard: engines.test.ts asserts every SUPERTONIC_LANGUAGES code exists in LANGUAGES"
  - "Hostile-input table-driven tests (undefined/null/{}/array/string/number/throwing-Proxy) for any parser of persisted data"

# This plan delivers the pure logic for four requirements but completes none of them:
# every one is also owned by a later plan and none is user-observable yet.
# Recorded as Partial in REQUIREMENTS.md traceability rather than checked off.
requirements-completed: []
requirements-advanced: [ENG-02, UI-03, UI-04, STATE-01]

# Metrics
duration: 6min
completed: 2026-07-25
---

# Phase 2 Plan 01: Frontend Wave 0 Foundations Summary

**Registered jest-dom for vitest (unblocking every component test in the repo), added the per-engine capability table with the D-23 speed clamp and D-16 streaming thresholds, and added a pure never-throwing Zustand v0→v2 migrator that renames `engine: "offline"` to `"kokoro"` and forks the flat voice map into per-engine buckets.**

## Performance

- **Duration:** 6 min
- **Started:** 2026-07-25T11:59:13Z
- **Completed:** 2026-07-25T12:05:22Z
- **Tasks:** 3
- **Files modified:** 6 (4 created, 2 modified)

## Accomplishments

- **Killed the component-test blocker.** `@testing-library/jest-dom` and `@testing-library/react` were installed but never imported anywhere, so `toBeInTheDocument()` did not exist. Verified the fix with a throwaway probe test (matcher resolves, `toBeVisible` is a function) before deleting the probe.
- **`src/lib/engines.ts`** is now the single source of per-engine truth: `EngineId`, `ENGINE_LABELS` (D-24's `Supertonic 3 (Offline)`), `ENGINE_LANGUAGES`/`engineSupportsLanguage` (ENG-02 — 7 languages, zh/th excluded), `SPEED_RANGE`/`SPEED_OPTIONS`/`clampSpeedForEngine` (UI-03/D-23 — 0.7 floor, and 0.7 is selectable), `STREAMING_THRESHOLD_CHARS` (D-16), `SHORT_LANGUAGE_NAME` (UI-04/D-21), `isOfflineEngine`.
- **`src/stores/migrations.ts`** implements STATE-01 as a pure, total function proven against 47 assertions including `undefined`, `null`, `{}`, arrays, primitives, an unknown engine string, corrupt v2 buckets, and a `Proxy` whose getters throw.
- **Test count went from 33 to 104** frontend assertions; `npx tsc --noEmit` clean; `cargo test --lib` still 25/25.

## Task Commits

1. **Task 1: Register jest-dom matchers in the vitest setup file** — `a86b625` (test)
2. **Task 2: Create src/lib/engines.ts — the per-engine capability table** — `652fdf4` (feat, TDD: test written first and observed failing, then implementation)
3. **Task 3: Create src/stores/migrations.ts — the pure, total v0→v2 migrator** — `f3ab680` (feat, TDD: test written first and observed failing, then implementation)

_Both TDD tasks were committed as a single feat commit each — the RED phase was observed (module-not-found on the test run) but the failing test was not committed separately, since committing a test that references a nonexistent module would leave the tree red at that commit._

## Files Created/Modified

- `src/test/setup.ts` — added `import "@testing-library/jest-dom/vitest";` as line 1; the existing `localStorage` stub is untouched below it
- `src/lib/engines.ts` — per-engine capability table (new)
- `src/lib/engines.test.ts` — 24 tests for ENG-02, UI-03, UI-04, D-16, D-24 (new)
- `src/stores/migrations.ts` — pure total `migrateAppState` (new)
- `src/stores/migrations.test.ts` — 47 tests for STATE-01 incl. hostile inputs and idempotence (new)
- `src/lib/languages.test.ts` — stale assertion fixed (see Deviations)

## Decisions Made

- **`clampSpeedForEngine` stays a single-value function.** D-30 (added after this plan was drafted) says the rewrite touches only the language currently in view. A per-value clamp satisfies that by construction — there is no all-languages sweep anywhere in this module, and the JSDoc states the constraint explicitly so plans 02-07/02-11 do not introduce one.
- **Legacy gate is `version >= 2`, not `version === 1`.** The v1.0 store never passed `version` to `persist`, so zustand defaulted it and every write was `{"state":…,"version":0}`. An equality check against 1 would never fire for a real user.
- **The migrator returns only freshly constructed objects.** The research example's `catch { return DEFAULT_PERSISTED_V2; }` hands out the module-level singleton, so a caller mutating the result would corrupt the default for the rest of the session. Replaced with a `freshDefaults()` factory, and there is an explicit test that mutating one result cannot affect the next.
- **The v2 pass-through re-derives every field instead of spreading the payload.** The research example's `{ ...DEFAULT, ...p, selectedVoices }` would carry `speeds` through by reference, skip the field guards, and drag along any unknown slice. Re-deriving is what makes idempotence real and is covered by a "does not carry unknown keys through" test.
- **`speeds` copies only finite numeric entries.** `PersistedV2.speeds` is typed `Record<string, number>`; passing `{en: "fast"}` straight through would make that type a lie and could reach synthesis. Slightly stronger than the plan's literal "plain non-array object" guard, in the same defensive spirit.
- **Non-finite speed clamps to 1.0**, so a missing `speeds[lang]` read as `undefined` cannot produce `NaN` playback rate.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Fixed a stale assertion in `src/lib/languages.test.ts`**

- **Found during:** Task 1 (running the task's own verify command)
- **Issue:** `languages.test.ts` asserted `expect(LANGUAGES).toHaveLength(2)`, but commit `0256f9d fix(01): add 7 languages and fix default language key mismatch` grew `LANGUAGES` from 2 to 9 entries without updating the test. The suite was already red before this plan started. This blocked Task 1's `<automated>` verify (`npx vitest run src/stores src/lib`) and the plan-level verification, both of which require exit 0.
- **Fix:** Updated the count to 9 and added a companion assertion pinning the exact nine codes in order, so the next language change fails loudly with a useful diff rather than a bare count mismatch.
- **Files modified:** `src/lib/languages.test.ts`
- **Verification:** `npx vitest run src/stores src/lib` exits 0 (was 1 failed / 31 passed, now 33 passed)
- **Committed in:** `a86b625` (Task 1 commit)

**2. [Rule 3 - Blocking] Reworded two JSDoc comments in `migrations.ts` to satisfy literal grep criteria**

- **Found during:** Task 3 (checking acceptance criteria)
- **Issue:** Two acceptance criteria are literal greps — `grep -c 'version === 1'` must be 0 and the file must contain no `localStorage` reference. My prose comments explaining *why* the gate is not `version === 1` and *why* the function is pure ("without touching `localStorage`") tripped both greps. The code itself was already compliant; only the comments matched.
- **Fix:** Reworded to "never on an equality check against 1" and "no browser storage of its own". Meaning preserved, greps clean.
- **Files modified:** `src/stores/migrations.ts`
- **Verification:** all three counts now 0; 47 tests still pass; `tsc --noEmit` clean
- **Committed in:** `f3ab680` (Task 3 commit)

---

**Total deviations:** 2 auto-fixed (both Rule 3 - blocking)
**Impact on plan:** Deviation 1 adds a sixth file to the plan's `files_modified` list of five. The plan's verification clause "`git diff --name-only` lists only the five files" is therefore not literally met — but its intent (no existing component or store *behaviour* changed) holds: `src/stores/appStore.ts` and `src/components/` are byte-identical to their pre-plan state, confirmed by `git diff --name-only 8b463b0 HEAD -- src/stores/appStore.ts src/components/` returning empty. The sixth file is a test-only assertion fix that was required for the plan's own verify command to pass. No scope creep.

## Issues Encountered

None beyond the two deviations above. Both TDD cycles behaved as expected: the RED run failed on module resolution, the GREEN run passed on first implementation, and no refactor pass was needed.

## Verification Evidence

| Check | Result |
|-------|--------|
| `npx vitest run src/stores src/lib` | 6 files, **104 passed** |
| `npm test` (full frontend suite) | 6 files, **104 passed** |
| `npx tsc --noEmit` | exit 0, no output |
| `cd src-tauri && cargo test --lib` | **25 passed**, 0 failed (no Rust file touched) |
| `grep -q '@testing-library/jest-dom/vitest' src/test/setup.ts` | exit 0 |
| jest-dom probe (`toBeInTheDocument` + `toBeVisible`) | passed, probe file removed |
| `src/stores/appStore.ts` + `src/components/` unchanged | confirmed, 0 files in diff |
| `grep -c 'version === 1'` / `localStorage` / `useAppStore` in migrations.ts | 0 / 0 / 0 |

## Next Phase Readiness

**Ready.** Three Wave 0 gaps from `02-VALIDATION.md` are closed:

- jest-dom blocker — **closed** (was the hard blocker for `02-09`'s `QualityIndicator.test.tsx`, the repo's first component test)
- `src/lib/engines.ts` + tests — **closed**
- `src/stores/migrations.ts` + tests — **closed**

`wave_0_complete` in `02-VALIDATION.md` stays `false`: the remaining gaps belong to other plans (`02-03` adds `tempfile` + manifest fixtures, `02-04` adds the D-17 listen harness, `02-05` builds the `.tar.bz2` fixture and HTTP double, and `src/stores/appStore.test.ts` still needs its v2 update).

**Notes for downstream plans:**

- **02-07 (appStore v2):** import `migrateAppState` and pass it to `persist` as `{ version: 2, migrate: migrateAppState }`. Also add `onRehydrateStorage: () => (_s, err) => { if (err) console.error(...) }` per research Pitfall 2 — the migrator cannot throw, but a storage-level failure should not stay silent. Remember `partialize` must emit `lastSupertonicVoice` or STATE-02 regresses. `appStore.test.ts` currently asserts `setEngine("offline")` and a flat `selectedVoices`; both break under v2.
- **02-11 (speed selector):** use `SPEED_OPTIONS[engine]` and apply `clampSpeedForEngine` to the **current language only** (D-30). The existing `disabled={!hasApiKey}` bug becomes `disabled = engine === "google" && !hasApiKey` per UI-SPEC §6.
- **02-09 (QualityIndicator):** use `engineSupportsLanguage` and `SHORT_LANGUAGE_NAME`, not `LANGUAGES[].displayName` (which reads "Chinese (Mandarin)").
- **02-12:** `STREAMING_THRESHOLD_CHARS.supertonic = 60` is explicitly marked PROVISIONAL in JSDoc with its RTF derivation; replace it with the measured value.
- `EngineSelector.tsx` and `SpeedSelector.tsx` were deliberately **not** touched — plans 02-09 and 02-11 own them, so `ENGINE_LABELS` is currently exported but still duplicated inside `EngineSelector.tsx` until 02-11 lands.

## Known Stubs

None. `STREAMING_THRESHOLD_CHARS.supertonic = 60` is a *provisional measured-value placeholder*, not a stub — it is a real working number derived from Phase 1's RTF, documented as provisional in JSDoc, and scheduled for replacement with an in-app measurement by plan 02-12 (D-16). Nothing in this plan renders empty data to the UI; all six files are pure logic or tests.

## Self-Check: PASSED

- All 4 created files and 2 modified files exist on disk (verified with `[ -f ]`)
- All 3 task commits exist in git history (`a86b625`, `652fdf4`, `f3ab680`)
- No stub/TODO/FIXME/placeholder markers in `engines.ts` or `migrations.ts`
- `src/test/setup.ts` line 1 is the jest-dom import; the `localStorage` stub is still present below it
- Every test/typecheck figure quoted in the Verification Evidence table was captured from an actual command run in this session

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-25*
