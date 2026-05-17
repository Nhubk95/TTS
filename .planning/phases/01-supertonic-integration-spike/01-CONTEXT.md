# Phase 1: sherpa-onnx Supertonic Integration Spike - Context

**Gathered:** 2026-05-17
**Status:** Ready for planning

<domain>
## Phase Boundary

Developer-facing proof-of-concept: prove `sherpa-onnx 1.12.32+` can host Supertonic 3 in this codebase on macOS, and commit a written go/no-go decision on whether sherpa-onnx is the right integration host before any Phase 2 UI work begins.

**Not in this phase:** end-user UI, three-way engine selector, model download UX, settings migration, voice picker. All deferred to Phase 2.

**Roadmap SC #1 scope adjustment (recorded in `<deferred>`):** Phase 1 macOS-only per user decision. Windows + Linux verification deferred to Phase 2.

</domain>

<decisions>
## Implementation Decisions

### Supertonic Version
- **D-01:** Use **Supertonic 3** (latest, ~May 2026 release). 31 languages, claimed Japanese quality improvements.
- **D-02:** Bumping `sherpa-onnx` pin from `1.12.32` to `1.13.x` is allowed if required by Supertonic 3 model support. Kokoro must continue working after bump (regression check).
- **D-03:** If the sherpa-onnx + Supertonic 3 integration fails the spike, **stop and surface findings to the user before escalating**. No auto-fallback to Supertonic 2 or to the `ort`-crate contingency. User decides the pivot.

### Platform Coverage (scope reduction from ROADMAP)
- **D-04:** **macOS only** for Phase 1. Defer Windows and Linux verification to Phase 2 build-out.
- **D-05:** Pass bar = macOS works. If Windows or Linux break in Phase 2, fix at that point.
- **D-06:** User has local access to macOS (primary) and Windows (for later).
- **D-07:** Existing GitHub Actions workflows (macOS + Windows build) are not required to run the spike's stress test in Phase 1.

### Audio Samples
- **D-08:** **No persisted sample collection** during the spike. Dev spot-checks audio plays correctly. Phase 3 (Japanese Quality Validation) builds its own JA test corpus from scratch.

### Test Entry Point
- **D-09:** Add a **devtools-only Tauri command** (suggested name `test_supertonic`) — hidden from the user-facing UI, callable from the Tauri devtools console. Removed or feature-flagged out by end of Phase 2.
- **D-10:** Same command exposes a `--stress-test` mode (or equivalent) that runs the 50-call reuse loop and logs results. No separate Rust integration test for this in Phase 1.
- **D-11:** All spike findings are written to `.planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md` — structured markdown with: platforms tested, language matrix results, voice matrix results, 50-call result, sample-rate result, ZH/TH attempt result, and the go/no-go decision.

### Model File Storage (Spike-time)
- **D-12:** Place the Supertonic 3 model files at the **future production AppData path** during the spike: `~/Library/Application Support/com.tts.app/models/supertonic/` (per `src-tauri/tauri.conf.json` `identifier: "com.tts.app"`). Dev manually downloads from the sherpa-onnx pre-packaged tarball once (per RESEARCH.md).
- **D-13:** This matches Phase 2's planned location, so the path-resolution code written in Phase 1 carries forward unchanged to Phase 2 (Decision #11 of milestone setup confirmed AppData, never bundle).

### Test Coverage Matrix
- **D-14:** Spike tests **all 10 preset voices (M1–M5, F1–F5) × 7 supported languages (EN, JA, KO, FR, DE, ES, VI) = 70 synthesis calls** to validate the full voice × language matrix.
- **D-15:** The 50-call stress loop reuses one voice + one language (e.g., M1 + EN) — separate from the 70-call coverage matrix.

### ZH / TH (Unsupported Languages)
- **D-16:** **Attempt synthesis** for ZH and TH with Supertonic. Capture the failure mode (error message, garbage audio, silent output, panic, whatever happens) into `01-VERIFICATION.md`. Phase 2 uses this to design the fallback UI (UI-04 requirement).

