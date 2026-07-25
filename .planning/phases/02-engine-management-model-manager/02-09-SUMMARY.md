---
phase: 02-engine-management-model-manager
plan: 09
subsystem: ui
tags: [voice-selector, supertonic, kokoro, per-engine-memory, D-18, D-20, UI-02, UI-05, vitest, testing-library]

# Dependency graph
requires:
  - phase: 02-engine-management-model-manager
    plan: 04
    provides: "SUPERTONIC_VOICES (10 listen-verified voices, display order) + formatSupertonicVoiceName + getSupertonicVoices"
  - phase: 02-engine-management-model-manager
    plan: 07
    provides: "appStore v2 — selectedVoices[engine][lang], getVoiceFor(engine, lang), lastSupertonicVoice, setSelectedVoiceForLanguage"
  - phase: 02-engine-management-model-manager
    plan: 01
    provides: "src/lib/engines.ts — EngineId, isOfflineEngine"
provides:
  - "getVoicesFor(engine, lang) — the one accessor over both offline catalogues; Kokoro per-language, Supertonic language-independent (D-18), Google []"
  - "formatVoiceName(engine, voice) — bare name for Supertonic, `Name (Gender[, Accent])` for Kokoro"
  - "VoiceSelector with three engine branches, a modelInstalled prop, and per-engine memory read through getVoiceFor"
  - "src/components/VoiceSelector.test.tsx — the repo's first component render tests (14)"
  - "A jsdom recipe for @base-ui/react Select: the list opens on keyDown ArrowDown, never on click"
affects: [02-10 QualityIndicator/SpeedSelector, 02-11 EngineSelector, 02-12 useTts + modelInstalled wiring, 02-14 manual verification]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Component render tests drive the real zustand store via useAppStore.setState — the store module is never mocked"
    - "A disabled base-ui control is asserted through its `title` attribute, since TooltipContent renders nothing until opened"
    - "Trigger text is read from the display span with exact equality, so a substring match cannot let `Male 1 (Male)` satisfy an assertion for `Male 1`"

key-files:
  created:
    - src/lib/offlineVoices.test.ts
    - src/components/VoiceSelector.test.tsx
  modified:
    - src/lib/offlineVoices.ts
    - src/components/VoiceSelector.tsx

key-decisions:
  - "VoiceSelector subscribes to selectedVoices and lastSupertonicVoice purely for reactivity while reading through getVoiceFor — the action's identity is stable, so subscribing to it alone would never re-render the control"
  - "D-20's carry-over is read-only in the component: a language seeded from lastSupertonicVoice is NOT written into selectedVoices.supertonic until the user picks explicitly"
  - "getVoicesFor is called unconditionally (returns [] for Google) so the hook order stays fixed across branches"
  - "The Google `API Key Required` empty state is unreachable by construction — the control is disabled in exactly the cases that would render it; test coverage substituted accordingly"

requirements-completed: []
requirements-advanced: [UI-02, UI-05, ENG-02]

# Metrics
duration: 14min
completed: 2026-07-25
---

# Phase 2 Plan 09: VoiceSelector Supertonic Wiring Summary

**Both offline voice catalogues now sit behind one `getVoicesFor(engine, lang)` accessor, and `VoiceSelector` renders three engine branches reading per-engine memory — Supertonic shows ten bare-named voices identical across all seven languages, Kokoro keeps its `Alpha (Female)` parenthetical, and neither engine's choice for a language can overwrite the other's.**

## Performance

- **Duration:** 14 min
- **Started:** 2026-07-25T14:48:51Z
- **Completed:** 2026-07-25T15:02:39Z
- **Tasks:** 2 (both TDD)
- **Files modified:** 4 (2 created, 2 modified)

## Accomplishments

