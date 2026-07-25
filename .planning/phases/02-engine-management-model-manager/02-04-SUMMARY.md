---
phase: 02-engine-management-model-manager
plan: 04
subsystem: ui
tags: [supertonic, voices, listen-check, D-17, D-18, UI-02, vitest, cargo-test]

# Dependency graph
requires:
  - phase: 01-supertonic-integration-spike
    provides: "the `tts_lib::spike` facade (`init_engine_from_dir`, `supertonic_model_dir_from_app_data`, `pcm_to_wav_bytes`, `DEFAULT_NUM_STEPS`) and the `listen_check` temp-WAV → afplay harness pattern"
provides:
  - "`SUPERTONIC_VOICES` — the 10 listen-verified Supertonic voices as a flat `OfflineVoice[]`, serving all 7 languages (D-18)"
  - "`formatSupertonicVoiceName` — bare-name display (`Male 1`, never `Male 1 (Male)`) per UI-SPEC §5"
  - "`getSupertonicVoices(lang?)` — signature-compatible with Kokoro's `getOfflineVoices(lang)`, language-independent by design"
  - "`src-tauri/tests/supertonic_voices.rs::listen_all_ten_sids` — a re-runnable manual harness that plays all 10 sids"
  - "The resolved D-17 answer: sid 0–4 = Female, sid 5–9 = Male — the INVERSE of upstream's implied ordering"
affects: [02-09 VoiceSelector wiring, 02-14 per-engine voice memory, voice-selector, offline-voices]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Un-automatable acceptance criteria get an `#[ignore]`d cargo harness whose printed output is pasted back by a human, rather than a guess in code"
    - "A listen-verified fact is pinned by a regression test naming the wrong answer it guards against"

key-files:
  created:
    - src-tauri/tests/supertonic_voices.rs
    - src/lib/supertonicVoices.ts
    - src/lib/supertonicVoices.test.ts
  modified:
    - .planning/REQUIREMENTS.md

key-decisions:
  - "Supertonic sid → gender is INVERTED relative to upstream M1–M5/F1–F5 naming: sid 0–4 are Female, sid 5–9 are Male (human listen check, 2026-07-25). Assuming the naive order would have mislabelled all ten voices"
  - "Array order is the male block then the female block (UI-SPEC §5 option order), with sid ascending inside each gender block — so display order and sid order deliberately diverge"
  - "UI-02 recorded as Partial (02-04), not complete — 02-09 and 02-14 also own it"

patterns-established:
  - "Listen-verified data carries its provenance in the source file: the doc comment cites 02-04-SUMMARY.md and the exact cargo command that produced it"
  - "A DO-NOT-TIDY warning comment plus a regression test protect any fact that looks wrong to a future reader"

requirements-completed: []  # UI-02 is Partial (02-04) — see Deviations

# Metrics
duration: 20min
completed: 2026-07-25
---

# Phase 2 Plan 04: Supertonic Voice Identity (D-17 Listen Check) Summary

**Supertonic's 10 speaker ids were heard by a human and found to be the exact inverse of upstream's implied naming — sid 0–4 are Female, sid 5–9 are Male — and that verified mapping now ships as a flat 10-entry `SUPERTONIC_VOICES` catalogue with bare-name display.**

## Performance

- **Duration:** ~20 min (including the human listen checkpoint)
- **Started:** 2026-07-25T13:01:09Z
- **Completed:** 2026-07-25T13:21:00Z
- **Tasks:** 3
- **Files modified:** 4 (3 created, 1 planning doc)

## Accomplishments

- Resolved the one fact in this phase that no document could supply: the sid → gender mapping Phase 1 flagged as unresolved and D-17 forbade guessing.
- Built `listen_all_ten_sids`, a re-runnable `#[ignore]`d harness that plays the same English sentence for each of the 10 sids so the labels are reproducible, not a one-off transcript.
- Shipped `src/lib/supertonicVoices.ts` transcribed verbatim from the human report, with a DO-NOT-TIDY warning comment and a regression test pinning the inversion.
- Recorded the inversion prominently in three places (this summary, the source comment, the REQUIREMENTS traceability row) so no later plan re-derives the naive order.

## D-17 listen-verified sid mapping

**The upstream ordering is INVERTED.** sid 0–4 are **Female**; sid 5–9 are **Male**.

Human listen check run 2026-07-25 against the real Supertonic 3 model via
`cargo test --test supertonic_voices listen_all_ten_sids -- --ignored --nocapture`.
Reported verbatim:

```
sid 0 = Female
sid 1 = Female
sid 2 = Female
sid 3 = Female
sid 4 = Female
sid 5 = Male
sid 6 = Male
sid 7 = Male
sid 8 = Male
sid 9 = Male
```

Verbatim user report (Vietnamese): *"5 giọng đầu là nữ, 5 giọng sau là nam"* — the first five
voices are female, the last five are male.

