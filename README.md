# TTS — Text-to-Speech for Language Learners

A cross-platform desktop app that reads any word, sentence, or paragraph aloud in
9 languages. Built for language learners who need to hear accurate pronunciation
quickly — online with Google Cloud TTS, or fully offline with on-device neural
models.

> Status: v1.0 shipped; v1.1 (Supertonic offline engine) in progress.

## Features

- **Type and listen** — words, sentences, or long paragraphs.
- **9 languages** — English, Japanese, Chinese (Mandarin), Korean, French,
  German, Spanish, Vietnamese, Thai.
- **Three TTS engines**
  - *Google Cloud TTS* (online, Neural2 voices) — highest quality, needs an API key.
  - *Kokoro v1.0* (offline, sherpa-onnx) — 53 voices, all 9 languages, bundled.
  - *Supertonic 3* (offline, downloaded on demand) — 7 languages (EN, JA, KO, FR,
    DE, ES, VI), aimed at better Japanese pronunciation and faster inference.
- **Voice selection** per language and per engine.
- **Speed control** from 0.5x to 2.0x.
- **Streaming playback** — long text is synthesized sentence by sentence so audio
  starts before the whole passage is ready, with punctuation-aware gaps.
- **Model manager** — download, resume, verify (SHA-256), and remove the optional
  Supertonic model with a free-space precheck and live progress.
- **Secure API key storage** — the Google key is kept in the OS keychain via
  `tauri-plugin-secure-storage`, never in plain files.
- **Settings persist** across restarts (engine, language, voice, speed).

## Tech Stack

| Layer | Technology |
|-------|------------|
| Desktop shell | Tauri 2 (Rust) |
| Frontend | React 19, TypeScript 5.8, Vite 7 |
| UI | Tailwind CSS 4, shadcn/ui, Base UI, lucide-react, sonner |
| State | Zustand 5 (with persist + migrations) |
| Cloud TTS | Google Cloud Text-to-Speech v1 via `reqwest` |
| Offline TTS | `sherpa-onnx` 1.13 (Kokoro, Supertonic) |
| Audio | Web Audio API (playback, speed), `hound` (WAV on the Rust side) |
| Tests | Vitest + Testing Library (frontend), `cargo test` (backend) |

## Requirements

- **Node.js** 22+ and npm
- **Rust** stable toolchain (via [rustup](https://rustup.rs))
- Platform prerequisites for Tauri 2 — see
  [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
- A **Google Cloud TTS API key** (optional — only for the online engine)

### Offline model (required for the Kokoro engine)

The Kokoro model (~350 MB) is not stored in git. Download and extract it before
building:

```bash
curl -L -o kokoro-model.tar.bz2 "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2" && mkdir -p src-tauri/models && tar -xjf kokoro-model.tar.bz2 -C src-tauri/models && rm kokoro-model.tar.bz2
```

The result must live at `src-tauri/models/kokoro-multi-lang-v1_0/`.

The **Supertonic 3** model (123 MB download / 139 MB on disk) is *not* bundled —
the app downloads it at runtime from the Model Manager when you pick that engine.

## Getting Started

Install dependencies:

```bash
npm install
```

Run the app in development mode (Vite dev server + Tauri window):

```bash
npm run tauri dev
```

Build a production bundle for the current platform:

```bash
npm run tauri build
```

Build only the frontend (type-check + Vite build):

```bash
npm run build
```

## Using the Google Cloud engine

1. Enable the Text-to-Speech API in a Google Cloud project and create an API key.
2. Launch the app and paste the key when prompted, or open **Settings**.
3. The key is validated against the API and then stored in the OS keychain.

Without a key, the app still works fully offline on the Kokoro and Supertonic
engines.

## Testing

Frontend unit tests:

```bash
npm test
```

Rust backend tests:

```bash
cd src-tauri && cargo test
```

## Project Structure

```
src/                     React frontend
  components/            UI components (engine/voice/language/speed, dialogs)
  components/ui/         shadcn/ui primitives
  hooks/                 useTts, useEngineSelection, useSettings
  lib/                   engines, languages, voices, audio queue, model manager,
                         Tauri command wrappers
  stores/                Zustand store + persisted-state migrations
src-tauri/               Rust backend
  src/commands/          Tauri commands (tts, models, settings)
  src/tts/               engine abstraction, google, offline (Kokoro),
                         supertonic, streaming, text normalization
  src/models/            manifest, download, install/status store
  models/                offline model files (git-ignored)
  tests/                 integration tests
.github/workflows/       macOS and Windows release builds
```

## Architecture Notes

- The Rust backend owns all synthesis. The frontend calls Tauri commands
  (`synthesize`, `synthesize_streaming`, `stop_synthesis`, `get_voices`,
  `model_status`, `start_model_download`, …) and only handles playback and UI.
- Streaming uses a Tauri `Channel`: the backend pushes audio chunks and progress
  events, and the frontend queues them for gapless playback.
- Engine capabilities (language coverage, speed range, streaming threshold) live
  in one data table, `src/lib/engines.ts`, so a language gap is explained in the
  UI rather than silently disabling a choice.
- The download controller is a module-level singleton, so a download keeps running
  when the Model Manager dialog is closed.

## Platform Support

macOS, Windows, and Linux. Release builds for macOS and Windows are produced by
GitHub Actions on `v*` tags.

## Known Limitations

- Offline Japanese quality with Kokoro is weak (the UI shows a warning); improving
  it is the goal of the Supertonic engine in v1.1.
- Audio caching, local language detection, lookup history, MP3 export, and IPA
  transcription are planned but not implemented yet.

## License

Not yet specified. Note that bundled TTS models carry their own licenses —
review the upstream model terms before redistributing a build.
