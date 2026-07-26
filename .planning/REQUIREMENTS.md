# Requirements: TTS Language Learning App — v1.1 Supertonic Engine

**Defined:** 2026-05-17
**Core Value:** Người học ngoại ngữ có thể nghe chính xác cách phát âm của bất kỳ từ, câu hay đoạn văn bản nào — nhanh và đáng tin cậy.

## v1.1 Requirements

Requirements for adding **Supertonic** as a third TTS engine alongside Google Cloud and Kokoro. Each maps to a roadmap phase.

### Engine Integration

- [ ] **ENG-01**: User can select Supertonic as the offline TTS engine alongside Cloud and Kokoro
      <br>*Phase 1: backend half done — engine reachable via the `test_supertonic` command. The user-facing selector is Phase 2, so this stays open.*
- [ ] **ENG-02**: Supertonic synthesizes speech for 7 languages: EN, JA, KO, FR, DE, ES, VI
      <br>*Phase 1 proved all 7 synthesize (70/70 coverage matrix); remains open until exposed in the UI (Phase 2).*
- [ ] **ENG-03**: Supertonic engine runs entirely on-device with no network calls during synthesis <!-- Partial: on-device synthesis proven in Phase 1 (70/70 + 50/50 from local model files). "No network calls" is satisfied-by-construction only — no physically-offline run was performed. Close with a firewalled/offline run. -->

      <br>*Phase 1: on-device confirmed (local AppData model, in-process CPU ONNX, no HTTP client). The "no network calls" clause is satisfied-by-construction — a physically-offline run was not performed; Phase 2 should close it with a firewalled CI job.*
- [ ] **ENG-04**: Supertonic streaming playback uses the same sentence-chunking + progress callback pattern as Kokoro
- [ ] **ENG-05**: Only one offline engine is loaded in memory at a time (single-active policy); switching engines releases the previous one

### Model Download

- [ ] **DL-01**: When user selects Supertonic for the first time, app prompts to download the model
      <br>*Partial (02-03): `model_status_at` classifies Missing/Partial/Installed (all 7 required files, not `dir.exists()`), which is what decides whether the prompt fires. The prompt itself is 02-08 (command) + 02-11/02-13 (dialog).*
- [ ] **DL-02**: Download UI shows progress (percent, MB downloaded), supports cancel, and reports errors clearly
- [ ] **DL-03**: Interrupted downloads resume from the last completed byte (HTTP Range)
- [ ] **DL-04**: Downloaded model files are integrity-checked (SHA-256) after download completes
- [ ] **DL-05**: User can remove the downloaded Supertonic model from settings to free disk space
      <br>*Partial (02-03): `remove_model_at` deletes the extracted dir, the `.part`, the stray Phase-1 `.tar.bz2` and every `.staging-*`, returning bytes reclaimed. The Settings row, confirm step and engine unload are 02-08/02-11.*
- [ ] **DL-06**: Model files are stored in OS-appropriate AppData directory, not in the app bundle
      <br>*Partial (02-03): `models_dir_from_app_data` derives `<app_data>/models/supertonic` from the same `SUPERTONIC_SUBDIR` the engine loads from (asserted equal to `supertonic_model_dir_from_app_data`), and `tauri.conf.json` still carries no Supertonic entry. Files are actually written there by 02-05.*

### UI Extensions

- [ ] **UI-01**: Engine selector shows three options: Google Cloud / Kokoro / Supertonic
- [ ] **UI-02**: Voice selector shows Supertonic's preset voices (M1–M5, F1–F5) when Supertonic is selected
- [ ] **UI-03**: Speed slider range is 0.7–2.0 when Supertonic is selected (0.5–2.0 for Cloud/Kokoro)
- [ ] **UI-04**: When ZH or TH is selected while Supertonic is the active engine, UI clearly indicates Supertonic doesn't support that language and offers Kokoro/Google as alternative
- [ ] **UI-05**: User's voice choice is remembered per-engine per-language (Kokoro choice and Supertonic choice for the same language don't overwrite each other)

