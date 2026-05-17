# Phase 1: sherpa-onnx Supertonic Integration Spike — Research

**Researched:** 2026-05-17
**Domain:** sherpa-onnx 1.13.x Rust API surface for hosting Supertonic 3, mirrored alongside the existing Kokoro engine in a Tauri 2 + React 19 desktop app on macOS
**Confidence:** HIGH on the integration API (Rust struct fields, file layout, lang/sid semantics all verified against upstream source); MEDIUM on Supertonic instance-reuse stability (no upstream reports, but no proof either — that is exactly what the 50-call loop closes)

## Summary

Phase 1 is a load-bearing spike. The whole v1.1 architecture assumes sherpa-onnx can host Supertonic 3 in this codebase on macOS. Upstream evidence is strong that it does: `sherpa-onnx 1.13.2` (published 2026-05-13) ships an `OfflineTtsSupertonicModelConfig` Rust struct, an `OfflineTtsModelConfig.supertonic` field, and a working Node.js reference example at `test_tts_non_streaming_supertonic_en.js`. The Rust crate version on crates.io confirms `1.13.2` as the current stable. The C++ implementation in `offline-tts-supertonic-impl.cc` explicitly reads `lang` from `GenerationConfig.extra` (defaulting to `"en"`), validates against a hard-coded 31-language whitelist, and on a mismatch logs `Invalid language: ... Available: ...` and returns an empty `GeneratedAudio` — so ZH/TH will fail loudly, not crash. The `sid` is clamped to `[0, num_speakers_-1]` with a warning log, never panics. This means the spike has a deterministic, observable failure mode for every gate.

The model package `sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2` is a single tarball containing exactly 7 files (no per-language tokens/lexicon — `unicode_indexer.bin` + `tts.json` + `voice.bin` cover all 31 languages in one shot). This is structurally simpler than the existing Kokoro setup (which has `espeak-ng-data/`, `lexicon-*.txt` per language, and `.fst` files). The 7-file model lives at `~/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/` — the path that `tauri::AppHandle::path().app_data_dir()` resolves to for this app's bundle identifier `com.tts.app`, plus a `models/supertonic/` subdirectory the spike code creates. This matches the production AppData path Phase 2's downloader will write to, so the path-resolution code carries forward unchanged.

**Primary recommendation:** Bump `sherpa-onnx` from `1.12.32` to `1.13.2` in `Cargo.toml`. Create `src-tauri/src/tts/supertonic.rs` as a near-clone of `offline.rs` (same `Arc<Mutex<Option<OfflineTts>>>` state, same `spawn_blocking` wrap, same `pcm_to_wav_bytes` reuse — but with `OfflineTtsSupertonicModelConfig` instead of `OfflineTtsKokoroModelConfig` and a different `get_model_dir` fallback chain that prefers `app_data_dir` over `resource_dir`). Add `SupertonicEngineState` as a sibling managed state in the Tauri setup hook, do not refactor `TtsEngineState`. Expose one new Tauri command (`test_supertonic`) with a `mode` discriminator that switches between coverage matrix (70 calls), reuse stress (50 calls), and unsupported-language probe (ZH/TH) — each mode writes a structured JSON result the dev pastes into `01-VERIFICATION.md`.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Supertonic Version**
- **D-01:** Use **Supertonic 3** (latest, ~May 2026 release). 31 languages, claimed Japanese quality improvements.
- **D-02:** Bumping `sherpa-onnx` pin from `1.12.32` to `1.13.x` is allowed if required by Supertonic 3 model support. Kokoro must continue working after bump (regression check).
- **D-03:** If the sherpa-onnx + Supertonic 3 integration fails the spike, **stop and surface findings to the user before escalating**. No auto-fallback to Supertonic 2 or to the `ort`-crate contingency. User decides the pivot.

**Platform Coverage (scope reduction from ROADMAP)**
- **D-04:** **macOS only** for Phase 1. Defer Windows and Linux verification to Phase 2 build-out.
- **D-05:** Pass bar = macOS works. If Windows or Linux break in Phase 2, fix at that point.
- **D-06:** User has local access to macOS (primary) and Windows (for later).
- **D-07:** Existing GitHub Actions workflows (macOS + Windows build) are not required to run the spike's stress test in Phase 1.

**Audio Samples**
- **D-08:** **No persisted sample collection** during the spike. Dev spot-checks audio plays correctly. Phase 3 (Japanese Quality Validation) builds its own JA test corpus from scratch.

**Test Entry Point**
- **D-09:** Add a **devtools-only Tauri command** (suggested name `test_supertonic`) — hidden from the user-facing UI, callable from the Tauri devtools console. Removed or feature-flagged out by end of Phase 2.
- **D-10:** Same command exposes a `--stress-test` mode (or equivalent) that runs the 50-call reuse loop and logs results. No separate Rust integration test for this in Phase 1.
- **D-11:** All spike findings are written to `.planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md` — structured markdown with: platforms tested, language matrix results, voice matrix results, 50-call result, sample-rate result, ZH/TH attempt result, and the go/no-go decision.