- **`Male 1` renders as `Male 1`, and a test makes that permanent.** The defect 02-04 warned about — routing Supertonic through Kokoro's `formatOfflineVoiceName` and shipping `Male 1 (Male)` — is guarded by three assertions: exact trigger-text equality, an explicit `not.toBe("Male 1 (Male)")`, and a loop asserting no rendered option label contains `(`.
- **Speaker ids come from `voice.id`, never the array index.** With no Supertonic history the auto-select effect writes `"5"`, not `"0"`. The test names the consequence of getting it wrong: a female voice synthesized under the label `Male 1`.
- **All 5 of `VoiceSelector.tsx`'s errors on 02-07's punch list are cleared.** Repo-wide `tsc --noEmit` goes 10 errors → 5; the survivors are exactly the EngineSelector (1), QualityIndicator (1) and useTts (3) entries owned by 02-10/02-11/02-12.
- **The repo has component render tests for the first time.** 14 of them, driving the real store. Frontend suite 154 → 188 passing.
- **A reusable jsdom recipe for `@base-ui/react` Select.** Probed rather than guessed: `fireEvent.click` does **not** open the list (`aria-expanded` stays `false`), but `fireEvent.keyDown(trigger, { key: "ArrowDown" })` does, after which `getAllByRole("option")` works normally. 02-10 and 02-11 write component tests against the same primitive this wave and can lift `openList()` verbatim.

## Task Commits

1. **Task 1: Unify the voice catalogues behind `getVoicesFor` / `formatVoiceName`** (TDD) — `7e6e858` (test, RED: 16 failed / 4 passed) → `26336a9` (feat, GREEN: 20/20)
2. **Task 2: Rewrite VoiceSelector for three engines with per-engine memory** (TDD) — `7cd8522` (test, RED: 13 failed / 1 passed) → `0f115c8` (feat, GREEN: 14/14)

No refactor commits: Task 1 is an additive pair of functions over existing exports, and Task 2's rewrite preserved the component's existing structure deliberately (UI-SPEC fixes the geometry), so there was nothing to clean up afterwards.

_Both RED commits were made even though they leave the tree transiently red, following 02-04's convention rather than 02-07's._

## Files Created/Modified

- `src/lib/offlineVoices.ts` — **extended, not replaced.** Every prior export (`OfflineVoice`, `getOfflineVoices`, `formatOfflineVoiceName`, `getOfflineVoiceId`) is retained byte-for-byte; `getVoicesFor` and `formatVoiceName` are added below them.
- `src/lib/offlineVoices.test.ts` — 20 tests: D-18 language-independence across all six other supported languages, the `zh`/`th` pass-through, Kokoro's 12/5/`[]` lists, Google's `[]`, both formatter shapes, and four explicit no-regression assertions on the pre-existing exports.
- `src/components/VoiceSelector.tsx` — three branches on `engine`, `getVoiceFor` reads, `getVoicesFor`/`formatVoiceName` for display, new optional `modelInstalled` prop.
- `src/components/VoiceSelector.test.tsx` — 14 tests across four `describe` blocks (Supertonic, Kokoro, per-engine memory, Google).
- `src/lib/offline-voices.json` — **untouched** (`git diff --quiet` exits 0). No Supertonic entry was added to it.

## The two warnings 02-04 handed over — both honoured

**1. No `formatOfflineVoiceName` for Supertonic.** `formatVoiceName` branches at the call site (`engine === "supertonic" ? formatSupertonicVoiceName : formatOfflineVoiceName`) rather than adding a "name already encodes gender" branch inside Kokoro's formatter, which UI-SPEC §5 sketched as the alternative. Branching at the dispatcher keeps `formatOfflineVoiceName` the single unconditional Kokoro formatter — a name-sniffing heuristic inside it would misfire on any future Kokoro voice literally named e.g. "Male".

**2. Array order is display order.** `SUPERTONIC_VOICES[0]` is `Male 1` = **sid 5**. The component's fallback is `String(offlineVoices[0].id)`, which reads `.id`; there is no `indexOf`/index-as-id anywhere in either file. Both test files pin `5` explicitly with a comment naming the wrong answer (`0`).