### State Migration

- [ ] **STATE-01**: Existing v1.0 users have their engine setting auto-migrated (`engine: "offline"` → `engine: "kokoro"`) on first v1.1 launch with no data loss
- [ ] **STATE-02**: Engine choice and per-engine voice choices persist across app restarts

### Quality Validation

- [ ] **QUAL-01**: A debug-mode A/B comparison tool exists for blind quality testing between engines for the same text (Kokoro JA vs Supertonic JA primarily)
- [ ] **QUAL-02**: Findings from native-speaker JA quality testing are documented in the codebase (`engineQuality.ts`) and PROJECT.md — gates the v1.2 JA default decision

### Legal / License

- [ ] **LIC-01**: Supertonic OpenRAIL-M LICENSE file ships with the app (`resources/licenses/supertonic-MODEL-LICENSE`)
- [ ] **LIC-02**: App's About / Licenses screen lists Supertonic and links to its license text
- [ ] **LIC-03**: First-use of Supertonic shows a one-time notice summarizing acceptable-use restrictions and "machine-generated audio" disclaimer

## Deferred (v1.2+)

Acknowledged but not in v1.1 roadmap.

### Supertonic Polish

- **SUPER-FUTURE-01**: Auto-suggest Supertonic when user selects Japanese (gated on QUAL-02 results)
- **SUPER-FUTURE-02**: Remove the C/C- Japanese quality warning when Supertonic is selected
- **SUPER-FUTURE-03**: Expose Supertonic `total_steps` quality/speed knob in advanced settings
- **SUPER-FUTURE-04**: Extend on-demand download UX to Kokoro (remove 350 MB from base installer)
- **SUPER-FUTURE-05**: Add Supertonic support for remaining 24 languages it covers

### Carried over from v1.0 backlog

- **AUDIO-01**: Audio caching — database mapping text+engine+voice+speed → audio (engine-namespaced cache key required after v1.1)
- **AUDIO-02**: Export audio as MP3 file
- **LANG-01**: Local language detection — validate text matches selected language
- **LANG-02**: IPA phonetic transcription display
- **DATA-01**: Lookup history

## Out of Scope (v1.1)

Explicitly excluded for v1.1. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Supertonic Voice Builder / voice cloning | Out of scope for language-learning app; ethical concerns |
| Supertonic expression tags (`<laugh>`, `<sigh>`) | Anti-feature for pronunciation learning |
| Language-agnostic mode (Supertonic `lang="na"`) | Conflicts with planned local language detection |
| WebGPU acceleration for Supertonic | Not supported by Supertonic yet (CPU-only) |
| `ort` crate / separate ONNX Runtime | Pitfall #1 — sherpa-onnx already supports Supertonic; do not introduce dual runtime |
| Bundling Supertonic in installer | Pitfall #3 — keeps installer < 50 MB larger than v1.0 |
| Removing Kokoro | Required for ZH/TH coverage |
| Auto-default JA to Supertonic in v1.1 | Pitfall #4 — needs QUAL-02 native-speaker validation first |

## Traceability

Which phases cover which requirements.