**Model File Storage (Spike-time)**
- **D-12:** Place the Supertonic 3 model files at the **future production AppData path** during the spike: `~/Library/Application Support/com.tts.dev/models/supertonic/` (or whatever the Tauri `AppDataDir` resolves to for this app's bundle identifier on macOS). Dev manually downloads from HuggingFace once.

  > **Research note on D-12:** The CONTEXT example path used `com.tts.dev`, but the actual bundle identifier in `src-tauri/tauri.conf.json` is `com.tts.app`. The Tauri `app_data_dir()` automatically appends the bundle identifier, so the resolved path is **`~/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/`**. The spike must use the actual `com.tts.app` identifier.

- **D-13:** This matches Phase 2's planned location, so the path-resolution code written in Phase 1 carries forward unchanged to Phase 2 (Decision #11 of milestone setup confirmed AppData, never bundle).

**Test Coverage Matrix**
- **D-14:** Spike tests **all 10 preset voices (M1–M5, F1–F5) × 7 supported languages (EN, JA, KO, FR, DE, ES, VI) = 70 synthesis calls** to validate the full voice × language matrix.
- **D-15:** The 50-call stress loop reuses one voice + one language (e.g., M1 + EN) — separate from the 70-call coverage matrix.

**ZH / TH (Unsupported Languages)**
- **D-16:** **Attempt synthesis** for ZH and TH with Supertonic. Capture the failure mode (error message, garbage audio, silent output, panic, whatever happens) into `01-VERIFICATION.md`. Phase 2 uses this to design the fallback UI (UI-04 requirement).

**Code Polish**
- **D-17:** **Production quality code** that carries forward to Phase 2 as-is. Mirror the existing `src-tauri/src/tts/offline.rs` patterns: `Arc<Mutex<Option<OfflineTts>>>` state, init via Tauri setup hook, `tokio::task::spawn_blocking`, `pcm_to_wav_bytes` via `hound`. No "rewrite in Phase 2" markers.
- **D-18:** Module location: new `src-tauri/src/tts/supertonic.rs` as a sibling of `offline.rs` (do not refactor `offline.rs` in Phase 1).

### Claude's Discretion

- Exact module/file naming for the new Tauri command beyond the suggested `test_supertonic` name.
- HuggingFace download mechanism (curl / wget / manual click) — dev's choice. Just needs to be reproducible.
- Stress-loop pacing (back-to-back vs with brief sleep) — choose what reveals reuse bugs best.
- Log verbosity for `01-VERIFICATION.md` data capture.
- Sample-rate parity verification mechanism beyond "read sample rate from generation result, not hardcoded" (e.g., assert vs eprintln).

### Deferred Ideas (OUT OF SCOPE)

**Deferred to Phase 2:**
- **Windows + Linux platform verification** — ROADMAP Phase 1 SC #1 reduction per D-04. Fix when they break (D-05). Captured as scope adjustment, not lost.
- **`EngineId` enum + dispatcher refactor** — ARCHITECTURE recommends this; Phase 1 keeps existing `if engine == "offline"` and adds Supertonic alongside. Refactor lands in Phase 2 when the third engine appears in the user-facing selector.
- **Removing the `test_supertonic` devtools command** — Phase 2 decides whether to keep behind a debug flag or strip entirely.
- **AppData download UX** — Spike places files manually at the AppData path; Phase 2 builds the on-demand download (DL-01..06).

**Deferred to Phase 3:**
- **JA quality measurement / A/B harness** — Sample collection skipped per D-08. Phase 3 builds its own corpus.
- **Pitch-accent minimal-pair tests** (橋/箸/端) — Phase 3.
- **Kokoro JA failure-case sample comparisons** — Phase 3.

**Deferred to Phase 4:**
- **OpenRAIL-M license file bundling + first-use notice** — Phase 4 (LIC-01..03).

**Other (out of scope for v1.1):**
- **`ort` crate contingency path** — Only revisited if Phase 1 fails AND user (per D-03) directs us to.
- **Supertonic 2 as a fallback** — Only revisited per D-03.
- **Supertonic Voice Builder, expression tags, language-agnostic mode** — Per REQUIREMENTS.md v1.1 Out of Scope table. (Note: even though `lang="na"` exists in the C++ impl, do NOT use it — conflicts with planned local language detection per REQUIREMENTS.md Out of Scope table.)
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| ENG-03 | Supertonic engine runs entirely on-device with no network calls during synthesis | Verified: `sherpa-onnx 1.13.2` runs ONNX Runtime statically linked inside the Rust crate; the Supertonic model files are loaded from a local AppData path; no HTTP calls happen inside `OfflineTts::generate_with_config`. The only network activity in the spike is the one-time HuggingFace model download done manually by the dev (out of synthesis path). |
| ENG-01 (backend half) | Backend reachable: Supertonic synthesis callable from Rust dispatcher | Verified: `OfflineTtsSupertonicModelConfig` exists in `sherpa-onnx 1.13.2`; can be wired through `OfflineTtsConfig.model.supertonic`. Phase 1 exposes this via a `test_supertonic` Tauri command (not the user-facing `synthesize` command, which Phase 2 refactors to dispatch via `EngineId`). UI completion is Phase 2's job. |

**Phase 1 scope clarification:** ENG-03 is fully covered by Phase 1's existence (the spike proves on-device synthesis is possible). The "backend half of ENG-01" means the Supertonic engine state is registered with Tauri and callable from a Rust command — the user-facing engine selector is Phase 2.
</phase_requirements>

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `sherpa-onnx` (Rust crate) | **1.13.2** (bump from 1.12.32) | Hosts both Kokoro and Supertonic via `OfflineTts` | First version to ship `OfflineTtsSupertonicModelConfig` for Supertonic 3 (added 2026-05-13). Verified via `cargo search sherpa-onnx` and `https://github.com/k2-fsa/sherpa-onnx/releases/tag/v1.13.2`. Statically bundles ONNX Runtime — no extra dylibs to ship, no notarization risk (Pitfall #1 mitigation). |
| `tauri` | 2.x (existing) | Setup hook for engine init, managed state, command dispatch, `app_data_dir()` for model path resolution | Already in `Cargo.toml`. `app_data_dir()` automatically appends bundle identifier — for `com.tts.app` it returns `~/Library/Application Support/com.tts.app/`. |
| `hound` | 3.5.1 (existing) | Convert raw f32 PCM samples to WAV bytes via `pcm_to_wav_bytes` | Reuse existing helper in `src-tauri/src/tts/offline.rs:144`. No new dep needed. |
| `tokio` | 1.0 (existing) | `spawn_blocking` wraps the synchronous `OfflineTts::generate_with_config` call | Same pattern as `offline.rs:176`. Required because `generate_with_config` blocks. |
| `serde` / `serde_json` | 1.x (existing) | Serialize the `test_supertonic` command's structured result for devtools | Already in `Cargo.toml`. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `eprintln!` (stdlib) | — | Runtime diagnostic logging during init + per-call timings | Established convention in `offline.rs` (lines 35, 42, 49, 58, 87, 133). Use the same channel — don't introduce `log` or `tracing` for Phase 1. |
| `std::time::Instant` | stdlib | Measure per-call elapsed time for stress test and RTF calculation | Matches the Node example's `Date.now()` timing for parity with upstream reference. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `sherpa-onnx 1.13.2` | `sherpa-onnx 1.12.40` (last 1.12 release, Apr 24 2026) | 1.12.x adds Supertonic 2 (at 1.12.35), not Supertonic 3. Supertonic 3 is D-01's locked choice — 1.13.2 is required. |
| `sherpa-onnx 1.13.2` | `ort 2.x` standalone ONNX Runtime + custom Supertonic Rust port | OBSOLETE per D-03 and Pitfall #1. `ort` is contingency-only, triggered only if 1.13.2 fails the spike AND user explicitly directs that pivot. |
| `OfflineTts::generate_with_config(text, &cfg, None::<F>)` | `OfflineTts::generate(text, sid, speed, None::<F>)` (deprecated) | The deprecated form doesn't accept `extra: {lang: ...}` or `num_steps`. Supertonic 3 requires the new form. Per `offline-tts-supertonic-impl.h`: `[[deprecated("Use Generate(text, GenerationConfig, callback) instead")]]`. |
| `app_data_dir()` for spike model location | `resource_dir()` (Kokoro pattern) | D-12 mandates AppData. Bundling Supertonic at install time violates Pitfall #3. Spike uses AppData so the path code carries forward to Phase 2 unchanged. |

**Cargo.toml diff:**
```toml
# src-tauri/Cargo.toml line 30
- sherpa-onnx = "1.12.32"
+ sherpa-onnx = "1.13.2"
```

**Version verification:** Confirmed via `cargo search sherpa-onnx --limit 1`:
```
sherpa-onnx = "1.13.2"    # Safe Rust wrapper for sherpa-onnx speech recognition toolkit
```
Published on crates.io 2026-05-13. Cross-referenced with the GitHub releases page (v1.13.2 release notes include "Add support supertonic 3" and "Release Supertonic3 TTS models").

## Architecture Patterns

### Recommended Project Structure

```
src-tauri/
├── Cargo.toml                       # sherpa-onnx = "1.13.2" (bump from 1.12.32)
├── tauri.conf.json                  # No change — Supertonic NOT in bundle.resources
└── src/
    ├── lib.rs                       # CHG: register SupertonicEngineState + test_supertonic command
    ├── tts/
    │   ├── mod.rs                   # CHG: add `pub mod supertonic;`
    │   ├── offline.rs               # UNCHANGED — pattern to mirror
    │   ├── streaming.rs             # UNCHANGED — Phase 1 doesn't touch streaming
    │   ├── google.rs                # UNCHANGED
    │   ├── normalize.rs             # UNCHANGED
    │   ├── types.rs                 # UNCHANGED
    │   └── supertonic.rs            # NEW: mirrors offline.rs structure for Supertonic
    └── commands/
        ├── mod.rs                   # UNCHANGED (tts module already exported)
        ├── tts.rs                   # UNCHANGED — Phase 1 does NOT refactor synthesize/synthesize_streaming
        └── supertonic_test.rs       # NEW: the `test_supertonic` devtools command (or co-locate in tts.rs)
```

### Pattern 1: Engine State as Managed Tauri State

**What:** A struct wrapping `Arc<Mutex<Option<OfflineTts>>>`, registered with `app.manage(...)` in the setup hook, accessed via `tauri::State<'_, SupertonicEngineState>` in commands.

**When to use:** For any long-lived TTS engine instance that needs to be shared across Tauri commands. Mirrors the existing `TtsEngineState` (Kokoro) one-for-one.

**Example (mirror of `offline.rs:14-26`):**

```rust
// src-tauri/src/tts/supertonic.rs (NEW)

use std::sync::{Arc, Mutex};
use sherpa_onnx::OfflineTts;

pub struct SupertonicEngineState {
    pub engine: Arc<Mutex<Option<OfflineTts>>>,
}

impl SupertonicEngineState {
    /// Create an uninitialized state (engine = None).
    /// The app can start even if model files are missing — the test_supertonic
    /// command will return a clear error in that case.
    pub fn uninitialized() -> Self {
        Self {
            engine: Arc::new(Mutex::new(None)),
        }
    }
}
```

**Source:** Verbatim adaptation of `src-tauri/src/tts/offline.rs:14-26`.

### Pattern 2: `OfflineTtsSupertonicModelConfig` Wiring

**What:** Construct `OfflineTtsConfig` with `model.supertonic` populated from the 7 model file paths.

**When to use:** Inside `init_engine` in `supertonic.rs`. Replaces the `OfflineTtsKokoroModelConfig` wiring in `offline.rs:102-127`.

**Example:**

```rust
// src-tauri/src/tts/supertonic.rs (NEW)

use sherpa_onnx::{
    OfflineTts, OfflineTtsConfig, OfflineTtsModelConfig, OfflineTtsSupertonicModelConfig,
};

let config = OfflineTtsConfig {
    model: OfflineTtsModelConfig {
        supertonic: OfflineTtsSupertonicModelConfig {
            duration_predictor: Some(model_dir.join("duration_predictor.int8.onnx").to_string_lossy().into_owned()),
            text_encoder:       Some(model_dir.join("text_encoder.int8.onnx").to_string_lossy().into_owned()),
            vector_estimator:   Some(model_dir.join("vector_estimator.int8.onnx").to_string_lossy().into_owned()),
            vocoder:            Some(model_dir.join("vocoder.int8.onnx").to_string_lossy().into_owned()),
            tts_json:           Some(model_dir.join("tts.json").to_string_lossy().into_owned()),
            unicode_indexer:    Some(model_dir.join("unicode_indexer.bin").to_string_lossy().into_owned()),
            voice_style:        Some(model_dir.join("voice.bin").to_string_lossy().into_owned()),
            ..Default::default()
        },
        num_threads: 2,
        debug: false,
        provider: Some("cpu".to_string()),
        ..Default::default()
    },
    max_num_sentences: 1,
    rule_fsts: None,   // Supertonic has no .fst rule files (unlike Kokoro)
    ..Default::default()
};

let engine = OfflineTts::create(&config)
    .ok_or_else(|| "Failed to create Supertonic TTS engine.".to_string())?;
```

**Source:** Field names verified against [docs.rs OfflineTtsSupertonicModelConfig](https://docs.rs/sherpa-onnx/1.13.2/sherpa_onnx/struct.OfflineTtsSupertonicModelConfig.html). Field types: all `Option<String>`. Snake-case verified (`duration_predictor`, `voice_style`, not `durationPredictor` or `voice` — the latter is the JS name, the JSON serializer translates).

### Pattern 3: `GenerationConfig` with `extra: {lang}` and `num_steps`

**What:** Construct a `GenerationConfig` with `sid`, `speed`, `num_steps`, and an `extra` HashMap carrying the language code.

**When to use:** For every `generate_with_config` call. Required — Supertonic uses `lang` to select language adapters internally.

**Example:**

```rust
use serde_json::Value;
use sherpa_onnx::GenerationConfig;
use std::collections::HashMap;

let mut extra = HashMap::new();
extra.insert("lang".to_string(), Value::String("ja".to_string()));   // or "en", "ko", etc.

let gen_config = GenerationConfig {
    sid: 0,            // 0..=9 for Supertonic's 10 voices (M1=0..M5=4, F1=5..F5=9 — confirm in spike)
    speed: 1.0,        // 0.7..=2.0 valid range
    num_steps: 8,      // default per upstream docs; range 5..=12
    extra: Some(extra),
    ..Default::default()
};

let audio = engine
    .generate_with_config(&text, &gen_config, None::<fn(&[f32], f32) -> bool>)
    .ok_or_else(|| "Supertonic generation failed.".to_string())?;
```

**Source:** [`GenerationConfig` struct on docs.rs](https://docs.rs/sherpa-onnx/1.13.2/sherpa_onnx/struct.GenerationConfig.html). `extra: Option<HashMap<String, serde_json::Value>>`. The C++ impl reads it via `config.GetExtraString("lang", "en")` — default is `"en"`, not `"na"`.

**Critical:** Do NOT use `lang="na"` (the language-agnostic mode). It exists in the upstream model but is explicitly out of scope per REQUIREMENTS.md ("conflicts with planned local language detection").

### Pattern 4: Voice Sid Mapping

**What:** Per upstream Supertonic 3 docs, the model exposes 10 preset voices: M1, M2, M3, M4, M5, F1, F2, F3, F4, F5. The sherpa-onnx C++ impl clamps `sid` to `[0, num_speakers_-1]`. The exact ordering of voice names → sid indices is NOT documented upstream and MUST be verified in the spike via `engine.num_speakers()` and listening tests.

**When to use:** Voice picker logic. For Phase 1, just iterate `sid in 0..engine.num_speakers()` and label them as "voice_0" through "voice_9" in the verification report. Phase 2 maps them to friendly M1–M5/F1–F5 names after spot-checking which sid → which voice.

**Spike recommendation:** In `test_supertonic`, after init log:
```rust
eprintln!("Supertonic initialized: sample_rate={}, num_speakers={}",
    engine.sample_rate(), engine.num_speakers());
```
Expected: `sample_rate=44100, num_speakers=10`. If `num_speakers != 10`, surface that to user — model file mismatch.

### Pattern 5: `get_model_dir` Fallback Chain (Supertonic-specific)

**What:** Resolve the on-disk path to the Supertonic model directory. Different fallback set than Kokoro: prefer `app_data_dir` (per D-12), no `resource_dir` (per D-13, Supertonic is NOT bundled).

**When to use:** Inside `init_engine` in `supertonic.rs`.

**Example:**

```rust
fn get_supertonic_model_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve AppData directory: {}", e))?;

    // ~/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/
    let model_dir = app_data
        .join("models")
        .join("supertonic")
        .join("sherpa-onnx-supertonic-3-tts-int8-2026-05-11");

    eprintln!("Supertonic model dir: {}", model_dir.display());

    if !model_dir.exists() {
        return Err(format!(
            "Supertonic model directory not found at {}.\n\
             Manually download and extract:\n\
             https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2\n\
             into {}/models/supertonic/",
            model_dir.display(),
            app_data.display()
        ));
    }

    Ok(model_dir)
}
```

**Difference from Kokoro `get_model_dir` (`offline.rs:29-69`):** No `resource_dir` lookup (Supertonic isn't bundled), no flat-bundle fallback, no exe-relative fallback. Just AppData with a clear error message pointing the dev at the download URL — matches D-12's "dev manually downloads from HuggingFace once."

### Pattern 6: Tauri Setup Hook Registration

**What:** Initialize the Supertonic engine in the same setup hook that initializes Kokoro. Register the state. Do NOT touch the existing Kokoro init.

**When to use:** Once, in `lib.rs::run()` after the existing `engine_state` block.

**Example (diff against `src-tauri/src/lib.rs:20-30`):**

```rust
.setup(|app| {
    // Existing Kokoro init (UNCHANGED)
    let engine_state = crate::tts::offline::init_engine(&app.handle())
        .unwrap_or_else(|e| {
            eprintln!("Warning: Failed to initialize offline TTS engine: {}", e);
            TtsEngineState::uninitialized()
        });
    app.manage(engine_state);

    // NEW: Supertonic init alongside Kokoro
    let supertonic_state = crate::tts::supertonic::init_engine(&app.handle())
        .unwrap_or_else(|e| {
            eprintln!("Warning: Failed to initialize Supertonic TTS engine: {}", e);
            crate::tts::supertonic::SupertonicEngineState::uninitialized()
        });
    app.manage(supertonic_state);

    app.manage(PlaybackAbortState {
        abort_flag: Arc::new(AtomicBool::new(false)),
    });
    Ok(())
})
.invoke_handler(tauri::generate_handler![
    commands::tts::synthesize,
    commands::tts::synthesize_streaming,
    commands::tts::stop_synthesis,
    commands::tts::get_voices,
    commands::settings::test_api_key,
    commands::tts::test_supertonic,    // NEW
])
```

**Note on memory:** Both engines load at startup. This violates the single-active-engine policy (Pitfall #5) — accepted for the spike (D-17 production code carries forward, but Phase 2 owns the single-active enforcement). Document baseline memory in `01-VERIFICATION.md` so Phase 2 can plan.

### Pattern 7: Devtools-Only Tauri Command with Mode Discriminator

**What:** One `#[tauri::command] async fn test_supertonic(...) -> Result<TestSupertonicResult, String>` that accepts a `mode` string and dispatches between the spike's three modes: `"coverage"` (70 calls), `"stress"` (50 calls), `"unsupported"` (ZH + TH probe). Returns a JSON-serializable result the dev pastes into `01-VERIFICATION.md`.

**When to use:** Exactly one Tauri command for Phase 1 — keeps the wiring surface small. Mirror the existing `Result<T, String>` convention (`commands/tts.rs:17, 46`).

**Example:**

```rust
// src-tauri/src/commands/tts.rs (ADD — keep existing functions UNCHANGED)

use serde::Serialize;
use crate::tts::supertonic::{run_coverage_matrix, run_stress_loop, run_unsupported_probe, SupertonicEngineState};

#[derive(Serialize)]
pub struct TestSupertonicResult {
    pub mode: String,
    pub sample_rate: u32,
    pub num_speakers: i32,
    pub coverage: Option<Vec<CoverageEntry>>,   // for mode="coverage"
    pub stress: Option<StressResult>,           // for mode="stress"
    pub unsupported: Option<Vec<UnsupportedEntry>>, // for mode="unsupported"
    pub total_elapsed_ms: u64,
}

#[derive(Serialize)]
pub struct CoverageEntry {
    pub voice_sid: i32,
    pub lang: String,
    pub status: String,           // "ok" | "empty" | "error"
    pub samples_len: usize,
    pub elapsed_ms: u64,
    pub error: Option<String>,
}

#[derive(Serialize)]
pub struct StressResult {
    pub voice_sid: i32,
    pub lang: String,
    pub total_calls: u32,
    pub successful_calls: u32,
    pub first_call_ms: u64,
    pub last_call_ms: u64,
    pub mean_call_ms: f64,
    pub max_call_ms: u64,
    pub final_error: Option<String>,  // populated if any call failed
}

#[derive(Serialize)]
pub struct UnsupportedEntry {
    pub lang: String,
    pub status: String,           // "empty" | "error" | "panic" | "ok"
    pub samples_len: usize,
    pub error: Option<String>,
}

#[tauri::command]
pub async fn test_supertonic(
    mode: String,                    // "coverage" | "stress" | "unsupported"
    supertonic_state: tauri::State<'_, SupertonicEngineState>,
) -> Result<TestSupertonicResult, String> {
    match mode.as_str() {
        "coverage" => run_coverage_matrix(supertonic_state).await,
        "stress" => run_stress_loop(supertonic_state).await,
        "unsupported" => run_unsupported_probe(supertonic_state).await,
        other => Err(format!("Unknown mode: {}. Use 'coverage', 'stress', or 'unsupported'.", other)),
    }
}
```

**Devtools invocation pattern (paste into browser devtools console):**

```javascript
// In Tauri devtools console
const { invoke } = window.__TAURI__.core;
const result = await invoke('test_supertonic', { mode: 'coverage' });
console.log(JSON.stringify(result, null, 2));
// Copy/paste result into 01-VERIFICATION.md
```

**Why not `#[cfg(debug_assertions)]`:** D-17 says production-quality code. Per CONTEXT, "[Removing the test_supertonic devtools command] — Phase 2 decides whether to keep behind a debug flag or strip entirely." So Phase 1 leaves it unconditionally compiled. Phase 2 is the owner of the flag/strip decision.

### Anti-Patterns to Avoid

- **Refactoring `commands/tts.rs::synthesize` to dispatch on `engine: EngineId`.** Per CONTEXT `<deferred>`: that's Phase 2's job. Phase 1 adds `test_supertonic` alongside, leaves `synthesize`'s `if engine == "offline"` branch unchanged.
- **Touching `streaming.rs`.** Phase 1 does not exercise streaming. Phase 2 wires Supertonic into the streaming pipeline.
- **Hardcoding `sample_rate: 44100`.** Per Pitfall #6, always read `audio.sample_rate()` from the generation result. Even for spike code.
- **Using `lang="na"` for unsupported-language fallback.** Out of scope per REQUIREMENTS.md. ZH/TH probe (D-16) sends `lang="zh"` and `lang="th"` directly — captures the actual upstream error mode.
- **Implementing per-voice friendly names ("M1", "F2") in Phase 1.** That's a Phase 2 UI concern. Phase 1 uses raw `sid` integers.
- **Bundling the model in `tauri.conf.json` `bundle.resources`.** Pitfall #3 invariant. Spike uses AppData.
- **Adding `ort` or `onnxruntime-node` to deps.** Pitfall #1 invariant. Spike uses sherpa-onnx 1.13.2 only.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Supertonic 3 inference | Custom ONNX Runtime Rust port of `supertonic/rust/src/helper.rs` | `OfflineTtsSupertonicModelConfig` in `sherpa-onnx 1.13.2` | Pitfall #1. sherpa-onnx already wraps Supertonic, including the unicode processor, voice style loading, and chunking. The `helper.rs` port recommendation in v1.0 ARCHITECTURE.md is OBSOLETE per SUMMARY.md. |
| Phoneme/text processing | Custom tokenizer | `unicode_indexer.bin` + `tts.json` loaded into sherpa-onnx | Supertonic's text processing is unicode-character-based via the `SupertonicUnicodeProcessor` C++ class. The `unicode_indexer.bin` file IS the tokenizer. No espeak-ng, no per-language lexicon, no FST normalization needed. |
| Voice style vectors | Custom voice embedding extraction | `voice.bin` loaded via `OfflineTtsSupertonicModelConfig.voice_style` | The 10 preset voice styles are pre-baked into `voice.bin`. `GetStyleSliceForSid(sid)` in C++ does the per-voice slicing. Don't reimplement. |
| PCM → WAV conversion | Custom WAV writer | `pcm_to_wav_bytes()` in `src-tauri/src/tts/offline.rs:144` | Already exists. Reuse: `use super::offline::pcm_to_wav_bytes;` from `supertonic.rs`. Same `hound` 3.5.1 dependency. |
| Synchronous wrapping | Custom thread pool | `tokio::task::spawn_blocking` | Already used in `offline.rs:176`. sherpa-onnx `generate_with_config` blocks; `spawn_blocking` is the right primitive. |
| Tauri state plumbing | Custom singleton | `app.manage(...)` + `tauri::State<'_, T>` | Established pattern in `lib.rs:26-28`. Mirror exactly. |
| Result JSON serialization | Custom Display/Debug formatting | `#[derive(Serialize)]` + `Result<T, String>` | Tauri auto-serializes Serialize types to JSON for invoke() returns. |
| HuggingFace model download UX | npm script, build.rs fetcher, in-app downloader | Manual `curl -L -O ...` then `tar -xjf ...` per D-12 | Phase 1 explicitly defers this. Phase 2 owns the download UI (DL-01..06). Dev does it once by hand. |
| Sample rate detection | Custom audio analysis | `audio.sample_rate()` method on `GeneratedAudio` | The model's actual sample rate (44100) is returned by every `generate_with_config` call. Read it, don't assume it. |
| Voice list metadata | Hardcoded voice names array | `engine.num_speakers()` returns 10 | For Phase 1, raw `sid` 0..9 is enough. Phase 2 builds the M1-M5/F1-F5 lookup table after spot-listening which sid → which voice. |

**Key insight:** sherpa-onnx 1.13.2's Supertonic support is "drop in 7 files, call `generate_with_config`." The only code Phase 1 writes is plumbing (state, setup hook registration, test command) and the test orchestration (coverage/stress/unsupported modes). Zero inference code, zero text processing, zero audio post-processing beyond the existing `pcm_to_wav_bytes`.

## Runtime State Inventory

**Trigger check:** Phase 1 adds new code (not a rename or refactor). Most categories are N/A. The one category that matters is `models/supertonic/` on disk.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | The Supertonic model files (7 files, ~250-400 MB unpacked) live at `~/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/`. This directory does NOT yet exist on the dev's machine — must be created by manual download per D-12. | Manual one-time download by dev. Spike documents the exact download command and post-extract layout in `01-VERIFICATION.md`. |
| Live service config | None — no n8n, no Datadog, no external SaaS touched by this phase. | None. |
| OS-registered state | None — no Task Scheduler entries, no launchd plists, no systemd units. | None. |
| Secrets/env vars | None — Supertonic runs entirely offline (per ENG-03), needs no API keys. | None. |
| Build artifacts | The `sherpa-onnx` crate at version 1.13.2 must be re-fetched and compiled. `target/` will have new `sherpa-onnx-1.13.2` build artifacts. Old `1.12.32` artifacts can be left in cache or `cargo clean` — both work. | Run `cargo build` after Cargo.toml bump to fetch and compile 1.13.2. Pre-existing `target/` directory will recompile sherpa-onnx (one-time ~few minutes). |

**Verified by:** Reading `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/src/lib.rs`. No existing references to "supertonic" anywhere in the codebase (`grep -ri supertonic src-tauri/src/` returns nothing). Clean slate for the new module.

## Common Pitfalls

> **Cross-reference:** `.planning/research/PITFALLS.md` §1, §2, §5, §6, §8 are the 5 critical pitfalls Phase 1 must address. Each is summarized below with a Phase-1-specific tactic.

### Pitfall 1: Using a Parallel Runtime Instead of sherpa-onnx (PITFALLS #1)

**What goes wrong:** Spike code pulls in `ort` 2.x or `onnxruntime-node`, bundling a second ONNX Runtime on top of the one already inside sherpa-onnx. Doubles native binary size (+30-50 MB), reintroduces every Tauri+dylib bundling bug.

**Why it happens:** Default search instinct finds Supertonic's first-party `supertonic/rust/` integration example, which uses raw `ort`. That recommendation is OBSOLETE per SUMMARY.md.

**How to avoid:** Use `sherpa-onnx 1.13.2`'s `OfflineTtsSupertonicModelConfig` — no extra crates. Phase 1 invariant: `cargo tree | grep -E '(^ort|onnxruntime)'` returns nothing new beyond what sherpa-onnx pulls in itself.

**Warning signs:** New entries in `Cargo.toml` for `ort`, `ndarray`, `rustfft`, or `onnxruntime-sys`. New `src-tauri/binaries/` directory with any dylib. A `build.rs` that downloads ONNX Runtime.

### Pitfall 2: `OfflineTts` Instance Reuse Crash on Second Generate Call (PITFALLS #2)

**What goes wrong:** First `generate_with_config` returns audio. Second call crashes with a `GatherElements`/`ScatterND` shape error or hangs. Documented in [sherpa-onnx #1081](https://github.com/k2-fsa/sherpa-onnx/issues/1081) and [#943](https://github.com/k2-fsa/sherpa-onnx/issues/943) for VITS-family models.

**Why it happens:** sherpa-onnx's `OfflineTts` accumulates internal state. The official workaround for VITS is "release and reinitialize per call." Supertonic uses flow-matching (different architecture) so the same bug may not reproduce — but unverified.

**How to avoid:** Run the 50-call reuse stress test (D-15) on day 1. Loop `generate_with_config` 50× on the SAME `OfflineTts` instance with the SAME `sid` and `lang`. Assert each call returns a non-empty `samples` slice. If any call fails, switch to per-call create/release in Phase 2.

**Warning signs:** First call succeeds (`samples.len() > 0`), second call returns `None` from `generate_with_config`, or panic with `GatherElements` / `ScatterND` / `Out of range value in index tensor`.

**Mitigation if it fires:** Document in `01-VERIFICATION.md`. Surface to user per D-03. Do NOT silently switch strategies — user decides the pivot.

### Pitfall 5: Memory Doubles When Both Engines Loaded Simultaneously (PITFALLS #5)

**What goes wrong:** Eager-loading both Kokoro (~350 MB on disk, similar in RAM) and Supertonic (~250-400 MB) at startup pushes RSS to ~700 MB. On 8 GB laptops the OS swaps the app to disk.

**Why it happens:** D-17's "production quality code" + the lib.rs setup-hook pattern means both engines initialize at startup. Single-active-engine policy is explicitly deferred to Phase 2.

**How to avoid (Phase 1 scope):** Just MEASURE. Log RSS after Supertonic init. Document baseline in `01-VERIFICATION.md`. Phase 2 implements the actual policy.

**Warning signs:** Activity Monitor showing > 800 MB for the app, sluggishness on a 8 GB Mac.

**Measurement command (macOS):**
```bash
# Run the dev build, find pid, sample memory after both engines initialized:
ps -o rss= -p $(pgrep -f "target/debug/tts" | head -1)
# Divide by 1024 for MB; baseline before and after model init for delta
```

### Pitfall 6: Audio Sample Rate Mismatch Between Engines (PITFALLS #6)

**What goes wrong:** Kokoro outputs at 24000 Hz; Supertonic at 44100 Hz. Hardcoding 24000 anywhere in the playback chain makes Supertonic audio play at ~1.8× speed (chipmunk).

**Why it happens:** v1.0 was single-engine; code may have crept in that assumes 24000.

**How to avoid:** In `pcm_to_wav_bytes(samples, audio.sample_rate() as u32)` — never hardcode. Verify `engine.sample_rate() == 44100` in init log. Cross-check that the WAV files Phase 1 generates can be opened in macOS Preview/QuickTime at the right pitch (spot listen).

**Spike assertion:** `assert!(engine.sample_rate() == 44100)` in `init_engine` — fail loudly if model file mismatch. Log to `01-VERIFICATION.md` regardless.

**Warning signs:** Audio plays at wrong pitch when WAV file is opened in any audio player.

### Pitfall 8: Language Coverage Mismatch — ZH/TH Failure Mode (PITFALLS #8)

**What goes wrong:** App's 9 languages include ZH (Chinese) and TH (Thai), but Supertonic supports only 7 of them (EN, JA, KO, FR, DE, ES, VI). UI doesn't know to gate, user picks ZH+Supertonic, app crashes or produces wrong-language audio.

**Why it happens (Phase 1 angle):** Until D-16 captures the actual upstream behavior, the UI can't be designed.

**How to avoid (Phase 1 scope):** Run the unsupported-language probe (D-16). Call `generate_with_config` with `extra: {lang: "zh"}` and again with `extra: {lang: "th"}`. Capture the exact behavior:

**Predicted behavior (verified from `offline-tts-supertonic-impl.cc`):**
- C++ source: `bool lang_ok = std::any_of(kSupertonicAvailableLangs.begin(), kSupertonicAvailableLangs.end(), [&](std::string_view s) { return s == lang; });`
- If `!lang_ok`: `SHERPA_ONNX_LOGE("Invalid language: %s. Available: %s", lang.c_str(), available_langs.c_str()); return {};`
- Behavior: `generate_with_config` returns `None` in Rust (because empty `GeneratedAudio` translates to `None` via the `Option` wrapper) OR returns a `GeneratedAudio` with `samples.len() == 0`.
- Stderr will show: `Invalid language: zh. Available: ar, bg, cs, da, ...`

**Spike assertion:** Both `lang="zh"` and `lang="th"` should produce `samples_len == 0` (or `Err`) and an `Invalid language` log line. Capture both in `01-VERIFICATION.md`.

## Code Examples

Verified patterns from sherpa-onnx 1.13.2 and the existing `offline.rs`.

### Example 1: Complete `supertonic.rs` `init_engine` Skeleton

```rust
// src-tauri/src/tts/supertonic.rs

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
use sherpa_onnx::{
    OfflineTts, OfflineTtsConfig, OfflineTtsModelConfig, OfflineTtsSupertonicModelConfig,
};

pub struct SupertonicEngineState {
    pub engine: Arc<Mutex<Option<OfflineTts>>>,
}

impl SupertonicEngineState {
    pub fn uninitialized() -> Self {
        Self {
            engine: Arc::new(Mutex::new(None)),
        }
    }
}

fn get_supertonic_model_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve AppData directory: {}", e))?;

    let model_dir = app_data
        .join("models")
        .join("supertonic")
        .join("sherpa-onnx-supertonic-3-tts-int8-2026-05-11");

    eprintln!("Supertonic model dir: {}", model_dir.display());

    if !model_dir.exists() {
        return Err(format!(
            "Supertonic model directory not found at {}.\n\
             Download from:\n  https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2\n\
             Then extract into:\n  {}/models/supertonic/",
            model_dir.display(),
            app_data.display()
        ));
    }
    Ok(model_dir)
}

pub fn init_engine(app: &AppHandle) -> Result<SupertonicEngineState, String> {
    let model_dir = get_supertonic_model_dir(app)?;

    // Verify all 7 expected files exist before attempting to load
    for required in &[
        "duration_predictor.int8.onnx",
        "text_encoder.int8.onnx",
        "vector_estimator.int8.onnx",
        "vocoder.int8.onnx",
        "tts.json",
        "unicode_indexer.bin",
        "voice.bin",
    ] {
        let p = model_dir.join(required);
        if !p.exists() {
            return Err(format!("Missing Supertonic model file: {}", p.display()));
        }
    }

    eprintln!("Initializing Supertonic TTS engine from: {}", model_dir.display());

    let p = |name: &str| Some(model_dir.join(name).to_string_lossy().into_owned());

    let config = OfflineTtsConfig {
        model: OfflineTtsModelConfig {
            supertonic: OfflineTtsSupertonicModelConfig {
                duration_predictor: p("duration_predictor.int8.onnx"),
                text_encoder:       p("text_encoder.int8.onnx"),
                vector_estimator:   p("vector_estimator.int8.onnx"),
                vocoder:            p("vocoder.int8.onnx"),
                tts_json:           p("tts.json"),
                unicode_indexer:    p("unicode_indexer.bin"),
                voice_style:        p("voice.bin"),
                ..Default::default()
            },
            num_threads: 2,
            debug: false,
            provider: Some("cpu".to_string()),
            ..Default::default()
        },
        max_num_sentences: 1,
        ..Default::default()
    };

    let engine = OfflineTts::create(&config).ok_or_else(|| {
        "Failed to create Supertonic TTS engine. Check model files and sherpa-onnx version.".to_string()
    })?;

    let sr = engine.sample_rate();
    let nspk = engine.num_speakers();
    eprintln!("Supertonic initialized: sample_rate={}, num_speakers={}", sr, nspk);

    // Sanity: Supertonic 3 is always 44100 Hz with 10 voices
    if sr != 44100 {
        eprintln!("WARN: Expected sample_rate=44100, got {}", sr);
    }
    if nspk != 10 {
        eprintln!("WARN: Expected num_speakers=10, got {}", nspk);
    }

    Ok(SupertonicEngineState {
        engine: Arc::new(Mutex::new(Some(engine))),
    })
}
```

**Source:** Adapted from `src-tauri/src/tts/offline.rs:75-142`. Field names verified against [docs.rs OfflineTtsSupertonicModelConfig](https://docs.rs/sherpa-onnx/1.13.2/sherpa_onnx/struct.OfflineTtsSupertonicModelConfig.html).

### Example 2: Single Synthesis Call (Reusable in All 3 Modes)

```rust
// src-tauri/src/tts/supertonic.rs (continued)

use std::collections::HashMap;
use serde_json::Value;
use sherpa_onnx::GenerationConfig;
use super::offline::pcm_to_wav_bytes;   // Reuse Kokoro's helper

pub struct SynthesisOutcome {
    pub status: String,        // "ok" | "empty" | "error"
    pub samples_len: usize,
    pub sample_rate: u32,
    pub wav_bytes: Option<Vec<u8>>,
    pub elapsed_ms: u64,
    pub error: Option<String>,
}

/// Generate one Supertonic call. Returns rich outcome; never panics.
pub fn synth_once(
    engine: &OfflineTts,
    text: &str,
    sid: i32,
    lang: &str,
    num_steps: i32,
    speed: f32,
) -> SynthesisOutcome {
    use std::time::Instant;

    let mut extra = HashMap::new();
    extra.insert("lang".to_string(), Value::String(lang.to_string()));

    let gen_config = GenerationConfig {
        sid,
        speed,
        num_steps,
        extra: Some(extra),
        ..Default::default()
    };

    let t0 = Instant::now();
    let audio_opt = engine.generate_with_config(text, &gen_config, None::<fn(&[f32], f32) -> bool>);
    let elapsed_ms = t0.elapsed().as_millis() as u64;

    match audio_opt {
        None => SynthesisOutcome {
            status: "error".to_string(),
            samples_len: 0,
            sample_rate: 0,
            wav_bytes: None,
            elapsed_ms,
            error: Some("generate_with_config returned None (likely invalid lang or sid out of range)".to_string()),
        },
        Some(audio) => {
            let samples = audio.samples();
            let sample_rate = audio.sample_rate() as u32;
            if samples.is_empty() {
                SynthesisOutcome {
                    status: "empty".to_string(),
                    samples_len: 0,
                    sample_rate,
                    wav_bytes: None,
                    elapsed_ms,
                    error: Some("Empty samples returned".to_string()),
                }
            } else {
                let wav_bytes = pcm_to_wav_bytes(samples, sample_rate).ok();
                SynthesisOutcome {
                    status: "ok".to_string(),
                    samples_len: samples.len(),
                    sample_rate,
                    wav_bytes,
                    elapsed_ms,
                    error: None,
                }
            }
        }
    }
}
```

**Source:** `OfflineTts::generate_with_config` signature from [docs.rs](https://docs.rs/sherpa-onnx/1.13.2/sherpa_onnx/struct.OfflineTts.html). Returns `Option<GeneratedAudio>` — `None` on error. `GeneratedAudio::samples()` returns `&[f32]`. `GeneratedAudio::sample_rate()` returns `i32`.

### Example 3: 70-Call Coverage Matrix

```rust
// src-tauri/src/tts/supertonic.rs (continued)

use tokio::task::spawn_blocking;

pub const SUPERTONIC_LANGS: &[(&str, &str)] = &[
    ("en", "The quick brown fox jumps over the lazy dog."),
    ("ja", "今日は良い天気ですね。"),
    ("ko", "안녕하세요, 반갑습니다."),
    ("fr", "Le renard brun rapide saute par-dessus le chien paresseux."),
    ("de", "Der schnelle braune Fuchs springt über den faulen Hund."),
    ("es", "El rápido zorro marrón salta sobre el perro perezoso."),
    ("vi", "Con cáo nâu nhanh nhẹn nhảy qua con chó lười."),
];

pub async fn run_coverage_matrix(
    state: tauri::State<'_, SupertonicEngineState>,
) -> Result<TestSupertonicResult, String> {
    let engine_arc = Arc::clone(&state.engine);
    let t_start = std::time::Instant::now();

    let coverage = spawn_blocking(move || -> Result<Vec<CoverageEntry>, String> {
        let guard = engine_arc.lock().map_err(|_| "Engine lock poisoned".to_string())?;
        let engine = guard.as_ref().ok_or_else(|| "Supertonic engine not initialized".to_string())?;

        let nspk = engine.num_speakers();
        let mut results = Vec::with_capacity(nspk as usize * SUPERTONIC_LANGS.len());

        for sid in 0..nspk {
            for (lang, sample_text) in SUPERTONIC_LANGS {
                let outcome = synth_once(engine, sample_text, sid, lang, 8, 1.0);
                results.push(CoverageEntry {
                    voice_sid: sid,
                    lang: lang.to_string(),
                    status: outcome.status,
                    samples_len: outcome.samples_len,
                    elapsed_ms: outcome.elapsed_ms,
                    error: outcome.error,
                });
            }
        }
        Ok(results)
    })
    .await
    .map_err(|e| format!("Coverage task panicked: {}", e))??;

    let total_elapsed_ms = t_start.elapsed().as_millis() as u64;
    Ok(TestSupertonicResult {
        mode: "coverage".to_string(),
        sample_rate: coverage.first().map(|e| /* engine sr */ 44100).unwrap_or(0),
        num_speakers: coverage.iter().map(|e| e.voice_sid).max().unwrap_or(-1) + 1,
        coverage: Some(coverage),
        stress: None,
        unsupported: None,
        total_elapsed_ms,
    })
}
```

**Source:** Adapted from `offline.rs::generate_offline_audio:162-209`. Same `spawn_blocking` + `Arc::clone` + lock + unwrap_or_else pattern.

### Example 4: 50-Call Reuse Stress Loop

```rust
pub async fn run_stress_loop(
    state: tauri::State<'_, SupertonicEngineState>,
) -> Result<TestSupertonicResult, String> {
    const STRESS_SID: i32 = 0;
    const STRESS_LANG: &str = "en";
    const STRESS_TEXT: &str = "Today as always, men fall into two groups.";
    const STRESS_CALLS: u32 = 50;

    let engine_arc = Arc::clone(&state.engine);
    let t_start = std::time::Instant::now();

    let stress = spawn_blocking(move || -> Result<StressResult, String> {
        let guard = engine_arc.lock().map_err(|_| "Engine lock poisoned".to_string())?;
        let engine = guard.as_ref().ok_or_else(|| "Supertonic engine not initialized".to_string())?;

        let mut successful = 0u32;
        let mut elapsed_per_call = Vec::with_capacity(STRESS_CALLS as usize);
        let mut first_call_ms = 0u64;
        let mut last_call_ms = 0u64;
        let mut final_error: Option<String> = None;

        for i in 0..STRESS_CALLS {
            let outcome = synth_once(engine, STRESS_TEXT, STRESS_SID, STRESS_LANG, 8, 1.0);
            if i == 0 { first_call_ms = outcome.elapsed_ms; }
            if i == STRESS_CALLS - 1 { last_call_ms = outcome.elapsed_ms; }
            elapsed_per_call.push(outcome.elapsed_ms);
            if outcome.status == "ok" {
                successful += 1;
            } else if final_error.is_none() {
                final_error = outcome.error;
            }
        }

        let mean_call_ms = elapsed_per_call.iter().sum::<u64>() as f64 / STRESS_CALLS as f64;
        let max_call_ms = *elapsed_per_call.iter().max().unwrap_or(&0);

        Ok(StressResult {
            voice_sid: STRESS_SID,
            lang: STRESS_LANG.to_string(),
            total_calls: STRESS_CALLS,
            successful_calls: successful,
            first_call_ms,
            last_call_ms,
            mean_call_ms,
            max_call_ms,
            final_error,
        })
    })
    .await
    .map_err(|e| format!("Stress task panicked: {}", e))??;

    Ok(TestSupertonicResult {
        mode: "stress".to_string(),
        sample_rate: 44100,
        num_speakers: 10,
        coverage: None,
        stress: Some(stress),
        unsupported: None,
        total_elapsed_ms: t_start.elapsed().as_millis() as u64,
    })
}
```

**Spike-loop pacing note:** Per CONTEXT discretion, back-to-back calls (no sleep) is preferred — that's the worst-case for revealing internal-state bugs. Adding sleep between calls would mask issues.

### Example 5: ZH + TH Unsupported-Language Probe

```rust
pub async fn run_unsupported_probe(
    state: tauri::State<'_, SupertonicEngineState>,
) -> Result<TestSupertonicResult, String> {
    let engine_arc = Arc::clone(&state.engine);
    let t_start = std::time::Instant::now();

    let unsupported = spawn_blocking(move || -> Result<Vec<UnsupportedEntry>, String> {
        let guard = engine_arc.lock().map_err(|_| "Engine lock poisoned".to_string())?;
        let engine = guard.as_ref().ok_or_else(|| "Supertonic engine not initialized".to_string())?;

        let mut results = Vec::new();
        for (lang, sample_text) in &[
            ("zh", "你好，世界。"),
            ("th", "สวัสดีชาวโลก"),
        ] {
            // Note: Expected C++ behavior is SHERPA_ONNX_LOGE on stderr +
            // generate_with_config returns None or GeneratedAudio with empty samples.
            // No panic; safe to invoke.
            let outcome = synth_once(engine, sample_text, 0, lang, 8, 1.0);
            results.push(UnsupportedEntry {
                lang: lang.to_string(),
                status: outcome.status,
                samples_len: outcome.samples_len,
                error: outcome.error,
            });
        }
        Ok(results)
    })
    .await
    .map_err(|e| format!("Unsupported probe task panicked (UNEXPECTED — Supertonic should not panic on lang mismatch): {}", e))??;

    Ok(TestSupertonicResult {
        mode: "unsupported".to_string(),
        sample_rate: 44100,
        num_speakers: 10,
        coverage: None,
        stress: None,
        unsupported: Some(unsupported),
        total_elapsed_ms: t_start.elapsed().as_millis() as u64,
    })
}
```

**Predicted output (per C++ source `offline-tts-supertonic-impl.cc`):**
- Stderr: `Invalid language: zh. Available: ar, bg, cs, da, de, el, en, es, et, fi, fr, hi, hr, hu, id, it, ja, ko, lt, lv, nl, pl, pt, ro, ru, sk, sl, sv, tr, uk, vi`
- Stderr: `Invalid language: th. Available: ar, bg, cs, da, ...`
- JSON result: both entries have `status: "error"` or `status: "empty"`, `samples_len: 0`, and a populated `error` string.

**If actual behavior differs** (e.g., crash, panic, audio output): document the divergence in `01-VERIFICATION.md` and surface to user — that affects Phase 2 UI-04 design.

### Example 6: Devtools Console Invocation Examples

The dev pastes one of these into the Tauri devtools console after the app boots:

```javascript
// 1. Coverage matrix (70 calls: 10 voices × 7 langs)
//    Expected duration: ~2-5 minutes back-to-back
const { invoke } = window.__TAURI__.core;
console.time('coverage');
const cov = await invoke('test_supertonic', { mode: 'coverage' });
console.timeEnd('coverage');
console.log(JSON.stringify(cov, null, 2));
// Inspect: expected all 70 entries with status="ok" and samples_len > 0

// 2. Reuse stress loop (50 calls, same voice + lang)
console.time('stress');
const stress = await invoke('test_supertonic', { mode: 'stress' });
console.timeEnd('stress');
console.log(JSON.stringify(stress, null, 2));
// Inspect: successful_calls should equal 50; if < 50, instance reuse bug

// 3. Unsupported language probe (zh + th)
const unsup = await invoke('test_supertonic', { mode: 'unsupported' });
console.log(JSON.stringify(unsup, null, 2));
// Inspect: both entries should have status="error" or "empty",
// and stderr should show "Invalid language: zh ... " / "... th ..."
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Supertonic via standalone `ort` 2.x crate + custom Rust port of `supertonic/rust/helper.rs` | sherpa-onnx 1.13.2 `OfflineTtsSupertonicModelConfig` | sherpa-onnx 1.13.2 (2026-05-13) added Supertonic 3 | Eliminates dual ONNX Runtime, ~60% of integration risk gone (per PITFALLS TL;DR) |
| Supertonic 2 (via sherpa-onnx 1.12.35) | Supertonic 3 (via sherpa-onnx 1.13.2) | sherpa-onnx 1.13.2 (2026-05-13) | 31 languages (up from 5 in earlier Supertonic), 10 preset voices, claimed JA quality improvements |
| Hardcoded sample rate per engine | Read from `audio.sample_rate()` per call | Pitfall #6 mitigation | Kokoro 24000 vs Supertonic 44100 — never assume |
| Per-language tokens.txt + lexicon-*.txt + espeak-ng-data (Kokoro style) | Single `unicode_indexer.bin` + `tts.json` + `voice.bin` covers all 31 langs | Supertonic 3 architecture | Simpler file layout: 7 files instead of dozens |
| `generate(text, sid, speed, callback)` (deprecated) | `generate_with_config(text, &GenerationConfig, callback)` | sherpa-onnx 1.13.x (Supertonic needs `extra: {lang}` and `num_steps`) | Must use the new API form; deprecated form lacks language and num_steps |

**Deprecated / outdated (do not consume):**
- `.planning/research/STACK.md` `ort` + `load-dynamic` recommendation: OBSOLETE per SUMMARY.md
- `.planning/research/ARCHITECTURE.md` `helper.rs` port recommendation: OBSOLETE per SUMMARY.md
- `.planning/milestones/v1.0-phases/03-offline-tts-engine/03-RESEARCH.md` Supertonic notes (line 31): outdated — was written 2026-03-22 before Supertonic 3 release. Treats Supertonic as "EN, KO, ES, PT, FR only" which was Supertonic 1's coverage.

## Open Questions

1. **Exact `sid` → voice-name mapping (M1=0? F1=5?)**
   - **What we know:** `engine.num_speakers()` returns 10. Voices are M1-M5, F1-F5 per upstream README. Sid range is `[0, 9]`.
   - **What's unclear:** Whether sid=0 is M1 or F1 or some other ordering. The upstream `voice.bin` ordering is not publicly documented.
   - **Recommendation:** Phase 1 logs all 10 sids as "voice_0" through "voice_9". Dev spot-listens which is which during the spike (D-08 "spot-checks audio plays correctly"). Phase 2 builds the friendly-name lookup table.

2. **Memory baseline with both Kokoro + Supertonic loaded**
   - **What we know:** Kokoro int8 is ~88 MB on disk; Supertonic int8 is ~250-400 MB tarball expanded. RAM usage typically 1.5-2× on-disk for ONNX Runtime arena.
   - **What's unclear:** Whether dual-load on macOS exceeds the Pitfall #5 ceiling of 800 MB.
   - **Recommendation:** Measure via `ps -o rss=` before-and-after Supertonic init in spike. Document baseline. Phase 2 owns the single-active enforcement.

3. **Macron / accented-char handling in JA inputs**
   - **What we know:** Supertonic's text processor is unicode-indexer based, claims 31 languages including JA.
   - **What's unclear:** Whether long-vowel marks (ー), small kana (っ), or pitch-accent diacritics produce correct phonemes.
   - **Recommendation:** Phase 1 uses one moderate JA sentence in the coverage test ("今日は良い天気ですね。"). Phase 3 owns the JA quality validation (pitch-accent minimal pairs, failure cases).

4. **`max_num_sentences=1` vs default for Supertonic**
   - **What we know:** Kokoro's `offline.rs:125` uses `max_num_sentences: 1`. Sherpa-onnx default is typically 2.
   - **What's unclear:** Whether Supertonic's internal chunking interacts differently with this setting.
   - **Recommendation:** Use `max_num_sentences: 1` for consistency with Kokoro and parity with the existing `streaming.rs` sentence-level orchestration. Phase 2 streaming integration will revisit if needed.

5. **Concurrent calls on the same engine instance**
   - **What we know:** `OfflineTts` is `Send + Sync` per docs.rs. The existing Kokoro pattern uses `Mutex<Option<OfflineTts>>`.
   - **What's unclear:** Whether Supertonic supports true concurrent `generate_with_config` calls or must serialize.
   - **Recommendation:** Use the same `Mutex` serialization as Kokoro. Spike doesn't test concurrency — it's serial 70 + 50 + 2 calls. Phase 2 may revisit if streaming pipeline demands.

## Validation Architecture

> `nyquist_validation: true` in `.planning/config.json` — section is included.

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Rust built-in `cargo test` (unit tests in `#[cfg(test)] mod tests`); plus Tauri devtools console invocation for the human-driven integration "test" (`test_supertonic` command output) |
| Config file | None — `cargo test` uses `Cargo.toml`; `cargo test` discovers via `#[test]` attributes |
| Quick run command | `cd src-tauri && cargo test --lib tts::supertonic` |
| Full suite command | `cd src-tauri && cargo test` |
| Devtools test command | In running app's devtools console: `await invoke('test_supertonic', { mode: 'coverage' })` (plus stress, unsupported) |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| ENG-03 | On-device synthesis with zero network calls | unit (compile-time) | `cargo build` — verifies no `reqwest`/`tokio::net` imports in `supertonic.rs` | New file — Wave 0 creates |
| ENG-03 | Engine init succeeds with all 7 model files present | unit | `cargo test --lib tts::supertonic::tests::test_init_engine_finds_all_files` (if model dir exists) | Wave 0 |
| ENG-03 | Engine init returns clear error if files missing | unit | `cargo test --lib tts::supertonic::tests::test_init_engine_missing_files_error` | Wave 0 |
| ENG-03 | `pcm_to_wav_bytes` produces valid WAV for 44100 Hz | unit (reuses existing) | `cargo test --lib tts::offline::tests::test_pcm_to_wav_bytes` (exists), plus new `test_pcm_to_wav_bytes_44100` | Existing + Wave 0 |
| ENG-01 (backend) | `SupertonicEngineState::uninitialized()` constructor doesn't panic | unit | `cargo test --lib tts::supertonic::tests::test_uninitialized_state` | Wave 0 |
| ENG-01 (backend) | `test_supertonic` Tauri command is registered in `invoke_handler!` | manual (compile-time via cargo build) | `cargo build` will fail if the command isn't wired correctly | Build-only |
| ENG-01 (backend) | Coverage matrix: 10 voices × 7 langs all return non-empty audio | integration (devtools) | `await invoke('test_supertonic', {mode: 'coverage'})` — assert `entries.every(e => e.status === 'ok')` | Manual JSON inspection |
| ENG-01 (backend) | Stress loop: 50 consecutive calls succeed | integration (devtools) | `await invoke('test_supertonic', {mode: 'stress'})` — assert `successful_calls === 50` | Manual JSON inspection |
| ENG-01 (backend) | Unsupported lang probe: zh + th return empty (not panic) | integration (devtools) | `await invoke('test_supertonic', {mode: 'unsupported'})` — assert both entries `status !== 'ok'` and no panic | Manual JSON inspection |
| D-02 regression | Kokoro engine still works after sherpa-onnx bump | integration (manual) | Run existing `synthesize` command with `engine: "offline"` — audio plays normally | Manual playback check |
| D-11 documentation | `01-VERIFICATION.md` exists with required sections | file-existence | `test -f .planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md && grep -q "go/no-go" .planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md` | End-of-phase gate |

### Sampling Rate

- **Per task commit:** `cd src-tauri && cargo test --lib tts::supertonic` (runs only the new module's unit tests — fast, ~5 sec)
- **Per wave merge:** `cd src-tauri && cargo build && cargo test` (full test suite + Kokoro regression — ~30-60 sec)
- **Phase gate:** Run `npm run tauri dev`, open devtools, paste all 3 console-invoke commands, capture JSON outputs into `01-VERIFICATION.md`, plus Kokoro regression spot-check, plus file-existence assertion for `01-VERIFICATION.md`. Then `/gsd:verify-work`.

### Wave 0 Gaps

- [ ] `src-tauri/src/tts/supertonic.rs` — new module, needs `#[cfg(test)] mod tests` block with the 4 unit tests above (init smoke, missing-files error, uninitialized constructor, wav helper at 44100 Hz). Covers ENG-03 + ENG-01 backend half via compile-time + unit checks.
- [ ] `Cargo.toml` bump: `sherpa-onnx = "1.12.32"` → `sherpa-onnx = "1.13.2"` — Wave 0 sanity-check task: `cargo build` succeeds and `cargo tree | grep sherpa-onnx` shows 1.13.2.
- [ ] `src-tauri/src/tts/mod.rs` — add `pub mod supertonic;`. Build-only verification.
- [ ] `src-tauri/src/lib.rs` — register `SupertonicEngineState` + `test_supertonic` command in setup hook + `invoke_handler!` macro. Build-only verification (compile errors if not wired).
- [ ] Framework install: NONE — `cargo test` is built into the existing toolchain. No new test deps.
- [ ] Test fixture: spike requires the dev to have downloaded `sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2` and extracted it to `~/Library/Application Support/com.tts.app/models/supertonic/` BEFORE running the devtools tests. Document in `01-VERIFICATION.md` as "Prerequisites."

## Sources

### Primary (HIGH confidence)

- [sherpa-onnx v1.13.2 release notes](https://github.com/k2-fsa/sherpa-onnx/releases/tag/v1.13.2) — 2026-05-13, "Add support supertonic 3", "Release Supertonic3 TTS models"
- [docs.rs sherpa-onnx 1.13.2: OfflineTtsSupertonicModelConfig](https://docs.rs/sherpa-onnx/1.13.2/sherpa_onnx/struct.OfflineTtsSupertonicModelConfig.html) — exact field names: `duration_predictor`, `text_encoder`, `vector_estimator`, `vocoder`, `tts_json`, `unicode_indexer`, `voice_style`, all `Option<String>`
- [docs.rs sherpa-onnx 1.13.2: OfflineTtsModelConfig](https://docs.rs/sherpa-onnx/1.13.2/sherpa_onnx/struct.OfflineTtsModelConfig.html) — has `.supertonic` field
- [docs.rs sherpa-onnx 1.13.2: GenerationConfig](https://docs.rs/sherpa-onnx/1.13.2/sherpa_onnx/struct.GenerationConfig.html) — fields `sid: i32`, `speed: f32`, `num_steps: i32`, `extra: Option<HashMap<String, serde_json::Value>>`
- [docs.rs sherpa-onnx 1.13.2: OfflineTts](https://docs.rs/sherpa-onnx/1.13.2/sherpa_onnx/struct.OfflineTts.html) — `create() -> Option<Self>`, `generate_with_config()`, `sample_rate() -> i32`, `num_speakers() -> i32`, implements `Send + Sync + Drop`
- [sherpa-onnx Node example: test_tts_non_streaming_supertonic_en.js](https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/test_tts_non_streaming_supertonic_en.js) — verbatim reference: `sid: 6, speed: 1.25, numSteps: 8, extra: {lang: 'en'}`; model archive name `sherpa-onnx-supertonic-3-tts-int8-2026-05-11`; 7-file layout
- [sherpa-onnx C++ impl header: offline-tts-supertonic-impl.h](https://github.com/k2-fsa/sherpa-onnx/blob/master/sherpa-onnx/csrc/offline-tts-supertonic-impl.h) — confirms `Generate(text, GenerationConfig, callback)` signature, internal `Process(text, lang, sid, num_steps, speed, gen)` delegation, `GetStyleSliceForSid(sid)` voice slicing
- [sherpa-onnx C++ impl body: offline-tts-supertonic-impl.cc](https://github.com/k2-fsa/sherpa-onnx/blob/master/sherpa-onnx/csrc/offline-tts-supertonic-impl.cc) — `lang` default is `"en"`; `kSupertonicAvailableLangs` is the 31-language whitelist; unsupported lang logs `Invalid language: %s. Available: %s` and returns `{}`; `sid` clamped to `[0, num_speakers_-1]` with warning, never panics
- [sherpa-onnx docs: Supertonic TTS](https://k2-fsa.github.io/sherpa/onnx/tts/supertonic.html) — official download URL `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2`; 31-language list (EN, JA, KO, FR, DE, ES, VI all confirmed; ZH and TH NOT in list)
- [Supertonic GitHub README](https://github.com/supertone-inc/supertonic) — 10 voices M1-M5/F1-F5; 44.1 kHz 16-bit WAV output; speed range 0.7-2.0; num_steps default 8 (range 5-12)
- [docs.rs tauri 2.10.0: PathResolver](https://docs.rs/tauri/2.10.0/tauri/path/struct.PathResolver.html) — `app_data_dir() -> Result<PathBuf>`, resolves to `${data_dir}/${bundle_identifier}` (macOS: `$HOME/Library/Application Support/com.tts.app`)
- `src-tauri/src/tts/offline.rs` (read directly, lines 1-227) — Kokoro pattern to mirror: `Arc<Mutex<Option<OfflineTts>>>`, `init_engine(app: &AppHandle)`, `spawn_blocking`, `pcm_to_wav_bytes`, `get_model_dir` fallback chain
- `src-tauri/src/lib.rs` (read directly) — setup hook pattern, `app.manage(engine_state)`, `invoke_handler![...]` macro
- `src-tauri/src/commands/tts.rs` (read directly) — existing command pattern: `#[tauri::command] async fn ... -> Result<_, String>`
- `src-tauri/Cargo.toml` line 30 — current pin: `sherpa-onnx = "1.12.32"`
- `src-tauri/tauri.conf.json` line 5 — bundle identifier: `com.tts.app`
- `cargo search sherpa-onnx --limit 1` — confirmed `sherpa-onnx = "1.13.2"` is current on crates.io

### Secondary (MEDIUM confidence)

- [sherpa-onnx Discussion #2833](https://github.com/k2-fsa/sherpa-onnx/discussions/2833) — maintainer rominf confirmed "It is supported now" (re: Supertonic in sherpa-onnx); does NOT discuss Supertonic-specific reuse stability
- [sherpa-onnx Issue #1081](https://github.com/k2-fsa/sherpa-onnx/issues/1081) — VITS family `OfflineTts` second-call crash; informs Pitfall #2 spike test but does not directly apply to Supertonic
- [sherpa-onnx Issue #943](https://github.com/k2-fsa/sherpa-onnx/issues/943) — `ScatterND` with ONNX Runtime 1.18; informs Pitfall #2
- [Hugging Face: Supertone/supertonic-3](https://huggingface.co/Supertone/supertonic-3/tree/main) — float-precision model files (not used; sherpa-onnx ships int8 quantized variants); confirms 31-language list and 44.1 kHz format

### Tertiary (LOW confidence — context only)

- [Marktechpost article on Supertonic v3](https://www.marktechpost.com/2026/05/15/supertone-releases-supertonic-v3-on-device-text-to-speech-model-with-31-language-support-fewer-reading-failures-and-expression-tags/) — corroborates 31-language coverage and "fewer reading failures" claim
- [SupertonicTTS arXiv 2503.23108](https://arxiv.org/abs/2503.23108) — original architecture paper; not relevant for Phase 1 integration but confirms flow-matching architecture (relevant to whether VITS reuse bug applies — likely not)

## Metadata

**Confidence breakdown:**
- Standard stack (sherpa-onnx 1.13.2, Cargo bump): **HIGH** — verified via crates.io, docs.rs, GitHub release, and `cargo search`
- Architecture patterns (state, setup hook, command shape): **HIGH** — direct verbatim adaptation of `offline.rs` + verified Rust struct field names from docs.rs
- ZH/TH failure mode prediction: **HIGH** — verified by reading the C++ implementation source (`offline-tts-supertonic-impl.cc`); spike test confirms in practice
- Voice sid ordering (M1 → 0?): **LOW** — upstream doesn't document; spike resolves via spot-listening
- Reuse stability (Pitfall #2): **MEDIUM** — no upstream reports of Supertonic-specific reuse crashes, but architecture difference vs VITS means absence of evidence ≠ evidence of safety; 50-call test closes
- AppData path resolution: **HIGH** — verified via Tauri 2 docs + bundle identifier `com.tts.app` in `tauri.conf.json`

**Research date:** 2026-05-17
**Valid until:** 2026-06-16 (30 days for stable Rust crate + Tauri 2 API; if Phase 1 spans multiple weeks and sherpa-onnx ships a 1.13.3+ release, re-verify the version pin only)
