---
phase: 02-engine-management-model-manager
plan: 11
subsystem: ui
tags: [model-manager, download-ui, progress, D-02, D-05, D-06, D-07, D-08, D-25, D-26, D-29, DL-01, DL-02, DL-05, DL-06, channel, singleton]

# Dependency graph
requires:
  - phase: 02-engine-management-model-manager
    plan: 07
    provides: "appStore v2 — the non-persisted download slice (downloadState/downloadedBytes/totalBytes/downloadError/showModelManager) and its five actions"
  - phase: 02-engine-management-model-manager
    plan: 08
    provides: "the five Tauri commands (model_status, check_model_free_space, start_model_download, cancel_model_download, remove_model) and the DownloadEvent wire format"
provides:
  - "src/components/ui/progress.tsx — shadcn/base-ui progress re-geometried to the UI-SPEC contract, determinate + indeterminate, reduced-motion aware"
  - "src/lib/tauri.ts — ModelStatusInfo, FreeSpaceInfo, DownloadEvent and the five typed command wrappers"
  - "src/lib/modelManager.ts — the module-level download controller (Channel owner, caught invoke promise) plus formatMb/percentOf, the ONE size formatter pair"
  - "src/components/ModelManagerDialog.tsx — the single dialog both entry points reach, covering all seven states"
  - "src/components/DownloadIndicator.tsx — the background pill proving D-02's dismissal is non-destructive"
  - "SettingsDialog Offline models section — size on disk, Download handoff, two-step Remove that moves the selector to Kokoro"
affects:
  - "02-12 (EngineSelector/useEngineSelection: modelManager.start/refreshStatus and showModelManager are the handles; the `done` event deliberately does NOT setEngine — that auto-switch and the `Supertonic ready` toast are 02-12's)"
  - "02-13 (dialog state machine is in place; the first integrity mismatch already renders as Downloading restarting from 0)"
  - "02-14 (manual GUI pass over prompt -> download -> interrupt -> resume -> remove)"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "A Tauri Channel that must outlive a component is owned by a module-level singleton that writes into the store; both the dialog and the header pill subscribe to the store, so unmounting either changes nothing"
    - "The long-lived invoke promise is .catch()ed at the owner, because a failure arrives twice by design (channel event + rejected promise) and only the event may render"
    - "UI copy held as whole template strings rather than assembled in JSX, so every UI-SPEC sentence is greppable and JSX wrapping cannot alter a space or a dash"
    - "base-ui Progress supplies role=progressbar/aria-valuemin/max and omits aria-valuenow when value is null — the indeterminate ARIA contract falls out of value={null}"

key-files:
  created:
    - src/components/ui/progress.tsx
    - src/lib/modelManager.ts
    - src/lib/modelManager.test.ts
    - src/components/ModelManagerDialog.tsx
    - src/components/ModelManagerDialog.test.tsx
    - src/components/DownloadIndicator.tsx
  modified:
    - src/lib/tauri.ts
    - src/index.css
    - src/components/SettingsDialog.tsx
    - src/App.tsx
    - .planning/REQUIREMENTS.md

key-decisions:
  - "formatMb is binary MB (Math.round(bytes / 1024^2)) — decimal 10^6 would render the manifest's two payloads as 129 and 145 and break parity with every figure already written into D-29 and the UI-SPEC"
  - "percentOf rounds rather than truncates, and clamps to 0..100 — truncation would leave the bar a point behind for the whole transfer, and a resumed .part against a stale total could otherwise render above 100"
  - "handleEvent's cancelled arm calls setDownloadError(null) BEFORE setDownloadState('paused'), because the store's setDownloadError(null) also forces the state back to idle"
  - "The `done` arm calls resetDownload() and nothing else — no setEngine, no toast. 02-12 owns the auto-switch by subscribing"
  - "The `Download verified` row renders during the installing state rather than being skipped: extraction only begins after SHA-256 passes, so it is a real signal and needs no extra component state"
  - "The two synthesize wrappers in tauri.ts were NOT touched — 02-12's plan lists them explicitly, and changing them here would have broken useTts.ts mid-wave"

requirements-completed: []
requirements-partial: [DL-01, DL-02, DL-05, DL-06]