| Requirement | Phase | Status |
|-------------|-------|--------|
| ENG-01 | Phase 2 (backend reach proved in Phase 1) | Partial (02-06, 02-12) — the backend is now complete: `synthesize`/`synthesize_streaming` dispatch through `EngineId` (the last `engine == "offline"` string comparison is gone) and Supertonic is reachable through the production path, not the retired devtools `test_supertonic`. The user-facing selector lands in 02-12: three options, and choosing Supertonic verifies all 7 model files through `model_status` **before** committing, so a missing or partial model opens the Model Manager and the selection stays where it was (D-01/D-13). Every switch — Google Cloud included — stops playback, aborts in-flight synthesis and calls `release_offline_engine` before committing (D-11/D-12), including the language-gap strip's `Switch to Kokoro`. The manual GUI pass is 02-14 |
| ENG-02 | Phase 2 | Partial (02-01, 02-06, 02-09) — `engineSupportsLanguage` + the 7-language table land unit-tested (02-01); synthesis dispatches per engine (02-06); 02-09 wires the voice control, which now offers the same ten Supertonic voices for every one of the 7 languages (D-18) instead of emptying on a language change. The ZH/TH gap strip is 02-10 and the end-to-end per-language run is 02-14 |
| ENG-03 | Phase 1 | Partial — on-device proven; offline (no-network) run outstanding |
| ENG-04 | Phase 2 | Partial (02-06) — Supertonic runs the identical `split_into_sentences` + per-chunk `ChunkEvent` path as Kokoro, with a per-engine `GenerationConfig` (`extra.lang` + `num_steps: 8`); verified against the real model, 4/4 sentences produce audio. A synthesis where every sentence fails now emits `ChunkEvent::Error` instead of a zero-chunk success. **Correction recorded:** the omitted-`lang` failure mode is silently-wrong-language audio, not silence (see `deferred-items.md`). The frontend call sites land in 02-12: `synthesizeStreaming` now carries `lang` + `engine` and the shared 100-char constant became `STREAMING_THRESHOLD_CHARS[engine]` (kokoro 100, supertonic 60), pinned by five threshold tests. D-16 is now **measured** (02-13): 35 first-sentence lengths across all 7 languages on Apple M2 Ultra / macOS 26.5.2, median of 3, run twice. The threshold is **script-aware** — `supertonic: 50` for Latin (bounded by Spanish, 48 chars -> 964 ms) and `SUPERTONIC_CJK_THRESHOLD_CHARS = 22` for ja/ko (bounded by Japanese, 21 chars -> 961 ms), read through `streamingThresholdFor(engine, lang)`. The provisional 60 was wrong for six of seven languages. Evidence in `02-13-latency.json`; re-runnable via `cargo test --lib latency_probe -- --ignored`. **Still open:** the numbers are an Apple Silicon upper bound and no GUI/Windows run has happened — 02-14's manual pass (D-31) owns that. Partial (02-06, 02-12, 02-13) |
| ENG-05 | Phase 2 | Partial (02-02, 02-06) — `OfflineEngineSlot` makes single residency structural (02-02); 02-06 removed the eager Kokoro **and** Supertonic init from the Tauri `setup` hook, so **launching the app now loads zero offline engines** and a Cloud-only user pays no engine memory at all. Engines load lazily on first Play and `release_offline_engine` drops the resident one at selection time. The frontend calls it in 02-12: `releaseOfflineEngine()` runs on every engine switch at selection time, through the single `selectEngineTo` path both the selector and the language-gap strip use. The GUI RSS measurement (D-28) is 02-14. **Measured caveat unchanged:** releasing an engine does not return RSS to the OS (ONNX arena; Supertonic returns ~0 MB) — ROADMAP SC #4 amended accordingly |
| DL-01 | Phase 2 | Partial (02-03, 02-08, 02-11) — status classification (the prompt's trigger) lands unit-tested against all 8 coexisting-artifact layouts (02-03); the `model_status` command exposes it to the webview in one call carrying both D-29 size figures (02-08); `ModelManagerDialog` renders the prompt with the 139 MB disk cost in the body, the detail row and the CTA, all interpolated from `extractedBytes` (02-11). The selector-side deferred commit is 02-12 |
| DL-02 | Phase 2 | Partial (02-08, 02-11) — `start_model_download` streams `DownloadEvent::{Progress, Verifying, Installing, Done, Failed}` over a `Channel`, throttled to ≥1 MiB or ≥250 ms so a 123 MB transfer cannot flood the IPC channel; `cancel_model_download` flips the D-07 flag and keeps the `.part`; `Failed { kind }` gives the UI a machine-readable reason (02-08). `modelManager` owns the Channel at module scope so a dismissed dialog keeps downloading, and the dialog shows bar + `55 MB of 123 MB · 45%` + Cancel, with the header pill covering the dismissed case (02-11). The live 123 MB run is 02-14 |
| DL-03 | Phase 2 | Partial (02-05, 02-08) — `download_with_range` resumes from the `.part` and all four status branches are unit-tested against a local HTTP double (206 append, Range-ignored 200 truncate, 416 discard, other → `network:`), plus oversized-`.part` discard and `Content-Range` total mismatch (02-05); `start_model_download` wraps it and resets the cancel flag per run so a previous cancellation cannot abort the resume (02-08). The live 123 MB interrupt/resume run is 02-14 |
| DL-04 | Phase 2 | Partial (02-05, 02-08) — `verify_sha256` streams the digest and `download_and_install` implements D-08's one silent retry (exactly two attempts, asserted); unverified bytes provably never reach the extractor (02-05). 02-08 wraps it without re-implementing the retry, so the first mismatch stays invisible to the UI by construction. The real tarball digest is exercised end-to-end in 02-14 |
| DL-05 | Phase 2 | Partial (02-03, 02-08, 02-11) — `remove_model_at` reclaims all four artifact kinds and leaves `read_dir` empty (02-03); the `remove_model` command aborts in-flight synthesis and releases the resident engine BEFORE deleting (02-08); Settings → Offline models shows the size on disk and a two-step Remove that toasts and moves the selector to Kokoro (02-11). The manual remove pass is 02-14 |
| DL-06 | Phase 2 | Partial (02-03, 02-05, 02-08, 02-11) — AppData path helper + the Pitfall-3 `bundle.resources` invariant hold (02-03); `install_from_archive` writes there via `.staging-<pid>` + atomic rename (02-05); all four path-consuming commands resolve `app_data_dir()` through one helper that tolerates the directory not existing yet (02-08); the frontend reads that location only through `model_status`, so no path is duplicated in TypeScript (02-11) |
| UI-01 | Phase 2 | Partial (02-01, 02-12) — `ENGINE_IDS`/`ENGINE_LABELS` land in `engines.ts` (02-01); 02-12 rewrites `EngineSelector` to render all three from that table, so the third option reads exactly `Supertonic 3 (Offline)` and the first two are unchanged (D-24). No icon, chip, subtitle or install-state decoration on any option, and no comparative or quality copy anywhere — install state is expressed by the Model Manager. Trigger geometry is byte-identical to v1.0. The manual GUI pass is 02-14 |
| UI-02 | Phase 2 | Partial (02-04, 02-09) — the 10 voices are listen-verified (D-17) and land as a flat `SUPERTONIC_VOICES` list with bare-name formatting; **the mapping is INVERTED vs upstream naming — sid 0–4 are Female, sid 5–9 are Male.** 02-09 wires them into `VoiceSelector` through `getVoicesFor`/`formatVoiceName`: selecting Supertonic now renders ten options in UI-SPEC §5's fixed order, each as a bare name (`Male 1`, never `Male 1 (Male)`), with the stored id read from `voice.id` so `Male 1` is sid **5** — all three pinned by render tests. Passing the real `modelInstalled` is 02-12; the manual GUI pass is 02-14 |
| UI-03 | Phase 2 | Partial (02-01, 02-10) — `SPEED_OPTIONS`/`clampSpeedForEngine` (0.7 floor) land unit-tested (02-01); 02-10 wires `SpeedSelector` onto `SPEED_OPTIONS[engine]`, so Supertonic offers `0.7 … 2.0` (UI-SPEC §6 adds `0.7` so D-23's floor is selectable) and the other two engines keep `0.5 … 2.0`, with the mandated `Supertonic supports 0.7x to 2.0x` tooltip shown for Supertonic only. The stored speed is clamped on **read** so a sub-floor value always has a matching option — the only clamp *writes* stay in the store (D-30). **v1.0 bug fixed:** `disabled={!hasApiKey}` disabled the speed control for offline engines that need no API key; the rule is now `engine === "google" && !hasApiKey`. The manual GUI pass is 02-14 |
| UI-04 | Phase 2 | Partial (02-01, 02-10) — gap predicate + `SHORT_LANGUAGE_NAME` copy land unit-tested (02-01); 02-10 ships the UX: `QualityIndicator` becomes a two-variant strip whose new `role="alert"` variant reads `Supertonic doesn't support Chinese` / `… Thai` with a one-click `Switch to Kokoro` (D-21's single action — Google stays reachable through the never-disabled engine selector), and `PlayButton` is disabled behind a tooltip while the gap is unresolved. Both D-22 directions run one code path, asserted by render tests; a 3 engines × 9 languages sweep pins that the gap and the preserved v1.0 Kokoro-JA `role="status"` note never render together. The manual GUI pass is 02-14 |
| UI-05 | Phase 2 | Partial (02-07) — `selectedVoices` is now `Record<EngineId, Record<lang, voice>>` and `setSelectedVoiceForLanguage` writes only the active engine's bucket, so a Kokoro and a Supertonic choice for the same language provably coexist. D-20's carry-over (`lastSupertonicVoice` + `getVoiceFor`) lands with it. 02-09 wires `VoiceSelector` onto that path — the flat-map reads are gone, the control reads `getVoiceFor(engine, lang)` and writes through `setSelectedVoiceForLanguage`, and a render test drives Kokoro-`ja` → Supertonic-`ja` → back and asserts the original Kokoro voice is still selected. D-20's seed is a **read-only** fallback: a language with no stored Supertonic entry displays `lastSupertonicVoice` without writing it. 02-12 completes the synthesis half: `useTts` reads `getVoiceFor(engine, selectedLanguage)` instead of the flat v1 map, so the voice that reaches Rust is the per-engine one — and D-20's seed stays read-only through that path too (asserted). The manual GUI pass is 02-14. Partial (02-07, 02-09, 02-12) |
| STATE-01 | Phase 2 | Partial (02-01, 02-07) — `migrateAppState` is pure, total and unit-tested against 47 cases (02-01); 02-07 wires it into `persist` as `version: 2` + `migrate` with an `onRehydrateStorage` error logger, and proves the whole path end to end: a byte-accurate v1.0 payload (`"version":0`, `engine: "offline"`, flat voice map) rehydrates to `engine: "kokoro"` with the old entries in **both** the `google` and `kokoro` buckets, and the write-back reads `"version":2`. The manual real-app upgrade run is 02-14 |
| STATE-02 | Phase 2 | Partial (02-07) — `partialize` persists `selectedLanguage`, `speeds`, the nested `selectedVoices`, `lastSupertonicVoice` and `engine`, and excludes every download field so a live download cannot survive a restart as a phantom. A set → capture → reset → `persist.rehydrate()` round-trip asserts engine, both voice buckets, the D-20 seed and speed all return. Not yet user-observable: the components that write through this path are 02-09/02-10/02-12 |
| QUAL-01 | Phase 3 | Pending |
| QUAL-02 | Phase 3 | Pending |
| LIC-01 | Phase 4 | Pending |
| LIC-02 | Phase 4 | Pending |
| LIC-03 | Phase 4 | Pending |

**Coverage:**
- v1.1 requirements: 23 total
- Mapped to phases: 23 (100%)
- Unmapped: 0

**Phase distribution:**
- Phase 1 (Integration Spike): 1 sole requirement (ENG-03) + backend half of ENG-01 (UI completion in Phase 2)
- Phase 2 (Engine Management + Model Manager): 18 requirements
- Phase 3 (Japanese Quality Validation): 2 requirements
- Phase 4 (Release Preparation): 3 requirements

---
*Requirements defined: 2026-05-17*
*Last updated: 2026-05-17 after roadmap created — traceability populated*
