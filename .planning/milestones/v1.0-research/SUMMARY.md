# Project Research Summary

**Project:** TTS Language Learning Desktop App
**Domain:** Desktop application for text-to-speech pronunciation practice
**Researched:** 2026-03-21
**Confidence:** MEDIUM-HIGH

## Executive Summary

This is a desktop pronunciation reference tool built with Tauri 2 (Rust backend + React frontend) that synthesizes speech from text input across multiple languages. The expert-recommended approach is a cache-through dual-engine architecture: Google Cloud TTS provides high-quality neural voices as the primary engine, with sherpa-onnx (or Piper) providing offline fallback. All synthesis flows through a hash-based audio cache backed by SQLite, which is critical for cost control -- without caching, per-user cloud TTS costs can be 300x higher due to learners replaying the same phrases repeatedly. The architecture splits cleanly: Rust handles all TTS, caching, and audio playback; React handles only UI rendering and user interaction via Tauri IPC commands.

The biggest technical risk is cross-platform audio playback. Tauri's webview has well-documented audio failures across platforms (autoplay blocked on Windows, missing codecs on Linux, speed issues on macOS). The mitigation is clear: bypass webview audio entirely and use Rust-side audio playback (rodio or kira) from day one. The second major risk is the IPA transcription feature -- IPA and TTS use different linguistic models, leading to mismatches where users see one pronunciation but hear another. IPA should be deferred to a later phase and tied to the TTS engine's own phonemizer when implemented.

The product's competitive advantage comes from combining features no single competitor offers: dual cloud/local engines, transparent audio caching with instant replay, IPA display, language detection with mismatch warnings, and a native desktop experience that is 10x lighter than Electron alternatives. The MVP should focus on the cloud TTS loop (type, hear, cache, replay) and defer local TTS, IPA, and batch processing to subsequent phases.

## Key Findings

### Recommended Stack

The stack centers on Tauri 2.10 for the desktop shell (10x smaller than Electron, 5-8x less RAM), React 19 with TypeScript for the frontend, and a Rust backend handling all TTS, caching, and audio operations. State management uses Zustand for UI state and TanStack Query for async TTS request management.

**Core technologies:**
- **Tauri 2.10 (Rust):** Desktop shell -- lightweight, native webview, sidecar support for bundling external binaries
- **Google Cloud TTS:** Primary speech engine -- best multi-language voice quality, 400+ voices, 1M chars/month free tier
- **sherpa-onnx:** Offline TTS -- Node.js native addon supporting 80+ languages via ONNX models, avoids sidecar complexity of raw Piper
- **tauri-plugin-sql (SQLite):** Persistence -- cache index, settings, history; runs in Rust backend, avoids node-gyp complexity
- **React 19 + Vite 6 + Tailwind 4 + shadcn/ui:** Frontend -- fast iteration, accessible components, lightweight styling
- **Epitran (Python sidecar):** IPA transcription -- 61 languages, no JavaScript equivalent; bundled via PyInstaller
- **franc:** Language detection -- pure JS, 187 languages, offline (note: ARCHITECTURE.md recommends lingua-rs in Rust instead, which is better for short text)

**Stack tension to resolve:** STACK.md recommends franc (JS) for language detection while ARCHITECTURE.md recommends lingua-rs (Rust). lingua-rs is the better choice -- it handles short text (single words) far more accurately, which is the primary input pattern for language learners. Additionally, keeping detection in Rust aligns with the architecture principle of running all NLP in the backend.

### Expected Features

**Must have (table stakes -- P1):**
- Text input with TTS playback (core interaction loop)
- Multi-language selection (5-10 languages)
- Voice selection per language
- Playback speed control (0.5x to 1.5x via engine-native rate, not playback manipulation)
- Cloud TTS engine (Google Cloud TTS)
- Audio caching with local database (cache-first architecture)
- Basic lookup history with replay
- Clean, minimal desktop UI

