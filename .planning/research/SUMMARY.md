# Project Research Summary — v1.1 Supertonic Engine

**Project:** TTS Language Learning App
**Milestone:** v1.1 — Add Supertonic as a third on-device TTS engine
**Domain:** Multi-engine on-device TTS integration into existing Tauri 2 + React 19 desktop app
**Researched:** 2026-05-16
**Confidence:** HIGH on the corrected integration path; MEDIUM on JA quality claim until validated

## Executive Summary

The v1.1 milestone adds Supertonic as a third TTS engine alongside the existing Google Cloud TTS and Kokoro (via sherpa-onnx). The recommended integration path is **add Supertonic as a second model configuration inside the already-shipped `sherpa-onnx` Rust crate**, not as a parallel ONNX Runtime via the `ort` crate. The PITFALLS researcher discovered after the STACK and ARCHITECTURE researchers wrote their docs that `sherpa-onnx >= 1.12.29` natively supports Supertonic (with official `nodejs-addon-examples/test_tts_non_streaming_supertonic_en.js` reference code and a maintainer-confirmed integration path in discussion #2833). The current project already pins `sherpa-onnx = "1.12.32"`. Going through sherpa-onnx eliminates the entire dual-runtime ABI risk (sherpa-onnx ships ONNX Runtime 1.17.1 statically; `ort` 2.0 binds to 1.24), the `load-dynamic` + `ORT_DYLIB_PATH` plumbing, the bundled `libonnxruntime.1.24.0` per platform, the macOS notarization risk from new `externalBin` entries, and the duplicated ~30 MB native footprint. It also keeps Supertonic a sibling of Kokoro in the same dispatcher, which the ARCHITECTURE analysis identifies as the correct shape regardless of the underlying runtime.

The headline driver — "better Japanese than Kokoro" — is **unverified by any published benchmark**. Supertonic 3's own model card reports JA CER 4.61 against larger non-on-device baselines, never against Kokoro. The FEATURES researcher's recommendation to gate the claim behind an in-app A/B harness before declaring victory is correct. The safe path is to ship Supertonic for JA in v1.1 as a *user choice* (with both Kokoro JA and Supertonic JA available), validate with native speakers post-launch, then decide whether to default JA to Supertonic in v1.2. Parallel risks the roadmapper must plan around: Supertonic 3 does **not** support Chinese (`zh`) or Thai (`th`) — only 7 of the app's 9 languages are covered, so Kokoro must remain for ZH/TH; the model is ~400 MB (vs Kokoro's ~350 MB) so naively bundling both produces a ~750 MB installer that violates the Pitfall #3 "never bundle > 50 MB binaries" invariant; both engines resident simultaneously is ~700 MB RSS and breaks Tauri's lean-runtime selling point on 8 GB laptops; and the BigScience OpenRAIL-M model license requires EULA + about-screen updates before release.

Key mitigations to encode in the roadmap: (1) a **Phase 1 integration spike that proves sherpa-onnx Supertonic actually works in this project** (50-call loop test, JA failure-case words, language matrix verification) — and treats `ort` crate fallback as the contingency only if sherpa-onnx fails; (2) a **single-active-engine memory policy** with lazy load/release rather than eager-load-both; (3) an **on-demand download UX with progress/resume/integrity-check** so the Supertonic model is not bundled, and a v1.2 retrofit to extend the same flow to Kokoro; (4) **Zustand persist version 1 → 2 migrator** that renames `engine: "offline"` → `"kokoro"`, introduces `"supertonic"`, and re-nests `selectedVoices` per engine; and (5) a **dedicated quality-validation phase** (≥3 native speakers, blind A/B, pitch-accent minimal pairs) before any claim about JA improvement ships to users.

## Key Findings

### Recommended Stack

**Reconciled approach (corrects STACK.md and ARCHITECTURE.md):** Add Supertonic by registering a second sherpa-onnx `OfflineTtsModelConfig` pointed at the Supertonic model files, mirroring how Kokoro is already wired in `src-tauri/src/tts/offline.rs`. Do **not** add the `ort` crate, `ndarray`, `rustfft`, or any new ONNX Runtime distribution.

