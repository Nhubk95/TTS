# Roadmap: TTS Language Learning App

## Completed Milestones

- **v1.0 MVP** (2026-03-22) — 4 phases, 11 plans. Desktop TTS app with dual engine (Google Cloud + Kokoro offline), 9 languages, streaming playback. [Details](milestones/v1.0-ROADMAP.md)

## Current Milestone: v1.1 Supertonic Engine

### Overview

This roadmap adds Supertonic as a third on-device TTS engine alongside Google Cloud and Kokoro, in four phases. Phase 1 is a load-bearing integration spike that proves `sherpa-onnx` can host Supertonic in this project on macOS/Windows/Linux before any UI work — if it fails, the architecture pivots to an `ort`-crate contingency that re-scopes everything downstream. Phase 2 is the largest phase: it builds the on-demand Model Manager (download with progress/resume/integrity-check), the single-active-engine memory policy, the three-way engine selector with per-engine voice memory, and the Zustand v1→v2 state migrator — all required before Supertonic appears in the user-facing selector (Pitfalls #3 + #5 are hard gates). Phase 3 validates the milestone's stated driver ("better Japanese") with a debug-mode A/B harness and native-speaker testing; its findings gate v1.2's JA-default decision rather than v1.1 itself. Phase 4 closes the OpenRAIL-M license-compliance gate (bundled LICENSE, About screen, first-use notice) and verifies macOS notarization survives the v1.1 native-deps changes.

### Phase Numbering

- Integer phases (1, 2, 3, 4): Planned v1.1 milestone work (restarted at 1; v1.0 phases archived to `milestones/v1.0-phases/`)
- Decimal phases (e.g., 2.1): Urgent insertions only (marked INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

### Phases

- [x] **Phase 1: sherpa-onnx Supertonic Integration Spike** — Prove sherpa-onnx can host Supertonic in this project on all three platforms before any UI work — **GO: sherpa-onnx proven on macOS** (Windows/Linux deferred to Phase 2 per D-04)
- [ ] **Phase 2: Engine Management + Model Manager** — On-demand download UX, single-active-engine memory policy, three-way selector, state migration
- [ ] **Phase 3: Japanese Quality Validation** — A/B harness and native-speaker testing to characterize JA quality vs Kokoro
- [ ] **Phase 4: Release Preparation** — OpenRAIL-M license compliance, macOS notarization regression check, docs

## Phase Details

### Phase 1: sherpa-onnx Supertonic Integration Spike
**Goal**: Prove that `sherpa-onnx` (already shipped) can host the Supertonic model in this project on macOS, Windows, and Linux — and that the integration is safe to build the UI on top of
**Depends on**: Nothing (first phase)
**Requirements**: ENG-03 (on-device, no network calls during synthesis); backend half of ENG-01 (Supertonic reachable in the Rust dispatcher — UI completion deferred to Phase 2)
**Success Criteria** (what must be TRUE):
  1. From a developer-only entrypoint (devtools or test command), Supertonic synthesizes audible audio on macOS, Windows, and Linux with no network calls during synthesis (verified by offline-mode test)
  2. The same `OfflineTts` Supertonic instance generates audio for 50 consecutive calls on all three platforms without crashing, hanging, or producing silent output (Pitfall #2 gate)
  3. The language matrix is empirically confirmed: EN, JA, KO, FR, DE, ES, VI each synthesize correctly; ZH and TH are explicitly verified as unsupported (Pitfall #8)
  4. Audio plays back at correct pitch (Supertonic's 44.1 kHz sample rate is read from the generation result, not hardcoded) — verified with a 1 kHz sine-wave parity test against Kokoro (Pitfall #6)
  5. A written go/no-go decision is committed: either "sherpa-onnx proven, proceed to Phase 2" or "sherpa-onnx blocked, escalate to `ort`-crate contingency and re-scope Phases 2–4" (no third option)
**Plans**: 1 plan

**Outcome (2026-07-25): GO — proceed to Phase 2.** See `phases/01-supertonic-integration-spike/01-VERIFICATION.md`.
  - SC #1: **partial** — audibility confirmed by human listen check on macOS; "no network calls" is satisfied-by-construction, no physically-offline run performed. Windows/Linux out of scope per D-04.
  - SC #2: **pass** — 50/50 calls, latency flat 737 → 738 ms, byte-identical output (macOS only).
  - SC #3: **pass** — 70/70 across EN/JA/KO/FR/DE/ES/VI; ZH+TH return `None` + `Invalid language` LOGE with no panic.
  - SC #4: **pass** — 44100 on all 120 generations; the 1 kHz sine-wave method was not used, equivalent per-call rate assertions + the Kokoro 24 kHz in-process contrast were.
  - SC #5: **pass** — decision committed.
  - Carried to Phase 2: GUI-app RSS and Kokoro UI playback unmeasured; offline proof outstanding; sid → voice-name mapping unresolved. Model is ~139 MB (not ~400 MB); engine advertises 31 languages, not 7.

Plans:
- [x] 01-01-PLAN.md — Bump sherpa-onnx to 1.13.2, add `supertonic.rs` engine module + `test_supertonic` devtools command, run coverage/stress/unsupported spike modes (executed headlessly via `tests/supertonic_spike.rs`), commit go/no-go decision in `01-VERIFICATION.md`

### Phase 2: Engine Management + Model Manager
**Goal**: Users can choose Supertonic in the engine selector and have it download, install, persist, and switch safely — without the installer growing, without memory doubling, and without losing their existing v1.0 settings
**Depends on**: Phase 1
**Requirements**: ENG-01 (UI completion — selector exposes Supertonic), ENG-02 (7 supported languages exposed), ENG-04 (streaming parity with Kokoro pattern), ENG-05 (single-active memory policy), DL-01, DL-02, DL-03, DL-04, DL-05, DL-06 (full on-demand download UX), UI-01, UI-02, UI-03, UI-04, UI-05 (selector + voices + speed clamp + language-gap UX + per-engine voice memory), STATE-01, STATE-02 (migration + persistence)
**Success Criteria** (what must be TRUE):
  1. A brand-new v1.1 install can use Google Cloud TTS immediately; selecting Supertonic for the first time presents a Model Manager that shows size-before-download, supports cancel, reports download progress as percent + MB, resumes from the last completed byte if interrupted, and SHA-256-verifies files before first load — and the Supertonic model is **not** in the installer (installer size diff vs v1.0 is under 50 MB)
  2. The engine selector shows three options (Google Cloud / Kokoro / Supertonic); selecting a Supertonic-unsupported language (ZH or TH) while Supertonic is active surfaces a clear UI hint and offers Kokoro/Google as the alternative; selecting a supported language displays Supertonic's preset voices (M1–M5, F1–F5); the speed slider clamps to 0.7–2.0 with a tooltip while Supertonic is active (0.5–2.0 elsewhere); the user's per-language voice choice is remembered separately for Kokoro and Supertonic
  3. Long-text synthesis with Supertonic uses the same sentence-chunking + progress-callback streaming pattern as Kokoro (verified by playing a 4+ sentence paragraph and observing per-sentence progress events identical in shape to Kokoro's)
  4. Switching offline engines releases the previous engine before loading the new one — no more than one engine is ever resident, verified structurally, and the measured round-trip RSS is recorded (single-active policy enforced; Pitfall #5)
     > **Amended 2026-07-25 on measured evidence (plan 02-02, user decision).** Originally read: *"process RSS after Kokoro → Supertonic → Kokoro round-trips does not exceed the single-engine peak measured in Phase 1."* That is not achievable. The 02-02 RSS probe measured a **868–937 MB** round trip (two runs) against the ~270–295 MB yardstick, and releasing Supertonic returned **0.06 MB** — ONNX Runtime's arena allocator does not return memory on session destroy and sherpa-onnx 1.13.4 exposes no `enable_cpu_mem_arena` knob. The yardstick was also **Supertonic-only**: Kokoro's own ~590 MB load delta was never covered by it. The criterion is narrowed to what the code can actually guarantee — one resident engine, proven structurally — plus a recorded measurement. Evidence: `phases/02-engine-management-model-manager/02-02-rss-probe.json`.
  5. An existing v1.0 user upgrading to v1.1 launches the app and finds their previous engine setting auto-migrated (`engine: "offline"` → `engine: "kokoro"`) with no data loss; restarting the app preserves their engine choice and their per-engine, per-language voice choices
  6. The user can remove the downloaded Supertonic model from settings and reclaim the disk space; model files live under the OS-appropriate `AppDataDir`, never inside the app bundle and never in `~/.cache` (Pitfall #11)
**Plans**: 14 plans (7 waves)

Plans:
- [x] 02-01-PLAN.md — Frontend logic foundations: jest-dom test setup, `src/lib/engines.ts` (EngineId, per-engine languages, speed clamp, streaming thresholds), pure `migrateAppState` v0→v2 migrator, all unit-tested
- [x] 02-02-PLAN.md — `OfflineEngineSlot` single-active engine slot + `EngineId`, `AppHandle`-free `init_kokoro_from_dir` core, ignored round-trip RSS probe + early D-28 memory measurement checkpoint
- [x] 02-03-PLAN.md — Cargo deps (sha2/tar/bzip2/fs4/tempfile) + `models/manifest.rs` single source of truth (123 MB transfer / 139 MB disk) + `models/store.rs` status/size/remove/free-space
- [x] 02-04-PLAN.md — D-17 listen harness for all 10 Supertonic sids, human listen checkpoint, `src/lib/supertonicVoices.ts` with the verified Male/Female mapping
- [x] 02-05-PLAN.md — Resumable downloader: `download_with_range` (206/200/416/oversized-part branches), streaming `verify_sha256`, staged atomic `install_from_archive`, `download_and_install` one-silent-retry orchestrator, local HTTP double + in-test tarball fixture
- [x] 02-06-PLAN.md — De-eager the `setup` hook, `EngineId` dispatcher with lazy load, per-engine `GenerationConfig` (`extra.lang` + `num_steps: 8`) fixing the silent no-audio bug, `release_offline_engine`, retire `test_supertonic`, extend the spike harness with streaming-parity tests
- [x] 02-07-PLAN.md — appStore v2: nested `selectedVoices[engine][lang]`, `lastSupertonicVoice` seed, non-persisted download slice, `version: 2` + `migrate` + `partialize`, D-23/D-30 speed clamp write-back, hydration round-trip tests
- [x] 02-08-PLAN.md — `commands/models.rs`: `model_status`, `check_model_free_space`, throttled `start_model_download` over a `Channel<DownloadEvent>`, `cancel_model_download`, `remove_model` (releases the engine first), all registered in `lib.rs`
- [x] 02-09-PLAN.md — Unify voice catalogues behind `getVoicesFor(engine, lang)` / `formatVoiceName`, rewrite `VoiceSelector` for three engines with per-engine memory and D-20 seeding
- [x] 02-10-PLAN.md — `hasLanguageGap`/`languageGapMessage`/`languageGapTooltip`, per-engine `SpeedSelector` with clamp tooltip and the offline-disable bug fix, two-variant `QualityIndicator` (JA note + ZH/TH gap with `Switch to Kokoro`), gap-aware `PlayButton`
- [x] 02-11-PLAN.md — `ui/progress`, typed model command wrappers, `modelManager` controller singleton, `ModelManagerDialog` (all seven states), background `DownloadIndicator` pill, Settings "Offline models" section with two-step Remove
- [x] 02-12-PLAN.md — Three-option `EngineSelector` with deferred commit, `useEngineSelection` (stop → abort → release → verify → commit, auto-switch + ready toast on install), engine-aware `useTts` with per-engine streaming threshold and the D-14 re-download toast
- [x] 02-13-PLAN.md — `[stream-latency]` instrumentation, D-16 first-audio measurement across the 7 languages (human checkpoint), commit the measured `STREAMING_THRESHOLD_CHARS.supertonic` with its evidence
- [ ] 02-14-PLAN.md — macOS full manual pass (download e2e, resume, airplane-mode offline proof, GUI RSS, migration, removal), Windows pass (D-31), write `02-VERIFICATION.md`

### Phase 3: Japanese Quality Validation
**Goal**: Produce a defensible, evidence-backed answer to "is Supertonic actually better than Kokoro for Japanese in this app?" — gating the v1.2 JA-default decision without making any user-facing claim in v1.1
**Depends on**: Phase 2 (needs working three-engine plumbing to compare); may parallelize with Phase 4 if calendar permits
**Requirements**: QUAL-01 (debug-mode A/B harness), QUAL-02 (documented findings in `engineQuality.ts` and PROJECT.md)
**Success Criteria** (what must be TRUE):
  1. A debug-mode A/B comparison tool exists in the app (gated behind a developer flag, not user-visible) that plays the same input text through Kokoro and Supertonic in a blind, randomly-ordered pair and collects a 5-point Likert rating per audio for naturalness, phoneme duration, and pitch-accent correctness
  2. The test corpus includes pitch-accent minimal pairs (橋/箸/端), the documented Kokoro JA failure-case words (中国人, つまり, ちょっと), and **「ご覧ください」** — a context-dependent kanji reading that Supertonic gets wrong in this app while Google Cloud and Supertone's own web demo get it right (found during Phase 2's manual pass) — so wins or losses on these specific items are recorded, not lost in averages
     > **Read `phases/03-japanese-quality-validation/03-CARRIED-FINDINGS.md` before planning this phase.** It carries three evidence-backed findings from Phase 2: the Supertonic kanji misreading and its investigated cause (`n_langs = 0`, character-level encoder, no G2P, `opensource-multilingual` split), the fact that Kokoro's Japanese runs through espeak-ng rather than the reference Misaki/pyopenjtalk G2P, and a Phase 2 claim about `extra.lang` that this phase should settle with a listen test.
  3. At least three native Japanese-speaking raters complete the blind A/B; their preferences and ratings are documented in `src/data/engineQuality.ts` (or equivalent) and summarized in PROJECT.md with a clear decision recommendation for v1.2 (default JA to Supertonic / keep both visible / default JA to Kokoro)
  4. No v1.1 user-facing copy claims that Supertonic is "better" or an "upgrade" for Japanese; the existing Kokoro C/C- JA warning is not removed in v1.1 (gated on this phase's outcome, executed in v1.2)
**Plans**: TBD

Plans:
- [ ] 03-01: TBD (run `/gsd:plan-phase 3` to break down)

### Phase 4: Release Preparation
**Goal**: Close the OpenRAIL-M license-compliance gate, verify macOS notarization still passes with the v1.1 native-deps changes, and ship release docs
**Depends on**: Phase 2 (legal text references the actual UI flow); may parallelize with Phase 3
**Requirements**: LIC-01 (bundled LICENSE file), LIC-02 (About / Licenses screen lists Supertonic), LIC-03 (first-use acceptable-use notice)
**Success Criteria** (what must be TRUE):
  1. The Supertonic OpenRAIL-M LICENSE text ships inside the installed app at `resources/licenses/supertonic-MODEL-LICENSE` and is bundled by the Tauri build on all three platforms (verified by inspecting a release-build artifact)
  2. The app's About / Licenses screen lists Supertonic alongside the other OSS components and surfaces a link or readable view of its full license text
  3. The first time a user selects Supertonic in the engine selector (post-download, pre-synthesis), a one-time modal appears summarizing the OpenRAIL-M acceptable-use restrictions and the "audio is machine-generated" disclaimer; dismissing it records the acknowledgment so it never reappears
  4. A macOS notarization end-to-end run on a release-candidate build passes without `externalBin`-related errors (Pitfall #9 regression check), and the v1.1 installer size diff vs v1.0 is re-verified to be under 50 MB (Pitfall #3 invariant)
**Plans**: TBD

Plans:
- [ ] 04-01: TBD (run `/gsd:plan-phase 4` to break down)

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4. Phase 1 is a gate (its decision criterion determines whether Phases 2–4 proceed as designed or re-scope around an `ort`-crate contingency). Phase 4 may parallelize with Phase 3 once Phase 2 ships.

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. sherpa-onnx Supertonic Integration Spike | 0/0 | Not started | - |
| 2. Engine Management + Model Manager | 0/0 | Not started | - |
| 3. Japanese Quality Validation | 0/0 | Not started | - |
| 4. Release Preparation | 0/0 | Not started | - |
