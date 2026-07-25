---
phase: 02-engine-management-model-manager
plan: 07
subsystem: state
tags: [zustand, persist, migration, per-engine-voice-memory, speed-clamp, vitest]

# Dependency graph
requires:
  - phase: 02-engine-management-model-manager
    plan: 01
    provides: "src/lib/engines.ts (EngineId, clampSpeedForEngine) and src/stores/migrations.ts (pure total migrateAppState + DEFAULT_PERSISTED_V2)"
provides:
  - "appStore v2: engine widened to EngineId, selectedVoices nested per engine per language, lastSupertonicVoice carry-over seed + getVoiceFor read path"
  - "persist wired with version: 2, migrate: migrateAppState, onRehydrateStorage error logger, and a partialize that emits lastSupertonicVoice and excludes the download slice"
  - "a non-persisted download slice (downloadState/downloadedBytes/totalBytes/downloadError/showModelManager) with setDownloadState/setDownloadProgress/setDownloadError/resetDownload/setShowModelManager"
  - "D-23 + D-30 speed clamp applied on setEngine and setSelectedLanguage, to the language in view only"
  - "49 tests in appStore.test.ts (was 14), including an 11-test STATE-01/STATE-02 hydration round-trip block that runs the real zustand persist path"
affects:
  - 02-08-download-commands-and-progress
  - 02-09-VoiceSelector-supertonic
  - 02-10-SpeedSelector-and-QualityIndicator
  - 02-11-EngineSelector-and-model-manager
  - 02-12-useTts-engine-wiring
  - 02-14-manual-upgrade-and-GUI-verification

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Zustand persist version/migrate pair — the first in this codebase"
    - "Non-persisted UI slice living in the same store, kept out of storage by partialize rather than by a separate store"
    - "Store-level getVoiceFor returns undefined for 'nothing remembered' so the voice catalogue stays in the components"
    - "Hydration tested through useAppStore.persist.rehydrate() against a byte-accurate legacy payload, with the pure migrator deliberately unmocked"

key-files:
  created: []
  modified:
    - src/stores/appStore.ts
    - src/stores/appStore.test.ts
    - .planning/REQUIREMENTS.md

key-decisions:
  - "Initial persisted state comes from DEFAULT_PERSISTED_V2 through a freshPersistedDefaults() copy — the values stay single-sourced but the migrator's singleton nested maps are never handed to the store"
  - "setSpeedForLanguage stays unclamped write-through; only setEngine and setSelectedLanguage clamp, and only for the one language in view (D-30)"
  - "getVoiceFor(engine, lang) reads the requested engine's bucket, not the active one, so a component can inspect a non-active engine's memory"
  - "lastSupertonicVoice absent from a stored payload is correct, not a partialize bug: JSON.stringify drops undefined"
  - "DownloadError.kind stays a plain string — 02-08 owns the DownloadEvent::Failed { kind } contract and should not be pre-empted by a union here"

requirements-completed: []
requirements-advanced: [STATE-01, STATE-02, UI-05]

# Metrics
duration: 13min
completed: 2026-07-25
---

# Phase 2 Plan 07: appStore v2 Wiring Summary

**Wired zustand `persist` to `version: 2` + the pure `migrateAppState`, nested `selectedVoices` per engine so Kokoro and Supertonic voice choices for the same language coexist, added D-20's `lastSupertonicVoice` carry-over and a deliberately non-persisted download slice, and proved a byte-accurate v1.0 payload rehydrates to `engine: "kokoro"` with both voice buckets populated.**

## Performance

- **Duration:** 13 min
- **Started:** 2026-07-25T14:14:22Z
- **Completed:** 2026-07-25T14:27Z
- **Tasks:** 2
- **Files modified:** 3 (0 created; 2 source/test + 1 planning doc)

## Accomplishments