# Metrics
duration: 17min
completed: 2026-07-26
---

# Phase 2 Plan 11: Model Manager UI Summary

**The download now survives its own dialog: a module-level controller owns the `Channel` and the never-resolving invoke promise, so closing the Model Manager leaves the transfer running behind a header pill, Play keeps working on the current engine, and the seven dialog states render D-29's two size figures — 139 MB for what the model costs to keep, 123 MB for what crosses the wire — with no size literal anywhere in the tree.**

## Performance

- **Duration:** ~17 min (2026-07-26 08:47–09:04 UTC)
- **Tasks:** 3 (Tasks 1 and 2 TDD with committed REDs; Task 3 additive)
- **Files modified:** 11 (6 created, 5 modified)
- **Frontend suite:** 240 → **292 passing**

## Accomplishments

- **Dismissal is genuinely non-destructive.** `modelManager` is a module singleton, so the `Channel` is not owned by any component. `Hide`, `Esc` and the dialog's own close control all route through one `handleDismiss` that does nothing but `setShowModelManager(false)`. Two tests pin it: after each dismissal `modelManager.cancel` has not been called.
- **A failure renders exactly once.** 02-08 sends `Failed` down the channel *and* rejects the promise, deliberately. The channel event is the only thing that writes the store; `inFlight.catch(() => {})` swallows the rejection, and a test asserts the guard still releases afterwards so a retry can start. A separate test asserts the error line appears exactly once in the DOM.
- **Nothing is hardcoded.** Every figure is `formatMb(...)` over bytes the commands returned. The proof test feeds the component `extractedBytes = 210 MiB` and asserts the CTA becomes `Download (210 MB)`, the detail row `~210 MB` and the body copy 210; a second test diverges `archiveBytes` to 90 MiB and asserts the progress denominator follows `archiveBytes`, not `extractedBytes`. `grep -cE '\b139 MB\b|\b123 MB\b'` over both user-facing components returns 0.
- **Extraction is visible, so the 16 MB gap never reads as a stall.** `Verifying download…` and `Extracting…` both render on an indeterminate bar with `aria-valuenow` absent — verified as a real DOM read, not a class-name check.
- **`kind`, never `message`.** A test feeds `{ kind: "unknown", message: "cancelled by the remote host" }` and asserts the store lands in `error`, not `paused`. Substring-matching an error string is the pattern `useTts.ts` still uses and the one 02-08 asked this plan not to repeat.
- **The two-step Remove leaves the app working.** Confirming calls `modelManager.remove()`, then `setEngine("kokoro")` (D-26), then toasts `Supertonic removed`, then re-reads status. The 3s auto-revert timer is cleared on dialog close alongside the existing API-key one.
- **Zero new npm dependencies and zero new blue.** `git diff -- package.json package-lock.json` across the whole plan is empty; `grep -cE 'blue-|indigo-|text-red-500'` over every new component returns 0.

## Task Commits

| Task | RED | GREEN |
|------|-----|-------|
| 1: progress primitive, command wrappers, controller singleton | `b6dc4cb` | `b0f8ca5` |
| 2: ModelManagerDialog, all seven states | `e2d071f` | `2f25df4` |
| 3: DownloadIndicator, Settings Offline models, App wiring | — (additive) | `71c75fa` |

No REFACTOR commits.

## The progress primitive: registry path taken

`npx shadcn add progress` **succeeded** against the official registry for `style: base-nova` and created `src/components/ui/progress.tsx` backed by `@base-ui/react/progress`. No npm dependency was installed — the package was already in the tree. The UI-SPEC's hand-written fallback was therefore not needed.

The served component was then re-geometried to the binding UI-SPEC contract, because the registry default does not match it:

| | registry default | after |
|---|---|---|
| track height | `h-1` | `h-2` |
| root wrapper | `flex flex-wrap gap-3` | `w-full` |
| fill transition | `transition-all` | `transition-[width] duration-200 ease-linear` |
| indeterminate | none | `data-[indeterminate]:w-[30%]` + a 1.2s linear translate |

`src/index.css` gained the `progress-indeterminate` keyframes, the `--animate-progress-indeterminate` theme variable Tailwind 4 needs to resolve the utility, and the `@media (prefers-reduced-motion: reduce)` block that kills both the width transition and the translation and turns the indeterminate bar into a static full-width `muted-foreground/20` fill.