**Core technologies (additions only):**

- **sherpa-onnx Rust crate (existing, `1.12.32`)** — used unchanged; already supports Supertonic per release notes and Discussion #2833. May bump to `1.13.2` for Supertonic3 once Phase 1 verifies stability.
- **Supertonic 3 model files (~400 MB)** — `duration_predictor.int8.onnx`, `text_encoder.int8.onnx`, `vector_estimator.int8.onnx`, `vocoder.int8.onnx`, `tts.json`, `unicode_indexer.bin`, `voice.bin` plus per-language tokens/lexicon. Downloaded on first use (not bundled).
- **Tauri 2.x `path::AppDataDir`** — destination for downloaded model files; never `~/.cache`, never the app bundle.
- **Tauri 2 `download` API / `tauri-plugin-http`** — for first-run download UX with progress reporting (Range requests, integrity check, resume).
- **`@google-cloud/text-to-speech` / `reqwest`, `sherpa-onnx`, Zustand, shadcn/ui** — all carry over unchanged from v1.0.

**Obsolete from STACK.md (record for roadmap context, do not act on):** `ort = "2.0.0-rc.12"`, `ndarray`, `rustfft`, `rayon`, bundled `libonnxruntime.1.24.0` per platform, `ORT_DYLIB_PATH` build-time download script, `load-dynamic` coexistence strategy, `build.rs` ONNX Runtime fetcher. None of these are needed if sherpa-onnx delivers Supertonic — which the Phase 1 spike must confirm.

**License:** Supertonic 3 sample code is MIT; model weights are **BigScience OpenRAIL-M**. Commercial closed-source distribution is permitted but requires (a) bundling the LICENSE file, (b) incorporating Attachment A's 13 use restrictions into the EULA, (c) a "machine-generated audio" disclaimer. Add to the existing About/Licenses screen.

**Critical language gap:** Supertonic 3's 31 supported languages do **not** include `zh` (Chinese) or `th` (Thai). Of the app's 9 languages it covers 7: EN, JA, KO, FR, DE, ES, VI. Kokoro must remain for ZH/TH.

### Expected Features

**Must have (parity with current Kokoro UX) — P1:**