## Decisions Made

**The component subscribes to `selectedVoices` and `lastSupertonicVoice` even though it reads through `getVoiceFor`.** `getVoiceFor` is a store action reading via `get()`, so its identity is stable across updates — subscribing to it alone would leave the control frozen after a voice change, because zustand would see no subscribed value change. The two extra subscriptions exist purely to make the read reactive, and a comment in the file says so. The read logic itself still goes through `getVoiceFor`, so D-20's carry-over is not reimplemented in the component, and `grep -c 'selectedVoices\['` is 0 as the plan requires.

**D-20's seed is read-only.** When a language has no stored Supertonic entry, `getVoiceFor` returns `lastSupertonicVoice`; because the Supertonic list is language-independent that id is always valid, so `isValidOfflineVoice` is true and the auto-select effect does **not** fire. The consequence: `selectedVoices.supertonic.fr` stays unset until the user explicitly picks for `fr`, and that language keeps tracking the carry-over in the meantime. This is what the plan prescribed ("do not reimplement the carry-over in the component") and it is asserted directly — the D-20 test checks `selectedVoices.supertonic.fr` is `undefined` while the trigger reads `Female 2`. **02-12 should not "fix" this into a write-through** without re-reading D-20.

**`getVoicesFor` is called unconditionally.** It sits in a `useMemo` above the branch and returns `[]` for Google, so the hook count is identical on every path. The alternative (computing it only inside the offline branch) would violate the rules of hooks.

**Tooltip copy is asserted through `title`, not `TooltipContent`.** The plan anticipated this and authorised the substitution. Verified by probe: base-ui's `TooltipContent` renders nothing into the DOM until the tooltip actually opens, and a **disabled** base-ui `Select` cannot be opened at all under jsdom. The component sets `title={isDisabled ? tooltipMessage : undefined}` on the trigger (unchanged from v1.0), so the exact string is DOM-reachable and asserted with `toHaveAttribute`. The `TooltipProvider`/`TooltipTrigger` wrapper is retained unchanged for the real browser.

**UI-02 / UI-05 / ENG-02 recorded as `Partial`, not complete.** Following the convention 02-01 through 02-07 all settled on. UI-02's selector wiring lands here, but 02-12 still passes the real `modelInstalled` and 02-14 does the manual GUI pass; UI-05's read/write path lands here, but 02-12 owns the engine-switch effect; ENG-02's UI half is here, with synthesis dispatch already in 02-06.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] My own test helper's `setState` cast broke `tsc`**

- **Found during:** Task 2, verifying the acceptance criterion `npx tsc --noEmit 2>&1 | grep -c 'VoiceSelector'` returns 0
- **Issue:** `resetStore` typed its overrides as `Record<string, unknown>` and cast the merged object to `Parameters<typeof useAppStore.setState>[0]`. That union's first member is the **full** `AppState`, so TS2352 fired: the partial was "missing downloadState, downloadedBytes, totalBytes, downloadError, and 17 more". The 5 production errors were already gone, but this one still matched the grep — the criterion would have failed on a test-file artefact.
- **Fix:** Dropped the cast and typed the parameter as `Partial<ReturnType<typeof useAppStore.getState>>`, which is what zustand's `setState` actually accepts. This is strictly stronger: the overrides are now type-checked (a typo'd engine id or a malformed `selectedVoices` shape now fails to compile) where `Record<string, unknown>` accepted anything.
- **Files modified:** `src/components/VoiceSelector.test.tsx`
- **Verification:** `npx tsc --noEmit 2>&1 | grep -E 'VoiceSelector|offlineVoices'` → no output; 14/14 still pass
- **Committed in:** `0f115c8` (Task 2 commit)

### Deliberate departures

