---
phase: 01-supertonic-integration-spike
plan: 01
subsystem: infra
tags: [sherpa-onnx, supertonic, onnx, tauri, rust, tts, spike, offline-tts]

# Dependency graph
requires: []
provides:
  - "sherpa-onnx 1.13.x proven to host Supertonic 3 on macOS — ort-crate contingency not needed"
  - "src-tauri/src/tts/supertonic.rs — production-quality engine module ready for the Phase 2 EngineId dispatcher"
  - "Tauri-free cores (init_engine_from_dir, run_*_with_engine) callable without an AppHandle"
  - "test_supertonic devtools command (coverage | stress | unsupported)"
  - "tests/supertonic_spike.rs — re-runnable spike harness usable as a Phase 2 regression baseline"
  - "01-VERIFICATION.md — empirical language/voice matrix, latency, memory and failure-mode data"
  - "Empirical ZH/TH failure mode for Phase 2 UI-04 design"
  - "~271 MB per-engine RSS budget for Phase 2 ENG-05 single-active policy"
  - "~139 MB actual model size for Phase 2 Model Manager sizing"
affects: [phase-2-engine-management, phase-3-japanese-quality-validation, phase-4-release-preparation]

# Tech tracking
tech-stack:
  added: ["sherpa-onnx 1.13.2 (resolves 1.13.4, bumped from 1.12.32)"]
  patterns:
    - "Sibling engine module mirroring offline.rs rather than refactoring it (D-18)"
    - "Pure core + thin Tauri wrapper split so engine code is testable headlessly"
    - "Narrow pub re-export facade (lib.rs::spike) instead of publishing whole modules"
    - "#[ignore]d model-dependent integration tests so model-less CI stays green"

key-files:
  created:
    - src-tauri/src/tts/supertonic.rs
    - src-tauri/tests/supertonic_spike.rs
    - .planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md
  modified:
    - src-tauri/Cargo.toml
    - src-tauri/Cargo.lock
    - src-tauri/src/tts/mod.rs
    - src-tauri/src/commands/tts.rs
    - src-tauri/src/lib.rs

key-decisions:
  - "sherpa-onnx proven as the Supertonic host; ort-crate contingency dropped, Phases 2-4 proceed as roadmapped"
  - "Spike exercised headlessly via cargo test instead of the devtools console, trading a human ear on all 70 calls for repeatability"
  - "Engine code split into pure cores + Tauri wrappers so both paths run identical code"
  - "lib.rs exposes a narrow 'spike' facade rather than 'pub mod tts', avoiding exposure of streaming.rs internals"
  - "ENG-03 recorded as satisfied-by-construction, not empirically proven offline"
  - "GUI-app RSS and Kokoro UI playback deferred to Phase 2 rather than claimed"

patterns-established:
  - "Pure-core/Tauri-wrapper split: every State-taking fn delegates to an AppHandle-free core"
  - "Spike harness as a committed artifact: findings are re-runnable, not a console transcript"
  - "Assert against degradation bounds (max <= first x5 + 500ms), not just success counts"

requirements-completed: [ENG-03, ENG-01]

# Metrics
duration: ~95min
completed: 2026-07-25
---

# Phase 1 Plan 01: sherpa-onnx Supertonic Integration Spike Summary

**sherpa-onnx 1.13.4 proven to host Supertonic 3 on macOS — 70/70 voice×language matrix, 50/50 instance reuse with flat latency, 44.1 kHz throughout, ZH/TH failing cleanly, Kokoro regression-free — go/no-go decision: proceed to Phase 2**

## Performance

- **Duration:** ~95 min (including two human checkpoint pauses)
- **Tasks:** 8 of 8 (2 human checkpoints, 6 code/doc tasks)
- **Files created:** 3
- **Files modified:** 5
- **Spike runtime:** 102.91 s for 5 headless tests

## Accomplishments

