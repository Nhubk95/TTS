---
phase: 02-engine-management-model-manager
plan: 10
subsystem: ui
tags: [speed-clamp, language-gap, quality-indicator, play-button, UI-03, UI-04, D-21, D-22, D-23, D-30, vitest, testing-library]

# Dependency graph
requires:
  - phase: 02-engine-management-model-manager
    plan: 01
    provides: "src/lib/engines.ts — EngineId, engineSupportsLanguage, SPEED_OPTIONS, SPEED_RANGE, clampSpeedForEngine, SHORT_LANGUAGE_NAME"
  - phase: 02-engine-management-model-manager
    plan: 07
    provides: "appStore v2 — engine: EngineId, speeds keyed by language, setEngine/setSelectedLanguage already applying the D-23/D-30 clamp write-back"
provides:
  - "hasLanguageGap / languageGapMessage / languageGapTooltip in src/lib/engines.ts — the single source of the gap predicate and both mandated copy strings"
  - "SpeedSelector rendering SPEED_OPTIONS[engine] with a Supertonic-only clamp tooltip and the corrected disabled rule"
  - "QualityIndicator as a two-variant strip: role=alert language gap with a Switch to Kokoro action, role=status v1.0 Kokoro-JA note preserved"
  - "PlayButton disabled behind an explanatory tooltip while a language gap is unresolved"
  - "src/components/SpeedSelector.test.tsx (17) and src/components/QualityIndicator.test.tsx (18)"
affects:
  - 02-11-EngineSelector-and-model-manager
  - 02-12-useTts-engine-wiring
  - 02-14-manual-upgrade-and-GUI-verification

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "TooltipTrigger `render={...}` merges the tooltip trigger INTO an existing control instead of wrapping it — required when the control is itself a button"
    - "A disabled control is wrapped in a `render={<span/>}` TooltipTrigger so the explanation stays reachable without nesting a button in a button"
    - "base-ui Tooltip copy is asserted by firing `focus` on `[data-slot=\"tooltip-trigger\"]` — a real DOM read of TooltipContent, no `title` stand-in needed"
    - "Mutual exclusion of UI variants asserted by sweeping every (engine, language) pair rather than by spot cases"

key-files:
  created:
    - src/components/SpeedSelector.test.tsx
    - src/components/QualityIndicator.test.tsx
  modified:
    - src/lib/engines.ts
    - src/lib/engines.test.ts
    - src/components/SpeedSelector.tsx
    - src/components/QualityIndicator.tsx
    - src/components/PlayButton.tsx
    - .planning/REQUIREMENTS.md

key-decisions:
  - "The speed clamp is applied on READ in SpeedSelector, never on write — the store already owns the only two write sites (setEngine, setSelectedLanguage), so a third clamp site (which would have needed an effect) was deliberately not added (D-30)"
  - "The Supertonic clamp tooltip merges into the Select trigger via TooltipTrigger `render`, because TooltipTrigger's default `<button>` around an enabled Select's own button is invalid markup"
  - "The gap variant is checked FIRST in QualityIndicator so the two variants are structurally exclusive rather than exclusive by coincidence of their conditions"
  - "PlayButton renders the bare Button when there is no gap — the tooltip wrapper only exists while it has something to say, which a test pins by asserting no tooltip-trigger is in the DOM"
  - "Speed labels go through a formatSpeed helper: (1.0).toString() is '1', which would have silently relabelled every whole-number speed from 1.0x to 1x"

requirements-completed: []
requirements-advanced: [UI-03, UI-04]

# Metrics
duration: 52min
completed: 2026-07-26
---

# Phase 2 Plan 10: Speed Clamp and Language-Gap UX Summary

**Supertonic's speed list now starts at the 0.7 floor D-23 mandates (selectable, because UI-SPEC §6 added the step) behind a tooltip that says why, the v1.0 bug that disabled the speed control for engines which never call Google is fixed, and choosing Chinese or Thai under Supertonic — from either direction — surfaces a `role="alert"` strip with a one-click `Switch to Kokoro` while Play sits disabled behind an explanation.**

## Performance

- **Duration:** ~52 min across two sessions (Task 1: 2026-07-26 00:15–00:57; Task 2: 08:36–08:45 after the first session was interrupted mid-task)
- **Tasks:** 2 (both TDD, both with a committed RED)
- **Files modified:** 7 (2 created, 5 modified — plus `.planning/REQUIREMENTS.md`)

## Accomplishments