**1. Google's `API Key Required` empty state is asserted indirectly.**
The plan's behavior list expects that empty state to render with `engine === "google"` and an empty `cachedVoicesList`. It cannot: `isDisabled = !hasApiKey || googleVoices.length === 0`, so the control is disabled in **exactly** the cases where the fallback `<div>` would render, and a disabled base-ui `Select` never opens. This is pre-existing v1.0 behaviour that the plan told me to keep "exactly as they are", not something introduced here — the markup is effectively unreachable in the real app too. The assertion was **not deleted**; it was substituted, per the plan's explicit instruction to record such a substitution:
- The unreachable-state test asserts what a user actually sees — trigger reads `Default Voice`, control disabled.
- A second Google test (with an API key and a populated `cachedVoicesList`) opens the list and asserts the option labels are `Neural2-A (FEMALE)` / `Neural2-D (MALE)`, proving the locale-prefix transform and gender suffix survived the rewrite.
- The literal string is still pinned by the plan's own grep criterion, which passes.

**Worth a later decision (not fixed here, out of this plan's scope):** since the empty `<div>` can never be seen, the `API Key Required` guidance never reaches the user. Whoever owns the Google branch next may want to surface it as the trigger text instead of `Default Voice`. Logged to `deferred-items.md`.

**2. Two extra tests beyond the plan's behavior list.**
`falls back to the first list entry when there is no Supertonic history at all` (asserting `lastSupertonicVoice` is genuinely `undefined` first, so the test cannot pass vacuously) and `auto-corrects a stored id that is not valid for the active engine` (the v1→v2 migration case the plan names as the reason the auto-select effect must be generalised, which had no behavior bullet of its own). 14 tests against the required ≥ 9.

---

**Total deviations:** 1 auto-fixed (Rule 1). 2 deliberate departures, both recorded above. No Rule 4 architectural decisions were needed.
**Impact on plan:** none on scope. `git diff --name-only` over the four task commits lists exactly the four files in `files_modified`.

## Issues Encountered

**`@base-ui/react`'s `Select` does not open on click under jsdom.** Discovered by probe before writing any test, not by debugging a failing suite. `fireEvent.click` (and `pointerDown`/`mouseDown`/`pointerUp` sequences) leave `aria-expanded="false"` and render zero options; `fireEvent.keyDown(trigger, { key: "ArrowDown" })` opens it and mounts the portal, after which `getAllByRole("option")` returns real options with clean `textContent`. The plan's fallback path (assert indirectly via `getVoicesFor` alignment) was therefore **not needed** — every option-count and option-label assertion in the file is a real DOM read.

Two related jsdom facts, both encoded in the test file's header comment for the next author:
- The trigger's `textContent` includes the chevron icon's rendering, so display text is read from the inner `<span>`.
- Substring matchers are unsafe here on principle: `toHaveTextContent("Male 1")` would pass against `Male 1 (Male)`, i.e. it would pass against the exact defect this plan exists to prevent. Every display assertion uses exact equality.

**Not an issue:** `src/lib/supertonicVoices.ts` imports `OfflineVoice` from `offlineVoices.ts` while `offlineVoices.ts` now imports values from `supertonicVoices.ts`. The former is a `import type`, erased at compile time, so there is no runtime cycle — confirmed by the suite running green and `tsc` being clean on both files.

## Verification Evidence

| Check | Result |
|-------|--------|
| `npx vitest run src/lib/offlineVoices.test.ts` (Task 1 RED) | **16 failed / 4 passed (20)** — the 4 passing are the deliberate no-regression checks on existing exports |
| `npx vitest run src/lib/offlineVoices.test.ts` (Task 1 GREEN) | **20 passed** (plan required ≥ 11) |
| `npx vitest run src/components/VoiceSelector.test.tsx` (Task 2 RED) | **13 failed / 1 passed (14)** |
| `npx vitest run src/components/VoiceSelector.test.tsx` (Task 2 GREEN) | **14 passed** (plan required ≥ 9) |
| `npx vitest run src/lib src/components/VoiceSelector.test.tsx` | 7 files, **92 passed**, exit 0 |
| `npx vitest run` (full frontend suite) | 9 files, **188 passed** (was 154 at plan start) |
| `npx tsc --noEmit 2>&1 \| grep -E 'VoiceSelector\|offlineVoices'` | **no output** |
| `npx tsc --noEmit` error count | **5** (was 10) — EngineSelector 1, QualityIndicator 1, useTts 3; all other-owner |
| `git diff --quiet -- src/lib/offline-voices.json` | exit 0 |
| `git diff --name-only 7e6e858~1 HEAD -- src/` | exactly the 4 files in `files_modified` |
| `grep -c 'selectedVoices\[' VoiceSelector.tsx` | **0** |
| `grep -c 'engine === "offline"' VoiceSelector.tsx` | **0** |
| `grep -ci 'recommended' VoiceSelector.tsx` | **0** |
| `grep -q` for `getVoicesFor` / `formatVoiceName` / `getVoiceFor` / `isOfflineEngine` / `modelInstalled` / `aria-label="Select voice"` / `API Key Required` / `Download Supertonic 3 to choose a voice.` | all present |
| `grep -riE 'better\|recommend\|upgrade\|higher quality'` over both source files | no matches |
| `grep -q 'export function getOfflineVoices\|formatOfflineVoiceName'` | both retained |
| `grep -q 'supertonicVoices' src/lib/offlineVoices.ts` | present |

No Rust file was touched, so `cargo` was not re-run. Same-wave files owned by 02-10 (`engines.ts`, `SpeedSelector.*`, `QualityIndicator.*`, `PlayButton.tsx`) are untouched.

## Next Phase Readiness

**Ready.**

- **02-12 (`useTts` + Model Manager wiring):** `<VoiceSelector modelInstalled={...} />` is the prop to pass from `App.tsx` once model presence is available; it defaults to `true`, so nothing breaks until then. Also read the D-20 read-only-seed decision above before touching the effect — a language seeded from `lastSupertonicVoice` deliberately has no `selectedVoices.supertonic[lang]` entry, and `getVoiceFor` is the only correct way to read a voice for synthesis (`selectedVoices[lang]` at `useTts.ts:67` is still on the punch list).
- **02-10 / 02-11 (component tests this wave):** lift `openList()` and the trigger-text helper from `VoiceSelector.test.tsx`. The one-line summary: base-ui `Select` opens on `keyDown ArrowDown`, not on click; a disabled one never opens, so assert its `title`.
- **Voice ids for synthesis:** Supertonic ids are sids `0`–`9` stringified, and `Male 1` is `"5"`. Anything that maps a stored voice back to a speaker must go through `getVoicesFor(engine, lang).find(v => String(v.id) === stored)`, never an index lookup.

**No blockers.**

## Known Stubs

None. `modelInstalled` defaults to `true` rather than being wired to real disk state, but that is the plan's explicit design (the prop exists so 02-12 can supply the value) and `true` is the honest default: the state is only reachable while Supertonic is already the active engine, which D-01 guarantees only happens after a successful install. Nothing renders a placeholder, and no hardcoded empty list reaches the UI — both catalogues return real data.

## Self-Check: PASSED

- All 4 files exist on disk: `src/lib/offlineVoices.ts`, `src/lib/offlineVoices.test.ts`, `src/components/VoiceSelector.tsx`, `src/components/VoiceSelector.test.tsx` (verified with `[ -f ]`)
- All 4 task commits found in history: `7e6e858`, `26336a9`, `7cd8522`, `0f115c8` (verified with `git log --oneline --all | grep`)
- Working tree clean for `src/` before the metadata commit
- Every figure in the Verification Evidence table was captured from a command actually run in this session
- No `TODO`/`FIXME`/`placeholder` marker in any of the four files

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-25*