- **Closed the load-bearing architectural risk.** Pitfall #2 (`OfflineTts` instance-reuse crash) did not reproduce: 50 consecutive calls, latency flat at 737 → 738 ms, byte-identical output every iteration. This was the single risk most likely to force the entire v1.1 architecture onto the `ort`-crate contingency.
- **Full 70-call voice × language matrix passed** — 10 voices × 7 languages, zero empty, zero errors, aggregate real-time factor 0.242.
- **Sample-rate mismatch structurally prevented** (Pitfall #6): Supertonic at 44.1 kHz and Kokoro at 24 kHz coexist in one process with no shared constant; a dedicated test asserts per-call rate equals engine-reported rate.
- **Kokoro regression gate passed headlessly** at the engine level after the 1.12.32 → 1.13.4 bump, rather than relying on a manual UI check as the plan anticipated.
- **Made the spike repeatable.** `tests/supertonic_spike.rs` is a committed artifact Phase 2 can regression-check against and CI can eventually run, instead of a one-off devtools transcript.
- **Surfaced three findings that change downstream assumptions** — model is ~139 MB not ~400 MB, the engine advertises 31 languages not 7, and the LICENSE shipped inside the tarball is **MIT (sample code), not OpenRAIL-M (model weights)**.

## Task Commits

1. **Task 0.1: Bump sherpa-onnx to 1.13.2** — `eaaeb94` (chore)
2. **Task 0.2: supertonic.rs skeleton + module registration** — `e9f4642` (feat)
3. **Task 0.3: Manual model download** — human checkpoint, no commit
4. **Task 1.1: init_engine + AppData path resolution** — `a2379e9` (feat)
5. **Task 1.2: synth_once + three spike modes** — `e48b1b5` (feat)
6. **Task 2.1: test_supertonic command + setup-hook wiring** — `eae709b` (feat)
7. **Task A (deviation): expose Tauri-free cores** — `5883429` (refactor)
8. **Task B (deviation): headless spike harness** — `b447f86` (test)
9. **Task 3.1: Run the spike** — executed headlessly; human listen check confirmed audibility
10. **Task 3.2: 01-VERIFICATION.md findings + go/no-go** — `a4787a5` (docs)
11. **Task 3.2b: finalize decision after listen check** — `ef63fb3` (docs)

## Files Created/Modified

- `src-tauri/src/tts/supertonic.rs` — Supertonic engine: state, AppData path resolution, `init_engine`/`init_engine_from_dir`, `synth_once`, three spike-mode runners with pure cores, serializable result structs, 9 unit tests
- `src-tauri/tests/supertonic_spike.rs` — 6 `#[ignore]`d integration tests: coverage matrix, stress loop, unsupported probe, sample-rate parity, Kokoro regression, human listen check
- `.planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md` — full findings and the go/no-go decision
- `src-tauri/Cargo.toml` / `Cargo.lock` — sherpa-onnx 1.12.32 → 1.13.2 (resolves 1.13.4)
- `src-tauri/src/tts/mod.rs` — `pub mod supertonic;`
- `src-tauri/src/commands/tts.rs` — `test_supertonic` command with mode discriminator
- `src-tauri/src/lib.rs` — `SupertonicEngineState` in the setup hook, command registration, `spike` re-export facade

## Key Results

| Check | Result |
|-------|--------|
| Coverage matrix (D-14) | **70/70 ok**, 0 empty, 0 error, RTF 0.242 |
| Reuse stress (D-15 / Pitfall #2) | **50/50 ok**, 737 → 738 ms, max 759 ms, identical sample counts |
| ZH / TH probe (D-16) | Both return `None` in 0 ms with `Invalid language` LOGE, **no panic** |
| Sample rate (Pitfall #6) | **44100** across all 120 generations; Kokoro 24000 in-process |
| Kokoro regression (D-02) | **Pass** — 69 160 samples @ 24 kHz, valid RIFF |
| Audibility | **Confirmed by developer** (EN + JA intelligible) |
| Memory | 271.3 MB test-process RSS per resident engine |

## Decisions Made

- **sherpa-onnx confirmed as the Supertonic host.** The `ort`-crate contingency is dropped; Phases 2–4 proceed as roadmapped without re-scoping.
- **Manifest pins `1.13.2` but Cargo resolves `1.13.4`** (published after the research was written). Left as a caret range since the build is green and Kokoro is regression-clean; the resolved version is recorded in VERIFICATION.md.
- **`lib.rs` exposes a narrow `spike` re-export facade** rather than `pub mod tts`. Publishing the whole module surfaced a pre-existing `SentenceChunk` visibility warning in `streaming.rs`, which this phase is forbidden to edit.
- **Kokoro's headless regression test rebuilds its config locally** rather than calling the `AppHandle`-bound `offline::init_engine`, because D-18 forbids refactoring `offline.rs`. Recorded as a known drift risk for Phase 2 to collapse.
- **ENG-03 recorded as satisfied-by-construction, not proven offline** — see Issues.

## Deviations from Plan

### 1. [User-approved] Spike exercised headlessly instead of via devtools

- **Found during:** Task 3.1 checkpoint
- **Issue:** The plan drove the spike through the devtools console (D-09). The user asked whether it could run automatically instead.
- **Fix:** Split every Tauri-bound function into a pure core plus a thin `State`-taking wrapper, then added `tests/supertonic_spike.rs` to drive the cores. The `test_supertonic` devtools command is untouched and still wired — both paths execute identical code.
- **Trade-off:** lost a human ear on all 70 calls (replaced by a 2-sample listen check); gained repeatability, exact numeric data, and a Phase 2 regression baseline.
- **Committed in:** `5883429`, `b447f86`

### 2. [Rule 3 — Blocking] The plan's devtools snippet would not have worked

- **Found during:** Task 3.1 checkpoint preparation
- **Issue:** The plan and RESEARCH Example 6 instruct using `window.__TAURI__.core`, but `withGlobalTauri` is not enabled in `tauri.conf.json`, so `window.__TAURI__` is `undefined`.
- **Fix:** Did **not** enable it — that would violate the "no `tauri.conf.json` changes" invariant guarding Pitfall #3. Documented the working alternative (`await import('/node_modules/@tauri-apps/api/core.js')`) in VERIFICATION.md. Verified the module is ESM and exports `invoke`.
- **Committed in:** `a4787a5` (documentation)

### 3. [User-approved] D-08 and the listen check

- **Found during:** Task 3.1 checkpoint
- **Issue:** D-08 forbids persisted sample collection, but `afplay` requires a file path, and the app UI cannot play Supertonic until Phase 2 builds the selector — so audibility was otherwise unverifiable.
- **Fix:** `listen_check` writes a WAV to the temp dir, plays it, and deletes it in the same test. Put to the user explicitly and approved. Nothing is retained; Phase 3 still builds its own JA corpus.
- **Committed in:** `b447f86`

### 4. [Rule 3 — Blocking] Integration tests could not reach the engine code

- **Found during:** Task B
- **Issue:** `lib.rs` declared `mod tts;` privately, so `tests/` could not reach `supertonic`.
- **Fix:** Added a narrow `pub mod spike` facade re-exporting only what the harness needs. First tried `pub mod tts`, which surfaced a `streaming.rs` visibility warning; reverted since editing `streaming.rs` is forbidden.
- **Committed in:** `5883429`

---

**Total deviations:** 4 (2 user-approved, 2 Rule 3 blocking)
**Impact on plan:** No scope creep. Deviations 1 and 3 were explicit user decisions; 2 and 4 were blockers that had to be solved to complete the plan at all. All plan invariants held.

## Issues Encountered

- **`cargo` resolved sherpa-onnx 1.13.4, not the researched 1.13.2.** Build green and Kokoro regression-clean, so accepted and documented rather than force-pinning with `=1.13.2` (which would also have broken the plan's literal grep check).
- **Two success criteria could not be fully closed and are recorded as gaps, not passes:**
  - **SC #1 "no network calls"** — evidence is indirect (local AppData load, in-process CPU ONNX, no HTTP client). A physically-offline run was recommended but not confirmed performed. ENG-03 should not be described as empirically proven offline until Phase 2 adds a firewalled CI job.
  - **GUI-app RSS** — never captured; the attempt failed because the shell was inside `src-tauri/` where there is no `package.json`, and was not retried. Deferred to Phase 2, which needs the number for ENG-05 anyway. Test-process RSS stands as Phase 1 evidence, explicitly labelled as non-GUI.
- **Kokoro UI playback was never exercised** (same aborted GUI session). The regression is proven at the engine boundary only.
- **SC #4's 1 kHz sine-wave parity test was not run.** Equivalent-or-stronger evidence gathered instead (per-call rate assertions across 7 languages plus the 44.1k/24k in-process contrast). Flagged rather than glossed.

## User Setup Required

One-time, already completed: the Supertonic 3 tarball must be extracted to
`~/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/`
(SHA-256 `82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427`). Phase 2's Model Manager (DL-01..06) replaces this manual step.

## Next Phase Readiness

**Ready.** Phase 2 inherits:

- A production-quality `supertonic.rs` with the pure-core/wrapper split already done — the `EngineId` dispatcher can call the cores directly.
- A re-runnable spike harness as a known-good regression baseline.
- **~139 MB actual model size** (vs ~400 MB researched) for the Model Manager's size-before-download figure — does not change the download-vs-bundle decision, but materially improves the UX promise.
- **~271 MB per-engine RSS budget** for the ENG-05 single-active policy.
- **ZH/TH failure-mode data** for UI-04, plus a recommendation to pre-validate language client-side rather than surfacing sherpa-onnx's ambiguous `None` (the same `None` covers "bad language" and "bad sid").
- **LICENSE correction for Phase 4's LIC-01:** the `LICENSE` file inside the model directory is the **MIT** license covering Supertonic's *sample code* (`Copyright (c) 2025 Supertone Inc.`) — it is **NOT** the OpenRAIL-M model-weights license LIC-01 requires. The model README states the split explicitly and points to `https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE` for OpenRAIL-M. Phase 4 must fetch that separately; shipping the on-disk file alone would distribute the wrong license text for a legal-compliance requirement. Both may ultimately need to ship (MIT for vendored code patterns, OpenRAIL-M for the weights).

**Concerns to carry forward:**

- ENG-03 needs a genuinely offline verification before it can be claimed.
- GUI-app RSS and Kokoro UI playback both still unmeasured.
- The sid → M1–M5/F1–F5 voice-name mapping remains unresolved (UI-02 must spot-listen).
- The headless Kokoro test duplicates `offline.rs` config and could drift; collapse them in Phase 2.
- **Open product question:** the engine advertises 31 languages (en, ko, ja, ar, bg, cs, da, de, el, es, et, fi, fr, hi, hr, hu, id, it, lt, lv, nl, pl, pt, ro, ru, sk, sl, sv, tr, uk, vi) while v1.1 exposes 7. That scope is a product choice, not an engine limit — worth raising for v1.2.

---
*Phase: 01-supertonic-integration-spike*
*Completed: 2026-07-25*

## Self-Check: PASSED

All 8 claimed files exist on disk; all 9 claimed commit hashes resolve in `git log`.
Test suite green at the time of writing: 25 lib tests pass, 6 spike tests correctly
`#[ignore]`d without the model present. No stubs, placeholders or TODO markers were
introduced by this plan.
