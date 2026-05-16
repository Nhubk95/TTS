# Technology Stack

**Project:** TTS Language Learning Desktop App
**Researched:** 2026-03-21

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

**Why sherpa-onnx over raw Piper:** Piper requires spawning a separate binary process (sidecar) plus a separate phonemizer binary. sherpa-onnx wraps everything into a single Node.js native addon, simplifying the build pipeline and eliminating IPC overhead. It also supports more model architectures beyond Piper.

**Fallback:** If sherpa-onnx's Node.js addon proves unstable, use Piper as a Tauri sidecar binary. Tauri's sidecar system handles cross-platform binary bundling and process lifecycle.

### Database

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| tauri-plugin-sql (SQLite) | 2.x | Audio cache, settings, history | Official Tauri plugin using sqlx with SQLite driver. Runs in Rust backend (fast). Supports migrations. Frontend JS API for queries. Avoids Node.js native module complexity (better-sqlite3 requires node-gyp). | HIGH |

**Why not better-sqlite3:** In a Tauri app, the database should live in the Rust backend. The official SQL plugin provides a clean frontend API without needing Node.js native modules, which avoids build complexity and keeps the architecture clean (data access through Tauri commands).

### Language Detection

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| franc | 6.x | Detect input text language | Pure JavaScript, no native deps. Supports 187 languages (1M+ speakers). ISO 639-3 codes. ESM-only. Fast statistical n-gram detection. Works offline. | HIGH |

### IPA Phonetic Transcription

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| Epitran (Python sidecar) | 1.34.x | Orthographic text to IPA | 61 languages supported. Most comprehensive open-source G2P-to-IPA library. No JavaScript equivalent exists with comparable coverage. Bundle as a PyInstaller binary sidecar in Tauri. | MEDIUM |

**Architecture note:** Epitran is Python-only. Two integration paths:
1. **Recommended:** Bundle a small Python CLI (via PyInstaller) as a Tauri sidecar. Tauri's sidecar system handles cross-platform binary bundling.
2. **Alternative:** Build a lightweight local HTTP microservice that starts with the app. More complex but avoids per-call process spawn overhead.

**Why not JavaScript alternatives:** No JS library provides multi-language IPA transcription at Epitran's coverage. The Apify converter is English-only and cloud-based. gruut-ipa manipulates existing IPA but does not generate it from text.

### Audio Processing & Export

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| ffmpeg.audio.wasm | latest | WAV-to-MP3 conversion | Audio-focused FFmpeg build, only 5MB (3MB gzipped). LAME MP3 encoding. Works in both browser and Node.js contexts. Lighter than full ffmpeg.wasm. | MEDIUM |
| Web Audio API | native | Playback, speed control | Built into webview. Handles playback rate adjustment natively. No additional dependency. | HIGH |

**Alternative for MP3:** `wasm-media-encoders` provides a minimal LAME-only WASM build. Even smaller than ffmpeg.audio.wasm. Consider if only WAV-to-MP3 is needed (no other format conversions).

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

```bash
# Core
npm install react react-dom @tauri-apps/api @tauri-apps/plugin-sql

# TTS
npm install @google-cloud/text-to-speech sherpa-onnx

# Language detection
npm install franc

# State management
npm install zustand @tanstack/react-query

# UI
npm install tailwindcss @radix-ui/react-slider @radix-ui/react-select @radix-ui/react-dialog

# Audio export
npm install @nicknisi/ffmpeg.audio.wasm
# OR: npm install wasm-media-encoders

# Dev
npm install -D typescript @types/react @types/react-dom vite @vitejs/plugin-react
```

### Backend (Cargo.toml)

```toml
[dependencies]
tauri = "2.10"
tauri-plugin-sql = { version = "2", features = ["sqlite"] }
tauri-plugin-shell = "2"  # For sidecar support
serde = { version = "1", features = ["derive"] }
serde_json = "1"
```

### Sidecar Binaries

```
# Epitran IPA transcription (PyInstaller-built binary)
# Built separately, bundled via Tauri sidecar config
```

## Architecture Overview (Stack Perspective)

```
+------------------------------------------+
|           Tauri Shell (Rust)              |
|  - SQLite via tauri-plugin-sql           |
|  - File system access (audio cache)      |
|  - Sidecar management (Epitran)          |
+------------------------------------------+
|           Frontend (React + TS)          |
|  - UI: Tailwind + shadcn/ui             |
|  - State: Zustand + TanStack Query      |
|  - Audio: Web Audio API (playback)       |
|  - Export: ffmpeg.audio.wasm (MP3)       |
+------------------------------------------+
|           TTS Engines                    |
|  - Cloud: Google Cloud TTS (API)         |
|  - Local: sherpa-onnx (Node addon)       |
+------------------------------------------+
|           NLP                            |
|  - Language detect: franc (JS)           |
|  - IPA: Epitran (Python sidecar)         |
+------------------------------------------+
```

## Version Verification Notes

| Technology | Verified Source | Date Checked |
|------------|----------------|--------------|
| Tauri 2.10.3 | docs.rs/crate/tauri/latest | 2026-03-21 |
| sherpa-onnx 1.12.29 | npmjs.com/package/sherpa-onnx | 2026-03-21 |
| Epitran 1.34 | pypi.org/project/epitran | 2026-03-21 |
| franc 6.x | npmjs.com/package/franc | 2026-03-21 |
| Google Cloud TTS | cloud.google.com/text-to-speech | 2026-03-21 |

## Key Risk Areas

1. **sherpa-onnx Node.js addon stability:** The npm package is actively maintained (published 3 days ago) but is less battle-tested than Piper's standalone binary. Have Piper sidecar as fallback plan.

2. **Epitran sidecar size:** PyInstaller binaries can be 50-100MB. May need to explore alternatives like building a minimal Python environment or using Epitran's map files directly in a custom Rust implementation for common languages.

3. **ffmpeg.audio.wasm in Tauri:** WASM modules in Tauri's webview context should work but need verification. Alternative: do MP3 encoding in Rust backend using `mp3lame-encoder` crate.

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
