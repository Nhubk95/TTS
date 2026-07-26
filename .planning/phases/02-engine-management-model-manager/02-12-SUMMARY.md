---
phase: 02-engine-management-model-manager
plan: 12
subsystem: ui
tags: [engine-selection, deferred-commit, release-on-switch, streaming-threshold, D-01, D-03, D-04, D-11, D-12, D-13, D-14, D-16, D-24, ENG-01, ENG-04, UI-01, UI-05]

# Dependency graph
requires:
  - phase: 02-engine-management-model-manager
    plan: 06
    provides: "the Rust signatures this plan calls — synthesize(+lang), synthesize_streaming(+lang,+engine), release_offline_engine"
  - phase: 02-engine-management-model-manager
    plan: 07
    provides: "appStore v2 — EngineId union, getVoiceFor, setShowModelManager, setEngine's speed clamp"
  - phase: 02-engine-management-model-manager
    plan: 09
    provides: "VoiceSelector reading per-engine memory, and D-20's read-only seed contract"
  - phase: 02-engine-management-model-manager
    plan: 11
    provides: "the modelManager controller, ModelManagerDialog, and an additively-extended tauri.ts"
provides:
  - "src/lib/tauri.ts — synthesize/synthesizeStreaming on the 02-06 argument sets, plus releaseOfflineEngine"
  - "src/hooks/useTts.ts — three-engine play path, per-engine streaming threshold, D-14 load-failure routing, exported stopActiveStream"
  - "src/hooks/useEngineSelection.ts — selectEngineTo (the orchestration) + useEngineSelection (the hook that also owns D-03's auto-switch)"
  - "src/lib/modelManager.ts — onInstalled(listener) install subscription with unsubscribe"
  - "src/components/EngineSelector.tsx — three undecorated options with a deferred Supertonic commit"
affects:
  - "02-13 (D-16's real threshold measurement: the lookup is wired, the number is untouched at supertonic: 60)"
  - "02-14 (manual GUI pass: selector -> prompt -> download -> auto-switch, and the airplane-mode/RSS runs)"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "The engine-switch orchestration is a plain async module function (selectEngineTo); the hook is a thin wrapper, so a second UI entry point can reuse the path without acquiring a second install subscription"
    - "A base-ui Select commits a value under jsdom via keyboard only: data-highlighted tracks the cursor, Enter commits; pointer events are ignored"
    - "Every Rust error fragment matched in the frontend carries a comment naming the .rs file that formats it"

key-files:
  created:
    - src/hooks/useEngineSelection.ts
    - src/hooks/useEngineSelection.test.ts
    - src/hooks/useTts.test.ts
    - src/lib/tauri.test.ts
    - src/components/EngineSelector.test.tsx
  modified:
    - src/lib/tauri.ts
    - src/hooks/useTts.ts
    - src/lib/modelManager.ts
    - src/lib/engines.ts
    - src/components/EngineSelector.tsx
    - src/components/QualityIndicator.tsx
    - src/components/QualityIndicator.test.tsx
    - .planning/REQUIREMENTS.md
    - .planning/phases/02-engine-management-model-manager/deferred-items.md

key-decisions:
  - "selectEngine was extracted to a module-level selectEngineTo so QualityIndicator's Switch to Kokoro reuses the release path without mounting a second onInstalled subscriber — two subscribers would fire D-03's toast twice"
  - "stopActiveStream is exported from useTts because stopAudio cannot reach the streaming queue: the queue schedules its own chunks, so a switch mid-stream would keep playing without it (D-12)"
  - "Missing Kokoro model file now routes to the reinstall copy — the v1.0 matcher looked for strings Rust never emits, so the real error fell through to the generic fallback once loading became lazy"
  - "STREAMING_THRESHOLD_CHARS.supertonic is left at its provisional 60; D-16's measurement is 02-13's and the misattributing comment in engines.ts was corrected rather than acted on"
  - "The D-13 status gate runs BEFORE the D-11 release, so a failed gate leaves both the selection and the currently loaded engine untouched"

requirements-completed: []
requirements-partial: [ENG-01, ENG-04, ENG-05, UI-01, UI-05]

# Metrics
duration: 13min
completed: 2026-07-26
---

# Phase 2 Plan 12: Engine Selection and the Engine-Aware Play Path Summary