- **The offline-disable bug is gone.** `disabled={!hasApiKey}` disabled the speed control for Kokoro and Supertonic, neither of which calls Google. The rule is now `engine === "google" && !hasApiKey`, with a test per engine so it cannot silently regress.
- **The speed list is per-engine and the floor is reachable.** `SPEED_OPTIONS[engine]` drives the options; Supertonic gets `0.7, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0` and the other two keep `0.5 … 2.0`. Without UI-SPEC §6's added `0.7` step, a stored value rewritten to `0.7` would have had no matching `Select` item.
- **The clamp is read-only in the component.** The store already rewrites the stored speed on `setEngine` and `setSelectedLanguage`, for the one language in view (D-30). `SpeedSelector` clamps only what it *displays*, so a stored `0.5` under Supertonic renders `0.7x` without a third write site and without an effect that could have swept languages.
- **One code path serves both D-22 directions.** Selecting `zh` while Supertonic is active and selecting Supertonic while already on `zh` both run `languageGapMessage(engine, lang)`; two tests drive the two directions and assert the same strip.
- **The two strip variants can never coexist.** A 3 engines × 9 languages sweep (27 renders) asserts at most one of `role="status"` / `role="alert"` is present for every pair — a stronger check than the "different engines, so it can't happen" argument the UI-SPEC makes.
- **The v1.0 Kokoro Japanese note is untouched.** Same copy, same `role="status"`, same amber glyph, still no action button — pinned by a test that also asserts no button renders alongside it. Removing it stays gated on Phase 3 (SUPER-FUTURE-02).
- **`QualityIndicator`'s punch-list error is cleared.** Repo-wide `tsc --noEmit` goes 5 errors → 4; the survivors are exactly `EngineSelector` (1, owned by 02-11) and `useTts` (3, owned by 02-12).
- **Frontend suite 188 → 240 passing** (35 new tests here: 13 in `engines.test.ts`, 17 in `SpeedSelector.test.tsx`, 18 in `QualityIndicator.test.tsx`, plus the 4 the plan's helpers touched).

## Task Commits

1. **Task 1: `hasLanguageGap` in engines.ts + per-engine SpeedSelector** (TDD) — `784d4d6` (test, RED: 23 failed / 33 passed) → `9ab81de` (feat, GREEN: 58/58 across both files)
2. **Task 2: Two-variant QualityIndicator and a gap-aware PlayButton** (TDD) — `a741ca7` (test, RED: 11 failed / 7 passed) → `9f796d8` (feat, GREEN: 18/18)

No refactor commits: both tasks are additive over existing structure, and UI-SPEC fixes the geometry, so there was nothing to clean up after GREEN.

## Files Created/Modified

- `src/lib/engines.ts` — three functions appended (`hasLanguageGap`, `languageGapMessage`, `languageGapTooltip`). Nothing existing changed.
- `src/lib/engines.test.ts` — +13 tests for the predicate and both copy strings, including an explicit assertion that the apostrophe is ASCII `U+0027`.
- `src/components/SpeedSelector.tsx` — rewritten around `SPEED_OPTIONS[engine]`; the local `SPEEDS` string array is gone. Still a `Select`, not a slider.
- `src/components/SpeedSelector.test.tsx` — **created**, 17 tests.
- `src/components/QualityIndicator.tsx` — two variants, gap first. Container geometry, icon size, the exact amber inline style and the copy class are all unchanged.
- `src/components/QualityIndicator.test.tsx` — **created**, 18 tests (13 QualityIndicator + 5 `PlayButton` in a nested `describe`, which is the placement the plan allowed as long as it was stated).
- `src/components/PlayButton.tsx` — `languageGapTooltip` gates `disabled`; the three render states, the `w-[120px] bg-zinc-900 …` className and the `ariaLabel` logic are byte-identical.
- `.planning/REQUIREMENTS.md` — UI-03 and UI-04 moved to `Partial (02-01, 02-10)` per the convention every prior plan in this phase settled on (02-14 still owns the manual GUI pass).

## Decisions Made

**The clamp tooltip merges into the Select trigger rather than wrapping it.** `TooltipTrigger` renders a `<button>` by default. `SelectTrigger` is also a button, and the speed control is *enabled* under Supertonic, so wrapping would have produced a button inside a button. `<TooltipTrigger render={triggerElement} />` merges the tooltip's props onto the select's own trigger — one button carrying both behaviours. This differs from `VoiceSelector`'s wrapping pattern, which is correct *there* precisely because the control it wraps is disabled.

**`PlayButton`'s wrapper is a `render={<span/>}` trigger.** Same invalid-markup hazard in the other direction: the Play button is disabled when the tooltip exists, so a wrapper is required (a disabled control emits no pointer events), but the wrapper must not itself be a button. The span also carries `title={gapTooltip}` so the copy is reachable even where the tooltip does not open.

**No tooltip wrapper when there is no gap.** The bare `Button` renders exactly as in v1.0, and a test asserts `[data-slot="tooltip-trigger"]` is absent — otherwise an always-on wrapper would quietly change the Play button's DOM for every user in every state.

**Speed labels go through `formatSpeed`.** `(1.0).toString()` is `"1"`. Mapping `SPEED_OPTIONS`'s numbers naively would have relabelled `1.0x` → `1x` and `2.0x` → `2x`, a visible v1.0 regression that no type error would have caught. Whole numbers get `toFixed(1)`; fractional values render as-is. Both the trigger label and the option labels use it, and the option-label list is asserted verbatim.

**`UI-03` / `UI-04` recorded as `Partial`, not complete.** 02-01 owns the pure logic, this plan owns the UI, and 02-14 owns the manual GUI verification — the same three-way split every other row in this phase uses.

## Deviations from Plan

### Deliberate departures

**1. `engines.ts`'s three functions were the plan's own code, applied verbatim.** The plan supplied the bodies; they were added as written, with expanded doc comments explaining *why* the engine name is a literal (only Supertonic can produce a gap in v1.1, and `ENGINE_LABELS`'s `Supertonic 3 (Offline)` does not read as a sentence) and why the apostrophe is ASCII. No behavioural departure.

**2. The plan's tooltip fallback was not needed.** The plan anticipated that base-ui `TooltipContent` might not be DOM-reachable under jsdom and authorised asserting the `title` attribute instead (02-09's substitution). Probed instead of assumed: firing `focus` on `[data-slot="tooltip-trigger"]` **does** mount the popup, so the disabled-Play copy is asserted as a real text node via `screen.queryByText(...)`. The `title` attribute is still set on the wrapper span as a belt-and-braces carrier, but no assertion depends on it.

**3. The `PlayButton` tests live in `QualityIndicator.test.tsx`, not a separate file.** The plan explicitly allowed either, requiring only that the choice be stated. They are in a nested `describe("PlayButton — language gap (UI-04, D-21)")`, keeping the two halves of UI-04's UX in one file.

**4. `useTts` was NOT mocked.** The plan offered `vi.mock("@/hooks/useTts", …)` in case `@tauri-apps/api/core` broke under jsdom. It does not — `PlayButton` renders cleanly with the real hook, so the mock was omitted and the component is exercised as shipped.

### Execution note (not a deviation)

The first session was interrupted after Task 1's two commits, with Task 2's test file written but uncommitted on disk. This session verified Task 1's commits and every one of its acceptance criteria before resuming, then committed the pending test file as Task 2's RED (confirmed genuinely red: 11 failed / 7 passed) and implemented against it. No Task 1 work was redone.

---

**Total deviations:** 0 auto-fixed (Rules 1–3 never fired — nothing broken was discovered). 4 deliberate departures, all pre-authorised by the plan and recorded above. No Rule 4 architectural decisions were needed.

## Issues Encountered

**None blocking.** Two things worth carrying forward:

- **`SpeedSelector` and `SettingsDialog` really are invisible to `tsc`**, exactly as 02-07 warned. Every change in `SpeedSelector.tsx` had to be driven by the plan and the UI-SPEC rather than by a red type-checker, and the render tests are the only thing standing between the `disabled` rule and a silent regression. Whoever touches `SettingsDialog` for D-25 (02-11) is in the same position.
- **The `0.7` / `0.75` adjacency is visible in the dropdown.** It is the accepted trade from UI-SPEC Open Question 1 — the alternative (drop `0.7`, snap sub-floor values to `0.75`) would make D-23's literal floor unselectable. Noted so 02-14's manual pass does not report it as a defect.

## Verification Evidence

| Check | Result |
|-------|--------|
| `npx vitest run src/lib/engines.test.ts src/components/SpeedSelector.test.tsx` (Task 1 RED) | **23 failed / 33 passed** |
| same (Task 1 GREEN) | **58 passed** (plan required ≥ 19) |
| `npx vitest run src/components/QualityIndicator.test.tsx` (Task 2 RED) | **11 failed / 7 passed (18)** |
| same (Task 2 GREEN) | **18 passed** (plan required ≥ 13) |
| `npx vitest run src/lib src/components` | 9 files, **144 passed**, exit 0 |
| `npx vitest run` (full frontend suite) | 11 files, **240 passed** (was 188 at plan start) |
| `npx tsc --noEmit 2>&1 \| grep -cE 'SpeedSelector\|QualityIndicator\|PlayButton\|engines\.ts'` | **0** |
| `npx tsc --noEmit` error count | **4** (was 5) — `EngineSelector` 1 (02-11), `useTts` 3 (02-12) |
| `grep -q` for `hasLanguageGap` / `languageGapMessage` / `languageGapTooltip` in `engines.ts` | all present |
| `grep -q "Supertonic doesn't support"` / `Switch to Kokoro to play.` in `engines.ts` | present / present |
| `grep -c 'SPEED_OPTIONS\[engine\]'` in `SpeedSelector.tsx` | **1** |
| `grep -c 'engine === "google" && !hasApiKey'` | **1** |
| `grep -c 'disabled={!hasApiKey}'` | **0** — the v1.0 bug is gone |
| `grep -c 'const SPEEDS'` | **0** — the local array is gone |
| `grep -ciE 'slider'` in `SpeedSelector.tsx` | **0** — still a `Select` |
| `grep -q 'Supertonic supports 0.7x to 2.0x'` / `clampSpeedForEngine` | present / present |
| `grep -q 'role="alert"'` / `'role="status"'` in `QualityIndicator.tsx` | both present |
| `grep -q 'languageGapMessage'` / `'setEngine("kokoro")'` / `'Switch to Kokoro'` | all present |
| `grep -c 'Switch to Google'` | **0** — D-21's single action |
| `grep -q 'Offline Japanese quality is limited'` | present — JA note preserved |
| `grep -c 'engine !== "offline"'` | **0** |
| `grep -q 'hsl(38 92% 50%)'` | present (both variants, icon glyph only) |
| `grep -q 'languageGapTooltip'` / `'Loading...'` in `PlayButton.tsx` | present / present |
| `grep -cE 'blue-\|indigo-\|text-red-500'` over both components | **0** |
| `grep -riE 'better for\|recommended\|upgrade\|higher quality'` over the three components | no matches (D-24) |
| `git diff --name-only fe33853 HEAD -- src/` | exactly the 7 files in `files_modified` |

No Rust file was touched, so `cargo` was not re-run. Files owned by 02-11/02-12 (`EngineSelector.tsx`, `useTts.ts`, `SettingsDialog.tsx`) and by 02-09 (`VoiceSelector.*`, `offlineVoices.*`) are untouched.

## Next Phase Readiness

**Ready.**

- **02-11 (`EngineSelector` / Model Manager):** `QualityIndicator` now reacts to `setEngine`, so the deferred-commit rule (D-01: the selector value does not flip to `supertonic` until install succeeds) is all that stands between a user and a gap strip for an engine they do not yet have. Nothing here blocks that. `SettingsDialog` is `tsc`-silent, same as `SpeedSelector` was — drive D-25 from the UI-SPEC, not the type checker.
- **02-12 (`useTts`):** Play is now disabled whenever `languageGapTooltip(engine, lang) !== null`, so `handlePlay` will not be reached with an unsupported engine/language pair from the UI. That is a UI guarantee, not a backend one — do **not** remove any Rust-side language validation on the strength of it.
- **02-14 (manual GUI pass):** three things to look at specifically — the `0.7`/`0.75` adjacency in the Supertonic speed dropdown (expected, see Issues), the speed control being usable with no API key on both offline engines, and the `Switch to Kokoro` button's 8px offset (`ml-2`) inside the `gap-1` strip.

**No blockers.**

## Known Stubs

None. Every branch added here is fully wired to real state: the gap predicate reads the live engine and language, the `Switch to Kokoro` button calls the real `setEngine`, and the speed options come from `SPEED_OPTIONS`, not a placeholder list. No hardcoded empty value, no `TODO`/`FIXME`/placeholder marker in any of the five source files.

## Self-Check: PASSED

- All 7 files exist on disk (verified with `[ -f ]`): `src/lib/engines.ts`, `src/lib/engines.test.ts`, `src/components/SpeedSelector.tsx`, `src/components/SpeedSelector.test.tsx`, `src/components/QualityIndicator.tsx`, `src/components/QualityIndicator.test.tsx`, `src/components/PlayButton.tsx`
- All 4 task commits found in history: `784d4d6`, `9ab81de`, `a741ca7`, `9f796d8` (verified with `git log --oneline --all | grep`)
- Working tree clean for `src/` before the metadata commit
- Every figure in the Verification Evidence table was captured from a command actually run; the Task 1 RED/GREEN counts are read from the commit messages written when those runs happened

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-26*