- Third option in `EngineSelector` (labels: `Google Cloud (Online)` / `Kokoro v1.0 (Offline)` / `Supertonic 3 (Offline)`).
- Voice picker showing Supertonic's voices (10 preset voices M1–M5, F1–F5 in the upstream model). Voice list is language-agnostic.
- Per-language voice memory **per engine** (`selectedVoices: Record<engineId, Record<langCode, voiceId>>`), not shared.
- Speed control compatible with the existing 0.5x–2.0x slider. Supertonic's native range is 0.7–2.0; clamp slider to 0.7 with tooltip when Supertonic is selected (recommended) or post-process via Web Audio.
- Sentence-streaming playback via the existing `streaming.rs` orchestration. Do **not** use Supertonic's built-in long-text chunker — keep our punctuation-aware silence gaps and abort-at-sentence-boundary control.
- 44.1 kHz output plumbed through Web Audio (read `sampleRate` from generation result, never hardcode — Pitfall #6).
- Engine + voice persistence across restarts (Zustand persist v1 → v2 migrator).
- Number normalization via existing `tts/normalize.rs`.
- Default JA experience without the C/C- amber warning when Supertonic selected — but **only after** Phase 3 quality validation confirms it earns that.

**Should have (differentiators) — P1/P2:**

- Auto-suggest Supertonic when user selects `ja` (P1, conditional on Phase 3 results).
- Disabled / "use Kokoro for this language" hint when Supertonic + ZH/TH (P1).
- First-run / on-demand model download UX (P1, hard requirement per Pitfall #3).
- Engine-namespaced cache key for the audio caching feature (P2, when audio caching lands).
- In-app A/B comparison harness behind a debug flag (P2, blocks the public "JA upgrade" claim).

**Defer (v2+):**

- Voice Builder / custom voice cloning.
- Expression tags (`<laugh>`, `<sigh>` etc.) — anti-feature for language-learning use case.
- Language-agnostic mode (`lang="na"`) — conflicts with the planned local language-detection feature.
- The other 24 Supertonic-supported languages.
- `total_steps` quality/speed knob — hardcode at 8.
- WebGPU acceleration.
- Removing Kokoro entirely.

### Architecture Approach

Run Supertonic in the Rust backend as a sibling of Kokoro, sharing the existing `sherpa-onnx` crate as the inference runtime. Refactor the existing `if engine == "offline"` dispatcher in `commands/tts.rs` into an `EngineId` enum + `match` (do **not** introduce a `trait TtsEngine` — three engines have meaningfully different signatures). Both offline engines initialize at app startup (subject to the single-active-engine memory policy from Pitfall #5).

**Major components:**

1. **`tts/engine_id.rs`** (NEW) — `EngineId { Google, Kokoro, Supertonic }` enum, serde-compatible.
2. **`tts/supertonic.rs`** (NEW, mirrors `offline.rs`) — second `OfflineTtsModelConfig` registered with sherpa-onnx. No separate ONNX Runtime, no new crates.
3. **`tts/streaming.rs`** (CHG) — engine-agnostic dispatch; accepts `engine: EngineId` + `language: String`.
4. **`commands/tts.rs`** (CHG) — `synthesize` and `synthesize_streaming` accept `engine: EngineId`; both states injected.
5. **Frontend `appStore.ts`** (CHG) — `engine: "google" | "kokoro" | "supertonic"`; nested `selectedVoices`; Zustand `persist({ version: 2, migrate })`.
6. **`engineQuality.ts`** (NEW) — 3-engine × 9-language quality matrix; replaces hard-coded `QualityIndicator` check.
7. **Model Manager UI** (NEW) — first-run download with progress / resume / cancel / integrity check; `AppDataDir` storage.

**Patterns to mirror from v1.0:** `Arc<Mutex<Option<OfflineTts>>>` managed Tauri state with `unwrap_or_else(uninitialized)` fallback; `tokio::task::spawn_blocking`; `pcm_to_wav_bytes` helper; `get_model_dir` fallback chain; sentence-level streaming via `Channel<ChunkEvent>`.

### Critical Pitfalls

1. **Building a standalone Supertonic integration instead of using sherpa-onnx's** (Critical). STACK/ARCHITECTURE `ort` assumption obsolete. **Mitigation:** Phase 1 spike's first commit uses sherpa-onnx. No `ort`, `onnxruntime-node`, or sidecar appears in deps.
2. **`OfflineTts` instance reuse crash on second `generate()` call** (Critical). sherpa-onnx has documented bugs (#1081, #943). **Mitigation:** Phase 1 Day-1 test loops 50 calls per engine on all platforms. Fallback: per-call create/release with audio caching masking cold synthesis.
3. **Bundling 400 MB doubles the installer** (Critical). **Mitigation:** Phase 2 ships on-demand download UX *before* Supertonic appears in selector. Models live in `AppDataDir`. Project invariant: no asset > 50 MB ships in installer.
4. **"Better Japanese" is undefined until measured** (Critical). No published Kokoro-vs-Supertonic JA benchmark. **Mitigation:** Phase 3 = dedicated quality-validation phase with A/B harness, ≥3 native speakers, pitch-accent minimal pairs (橋/箸/端), documented Kokoro JA failure cases (中国人, つまり, ちょっと). Never remove Kokoro JA.
5. **Memory doubles when both engines loaded** (Critical). Naive eager-load ≈ 700 MB RSS. **Mitigation:** Single-active-engine policy. Phase 1 measures; budget < 500 MB peak, < 800 MB ceiling.

Secondary: voice ID confusion across engines (#7), language coverage UI (#8), macOS notarization regression from `externalBin` (#9), Supertonic SDK `~/.cache` bug (#11, N/A if sherpa-onnx hosts), OpenRAIL-M license compliance (#12, Phase 4 gate).

## Decisions Required

| # | Decision | Options | Recommendation |
|---|----------|---------|----------------|
| 1 | **Integration path** | (a) sherpa-onnx as host (b) `ort` crate fallback | **(a) sherpa-onnx.** (b) is Phase-1-failure contingency only. |
| 2 | **Language scope** | (a) All 7 supported languages (b) JA-only initially | **(a) all 7.** Model + voices are language-agnostic; marginal cost is UI only. ZH/TH stay on Kokoro. |
| 3 | **Bundle strategy** | (a) ~750 MB installer (b) First-run download with progress | **(b) first-run download.** Hard requirement per Pitfall #3. |
| 4 | **Speed slider gap** | (a) Clamp to 0.7 + tooltip (b) Web Audio post-process for 0.5–0.7 (c) Globally restrict to 0.7 | **(a) clamp + tooltip.** Lowest risk, preserves Kokoro behavior. |
| 5 | **State migration** | (a) Rename `"offline"` → `"kokoro"` + add `"supertonic"` (b) Separate `offlineEngine` field | **(a) rename.** Cleaner type; one-shot Zustand v1 → v2 migrator. |
| 6 | **JA quality claim** | (a) Ship un-claimed in v1.1, validate in v1.2 (b) Hold release until validated | **(a) ship un-claimed.** Supertonic available for JA as user option; Phase 3 gates v1.2 auto-suggest + warning removal. |
| 7 | **Memory policy** | (a) Both engines eager (b) Single-active lazy load with release | **(b) single-active.** Pitfall #5. Accept 1–2 s cold-load on first switch; audio caching masks repeats. |

## Implications for Roadmap

### Phase 1: sherpa-onnx Supertonic Integration Spike

**Rationale:** Load-bearing assumption check. The entire stack reconciliation depends on sherpa-onnx delivering Supertonic in *this project*, on macOS + Windows + Linux, without instance-reuse crashes. Land Rust inference *before* any UI work.

**Delivers:** Working `OfflineTts` Supertonic reachable via devtools; 50-call loop test passing on three platforms (Pitfall #2 gate); language matrix confirmed (EN, JA, KO, FR, DE, ES, VI work; ZH, TH gated); sample-rate parity verified (Pitfall #6); JA failure-case words synthesized (qualitative log, not yet quality claim); memory baseline measured (Pitfall #5); decision recorded — sherpa-onnx (expected) or escalate to `ort`.

**Avoids:** Pitfalls #1, #2, #6, #8 (surfaces #5).
**Needs research during planning:** YES — sherpa-onnx Supertonic API specifics (8-file model layout, `extra: {lang}` param, voice `sid` range, async generation patterns from `_async.js`).

### Phase 2: Engine Management + Model Manager

**Rationale:** Before Supertonic appears in selector, on-demand download must exist (Pitfall #3) and engine lifecycle (memory, voice ID isolation, settings migration) must be in place.

**Delivers:** Model Manager UI (progress, cancel, retry, Range-resume, SHA-256 manifest, removal, size-before-download); `AppDataDir` storage; single-active-engine memory policy; `EngineId` enum + `match` dispatch; `SupertonicEngineState` managed; Zustand v1 → v2 migrator (Decision #5); `EngineSelector` three-way; `VoiceSelector` three branches; speed slider clamp (Decision #4); `supportedLanguages(engine)` gates ZH/TH (Pitfall #8); audio cache key gains `engine`.

**Behavior:** Brand-new install can use Google immediately; user opts into downloads; switching engines stays in budget.
**Avoids:** Pitfalls #3, #5, #7, #8, #11.
**Needs research during planning:** YES — Tauri 2 download API specifics (progress, Range, cancellation); Zustand `persist` migrator patterns; sherpa-onnx `Drop` / release semantics.

### Phase 3: Japanese Quality Validation

**Rationale:** Milestone's stated driver is "better Japanese than Kokoro" but no published benchmark supports this. Needs dedicated effort (recruiting, A/B harness, testing) rather than folding into "general testing."

**Delivers:** In-app A/B harness (debug-flag gated, blind ordering, 5-point Likert on naturalness / phoneme duration / pitch-accent); 20–30 sentence test set; pitch-accent minimal pairs (橋/箸/端); Kokoro JA failure-case tests; ≥3 native Japanese rater preferences; findings documented in `engineQuality.ts` and PROJECT.md; decision gate (>70% prefer Supertonic → JA default to Supertonic + remove warning; mixed → keep both visible, no auto-suggest).

**Avoids:** Pitfall #4.
**Needs research during planning:** YES — JA TTS evaluation methodology (Style-BERT-VITS2 11-rater × 60-audio norm), MOS-bias mitigation, pitch-accent test design.

### Phase 4: Release Preparation

**Rationale:** Legal compliance (OpenRAIL-M), notarization regression checks, end-user docs are gating items.

**Delivers:** EULA additions (OpenRAIL-M reference URL, Attachment A's 13 restrictions verbatim, machine-generated disclaimer); bundled LICENSE file at `resources/licenses/supertonic-MODEL-LICENSE`; About / Licenses screen; first-use Supertonic license notice; full macOS notarization loop in CI (Pitfall #9 gate); installer size diff < 50 MB vs v1.0 verified (Pitfall #3 invariant); README + PROJECT.md + CLAUDE.md updates.

**Avoids:** Pitfalls #9, #12.
**Needs research during planning:** MAYBE — only if EULA template work is novel; otherwise standard checklist.

### Phase Ordering Rationale

- **Phase 1 first** — every subsequent phase assumes sherpa-onnx Supertonic works. If spike fails, architecture pivots to `ort` contingency; Phases 2–4 re-scope.
- **Phase 2 before user-facing Supertonic selection** — shipping a third engine without download UI immediately violates Pitfall #3; without memory policy violates Pitfall #5.
- **Phase 3 separate from Phase 2** — quality validation requires external testers; should not gate engine plumbing. Phase 3 runs after Phase 2 ships internally, before any JA "upgrade" messaging ships externally.
- **Phase 4 last** — legal/compliance is a gate, not build target. Parallel with Phase 3 if calendar permits.

### Research Flags

Phases likely needing `/gsd:research-phase` during planning:

- **Phase 1:** sherpa-onnx Supertonic API surface (8-file config, `extra: {lang}` param, voice `sid` ranges, async pattern, sample rate read-out). References: `test_tts_non_streaming_supertonic_en.js`, `_async.js`, Discussion #2833.
- **Phase 2:** Tauri 2 download API specifics (progress events, Range, cancellation); Zustand `persist` migrator patterns for nested-object reshape; sherpa-onnx `OfflineTts` lifecycle / `Drop` memory release.
- **Phase 3:** JA TTS evaluation methodology — pitch-accent test sets, MOS bias mitigation, published rater-count norms.

Phases with standard patterns (skip research-phase):

- **Phase 4:** Release-prep checklist well-established; OpenRAIL-M EULA language straightforward (text already reviewed in PITFALLS #12).

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack (reconciled) | HIGH | sherpa-onnx 1.12.29+ Supertonic support confirmed via release notes, working example files, maintainer Discussion #2833. `ort` path is now contingency. |
| Stack (Supertonic 3 model facts) | HIGH | Hugging Face card, file tree API, license text all verified upstream. ~400 MB, 44.1 kHz, 31 languages (no ZH/TH). |
| Features | HIGH | All P1 features verified against existing v1.0 code and Supertonic upstream. Speed range gap (0.7 vs 0.5) confirmed from `py/helper.py`. |
| Features (JA quality claim) | LOW | No published Kokoro-vs-Supertonic head-to-head. Subjective HF signal positive but not JA-specific. Phase 3 explicitly designed to close this. |
| Architecture | HIGH | Codebase read directly. Existing 2-engine dispatcher extends naturally. `EngineId` enum + Zustand v2 migrator are mechanical. |
| Architecture (port `helper.rs`) | OBSOLETE | The ARCHITECTURE recommendation to port `supertonic/rust/src/helper.rs` is unnecessary if sherpa-onnx delivers. Contingency only. |
| Pitfalls | HIGH | Top 5 critical pitfalls backed by verified GitHub issues, Tauri bugs, or upstream model-card facts. License analysis based on full text. |
| Pitfalls (Supertonic instance-reuse) | MEDIUM | sherpa-onnx reuse bugs documented for VITS; Supertonic uses flow-matching different topology. May or may not reproduce — Phase 1 tests. |

**Overall confidence:** HIGH on integration path and risk inventory; MEDIUM on the JA quality claim that motivated the milestone (deliberately deferred to Phase 3 validation).

### Gaps to Address

- **JA quality uncharacterized for this app.** Only resolved by in-app A/B with native raters. Phase 3 owns this.
- **sherpa-onnx Supertonic instance-reuse in this project's sherpa-onnx version.** Phase 1 Day-1 test closes this.
- **ONNX Runtime memory-leak status in sherpa-onnx 1.12.32 vs 1.13.2.** Phase 1 measurement; pin if leaks reproduce.
- **Exact 8-file model layout for the language subset we expose.** Phase 1 follows `test_tts_non_streaming_supertonic_en.js` and replicates for other langs.
- **Voice `sid` range and metadata via sherpa-onnx.** Phase 1 confirms; voice-list JSON authoring follows.
- **sherpa-onnx auto-update behavior.** Phase 1 may bump to 1.13.2; pin working version after spike.

## Sources

### Primary (HIGH confidence)

- .planning/research/STACK.md
- .planning/research/FEATURES.md
- .planning/research/ARCHITECTURE.md
- .planning/research/PITFALLS.md
- .planning/PROJECT.md
- [sherpa-onnx Discussion #2833](https://github.com/k2-fsa/sherpa-onnx/discussions/2833) — Supertonic integration confirmation
- [sherpa-onnx Supertonic Node.js example](https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/test_tts_non_streaming_supertonic_en.js)
- [sherpa-onnx Releases](https://github.com/k2-fsa/sherpa-onnx/releases) — v1.12.29 Supertonic2, v1.13.x Supertonic3
- [Supertonic 3 on Hugging Face](https://huggingface.co/Supertone/supertonic-3)
- [Supertonic GitHub repo](https://github.com/supertone-inc/supertonic)
- [BigScience OpenRAIL-M LICENSE](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE)

### Secondary (MEDIUM confidence)

- [sherpa-onnx Issue #1081](https://github.com/k2-fsa/sherpa-onnx/issues/1081) — OfflineTts second-call crash
- [sherpa-onnx Issue #943](https://github.com/k2-fsa/sherpa-onnx/issues/943) — ScatterND with ORT 1.18
- [Tauri Issue #11992](https://github.com/tauri-apps/tauri/issues/11992) — macOS ExternalBin notarization
- [ONNX Runtime Issue #25325](https://github.com/microsoft/onnxruntime/issues/25325) — Node.js binding memory leak
- [kokoro-onnx Issue #133](https://github.com/thewh1teagle/kokoro-onnx/issues/133) — Japanese pronunciation
- [supertonic Python SDK](https://pypi.org/project/supertonic/)
- [SupertonicTTS arXiv 2503.23108](https://arxiv.org/abs/2503.23108)
- [Marktechpost — Supertonic v3 release coverage](https://www.marktechpost.com/2026/05/15/supertone-releases-supertonic-v3-on-device-text-to-speech-model-with-31-language-support-fewer-reading-failures-and-expression-tags/)
- [Japanese TTS benchmark arXiv 2505.17320](https://arxiv.org/html/2505.17320v1)

### Tertiary (LOW confidence — context only)

- [ort crate documentation](https://ort.pyke.io/) — contingency only
- [Tauri + ONNX Runtime reproduction](https://github.com/bogdibota/tauri-onnxruntime)

---
*Research completed: 2026-05-16*
*Ready for roadmap: yes*