**The selector now offers three engines and cannot land in a broken state: choosing Supertonic verifies all seven model files through `model_status` before the value moves, a missing or partial model opens the Model Manager while the trigger keeps showing the previous engine, a completed install switches on its own and toasts `Supertonic ready`, and every switch — Google Cloud included, and the language-gap strip's one-click fix included — stops playback, aborts in-flight synthesis and releases the resident offline engine before committing. `npx tsc --noEmit` exits 0 with zero errors anywhere in `src/` for the first time since 02-07 widened the `EngineId` union.**

## Performance

- **Duration:** ~13 min (2026-07-26 09:10–09:23 UTC)
- **Tasks:** 2 (both TDD, both with committed REDs) + 2 deviation commits
- **Files:** 14 changed (5 created, 9 modified)
- **Frontend suite:** 292 → **337 passing**
- **`tsc --noEmit`:** 4 errors → **0**

## The headline: tsc is clean

| Error (present at plan start) | Cleared by |
|---|---|
| `EngineSelector.tsx(20,75)` — `"offline"` not assignable to `EngineId` | Task 2: the selector renders `ENGINE_IDS`/`ENGINE_LABELS` from `engines.ts`; the local two-entry map is gone |
| `useTts.ts(67,28)` — `string` cannot index `Record<EngineId, …>` | Task 1: the flat `selectedVoices[lang]` read became `getVoiceFor(engine, selectedLanguage)` |
| `useTts.ts(79,11)` — `EngineId` and `"offline"` have no overlap | Task 1: `isOfflineEngine(engine) && length >= STREAMING_THRESHOLD_CHARS[engine]` |
| `useTts.ts(141,11)` — same, in the error branch | Task 1: `if (isOfflineEngine(engine))` |

`grep -rn '"offline"' src` now finds the string only in `src/stores/migrations.ts` and its tests, which must keep accepting the legacy persisted value.

## What Was Built

**`src/lib/tauri.ts`** — `synthesize` carries `languageCode` **and** `lang` as two distinct keys, `synthesizeStreaming` carries `lang` and `engine`, and `releaseOfflineEngine()` is new. The comment on `synthesize` states the reason the two codes cannot collapse into one (`"cmn-CN".split("-")[0]` is `"cmn"`, not `"zh"`) and names 02-06's measurement: a missing bare code does not fail, it silently phonemizes as English. `src/lib/tauri.test.ts` asserts the invoke payloads directly, so a future refactor that drops a key fails loudly instead of shipping confidently-wrong phonemes.

