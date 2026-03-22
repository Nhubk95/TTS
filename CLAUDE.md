<!-- GSD:project-start source:PROJECT.md -->
## Project

Project not yet initialized. Run /gsd:new-project to set up.
<!-- GSD:project-end -->

<!-- GSD:stack-start source:research/STACK.md -->
## Technology Stack

## Recommended Stack
### Desktop Framework
| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Tauri | 2.10.x | Cross-platform desktop shell | 10x smaller bundles than Electron (~10MB vs ~100MB), 5-8x less RAM (30-40MB vs 200-300MB), native OS webview, Rust backend handles audio/file I/O efficiently. Sidecar support for bundling external binaries (Piper TTS). Mature after 2+ years of v2 releases. | HIGH |
| React | 19.x | UI framework | Largest ecosystem, best tooling, straightforward state management for audio controls/settings UI. Official Tauri template support. | HIGH |
| TypeScript | 5.x | Type safety | Non-negotiable for a project with complex audio state, TTS engine abstraction, and caching layers. | HIGH |
| Vite | 6.x | Build tool | Default bundler for Tauri + React. Fast HMR, good plugin ecosystem. | HIGH |
### Cloud TTS Engine
| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Google Cloud TTS | v1 | Cloud speech synthesis | Best multi-language voice quality (highest MOS scores across fiction/non-fiction/conversation). 400+ voices, 50+ languages. WaveNet/Neural2 voices sound natural. 1M chars/month free tier. Node.js SDK (`@google-cloud/text-to-speech`) is well-maintained. | HIGH |
### Offline TTS Engine
| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| sherpa-onnx | 1.12.x | Offline neural TTS | Native Node.js addon (`sherpa-onnx` npm package), supports 80+ languages via VITS/Piper/Matcha/Kokoro models. No internet required. Can run Piper models directly. Better integration path than raw Piper (which needs a sidecar binary + phonemizer). Node >= 18 supported. | MEDIUM |
### Database
| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| tauri-plugin-sql (SQLite) | 2.x | Audio cache, settings, history | Official Tauri plugin using sqlx with SQLite driver. Runs in Rust backend (fast). Supports migrations. Frontend JS API for queries. Avoids Node.js native module complexity (better-sqlite3 requires node-gyp). | HIGH |
### Language Detection
| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| franc | 6.x | Detect input text language | Pure JavaScript, no native deps. Supports 187 languages (1M+ speakers). ISO 639-3 codes. ESM-only. Fast statistical n-gram detection. Works offline. | HIGH |
### IPA Phonetic Transcription
| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Epitran (Python sidecar) | 1.34.x | Orthographic text to IPA | 61 languages supported. Most comprehensive open-source G2P-to-IPA library. No JavaScript equivalent exists with comparable coverage. Bundle as a PyInstaller binary sidecar in Tauri. | MEDIUM |
### Audio Processing & Export
| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| ffmpeg.audio.wasm | latest | WAV-to-MP3 conversion | Audio-focused FFmpeg build, only 5MB (3MB gzipped). LAME MP3 encoding. Works in both browser and Node.js contexts. Lighter than full ffmpeg.wasm. | MEDIUM |
| Web Audio API | native | Playback, speed control | Built into webview. Handles playback rate adjustment natively. No additional dependency. | HIGH |
### UI & Styling
| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Tailwind CSS | 4.x | Utility-first styling | Fast iteration, small production bundles, great DX with VS Code. | HIGH |
| shadcn/ui | latest | Component library | Copy-paste components (not a dependency). Accessible. Customizable. Built on Radix UI primitives. Ideal for desktop UI patterns (dialogs, dropdowns, sliders for speed control). | HIGH |
### State Management
| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Zustand | 5.x | Client state | Minimal API, no boilerplate, works well with React 19. Handles audio player state, settings, UI state. Persist middleware for settings. | HIGH |
| TanStack Query | 5.x | Async/server state | Cache management for TTS API responses. Handles loading/error states. Deduplication of identical TTS requests. Offline support. | HIGH |
## Alternatives Considered
| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Desktop framework | Tauri 2 | Electron | 10x larger bundles, 5-8x more RAM. No benefit for this app (we don't need Node.js ecosystem deeply). |
| Cloud TTS | Google Cloud TTS | Azure TTS | Azure has great quality but Google has better multi-language breadth and a more generous free tier. |
| Cloud TTS | Google Cloud TTS | Amazon Polly | Lower voice quality (MOS scores). 5M free chars but only first year. |
| Offline TTS | sherpa-onnx | Piper (direct) | Piper requires sidecar + separate phonemizer binary. sherpa-onnx wraps it in a Node addon. |
| Database | tauri-plugin-sql | better-sqlite3 | Native module build complexity. Rust-side DB is cleaner in Tauri architecture. |
| IPA | Epitran (sidecar) | gruut-ipa | gruut-ipa manipulates IPA, does not generate it from orthographic text. |
| State | Zustand | Redux | Redux is overkill for this app. Zustand is simpler with equivalent capability. |
| State | Zustand | Jotai | Zustand's store pattern is better for audio player state (single source of truth). |
| Styling | Tailwind + shadcn | MUI / Ant Design | Heavy runtime CSS-in-JS. Desktop apps benefit from lightweight, customizable components. |
| MP3 export | ffmpeg.audio.wasm | fluent-ffmpeg + system ffmpeg | Requires system ffmpeg installation. WASM approach is self-contained. |
## Full Dependency List
### Frontend (npm)
# Core
# TTS
# Language detection
# State management
# UI
# Audio export
# OR: npm install wasm-media-encoders
# Dev
### Backend (Cargo.toml)
### Sidecar Binaries
# Epitran IPA transcription (PyInstaller-built binary)
# Built separately, bundled via Tauri sidecar config
## Architecture Overview (Stack Perspective)
|           Tauri Shell (Rust)              |
|  - SQLite via tauri-plugin-sql           |
|  - File system access (audio cache)      |
|  - Sidecar management (Epitran)          |
|           Frontend (React + TS)          |
|  - UI: Tailwind + shadcn/ui             |
|  - State: Zustand + TanStack Query      |
|  - Audio: Web Audio API (playback)       |
|  - Export: ffmpeg.audio.wasm (MP3)       |
|           TTS Engines                    |
|  - Cloud: Google Cloud TTS (API)         |
|  - Local: sherpa-onnx (Node addon)       |
|           NLP                            |
|  - Language detect: franc (JS)           |
|  - IPA: Epitran (Python sidecar)         |
## Version Verification Notes
| Technology | Verified Source | Date Checked |
|------------|----------------|--------------|
| Tauri 2.10.3 | docs.rs/crate/tauri/latest | 2026-03-21 |
| sherpa-onnx 1.12.29 | npmjs.com/package/sherpa-onnx | 2026-03-21 |
| Epitran 1.34 | pypi.org/project/epitran | 2026-03-21 |
| franc 6.x | npmjs.com/package/franc | 2026-03-21 |
| Google Cloud TTS | cloud.google.com/text-to-speech | 2026-03-21 |
## Key Risk Areas
## Sources
- [Tauri 2.0 Stable Release](https://v2.tauri.app/blog/tauri-20/)
- [Tauri SQL Plugin](https://v2.tauri.app/plugin/sql/)
- [Tauri Sidecar Documentation](https://v2.tauri.app/develop/sidecar/)
- [sherpa-onnx npm](https://www.npmjs.com/package/sherpa-onnx)
- [sherpa-onnx GitHub](https://github.com/k2-fsa/sherpa-onnx)
- [Piper TTS GitHub](https://github.com/rhasspy/piper)
- [Epitran PyPI](https://pypi.org/project/epitran/)
- [Epitran GitHub](https://github.com/dmort27/epitran)
- [franc GitHub](https://github.com/wooorm/franc)
- [Google Cloud TTS Pricing](https://cloud.google.com/text-to-speech/pricing)
- [Google Cloud TTS Node.js SDK](https://www.videosdk.live/developer-hub/tts/google-cloud-text-to-speech-api)
- [better-sqlite3 vs sqlite3 comparison](https://npm-compare.com/better-sqlite3,sqlite3)
- [ffmpeg.audio.wasm](https://github.com/JorenSix/ffmpeg.audio.wasm)
- [wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders)
- [Best TTS APIs 2026](https://www.speechmatics.com/company/articles-and-news/best-tts-apis-in-2025-top-12-text-to-speech-services-for-developers)
- [Open Source TTS Comparison](https://smallest.ai/blog/open-source-tts-alternatives-compared)
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd:quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd:debug` for investigation and bug fixing
- `/gsd:execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->



<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd:profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