**Observed split: 5 female / 5 male.** A clean 5/5, so the `Male 1`–`Male 5` / `Female 1`–`Female 5`
naming in UI-SPEC §5 holds without padding or renumbering.

### Ambiguous sids

None. No sid was reported as ambiguous, so no entry carries an `// AMBIGUOUS (D-17)` note.

### Why this is the material finding of the plan

This mapping is the **exact inverse** of the `M1–M5 / F1–F5` ordering Supertone's naming implies.
Phase 1 flagged `sid 0–4 = male` as the tempting default and `02-CONTEXT.md` D-17 explicitly
forbade assuming it. Had the catalogue been derived from that assumption, **all ten gender labels
would have shipped wrong** in a pronunciation-learning app — every voice mislabelled, not a subset,
and wrong in the most visible way possible (a user asks for a male voice and hears a female one).

Phase 1's `samples_len` observation is worth re-reading in this light: it proved the 10 voices are
genuinely distinct (~20 % duration spread for identical text) while carrying **zero** information
about gender. It was evidence of distinctness being mistakable for evidence of ordering.

Recorded here, in a warning comment above the catalogue in `src/lib/supertonicVoices.ts`, and in
the `UI-02` traceability row, so no later plan or refactor re-derives the naive order. The
`pins sid 0 as Female and sid 5 as Male` test fails loudly if the blocks are ever flipped back.

### Resulting catalogue

| Display name | sid | Gender |
| ------------ | --- | ------ |
| Male 1       | 5   | Male   |
| Male 2       | 6   | Male   |
| Male 3       | 7   | Male   |
| Male 4       | 8   | Male   |
| Male 5       | 9   | Male   |
| Female 1     | 0   | Female |
| Female 2     | 1   | Female |
| Female 3     | 2   | Female |
| Female 4     | 3   | Female |
| Female 5     | 4   | Female |