- **`persist` now has a version/migrate pair** — the first in this codebase. `version: 2`, `migrate: migrateAppState`, plus `onRehydrateStorage: () => (_s, err) => { if (err) console.error(...) }` so the one remaining silent path (a storage-level failure, not a migrator throw) becomes a logged one.
- **`selectedVoices` is `Record<EngineId, Record<string, string>>`** and `setSelectedVoiceForLanguage` writes only the active engine's bucket. UI-05's no-overwrite case is asserted in both directions (Kokoro→Supertonic and Supertonic→Kokoro→Supertonic).
- **D-20's carry-over is in the store, the catalogue is not.** `getVoiceFor(engine, lang)` returns the stored value, then falls back to `lastSupertonicVoice` for Supertonic only, then `undefined` — so the first-in-list fallback stays in the components and the store imports no voice catalogue (verified by grep: 0 hits).
- **D-23 + D-30 hold by construction.** `setEngine` and `setSelectedLanguage` each read exactly one `speeds[lang]` entry and rewrite at most that one. There is no loop over languages anywhere in the file. `speeds.ja` 0.5 → 0.7 while `speeds.en` stays 0.5 is an explicit test.
- **A live download cannot become a phantom.** The five download fields are absent from `partialize`, asserted by reading the raw localStorage payload's key list after `setDownloadProgress(55_000_000, 123_000_000)` and `setShowModelManager(true)`.
- **STATE-01 is now an automated test, not a manual note.** The exact payload 02-RESEARCH §Pitfall 2 prescribes writing by hand is installed into `localStorage` and pushed through `useAppStore.persist.rehydrate()`, which runs the real `migrate` → `merge` → `set` → `setItem` chain. `migrateAppState` is not mocked.
- **Test count 14 → 49 in `appStore.test.ts`** (frontend suite 118 → 154). The suite is green; `npm test` is `vitest run` only and is not gated on `tsc`.

## Task Commits

1. **Task 1: Reshape appStore to the v2 persisted shape with per-engine voice memory** — `3ab94e5` (feat, TDD: 38 tests written first and observed failing 18/38, then implementation)
2. **Task 2: Add a hydration round-trip test proving STATE-01 end to end** — `240a5b4` (test)

_Task 1 followed the same convention as 02-01: the RED run was observed but not committed separately, since a commit whose tests reference not-yet-existing actions would leave the tree red. Task 2's RED could not be produced that way (Task 1 had already delivered the wiring), so non-vacuity was proven differently — see Verification Evidence._

## Files Created/Modified

- `src/stores/appStore.ts` — rewritten to the v2 shape (43 → 209 net-changed lines)
- `src/stores/appStore.test.ts` — v1 assertions updated (not deleted), 14 → 49 tests across four `describe` blocks
- `.planning/REQUIREMENTS.md` — STATE-01/STATE-02/UI-05 traceability rows moved to `Partial (…)` per the Wave-1 convention

## The `tsc --noEmit` Punch List (expected, owned by 02-09/02-10/02-12)

`npx tsc --noEmit` was **clean before this plan** and is now **exit 2 with 10 errors in 4 files**. This was reviewed and accepted when the plan was drafted: those components still read the flat `selectedVoices` and still compare against the retired `"offline"` literal. **Do not fix them here.** Verbatim output:

```
src/components/EngineSelector.tsx(20,75): error TS2345: Argument of type '"google" | "offline"' is not assignable to parameter of type 'EngineId'.
  Type '"offline"' is not assignable to type 'EngineId'.
src/components/QualityIndicator.tsx(9,7): error TS2367: This comparison appears to be unintentional because the types 'EngineId' and '"offline"' have no overlap.
src/components/VoiceSelector.tsx(26,21): error TS2367: This comparison appears to be unintentional because the types 'EngineId' and '"offline"' have no overlap.
src/components/VoiceSelector.tsx(48,32): error TS7053: Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'Record<EngineId, Record<string, string>>'.
  No index signature with a parameter of type 'string' was found on type 'Record<EngineId, Record<string, string>>'.
src/components/VoiceSelector.tsx(59,32): error TS7053: Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'Record<EngineId, Record<string, string>>'.
  No index signature with a parameter of type 'string' was found on type 'Record<EngineId, Record<string, string>>'.
src/components/VoiceSelector.tsx(69,24): error TS7053: Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'Record<EngineId, Record<string, string>>'.
  No index signature with a parameter of type 'string' was found on type 'Record<EngineId, Record<string, string>>'.
src/components/VoiceSelector.tsx(148,22): error TS7053: Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'Record<EngineId, Record<string, string>>'.
  No index signature with a parameter of type 'string' was found on type 'Record<EngineId, Record<string, string>>'.
src/hooks/useTts.ts(67,28): error TS7053: Element implicitly has an 'any' type because expression of type 'string' can't be used to index type 'Record<EngineId, Record<string, string>>'.
  No index signature with a parameter of type 'string' was found on type 'Record<EngineId, Record<string, string>>'.
src/hooks/useTts.ts(79,11): error TS2367: This comparison appears to be unintentional because the types 'EngineId' and '"offline"' have no overlap.
src/hooks/useTts.ts(141,11): error TS2367: This comparison appears to be unintentional because the types 'EngineId' and '"offline"' have no overlap.
```