**On the ARIA acceptance criteria.** `role="progressbar"`, `aria-valuemin` and `aria-valuemax` appear in `progress.tsx` only inside the documentation comment: `ProgressPrimitive.Root` emits all three at runtime and sets `aria-valuenow` to `value ?? undefined`, so `value={null}` omits it — exactly the UI-SPEC accessibility contract, with the source citation in the comment. Rather than lean on a grep against a comment, the contract is asserted at the DOM level in `ModelManagerDialog.test.tsx`: `aria-valuenow="45"`, `aria-valuemin="0"` and `aria-valuemax="100"` on the determinate bar, and `not.toHaveAttribute("aria-valuenow")` on both indeterminate states. Duplicating the attributes as literal props on `Root` was rejected — they would be merged against base-ui's own and add a second source of truth for values that cannot differ.

## Decisions Made

**The `synthesize` / `synthesizeStreaming` signature updates were deliberately not made here.** The orchestrator's brief flagged them as this plan's work, citing 02-06's handoff note. They are not: `02-12-PLAN.md` lists `src/lib/tauri.ts` in its own `files_modified`, its Task 1 is titled around changing those two wrappers, and its acceptance criteria grep for `'languageCode, lang, voiceName'` and `'lang, engine, onChunk'` in that file. This plan's own Task 1B says "append; change nothing existing". Making the change here would have added 2 argument-count errors to `useTts.ts` — 02-12's file — for no benefit, since the call sites can only be fixed in the same commit that has the language and engine values to pass. `tauri.ts` was therefore extended additively only. Same class of misattribution as 02-10's summary assigning `EngineSelector.tsx` to this plan.

**`handleEvent`'s cancelled arm orders its two store writes.** `setDownloadError(null)` in `appStore` also sets `downloadState: "idle"`, so calling it after `setDownloadState("paused")` would have silently undone the pause and dropped the user back to the prompt state with a `.part` file on disk. Clearing first, then pausing, is the only order that works. A test pins both fields.

**`modelManager.isRunning()` exists because the GC anchor had to be readable.** `channel` is held at module scope purely so the `Channel` is not collected mid-download; TypeScript flagged it as written-but-never-read. Rather than suppress the error, the fact was made available through a small accessor that reads both module variables. It is also genuinely useful to a caller that needs "is a download live?" without subscribing to the store.

**The `Download verified` row was built, not skipped.** The plan called it optional. Extraction only begins after SHA-256 passes, so rendering the `Check` + `text-green-600` row during the `installing` state is a true statement that costs no extra component state — `view === "installing"` is the whole condition.

**Verifying and installing have no secondary button.** UI-SPEC does not specify one, and there is nothing to cancel: the bytes are already on disk and 02-08's cancel flag is only read by the transfer loop. The primary stays `Hide`, so the dialog is still dismissible in those states.

**A removal-failure toast was added.** `Could not remove Supertonic — try again`. Error copy beyond the specified strings is explicitly Claude's discretion (02-CONTEXT), and `remove_model` can genuinely fail (02-08: it errs when the installed directory exists and cannot be removed). Without it, a failed removal would have shown the success toast's absence and nothing else.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 — Missing critical functionality] Status refresh had no failure path**

- **Found during:** Task 2
- **Issue:** The plan's sketch calls `refreshStatus()` / `checkFreeSpace()` on open with no error handling. Both are `invoke` calls that reject if the AppData path cannot be resolved, and an unhandled rejection inside a `useEffect` would have left the dialog rendering a status of `null` — i.e. `Download (0 MB)` and `~0 MB` — with a console error as the only clue.
- **Fix:** Both probes run under one `try/catch` in `ModelManagerDialog` and one in `SettingsDialog`; a failed probe logs and leaves the last known figures on screen rather than blanking them.
- **Files modified:** `src/components/ModelManagerDialog.tsx`, `src/components/SettingsDialog.tsx`
- **Committed in:** `2f25df4`, `71c75fa`

**2. [Rule 2 — Missing critical functionality] `modelManager.remove()` could reject silently**