**`src/hooks/useTts.ts`** — five changes and no more. The voice comes from `getVoiceFor(engine, selectedLanguage) ?? lang.defaultVoice`; a `hasLanguageGap` guard sits right after the language lookup (UI-04's disabled Play is not a boundary); the threshold is `STREAMING_THRESHOLD_CHARS[engine]`; both commands get the bare language code; and the offline error branch gained the D-14 arm. **No download-aware guard was added** — D-04 is explicit that Play runs on the active engine while a download is in flight, and `grep -c 'downloadState' src/hooks/useTts.ts` returns 0.

**`src/hooks/useEngineSelection.ts`** — `selectEngineTo(next)` runs, in order: no-op on the active engine → `stopAudio` + `stopActiveStream` + `stopSynthesis` + `setPlaybackState("idle")` (D-12) → `model_status` gate for Supertonic (D-13) → `releaseOfflineEngine()` (D-11) → `setEngine` (which also applies D-23/D-30's speed clamp). `useEngineSelection()` wraps it and owns D-03's `onInstalled` subscription. Nothing preloads: engines still load lazily on first Play (D-09/D-10).

**`src/lib/modelManager.ts`** — `onInstalled(listener)` returns an unsubscribe function; the `done` arm calls `resetDownload()` first, then every listener with `bytesOnDisk`. The controller still never calls `setEngine` itself, exactly as 02-11 left it — the auto-switch lives in the hook, so it works whether the download started from the selector or from Settings.

**`src/components/EngineSelector.tsx`** — three `SelectItem`s mapped from `ENGINE_IDS`, labels from `ENGINE_LABELS`, trigger className byte-identical to v1.0. No icon, chip, subtitle or install-state decoration, and no comparative copy: `grep -riE 'better|recommended|upgrade|higher quality'` over the selector and the hook returns nothing.

## Why the selector cannot flip and revert

The `Select` is fully controlled by the store value, and `selectEngineTo` is the only writer. Choosing Supertonic with no model calls `setShowModelManager(true)` and returns — the store never sees `supertonic`, so base-ui has no divergent internal selection to roll back and the trigger never flickers. `EngineSelector.test.tsx` drives a real keyboard selection of `Supertonic 3 (Offline)` with a hook that declines to commit and asserts the trigger still reads `Kokoro v1.0 (Offline)`.

The gate is also ordered ahead of the release. A `model_status` that reports `missing`, reports `partial`, **or rejects outright** returns before `releaseOfflineEngine()` is called, so a user who half-selects Supertonic keeps the engine they were using — the failure mode is a dialog, never a dead Play button. Four tests cover those branches, including `releaseMock` not having been called on the missing-model path.

## The error-copy drift 02-06 handed forward

`init_kokoro_from_dir` returns `Missing Kokoro model file: <path>`. `useTts` matched `"model not found"` / `"reinstalled"` — strings that message does not contain — so the real error fell through to `Offline speech generation failed. Try again or switch to Google Cloud.`, which tells a user to switch engines when the fix is to reinstall. 02-02 called it theoretical because `init_engine` only ran in the `setup` hook; 02-06 made loading lazy, which made it reachable.

Fixed by adding the real fragment to the reinstall arm, with a test that names the failure it prevents. The Supertonic siblings (`Missing Supertonic model file`, `Supertonic model directory not found at`) route to D-14's toast instead, because for a downloaded model "re-download" is the correct next action and for a bundled one it is not. Every fragment now carries a comment naming the `.rs` file that formats it.

**The mechanism is still substring matching.** 02-CONTEXT defers the structured-error refactor and 02-12's plan repeats the instruction verbatim, so it was not done; the fact is logged in `deferred-items.md` with `DownloadEvent.kind` named as the model to copy when it is time.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 — Missing critical functionality] `Switch to Kokoro` bypassed D-11 and D-12**

- **Found during:** Task 2, checking every `setEngine` call site
- **Issue:** `QualityIndicator`'s one-click language-gap fix called `setEngine("kokoro")` directly. That is an engine switch — a user-reachable second door that skipped the playback stop and the release-at-selection-time this plan exists to guarantee. Playback continues while the gap strip is showing (the strip depends on the selected language, not on playback), so a user could switch mid-audio and keep hearing the old engine.
- **Fix:** Extracted the orchestration to a module-level `selectEngineTo` and pointed the button at it. It is deliberately **not** the hook: mounting `useEngineSelection` in `QualityIndicator` would add a second `onInstalled` subscriber and fire D-03's `Supertonic ready` toast twice on every install. A regression test mounts the hook, calls `selectEngineTo` separately, dispatches a `done` event and asserts exactly one toast.
- **Files modified:** `src/hooks/useEngineSelection.ts`, `src/components/QualityIndicator.tsx`, `src/components/QualityIndicator.test.tsx`
- **Blast radius:** two of 02-10's tests read the engine synchronously after the click; the commit is now behind two awaits, so they became `await waitFor(...)`. No assertion was weakened or removed and the switch is still one click.
- **Commit:** `6d37b7c`

**2. [Rule 2 — Missing critical functionality] `stopAudio()` cannot stop a stream**

- **Found during:** Task 2, writing the D-12 sequence
- **Issue:** `AudioStreamQueue` schedules its own chunks; the module-level handle lives in `useTts` and `stopAudio()` only kills the one-shot source. A switch during streaming playback would abort the Rust side and release the engine while already-scheduled audio kept playing.
- **Fix:** Exported `stopActiveStream()` from `useTts` (its own stop path now uses it too) and called it between `stopAudio()` and `stopSynthesis()`. Pinned by the call-order assertion.
- **Files modified:** `src/hooks/useTts.ts`, `src/hooks/useEngineSelection.ts`
- **Commit:** `95ce695` (export) and `79784e7` (call site)

**3. [Rule 1 — Bug] A comment in `engines.ts` assigned D-16's measurement to this plan**

- **Found during:** final verification
- **Issue:** `STREAMING_THRESHOLD_CHARS`'s doc comment said "Plan 02-12 measures the real per-sentence latency … and updates this constant". D-16, 02-06's handoff and this plan's own brief all put that measurement in 02-13. Left alone, the next reader would have concluded the 60 was measured here.
- **Fix:** Corrected to 02-13 and recorded what 02-12 actually did (wired the lookup, left the number), plus 02-06's finding that `num_steps` carries no duration signal to infer it from.
- **Files modified:** `src/lib/engines.ts`
- **Commit:** `d4ae0be`

### Deliberate departures

**1. `QualityIndicator.tsx` / `.test.tsx` are two files beyond `files_modified`.** They are the deviation above. The alternative was logging a known bypass of the plan's headline invariant to `deferred-items.md`, which the success criterion "switching engines releases the previous one and stops any in-flight playback" does not survive.

**2. `src/lib/tauri.test.ts` is a fifth test file.** The plan's Task 1 offered two routes for covering the wrapper changes (hook tests, or a pure extracted helper). Both were taken: the hook tests cover which path Play takes, and this file covers what actually reaches `invoke` — which the hook tests cannot see, because they mock exactly that layer. No `shouldStream` helper was extracted; testing the hook directly proved straightforward, so `engines.ts` gained no new export.

**3. `EngineSelector.test.tsx` selects with the keyboard, not a click.** Probed before writing: `pointerDown`/`pointerUp`/`click` on a base-ui `SelectItem` all leave `onValueChange` uncalled under jsdom, while `data-highlighted` + `Enter` commits. `chooseOption(label)` encapsulates it and is the companion to 02-09's `openList()` — worth lifting for any future selector test that needs a real selection rather than just a list read.

**4. The "no decoration" assertion allows one svg on the selected item.** base-ui's `SelectItem` renders a check indicator on the active option; that is the shared primitive, identical for all three engines. The test asserts no svg on any *unselected* item, which is what catches a per-engine icon.

---

**Total deviations:** 3 auto-fixed (2 × Rule 2, 1 × Rule 1). 4 deliberate departures. No Rule 4 architectural decisions were needed.

## Decisions Made

**D-20's seed was not touched.** 02-09 asked 02-12 not to "fix" the read-only carry-over into a write-through, and `useTts` reads through `getVoiceFor` exactly like `VoiceSelector` does. A test drives Supertonic + `fr` with `lastSupertonicVoice: "3"`, asserts `"3"` reaches `synthesize`, and asserts `selectedVoices.supertonic.fr` is still `undefined` afterwards.

**The status gate precedes the release.** The plan specifies this order and the reason is worth stating: releasing first would mean a user who picks Supertonic without the model loses their loaded Kokoro engine as a side effect of a switch that never happens — a slow next Play as the price of a mis-click.

**Both `.catch(() => {})` swallows are deliberate.** `stopSynthesis` rejects when nothing is synthesizing and `release_offline_engine` when nothing is loaded; both are the normal case for a user switching engines between plays. A test asserts the switch still commits when the release rejects.

**No `ensure`/preload call was added.** D-09/D-10: engines load lazily on first Play and the first-Play load reuses `PlayButton`'s existing `loading` state. `useEngineSelection` never touches synthesis.

## Verification Evidence

| Check | Result |
|---|---|
| `npx tsc --noEmit` | **exit 0, zero errors anywhere in `src/`** (was 4) |
| `npm test` (full frontend suite) | 17 files, **337 passed**, exit 0 (was 292) |
| `cd src-tauri && cargo test` | **130 passed**, 0 failed, 12 ignored across 5 binaries |
| `src/hooks/useTts.test.ts` | 18 passed (Task 1 RED: 13 failed / 5 passed) |
| `src/lib/tauri.test.ts` | 5 passed (Task 1 RED: 5 failed) |
| `src/hooks/useEngineSelection.test.ts` | 17 passed (Task 2 RED: module not found) |
| `src/components/EngineSelector.test.tsx` | 5 passed (plan required ≥ 13 across the two Task 2 files; **22**) |
| `grep -q 'languageCode,\n    lang,' src/lib/tauri.ts` (invoke object carries both) | present |
| `grep -q 'export async function releaseOfflineEngine' src/lib/tauri.ts` | present |
| `synthesize_streaming` invoke object carries `lang` + `engine` | present |
| `grep -q 'STREAMING_THRESHOLD_CHARS\[engine\]' src/hooks/useTts.ts` | present |
| `grep -c '>= 100' src/hooks/useTts.ts` | **0** |
| `grep -c 'engine === "offline"' src/hooks/useTts.ts` | **0** |
| `grep -c 'selectedVoices\[' src/hooks/useTts.ts` | **0** |
| `grep -c 'downloadState' src/hooks/useTts.ts` (D-04) | **0** |
| `grep -q 'getVoiceFor(engine, selectedLanguage)' / 'hasLanguageGap'` | both present |
| `grep -q 'Supertonic failed to load — the model may be corrupted'` / `'Re-download'` | both present |
| `grep -q 'The offline speech model could not be loaded. Try restarting the app.'` (Kokoro copy retained) | present |
| `grep -q 'Could not connect to the speech service.'` (Google branch untouched) | present |
| `grep -q 'export function onInstalled'` / `'installedListeners'` in `modelManager.ts` | both present |
| `useEngineSelection.ts`: `releaseOfflineEngine` / `modelStatus()` / `setShowModelManager(true)` / `toast.success("Supertonic ready")` / `stopAudio` / `stopSynthesis` | all present |
| order in `selectEngineTo`: `stopSynthesis` → `releaseOfflineEngine` → `setEngine` | verified by reading, and asserted by a call-order test |
| `grep -q 'ENGINE_IDS'` + `from "@/lib/engines"` in `EngineSelector.tsx` | both present |
| `grep -c 'const ENGINE_LABELS' src/components/EngineSelector.tsx` | **0** (imported) |
| `grep -c '"offline"' src/components/EngineSelector.tsx` | **0** |
| `grep -cE 'Downloaded\|Not downloaded\|Badge\|badge' src/components/EngineSelector.tsx` | **0** |
| `grep -q 'h-10 px-4 py-2 border border-input shadow-sm'` (geometry preserved) | present |
| `grep -rn '"offline"' src` | only `src/stores/migrations.ts` + its tests (legacy value, must stay) |
| `grep -riE 'better\|recommended\|upgrade\|higher quality'` over `EngineSelector.tsx` + `useEngineSelection.ts` | **no matches** (D-24) |
| `git diff -- package.json package-lock.json` | **empty** |

## Known Stubs

None in this plan's files. Two facts that are *not* stubs but are worth carrying forward, both logged in `deferred-items.md`:

- **`VoiceSelector`'s `modelInstalled` still defaults to `true`.** `App.tsx` and `VoiceSelector.tsx` are outside this plan's scope, and after the deferred commit the prop guards a state that is only reachable once the model is verified installed — so `true` is the honest value today, not a placeholder. If a later change lets Supertonic become active without a verified install, the prop must be fed from `modelManager.refreshStatus()`.
- **`STREAMING_THRESHOLD_CHARS.supertonic` is still the provisional 60.** Deliberate: D-16's measurement is 02-13's, the lookup is wired and tested, and the comment claiming otherwise was corrected.

## Next Phase Readiness

**Ready for 02-13 and 02-14.**

- **02-13 (D-16):** change one number in `src/lib/engines.ts`. `useTts` reads `STREAMING_THRESHOLD_CHARS[engine]` and `useTts.test.ts` has five threshold tests — three of them assert Supertonic at 80/40 chars, so a new value needs those bounds updated with the measured evidence in the comment.
- **02-14 (manual GUI):** the five paths this plan makes real, none of which has been exercised against a running app — selector → prompt → download → **auto-switch + `Supertonic ready`**; a switch mid-playback (audio must stop immediately, not fade out on the old engine); a switch to Google Cloud (release still fires); `Switch to Kokoro` from the ZH/TH strip (now on the same release path); and a deliberately corrupted model file to see D-14's toast and its `Re-download` action open the Model Manager.
- **Watch for:** `release_offline_engine` is called on *every* switch including google → kokoro where nothing is resident. It is idempotent in Rust and the rejection is swallowed, but the manual pass is the first time that runs against real state.

**No blockers.**

## Self-Check: PASSED

- All 14 claimed files exist on disk (verified with `[ -f ]`).
- All 6 claimed commit hashes resolve in `git log`: `c1f4604`, `95ce695`, `91845d4`, `79784e7`, `6d37b7c`, `d4ae0be`.
- Every figure in the Verification Evidence table was captured from a command actually run in this session.
- Stub scan over the five new source files found no `TODO`/`FIXME`/`placeholder`/"coming soon"/"not available" marker.

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-26*