**Should have (differentiators -- P2):**
- Dual engine with cloud/local switching (offline mode via sherpa-onnx/Piper)
- IPA phonetic transcription display
- Audio export to MP3
- Language detection with mismatch warning
- Batch text processing (paragraph to sentence-level playback)

**Defer (v2+):**
- Additional cloud TTS providers (Azure, ElevenLabs)
- Anki export from history
- SSML pronunciation control
- Global hotkey
- Expanded language support (20+ languages)

**Anti-features (explicitly reject):**
- Speech recognition / pronunciation scoring (different product entirely)
- Built-in translation (Google Translate already does this)
- Flashcard / SRS system (Anki's domain)
- AI conversation partner (different architecture)
- Gamification (utility tool, not engagement platform)
- Voice cloning (ethical and complexity concerns)

### Architecture Approach

The architecture follows a strict frontend/backend separation via Tauri IPC. The Rust backend owns all TTS synthesis, caching, language detection, IPA transcription, and audio playback. The React frontend is a thin presentation layer that invokes Tauri commands and renders results. Three core patterns define the architecture: (1) a TTS Engine trait abstraction enabling polymorphic dispatch to cloud or local engines through a router, (2) cache-through synthesis where every request checks the hash-based cache before hitting any TTS engine, and (3) async Tauri commands with managed state using tokio for non-blocking operations.

**Major components:**
1. **TTS Router** -- Selects cloud vs local engine based on user preference, language support, and connectivity; dispatches through unified trait interface
2. **Audio Cache Layer** -- SHA-256 hash-based dedup with LRU eviction; filesystem storage for audio blobs, SQLite index for metadata; cache key = hash(text + language + voice_id + speed)
3. **SQLite Database** -- Single-file persistence for cache index, user settings, lookup history, and model metadata
4. **Cloud TTS Client** -- HTTP client (reqwest) calling Google Cloud TTS; API keys stored in OS keychain
5. **Local TTS Engine** -- sherpa-onnx or Piper ONNX inference via tokio::task::spawn_blocking for CPU-bound work
6. **IPA Transcriber** -- Epitran Python sidecar via Tauri shell plugin; independent of TTS pipeline
7. **Frontend UI** -- React components (TextInput, PlaybackControls, IpaDisplay, LanguageSelector, VoiceSelector, SettingsPanel) with typed Tauri invoke wrappers

### Critical Pitfalls

1. **Cross-platform audio playback failure** -- Tauri webview audio breaks silently across platforms. Use Rust-side audio (rodio/kira) from day one, never rely on Web Audio API for playback. Test production builds on all platforms immediately.

2. **Cloud TTS cost spiral without caching** -- Learners replay phrases repeatedly; without caching this is 300x more expensive. Build cache-through architecture before cloud TTS integration, not after. Cache key must include text + language + voice + speed.

3. **Local TTS quality gap destroys trust** -- Piper quality varies dramatically by language. Audit models per language before enabling offline mode. Show clear quality indicator in UI. Disable offline for languages without good models rather than shipping bad pronunciation.

4. **Language detection fails on short text** -- Single words (the primary input for learners) defeat statistical detection. Use lingua-rs with confidence thresholds; below threshold, trust user's language selection. Skip detection for very short input.

5. **IPA/audio pronunciation mismatch** -- IPA libraries and TTS engines use different linguistic models, producing contradictory information. Defer IPA to later phase; when implementing, derive IPA from the same phonemizer the TTS engine uses.

## Implications for Roadmap

Based on research, suggested phase structure:

### Phase 1: Core TTS Loop (Cloud + Cache + Playback)
**Rationale:** The dependency chain starts here -- database, cache, and audio playback are foundations everything else builds on. ARCHITECTURE.md's build order confirms: SQLite first, then cache layer, then TTS integration.
**Delivers:** Working app where users type text, select language/voice, hear high-quality cloud TTS audio, with instant cached replay on repeat lookups. Basic history.
**Addresses:** All P1 table-stakes features -- text input, cloud TTS, language/voice selection, speed control, caching, history, minimal UI
**Avoids:** Pitfall 1 (audio playback -- use Rust-side audio from start), Pitfall 3 (cost spiral -- cache-first architecture), Pitfall 7 (cache key design -- composite key from day one), Pitfall 8 (speed distortion -- use engine-native rate parameter)
**Key decisions:** Rust-side audio playback (rodio), composite cache keys, SQLite WAL mode, LRU eviction policy in schema

### Phase 2: Offline Engine + Language Intelligence
**Rationale:** Dual-engine is the top differentiator but depends on Phase 1's cache and engine trait abstraction. Language detection enhances the cloud flow and prepares for multi-engine routing.
**Delivers:** Offline TTS mode for supported languages, automatic language detection with mismatch warnings, graceful cloud-to-local fallback
**Addresses:** P2 features -- local TTS engine, language detection, fallback strategy
**Avoids:** Pitfall 4 (quality gap -- audit Piper models per language, show quality indicator), Pitfall 2 (short text detection -- use lingua-rs with confidence threshold), Pitfall 6 (app size -- on-demand model download), Pitfall 9 (no fallback -- explicit fallback chain with user notification)
**Key decisions:** Which languages get offline support (model quality audit), model download UX, fallback chain design

### Phase 3: IPA Transcription + Audio Export
**Rationale:** IPA is independent of the TTS pipeline (can be built in parallel) but needs careful per-language validation. Audio export is straightforward but lower priority than core playback.
**Delivers:** IPA phonetic display alongside audio, MP3 export of synthesized audio
**Addresses:** P2 features -- IPA display, audio export (MP3)
**Avoids:** Pitfall 5 (IPA mismatch -- derive from TTS engine's phonemizer where possible, label as "approximate" for cloud TTS)
**Key decisions:** Epitran sidecar size management (PyInstaller binaries are 50-100MB), which languages get IPA initially, ffmpeg.audio.wasm vs Rust-side MP3 encoding

### Phase 4: Batch Processing + Polish
**Rationale:** Batch text processing enhances an already-working app. Polish features (keyboard shortcuts, expanded language support, export) round out the product.
**Delivers:** Paragraph-to-sentence splitting with per-sentence playback, quality-of-life features
**Addresses:** Remaining P2 features (batch processing) and P3 features (Anki export, global hotkey, expanded languages)
**Avoids:** Pitfall 10 (unbounded history -- implement eviction policy), Pitfall 11 (Unicode edge cases in batch splitting)

### Phase Ordering Rationale

- **Cache before TTS engines:** The cache layer defines the contract (SynthesisRequest -> cache key -> AudioOutput) that all engines must satisfy. Building it first ensures engines are testable and cost-controlled from the start.
- **Cloud before local:** Cloud TTS has higher quality and no binary bundling complexity, enabling faster end-to-end validation of the core user flow. Local TTS adds significant complexity (model management, quality auditing, sidecar binaries).
- **IPA after both engines:** IPA must align with whichever engine produced the audio. Implementing it before both engines are stable risks rework.
- **Batch processing last:** Enhances an existing flow rather than enabling a new one. Requires mature caching and playback infrastructure.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 1:** Audio playback in Tauri -- verify rodio/kira integration patterns with Tauri commands. Well-documented in Tauri ecosystem but needs hands-on validation.
- **Phase 2:** sherpa-onnx Node.js addon stability vs Piper sidecar -- the MEDIUM confidence on sherpa-onnx means this needs early prototyping. Have the Piper sidecar fallback plan ready.
- **Phase 3:** Epitran sidecar packaging -- PyInstaller binary size (50-100MB) may be unacceptable. Needs research into alternatives (minimal Python env, Rust reimplementation for common languages, or espeak-ng phonemizer).

Phases with standard patterns (skip research-phase):
- **Phase 1 (cache + SQLite):** Well-documented patterns. Hash-based caching with SQLite index is a solved problem.
- **Phase 4 (batch processing):** Sentence boundary detection is well-served by existing libraries. Standard UI patterns.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Core stack (Tauri, React, Google Cloud TTS, SQLite) is well-established with official docs. sherpa-onnx is MEDIUM (actively maintained but less battle-tested). |
| Features | MEDIUM-HIGH | Feature landscape is clear from competitor analysis. Prioritization is solid. Anti-features well-defined. |
| Architecture | HIGH | Tauri's architecture patterns are well-documented. Cache-through pattern is proven. TTS trait abstraction is standard Rust. |
| Pitfalls | HIGH | Critical pitfalls backed by specific GitHub issues, official benchmarks, and documented failures. Concrete mitigations provided. |

**Overall confidence:** MEDIUM-HIGH

### Gaps to Address

- **sherpa-onnx vs Piper decision:** MEDIUM confidence. Needs early prototype to validate Node.js addon stability in Tauri context. If sherpa-onnx fails, fallback to Piper sidecar changes the integration architecture.
- **Rust-side audio playback specifics:** rodio and kira are recommended but specific Tauri integration patterns (streaming audio bytes from command to playback) need validation during Phase 1 planning.
- **Epitran sidecar size:** PyInstaller binaries at 50-100MB may be too large. Need to research slimmer alternatives or consider limiting IPA to languages with dictionary-based lookup (no runtime phonemizer needed).
- **lingua-rs vs franc:** Research files disagree. Decision should be lingua-rs (Rust, better short-text accuracy) but needs explicit confirmation in Phase 2 planning.
- **WASM audio encoding in Tauri webview:** ffmpeg.audio.wasm should work in Tauri's webview but is unverified. Alternative: Rust-side MP3 encoding via mp3lame-encoder crate (more aligned with architecture principle of keeping processing in Rust).
- **Piper model quality per language:** No first-hand benchmarks. Need native speaker validation for each target language before enabling offline mode.

## Sources

### Primary (HIGH confidence)
- [Tauri v2 Architecture](https://v2.tauri.app/concept/architecture/) -- desktop shell, IPC, process model
- [Tauri SQL Plugin](https://v2.tauri.app/plugin/sql/) -- SQLite integration
- [Tauri Sidecar Documentation](https://v2.tauri.app/develop/sidecar/) -- binary bundling
- [Google Cloud TTS Pricing](https://cloud.google.com/text-to-speech/pricing) -- cost modeling
- [SQLite Faster Than Filesystem](https://sqlite.org/fasterthanfs.html) -- cache storage strategy
- [Tauri Audio Issues](https://github.com/tauri-apps/tauri/issues/9968) -- cross-platform audio failures (multiple issues)

### Secondary (MEDIUM confidence)
- [sherpa-onnx npm](https://www.npmjs.com/package/sherpa-onnx) -- offline TTS addon
- [lingua-rs](https://github.com/pemistahl/lingua-rs) -- short-text language detection benchmarks
- [Epitran](https://github.com/dmort27/epitran) -- IPA transcription coverage
- [Piper TTS](https://github.com/rhasspy/piper) -- local neural TTS models
- [piper-rs](https://github.com/thewh1teagle/piper-rs) -- Rust bindings for Piper

### Tertiary (LOW confidence)
- [Failed multilingual TTS via IPA](https://clehaxze.tw/gemlog/2023/08-16-failed-attempt-at-free-multilingual-tts-by-abusing-ipa.gmi) -- IPA/TTS alignment challenges
- [ffmpeg.audio.wasm](https://github.com/JorenSix/ffmpeg.audio.wasm) -- WASM audio encoding in webview (unverified in Tauri)

---
*Research completed: 2026-03-21*
*Ready for roadmap: yes*