- **Found during:** Task 3
- **Issue:** The plan's `handleModelRemove` awaits `modelManager.remove()` with no catch. A rejection would have skipped `setEngine("kokoro")`, skipped the toast and left `modelRemoveState` mid-flight, with the user seeing a button that did nothing.
- **Fix:** `try/catch` with an error toast, and the status refresh moved outside the `try` so it runs either way.
- **Files modified:** `src/components/SettingsDialog.tsx`
- **Committed in:** `71c75fa`

### Deliberate departures

**1. `src/index.css` is a tenth changed file.** The plan's `files_modified` lists nine and its verification says `git diff --name-only` must list only those, but Task 1A explicitly instructs putting the keyframes and the reduced-motion override in `src/index.css` "if Tailwind 4 arbitrary animation names need a declaration" — which they do. The two lists contradict each other; the instruction governs and the extra file is exactly the CSS the instruction describes.

**2. Copy is held in template-string constants rather than inline JSX.** The first implementation interpolated `{MODEL_NAME}` and let Prettier-style JSX wrapping split the body copy and the background hint across lines. Three acceptance greps failed as a result — correctly, because a wrapped JSX string is one edit away from a changed space. `bodyCopy`, `lowDiskCopy` and `backgroundHint` are now whole strings, which is both greppable and harder to break.

**3. The footer-order test queries within `[data-slot="dialog-footer"]`.** The first version filtered `getAllByRole("button")` by `data-slot`, and picked up two empty-text buttons base-ui renders as focus guards. Scoping to the footer is the correct query and asserts the same thing.

---

**Total deviations:** 2 auto-fixed (both Rule 2). 3 deliberate departures. No Rule 4 architectural decisions were needed.

## Issues Encountered

**`new Channel()` cannot be constructed under jsdom.** Its constructor calls `transformCallback`, which reads `window.__TAURI_INTERNALS__`. `modelManager.test.ts` mocks `@tauri-apps/api/core` with a two-line stub class exposing only `onmessage`. Worth knowing for any future test that touches a Channel — 02-09 and 02-10 never hit this because importing the module is harmless; only construction throws.

**`SettingsDialog` remains `tsc`-silent, as 02-10 warned.** Every change to the Offline models section was driven by the UI-SPEC and confirmed by grep, not by the type checker. There are still no render tests for that file; the section is covered by the acceptance greps and will be exercised by 02-14's manual pass. This is the one surface in the plan without behavioural test coverage.

**Nothing else.** No fix-attempt limit was approached; both TDD cycles went RED → GREEN on the first implementation, with one assertion-level correction in each.

## Verification Evidence

| Check | Result |
|-------|--------|
| `npx vitest run src/lib/modelManager.test.ts` (Task 1 RED) | module not found — genuinely red |
| same (Task 1 GREEN) | **23 passed** (plan required ≥ 13) |
| `npx vitest run src/components/ModelManagerDialog.test.tsx` (Task 2 RED) | module not found — genuinely red |
| same (Task 2 GREEN) | **29 passed** (plan required ≥ 15) |
| `npx vitest run src/components src/lib` | 11 files, **196 passed**, exit 0 |
| `npx vitest run` (full frontend suite) | 13 files, **292 passed** (was 240 at plan start) |
| `npx tsc --noEmit 2>&1 \| grep -cE 'modelManager\|ModelManagerDialog\|DownloadIndicator\|SettingsDialog\|App\.tsx\|progress'` | **0** |
| `npx tsc --noEmit` total error count | **4**, unchanged — `EngineSelector` 1 and `useTts` 3, both 02-12's |
| `git diff -- package.json package-lock.json` (whole plan) | **empty** |
| `progress.tsx`: `h-2` / `bg-muted` / `bg-primary` | present / present / present |
| `progress.tsx` + `index.css`: `prefers-reduced-motion` | present in both |
| `grep -cE 'blue-\|indigo-'` on `progress.tsx` | **0** |
| `tauri.ts`: `modelStatus` / `startModelDownload` / `removeModel` / `DownloadEvent` | all present |
| `modelManager.ts`: `formatMb` / `1024` / `.catch(` | present / present / present |
| `modelManager.ts`: `setInterval` / `from "react"` / hardcoded size constants | **0 / 0 / 0** |
| `ModelManagerDialog.tsx`: all 10 copy greps | all present |
| `ModelManagerDialog.tsx`: `\b(139\|123\|300)\b *MB` | **0** |
| `ModelManagerDialog.tsx`: `ETA\|remaining\|time left` / `aria-live` | **0 / 0** |
| `modelManager.cancel` in `ModelManagerDialog.tsx` | **1**, and not inside `onOpenChange` (verified by reading the 4-line handler) |
| `grep -cE 'blue-\|indigo-\|text-red-500'` on `ModelManagerDialog.tsx` | **0** |
| `DownloadIndicator.tsx`: `variant="ghost"` / `size-3.5` / `text-xs` / aria-label | all present |
| `SettingsDialog.tsx`: all 10 D-25/D-26 copy and behaviour greps | all present |
| `SettingsDialog.tsx`: `AlertDialog` / `Kokoro v1.0` | **0 / 0** |
| `App.tsx`: `<DownloadIndicator />` / `<ModelManagerDialog />` / `<QualityIndicator />` / the `flex items-center gap-2` container | all present |
| `grep -riE 'better\|recommended\|upgrade\|higher quality\|just \|quick\|in seconds'` over the three new/edited components | **no matches** |
| `grep -rcE '\b139 MB\b\|\b123 MB\b'` over `ModelManagerDialog.tsx` + `SettingsDialog.tsx` | **0 / 0** |
| Files changed by this plan | the 9 in `files_modified` + `src/index.css` (see Departure 1) + `.planning/REQUIREMENTS.md` |