**Punch list by owner:**

| File | Errors | Nature | Owner |
|------|--------|--------|-------|
| `src/components/EngineSelector.tsx` | 1 (line 20) | its local 2-entry union is passed to `setEngine`; must use `ENGINE_IDS`/`ENGINE_LABELS` from `src/lib/engines.ts` and offer three options | 02-11 (UI-01/D-24) |
| `src/components/QualityIndicator.tsx` | 1 (line 9) | `engine === "offline"` → `"kokoro"`, and the gap strip needs `engineSupportsLanguage` + `SHORT_LANGUAGE_NAME` | 02-10 (UI-04/D-21) |
| `src/components/VoiceSelector.tsx` | 5 (lines 26, 48, 59, 69, 148) | one retired `"offline"` comparison + four flat-map indexings; should become `getVoiceFor(engine, lang)` reads with the first-in-list fallback and `setSelectedVoiceForLanguage` writes | 02-09 (UI-02/UI-05/D-20) |
| `src/hooks/useTts.ts` | 3 (lines 67, 79, 141) | one flat-map indexing + two retired `"offline"` comparisons; also still calls the pre-02-06 Rust signatures | 02-12 |
| `src/components/SpeedSelector.tsx` | **0** | predicted by the plan but does not error: it only touches `speeds[lang]`/`setSpeedForLanguage`, whose shapes are unchanged. Its 02-10 work (`SPEED_OPTIONS[engine]`, the `disabled={!hasApiKey}` bug) is still outstanding, just not surfaced by `tsc` | 02-10 |
| `src/components/SettingsDialog.tsx` | **0** | `setCachedVoicesList` is unchanged | 02-11 (D-25 section) |

Every error is one of exactly two mechanical shapes — a retired `"offline"` literal, or indexing the now-nested `selectedVoices` with a bare `string`. None indicates a store design problem.

## Decisions Made

- **`freshPersistedDefaults()` instead of a bare `...DEFAULT_PERSISTED_V2` spread.** The plan said to spread the constant so defaults live in one place. Spreading it verbatim would have made the store's initial `selectedVoices` **the same object** as the migrator's module-level singleton — exactly the hazard 02-01 removed from its own `catch` path. The helper keeps values single-sourced while copying every nested container, so no future mutating action can corrupt the migrator's fallback mid-session.
- **`setSpeedForLanguage` is not clamped.** Per the plan: the option list handed to the `Select` is already engine-correct (02-10), and clamping on write would silently rewrite a legitimate Kokoro `0.5`. There is a test pinning this.
- **`getVoiceFor` reads the *requested* engine, not the active one.** Needed by 02-09/02-12, which will want to look at a non-active engine's memory when the user switches. Asserted for all three engines.
- **`DownloadState` is exactly the plan's six-member union.** D-29's visible `Extracting…` state maps onto `"installing"`; adding a seventh member would pre-empt 02-08, which owns the Rust→JS event contract.
- **`DownloadError.kind` stays `string`.** 02-05 established the `network:`/`disk:`/`integrity:`/`extract:`/`cancelled` prefixes and 02-08 maps them onto `DownloadEvent::Failed { kind }`. Narrowing to a union here would fork that contract in two places.
- **Absent `lastSupertonicVoice` in storage is correct.** `JSON.stringify` omits `undefined`, so a user who has never picked a Supertonic voice has no such key. The test asserts absence before a write and presence with the right value after — rather than asserting the key always exists, which would have been a false requirement.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] A test asserted `lastSupertonicVoice` is always a storage key**