Array order is the male block then the female block (UI-SPEC §5's fixed option order), with `id`
ascending inside each block — numbering follows sid order within a gender. Display order and sid
order therefore diverge on purpose; `getSupertonicVoiceId`-style callers must read `voice.id`, never
the array index.

## Task Commits

1. **Task 1: Build the D-17 listen harness** — `d3e44d7` (test)
2. **Task 2: Record the verified gender mapping** — `0802bc3` (docs) — human checkpoint resolved between tasks 1 and 2
3. **Task 3: Commit the verified mapping as `supertonicVoices.ts`** (TDD) — `ab88f84` (test, RED) → `9734610` (feat, GREEN). No refactor commit: the catalogue is a literal and needed no cleanup.

## Files Created/Modified

- `src-tauri/tests/supertonic_voices.rs` — `#[ignore]`d harness. Loads the real model from AppData, asserts `num_speakers() == 10`, then for each sid synthesizes `"Hello. This is voice number {sid+1}, reading a short sentence so you can hear the pitch."` at `lang: "en"`, `num_steps: 8`, `speed: 1.0`, writes a temp WAV, plays it via `afplay`, asserts 44.1 kHz, deletes the file only on successful playback, and sleeps 400 ms. Ends by printing the paste-back template.
- `src/lib/supertonicVoices.ts` — `SUPERTONIC_VOICES` (10 entries), `getSupertonicVoices(_lang?)`, `formatSupertonicVoiceName`. Imports `OfflineVoice` as a type from `offlineVoices.ts` rather than redeclaring the shape.
- `src/lib/supertonicVoices.test.ts` — 14 tests across four groups: catalogue shape, the pinned D-17 inversion, display formatting, and D-18 language-independence.
- `.planning/REQUIREMENTS.md` — `UI-02` traceability row moved from `Pending` to `Partial (02-04)` with the inversion stated inline.

## Decisions Made

**The array is ordered by display, not by sid.** UI-SPEC §5 fixes the option order as `Male 1…Male 5, Female 1…Female 5`, and the plan's behaviour spec requires ascending sid *within* each gender block. With the inverted mapping those two constraints put sid 5 first and sid 0 sixth. The alternative — sorting the array by sid — would have put `Female 1` at the top of the dropdown, contradicting the UI contract. Callers must therefore never treat the array index as a speaker id.

**`gender` is retained even though the display never shows it.** `formatSupertonicVoiceName` returns the bare `name`, so `gender` is redundant for rendering. It is kept because (a) the plan mandates reusing `OfflineVoice` verbatim rather than inventing a narrower record, and (b) it is what the gender-block assertions and any future grouping logic key off. It also keeps the two catalogues structurally identical for 02-09's `getVoicesFor(engine, lang)` unification.

**A plain `#[test]`, not `#[tokio::test]`.** Every call the harness makes (`init_engine_from_dir`, `generate_with_config`, `pcm_to_wav_bytes`) is synchronous; the spike's tests are async only because they await the `run_*_with_engine` helpers. No runtime is needed.

## Deviations from Plan

### Auto-fixed Issues

None. No bugs, missing critical functionality, or blocking issues were encountered — the `spike` facade already exposed everything the harness needed, exactly as the plan's `<interfaces>` block promised.

### Deliberate departures

**1. UI-02 recorded as Partial (02-04), not marked complete.**
The plan's frontmatter declares `requirements: [UI-02]`, which would normally mean running
`requirements mark-complete UI-02`. That would overstate delivery: UI-02 reads *"Voice selector
**shows** Supertonic's preset voices"*, and no selector renders this list yet — 02-09 wires
`supertonicVoices.ts` into `VoiceSelector.tsx` and 02-14 owns per-engine voice memory. Instead the
traceability row now reads `Partial (02-04)` naming what landed and which plans finish it, and
`requirements-completed` is left empty. This matches the convention 02-01, 02-02 and 02-03 all
settled on (02-03's summary documents the same reversal for DL-01/05/06).

**2. Harness handles a non-zero `afplay` exit, not just a missing binary.**
The plan specified falling back to `[manual] play this file yourself: <path>` when `afplay` is
unavailable (Windows). The implementation also takes that branch when `afplay` *runs* but exits
non-zero, and retains the file in both cases — a failed playback that deleted its own evidence
would leave the listener with nothing to retry. This improves on the `listen_check` prior art,
which `expect()`s `afplay` and asserts success (Phase 1's W6 noted its cleanup is happy-path only).
Strictly an addition; the success path is unchanged.

---

**Total deviations:** 0 auto-fixed. 2 deliberate departures, both recorded above.
**Impact on plan:** None on scope. The requirement-status departure is a correction toward accuracy; the `afplay` handling is a small robustness addition inside the file the plan owns.

## Issues Encountered

None. The model was already present on this machine from Phase 1, so the harness ran on first invocation.

**Expected noise, not an issue:** `cargo build` emits 18 `dead_code` warnings from 02-02's and 02-03's not-yet-wired code. Pre-existing, out of this plan's scope, already logged in `deferred-items.md`, and deliberately not suppressed.

## Verification

- `cd src-tauri && cargo test --test supertonic_voices` → exits 0, 1 ignored (compiles; does not play audio unattended).
- `npx vitest run src/lib` → 5 files, **58 tests passed** (14 new).
- `npx tsc --noEmit` → exits 0.
- `src-tauri/src/lib.rs` unmodified (`git diff --quiet` exits 0); the Wave-1 sibling files (`src/lib/engines.ts`, `src/stores/migrations.ts`, `src-tauri/src/tts/engine.rs`, `src-tauri/src/models/*`) are all untouched.
- `src/lib/offlineVoices.ts` and `src/lib/offline-voices.json` untouched — 02-09 owns the unification.

## Known Stubs

None. Every export is fully implemented and backed by real verified data; nothing returns a placeholder or empty value.

## User Setup Required

None — no external service configuration. The one human dependency (the listen check) is complete and is re-runnable at any time via the harness.

## Next Phase Readiness

**Ready for 02-09 (`VoiceSelector` wiring):** import `SUPERTONIC_VOICES` / `getSupertonicVoices` / `formatSupertonicVoiceName` from `@/lib/supertonicVoices`. Two things to carry across:

1. **Do not route Supertonic voices through `formatOfflineVoiceName`.** That function appends `(${gender})`, which would render `Male 1 (Male)` — explicitly called out as noise in UI-SPEC §5. Either branch on engine at the call site or give `formatOfflineVoiceName` the name-already-encodes-gender branch the UI-SPEC sketches; this plan deliberately did not modify `offlineVoices.ts`.
2. **The list never varies by language** (D-18), so the auto-select-a-valid-voice effect can never empty it on a language change. It *can* still be emptied by the ZH/TH language gap, which is UI-04's concern (02-10), not this module's — `getSupertonicVoices("zh")` intentionally returns all ten.

**Ready for 02-14 (per-engine voice memory, D-20):** the flat list makes "seed a new language with the most recently used Supertonic voice" trivial, and "fall back to the first voice in the list" resolves to `Male 1` (sid 5) — worth knowing, since a naive reader would expect the default to be sid 0.

**No blockers.** D-17 is closed; the corresponding STATE.md concern ("sid → M1-M5/F1-F5 mapping still unresolved") can be struck.

## Self-Check: PASSED

- All 3 created files exist on disk; `.planning/REQUIREMENTS.md` modification present.
- All 4 task commits found in history (`d3e44d7`, `0802bc3`, `ab88f84`, `9734610`).
- Task 2's automated check passes: 10 `^sid N = ` lines under `## D-17 listen-verified sid mapping`, with the split stated and an `### Ambiguous sids` section.

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-25*