No Rust file was touched, so `cargo` was not re-run. `EngineSelector.tsx` and `useTts.ts` are untouched — they are 02-12's.

## Known Stubs

None. Every branch is wired to real data: both size figures come from `model_status` bytes, the progress numbers come from `DownloadEvent::Progress`, the Settings size row reads `bytesOnDisk`, and the Remove button calls the real `remove_model`. No hardcoded empty value reaches the UI, and there is no `TODO`/`FIXME`/placeholder marker in any of the six new or edited source files.

One thing that is deliberately not wired here and is not a stub: the `done` event does **not** switch the engine or toast `Supertonic ready`. That is D-03, owned by 02-12, which subscribes to the same store slice. `modelManager.handleEvent`'s `done` arm carries a comment saying so.

## Next Phase Readiness

**Ready for 02-12.**

- **The handles you need:** `modelManager.start()` / `refreshStatus()` / `checkFreeSpace()`, and `useAppStore`'s `showModelManager` / `setShowModelManager`. Opening the Model Manager from the selector is `setShowModelManager(true)` and nothing else — the dialog fetches its own status on open.
- **Subscribe for the auto-switch, do not add it to `handleEvent`.** The `done` arm intentionally only calls `resetDownload()`. Watching `downloadState` return to `"idle"` after a run, or subscribing to the store, is the seam for D-03's `setEngine("supertonic")` + `Supertonic ready` toast.
- **`tauri.ts`'s two synthesize wrappers are still on the old argument sets**, exactly as your plan's Task 1 expects. The four remaining `tsc` errors (`EngineSelector` 1, `useTts` 3) are unchanged and untouched.
- **`VoiceSelector`'s `modelInstalled` prop** is still defaulting to `true`; `modelManager.refreshStatus()` is now the way to supply the real value.
- **02-14:** three things for the manual pass — that the header pill disappears the instant a download completes (it is guarded on `downloadState`, not on a separate flag), that `Extracting…` is actually visible for the real 123→139 MB gap rather than flashing past, and that the Settings Download button's `setShowSettings(false)` + `setShowModelManager(true)` handoff does not leave both dialogs briefly stacked.

**No blockers.**

## Self-Check: PASSED

- All 11 claimed files exist on disk (verified with `[ -f ]`).
- All 5 claimed commit hashes resolve in `git log`: `b6dc4cb`, `b0f8ca5`, `e2d071f`, `2f25df4`, `71c75fa`.
- Every figure in the Verification Evidence table was captured from a command actually run in this session.
- Stub scan over the four new source files found no `TODO`/`FIXME`/`placeholder`/"coming soon"/"not available" marker.

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-26*