### Code Polish
- **D-17:** **Production quality code** that carries forward to Phase 2 as-is. Mirror the existing `src-tauri/src/tts/offline.rs` patterns: `Arc<Mutex<Option<OfflineTts>>>` state, init via Tauri setup hook, `tokio::task::spawn_blocking`, `pcm_to_wav_bytes` via `hound`. No "rewrite in Phase 2" markers.
- **D-18:** Module location: new `src-tauri/src/tts/supertonic.rs` as a sibling of `offline.rs` (do not refactor `offline.rs` in Phase 1).

### Claude's Discretion
- Exact module/file naming for the new Tauri command beyond the suggested `test_supertonic` name.
- HuggingFace download mechanism (curl / wget / manual click) — dev's choice. Just needs to be reproducible.
- Stress-loop pacing (back-to-back vs with brief sleep) — choose what reveals reuse bugs best.
- Log verbosity for `01-VERIFICATION.md` data capture.
- Sample-rate parity verification mechanism beyond "read sample rate from generation result, not hardcoded" (e.g., assert vs eprintln).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone-level
- `.planning/PROJECT.md` — Project context, validated v1.0 stack, key decisions
- `.planning/REQUIREMENTS.md` — v1.1 requirements (ENG-03 + ENG-01 backend half are the targets for this phase)
- `.planning/ROADMAP.md` §Phase 1 — Goal, 5 success criteria, dependencies (note: SC #1 scope reduced per D-04)
- `.planning/STATE.md` — Milestone state + 7 user-confirmed v1.1 decisions

### Research (consume in this order)
- `.planning/research/SUMMARY.md` — Reconciled stack/architecture (sherpa-onnx as host, NOT ort crate)
- `.planning/research/PITFALLS.md` §1, §2, §5, §6, §8 — The five critical pitfalls Phase 1 must address or surface
- `.planning/research/STACK.md` — **Treat the `ort` crate / `load-dynamic` recommendation as OBSOLETE** per SUMMARY reconciliation. Read for bundle/license context only.
- `.planning/research/ARCHITECTURE.md` — `EngineId` enum + `match` dispatch shape (Phase 2 will use; Phase 1 just adds Supertonic module without yet refactoring dispatch). **The `helper.rs` port recommendation is OBSOLETE** per SUMMARY.
- `.planning/research/FEATURES.md` — Voice list (M1–M5, F1–F5), language coverage, output format facts

### External (sherpa-onnx Supertonic integration)
- [sherpa-onnx Discussion #2833](https://github.com/k2-fsa/sherpa-onnx/discussions/2833) — Supertonic integration confirmation
- [sherpa-onnx Supertonic Node example](https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/test_tts_non_streaming_supertonic_en.js) — reference for sherpa-onnx config shape
- [sherpa-onnx Releases](https://github.com/k2-fsa/sherpa-onnx/releases) — v1.12.29 added Supertonic2, v1.13.x adds Supertonic3 (verify exact version at planning time)
- [Supertonic 3 on Hugging Face](https://huggingface.co/Supertone/supertonic-3) — Model files, language list, sample rate

### Existing patterns to mirror (read these files)
- `src-tauri/src/tts/offline.rs` — Kokoro engine pattern (state, init, generate, get_model_dir fallback chain)
- `src-tauri/src/tts/streaming.rs` — Sentence-streaming orchestration (not modified in Phase 1)
- `src-tauri/src/commands/tts.rs` — Tauri command dispatch (Phase 1 adds new test command alongside; does NOT refactor existing dispatch)
- `src-tauri/Cargo.toml` — `sherpa-onnx = "1.12.32"` line to potentially bump

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`OfflineTts` setup pattern (`offline.rs`)**: Apply the same `Arc<Mutex<Option<OfflineTts>>>` + `unwrap_or_else(uninitialized)` + `spawn_blocking` pattern for Supertonic. Direct copy/adapt.
- **`get_model_dir` fallback chain (`offline.rs:29-69`)**: Useful as a reference for the AppData-relative model path resolution in `supertonic.rs`. Different fallback set (no `resource_dir`, only `AppDataDir` for spike).
- **`pcm_to_wav_bytes` (likely in `offline.rs` or `streaming.rs`)**: Reuse for converting Supertonic raw PCM output to a WAV buffer for devtools playback / inspection.
- **`hound::WavSpec/WavWriter/Cursor` pattern**: Already in use for WAV emission.
- **`tokio::task::spawn_blocking`**: Already used to wrap synchronous sherpa-onnx calls; same wrap for Supertonic.

### Established Patterns
- **Single managed state per engine type**: `TtsEngineState` for Kokoro lives in `tauri::AppHandle`'s managed state. Phase 1 adds parallel `SupertonicEngineState` managed in the same way.
- **Engine dispatch in `commands/tts.rs`**: Currently an `if engine == "offline"` branch. Phase 1 does NOT refactor this — it adds a separate `test_supertonic` command. Phase 2 owns the `EngineId` enum + match refactor.
- **`eprintln!` for runtime diagnostics**: Pre-existing convention (`offline.rs` lines 35, 42, 49, 58). Use for Phase 1 verification logging too.
- **Error returns as `Result<T, String>`**: All Tauri commands return `Result<_, String>` with human-readable error messages. Match this for the test command.
- **`#[cfg(debug_assertions)]` or feature flags**: Not yet used in `offline.rs`. Consider for hiding the `test_supertonic` command from release builds.

### Integration Points
- **`src-tauri/src/lib.rs`** (or `main.rs`) Tauri setup hook: register `SupertonicEngineState` and the new test command. Do NOT remove the existing Kokoro setup.
- **`src-tauri/Cargo.toml`**: `sherpa-onnx` version line, possible bump.
- **`src-tauri/src/tts/mod.rs`**: Add `pub mod supertonic;`.
- **`src-tauri/src/commands/mod.rs`**: Wire new command.
- **AppData path resolution**: `tauri::AppHandle::path().app_data_dir()` (Tauri 2 API). Spike must work on macOS (`~/Library/Application Support/<bundle_identifier>/`).

</code_context>

<specifics>
## Specific Ideas

- **"Carry forward, don't redo"**: Production-quality code (D-17) means Phase 2 should be able to take `supertonic.rs` as-is and just wire it into the new `EngineId` dispatcher.
- **"Stop and decide if it fails"**: Phase 1 is gated. If sherpa-onnx + Supertonic 3 doesn't synthesize cleanly on macOS, do not silently try Supertonic 2 or ort crate — surface to user with what was observed.
- **Voice naming convention**: Supertonic voices are M1–M5 (male) and F1–F5 (female). Use these IDs verbatim (no rename, no friendly-name overlay yet — that's a Phase 2 UI concern).
- **Mirror, don't merge**: `supertonic.rs` is a sibling of `offline.rs`, not a refactor of it. Two engine files coexist.

</specifics>

<deferred>
## Deferred Ideas

### Deferred to Phase 2
- **Windows + Linux platform verification** — ROADMAP Phase 1 SC #1 reduction per D-04. Fix when they break (D-05). Captured as scope adjustment, not lost.
- **`EngineId` enum + dispatcher refactor** — ARCHITECTURE recommends this; Phase 1 keeps existing `if engine == "offline"` and adds Supertonic alongside. Refactor lands in Phase 2 when the third engine appears in the user-facing selector.
- **Removing the `test_supertonic` devtools command** — Phase 2 decides whether to keep behind a debug flag or strip entirely.
- **AppData download UX** — Spike places files manually at the AppData path; Phase 2 builds the on-demand download (DL-01..06).

### Deferred to Phase 3
- **JA quality measurement / A/B harness** — Sample collection skipped per D-08. Phase 3 builds its own corpus.
- **Pitch-accent minimal-pair tests** (橋/箸/端) — Phase 3.
- **Kokoro JA failure-case sample comparisons** — Phase 3.

### Deferred to Phase 4
- **OpenRAIL-M license file bundling + first-use notice** — Phase 4 (LIC-01..03).

### Other (out of scope for v1.1)
- **`ort` crate contingency path** — Only revisited if Phase 1 fails AND user (per D-03) directs us to.
- **Supertonic 2 as a fallback** — Only revisited per D-03.
- **Supertonic Voice Builder, expression tags, language-agnostic mode** — Per REQUIREMENTS.md v1.1 Out of Scope table.

</deferred>

---

*Phase: 01-supertonic-integration-spike*
*Context gathered: 2026-05-17*