- **Found during:** Task 2 (first run of the new persistence block)
- **Issue:** The plan's behavior list implies `partialize` output always carries `lastSupertonicVoice`. It does not, and should not: the field is `string | undefined`, and `JSON.stringify` drops `undefined` values entirely. My first version of the "no download field reaches storage" test asserted `keys` contains `lastSupertonicVoice` immediately after rehydrating a v1.0 payload (which has no Supertonic history), so it failed — the store was right and the assertion was wrong.
- **Fix:** Split the concern. The exclusion test now only asserts the download fields are absent and the five always-present persisted fields are there. A new dedicated test asserts the key is **absent** before any Supertonic voice is chosen and **present with the correct value** after, with a comment recording why absence is correct. This is a stronger check than the original: it would still catch `lastSupertonicVoice` being dropped from `partialize`.
- **Files modified:** `src/stores/appStore.test.ts`
- **Verification:** `npx vitest run src/stores` → 96 passed (49 + 47)
- **Committed in:** `240a5b4` (Task 2 commit)

**2. [Rule 3 - Blocking] Task 2 could not produce a conventional TDD RED, so non-vacuity was proven by temporary unwiring**

- **Found during:** Task 2
- **Issue:** Task 2 is marked `tdd="true"`, but the wiring it tests (`version: 2` + `migrate`) was delivered by Task 1. Writing the tests produced an immediate GREEN, which leaves no evidence the tests can fail — the exact failure mode that would make a STATE-01 regression invisible later.
- **Fix:** Temporarily deleted the `migrate: migrateAppState` line, re-ran the suite, and confirmed **5 of the 11 new tests fail** (the three STATE-01 assertions, the corrupt-payload case — which then trips zustand's own `console.error` about a missing migrate function — and the actions-survive-merge case). Restored the line from a scratchpad backup and confirmed `git diff` against the Task 1 commit is empty before proceeding.
- **Files modified:** none permanently (`src/stores/appStore.ts` was restored byte-identically)
- **Verification:** `git diff --stat src/stores/appStore.ts` empty after restore; `npx vitest run src/stores` → 96 passed
- **Committed in:** n/a (no lasting change; the evidence is recorded here)

---

**Total deviations:** 2 auto-fixed (1 × Rule 1, 1 × Rule 3). No Rule 4 architectural decisions were needed.
**Impact on plan:** none on scope. `git diff --name-only` over the two task commits lists exactly `src/stores/appStore.ts` and `src/stores/appStore.test.ts`, as the plan's verification requires. `.planning/REQUIREMENTS.md` changes in the metadata commit, per the standard executor flow.

## Issues Encountered

**Not an issue, but worth recording for 02-14:** the migration write-back happens on rehydration itself, not on the next user action. Zustand calls `setItem()` immediately after a successful `migrate`, so a v1.0 user's `localStorage` is upgraded to `{"version":2,...}` the instant the app boots — before they click anything. This is good (the window in which a crash could leave a stale payload is essentially zero) but it means the manual upgrade test in 02-14 gets **one** shot per installed payload: once the app has launched, the v1.0 payload is gone and re-testing needs it re-installed by hand via devtools.

## Verification Evidence

| Check | Result |
|-------|--------|
| `npx vitest run src/stores/appStore.test.ts` (Task 1 RED, pre-implementation) | **18 failed / 20 passed (38)** — the intended red |
| `npx vitest run src/stores/appStore.test.ts` (Task 1 GREEN) | **38 passed** |
| `npx vitest run src/stores` (after Task 2) | 2 files, **96 passed** (appStore 49 + migrations 47) |
| `npx vitest run src/stores src/lib` | exit 0 |
| `npm test` (full frontend suite) | 7 files, **154 passed** (was 118 at plan start) |
| Task 2 non-vacuity: `migrate` line deleted | **5 of 11 persistence tests fail**, then restored; `git diff` empty |
| `npx tsc --noEmit` | exit 2, **10 errors in 4 files** — expected, captured verbatim above |
| `git diff --name-only <02-06 head> HEAD` | exactly `src/stores/appStore.ts`, `src/stores/appStore.test.ts` |
| `grep -q 'version: 2'` | present |
| `grep -q 'migrate: migrateAppState'` | present |
| `grep -q 'lastSupertonicVoice: s.lastSupertonicVoice'` | present (inside `partialize`) |
| `grep -q 'onRehydrateStorage'` | present |
| `grep -q 'selectedVoices: Record<EngineId, Record<string, string>>'` | present |
| `grep -q 'clampSpeedForEngine'` / `getVoiceFor` | present / present |
| `grep -c 'downloadState: s.downloadState'` | **0** — download slice is not in `partialize` |
| `grep -c '"offline"'` in `appStore.ts` | **0** |
| `grep -c 'supertonicVoices\|offline-voices'` in `appStore.ts` | **0** — no voice catalogue import |
| `grep -q 'setEngine switches'` in the test file | present (now asserting `kokoro`/`supertonic`, updated not deleted) |
| Persistence describe block test count | **11** (plan required ≥ 8) |
| `appStore.test.ts` total tests | **49** (plan required ≥ 24) |

No Rust file was touched, so `cargo` was not re-run.

## Next Phase Readiness

**Ready.** The Wave-0 gap "`src/stores/appStore.test.ts` still needs its v2 update" from `02-VALIDATION.md` is now closed.

**Notes for downstream plans:**

- **02-09 (`VoiceSelector`):** read with `getVoiceFor(engine, selectedLanguage)` and treat `undefined` as "use the first voice in the list" — the store deliberately does not know the catalogue. Write with `setSelectedVoiceForLanguage(lang, voice)`, which infers the bucket from the active engine, so do **not** pass an engine. Remember D-20's seed is only written on a Supertonic write. Supertonic voice ids are `voice.id` (`SUPERTONIC_VOICES` is in **display** order, so the array index is not a sid), stringified for the store's `Record<string, string>`.
- **02-10 (`SpeedSelector` / `QualityIndicator`):** the store already clamps on `setEngine` and `setSelectedLanguage`; do **not** add a third clamp site, and specifically do not clamp inside a `useEffect` over all languages (D-30). `SpeedSelector` currently produces no `tsc` error, so its work will not announce itself — the two outstanding items are `SPEED_OPTIONS[engine]` and `disabled = engine === "google" && !hasApiKey`.
- **02-11 (`EngineSelector` / Model Manager):** `ENGINE_LABELS` is already exported from `src/lib/engines.ts`; delete the local duplicate. The store's `showModelManager` + download slice are ready to drive the dialog, and `resetDownload()` is the dismiss path. `setEngine` does **not** check whether a model is installed or release the resident engine — D-01/D-11/D-13 sequencing lives in the component/hook layer, deliberately, so the store stays synchronous and testable.
- **02-12 (`useTts`):** `selectedVoices[lang]` becomes `getVoiceFor(engine, lang)`. This file also still calls the pre-02-06 Rust signatures (`synthesize` gained `app`/`lang`/`slot`, `synthesize_streaming` gained `app`/`lang`/`engine`/`slot`), which `tsc` does not flag because `src/lib/tauri.ts` wraps `invoke` untyped — those are a separate, invisible part of the same punch list.
- **02-14 (manual verification):** see Issues Encountered — the v1.0 payload is consumed on first launch, so re-testing the upgrade needs it reinstalled via devtools each time. Suggested fixture, verbatim from `appStore.test.ts`:
  `localStorage.setItem("tts-app-storage", '{"state":{"selectedLanguage":"ja","speeds":{"ja":1.5},"selectedVoices":{"en":"en-US-Neural2-A","ja":"37"},"cachedVoicesList":[],"engine":"offline"},"version":0}')`

**Observation, not acted on:** `.planning/REQUIREMENTS.md`'s UI-02 row says "per-engine voice memory is 02-14". That is a stale cross-reference — per-engine voice memory is this plan (02-07) plus 02-09's wiring. Left unedited to avoid churning another plan's row; flagged here so it can be corrected by whoever owns that row next.

## Known Stubs

None. Every field and action in the store is fully implemented and exercised by a test. The download slice holds real state that no component reads **yet** — that is a wiring gap owned by 02-08/02-11, not a stub: nothing renders a placeholder or a hardcoded empty value, and the slice's defaults are the honest "no download in progress" truth on a fresh launch.

## Self-Check: PASSED

- `src/stores/appStore.ts` and `src/stores/appStore.test.ts` exist on disk (verified with `[ -f ]`)
- Both task commits exist in git history: `3ab94e5`, `240a5b4` (verified with `git log --oneline --all | grep`)
- `git diff --name-only d51c313 HEAD` returns exactly the two files the plan authorises
- Working tree clean for `src/` before the metadata commit
- Every figure in the Verification Evidence table was captured from a command actually run in this session; the `tsc` block is copy-pasted output, not reconstructed
- No `TODO`/`FIXME`/`placeholder` marker in either file

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-25*
