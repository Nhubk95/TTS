# Architecture Research

**Domain:** TTS Language Learning Desktop Application
**Researched:** 2026-03-21
**Confidence:** HIGH

## Standard Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     Frontend (WebView)                          │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌──────────┐  │
│  │ Text Input │  │ Playback   │  │ IPA Display│  │ Settings │  │
│  │ Panel      │  │ Controls   │  │ Panel      │  │ Panel    │  │
│  └─────┬──────┘  └─────┬──────┘  └─────┬──────┘  └────┬─────┘  │
│        │               │               │              │         │
│        └───────────────┴───────────────┴──────────────┘         │
│                          │ invoke()                              │
├──────────────────────────┼──────────────────────────────────────┤
│                    Tauri IPC Bridge                              │
├──────────────────────────┼──────────────────────────────────────┤
│                     Rust Backend (Core)                          │
│  ┌───────────────┐  ┌───────────────┐  ┌──────────────────┐    │
│  │ TTS Router    │  │ Language      │  │ IPA Transcriber  │    │
│  │ (cloud/local) │  │ Detector      │  │                  │    │
│  └───────┬───────┘  └───────────────┘  └──────────────────┘    │
│          │                                                      │
│  ┌───────┴───────────────────────────────────────────────┐      │
│  │                  Audio Cache Layer                     │      │
│  │          (hash-based lookup + LRU eviction)           │      │
│  └───────────────────────┬───────────────────────────────┘      │
│                          │                                      │
│  ┌───────────────────────┴───────────────────────────────┐      │
│  │                 SQLite Database                        │      │
│  │    (cache index, settings, history, word lists)       │      │
│  └───────────────────────────────────────────────────────┘      │
│                                                                  │
│  ┌──────────────────┐  ┌─────────────────────────────────┐      │
│  │ Piper TTS        │  │ Audio Files (filesystem cache)  │      │
│  │ (ONNX models)    │  │ organized by content hash       │      │
│  └──────────────────┘  └─────────────────────────────────┘      │
└─────────────────────────────────────────────────────────────────┘
          │                              │
          ▼                              │
┌──────────────────┐                     │
│ Cloud TTS APIs   │                     │
│ (Google/Azure/   │◄────────────────────┘
│  ElevenLabs)     │   (only on cache miss
└──────────────────┘    when cloud selected)
```

### Component Responsibilities

| Component | Responsibility | Typical Implementation |
|-----------|----------------|------------------------|
| Text Input Panel | Accept user text, select target language and voice | React/Svelte component with language picker dropdown |
| Playback Controls | Play/pause/speed controls for synthesized audio | Web Audio API driven by frontend state |
| IPA Display Panel | Show phonetic transcription alongside text | Render IPA output from Rust backend command |
| TTS Router | Decide cloud vs local engine, dispatch synthesis requests | Rust module with strategy pattern; routes based on user preference + connectivity |
| Language Detector | Identify input language for automatic routing | Rust crate (lingua-rs); runs entirely offline |
| IPA Transcriber | Convert text to IPA phonetic notation | Rust module using dictionary lookups (CMU dict for English, espeak-ng phonemizer for other languages) |
| Audio Cache Layer | Hash-based dedup, LRU eviction, cache lookup before synthesis | Rust module; SHA-256(text + voice_id + speed) as cache key |
| SQLite Database | Persistent storage for cache index, settings, word history | Rust via rusqlite or sqlx; single file in app data dir |
| Piper TTS | Local neural TTS via ONNX models | piper-rs crate wrapping ONNX runtime; model files bundled or downloaded on first use |
| Cloud TTS APIs | High-quality cloud synthesis when local insufficient | HTTP client (reqwest) calling Google Cloud TTS, Azure, or ElevenLabs APIs |

## Recommended Project Structure

```
src-tauri/
├── src/
│   ├── main.rs                # Tauri entry point, app setup
│   ├── commands/              # Tauri IPC command handlers
│   │   ├── mod.rs
│   │   ├── tts.rs             # synthesize, get_voices, set_engine
│   │   ├── language.rs        # detect_language
│   │   ├── ipa.rs             # transcribe_to_ipa
│   │   ├── playback.rs        # audio playback commands
│   │   └── settings.rs        # get/set user preferences
│   ├── tts/                   # TTS engine abstraction
│   │   ├── mod.rs             # TtsTrait definition
│   │   ├── router.rs          # Engine selection logic
│   │   ├── cloud/             # Cloud provider implementations
│   │   │   ├── mod.rs
│   │   │   ├── google.rs
│   │   │   └── elevenlabs.rs
│   │   └── local/             # Local TTS implementations
│   │       ├── mod.rs
│   │       └── piper.rs       # Piper ONNX integration
│   ├── cache/                 # Audio caching system
│   │   ├── mod.rs
│   │   ├── hasher.rs          # Deterministic cache key generation
│   │   ├── store.rs           # File-based audio blob storage
│   │   └── index.rs           # SQLite cache index operations
│   ├── language/              # Language detection
│   │   └── mod.rs             # lingua-rs wrapper
│   ├── ipa/                   # IPA transcription
│   │   ├── mod.rs
│   │   └── dictionaries/      # Per-language pronunciation dicts
│   ├── db/                    # Database layer
│   │   ├── mod.rs
│   │   ├── migrations/        # SQL migration files
│   │   └── models.rs          # Data structures
│   └── state.rs               # Tauri managed state (AppState)
├── models/                    # Piper ONNX model files
├── dictionaries/              # IPA dictionary data files
├── Cargo.toml
└── tauri.conf.json

src/                           # Frontend (web)
├── components/
│   ├── TextInput.tsx
│   ├── PlaybackControls.tsx
│   ├── IpaDisplay.tsx
│   ├── LanguageSelector.tsx
│   ├── VoiceSelector.tsx
│   └── SettingsPanel.tsx
├── hooks/
│   ├── useTts.ts              # TTS invoke wrapper
│   ├── useAudio.ts            # Web Audio API playback
│   └── useLanguage.ts         # Language detection invoke
├── lib/
│   ├── tauri.ts               # Typed invoke wrappers
│   └── audio.ts               # Audio decoding utilities
├── stores/                    # Frontend state management
│   └── appStore.ts
├── App.tsx
└── main.tsx
```

### Structure Rationale

- **src-tauri/src/commands/:** Thin command handlers that validate input and delegate to domain modules. Keeps IPC surface small and testable.
- **src-tauri/src/tts/:** Engine abstraction with trait-based polymorphism. Adding a new TTS provider means implementing one trait, not touching router logic.
- **src-tauri/src/cache/:** Separated from TTS so caching works identically regardless of which engine produced the audio. Cache is a cross-cutting concern.
- **src/components/:** UI components are presentation-focused. All TTS/language/IPA logic lives in Rust; frontend only invokes commands and renders results.
- **src/hooks/:** Typed wrappers around Tauri invoke() calls. Single source of truth for IPC contract with backend.

## Architectural Patterns

### Pattern 1: TTS Engine Trait Abstraction

**What:** Define a common trait for all TTS engines (cloud and local) so the router can dispatch to any engine through the same interface.
**When to use:** Always. This is the core abstraction that makes dual-TTS work.
**Trade-offs:** Small upfront cost to define the trait; massive payoff when adding engines or switching defaults.

**Example:**
```rust
#[async_trait]
pub trait TtsEngine: Send + Sync {
    async fn synthesize(&self, request: &SynthesisRequest) -> Result<AudioOutput>;
    fn supported_languages(&self) -> Vec<LanguageCode>;
    fn name(&self) -> &str;
}

pub struct SynthesisRequest {
    pub text: String,
    pub language: LanguageCode,
    pub voice_id: Option<String>,
    pub speed: f32,
}

pub struct AudioOutput {
    pub data: Vec<u8>,
    pub format: AudioFormat, // WAV, OGG, MP3
    pub sample_rate: u32,
}
```

### Pattern 2: Cache-Through Synthesis

**What:** Every synthesis request goes through the cache layer first. Cache miss triggers actual TTS, result is stored before returning.
**When to use:** Always for cloud TTS (saves money and latency). Optional bypass for local TTS if latency is acceptable.
**Trade-offs:** Disk space usage vs API costs and latency. For a language learning app, users repeat phrases often, so cache hit rates will be high.

**Example:**
```rust
pub async fn synthesize_cached(
    cache: &AudioCache,
    engine: &dyn TtsEngine,
    request: &SynthesisRequest,
) -> Result<AudioOutput> {
    let cache_key = cache.compute_key(request);

    // Check cache first
    if let Some(cached) = cache.get(&cache_key).await? {
        return Ok(cached);
    }

    // Cache miss: synthesize and store
    let output = engine.synthesize(request).await?;
    cache.put(&cache_key, &output).await?;
    Ok(output)
}
```

### Pattern 3: Async Commands with Managed State

**What:** Tauri commands are async and access shared application state via Tauri's managed state system (State<AppState> parameter injection).
**When to use:** For all commands that need database connections, TTS engines, or cache access.
**Trade-offs:** Requires careful Mutex/RwLock usage. Use tokio::sync::RwLock for read-heavy state (settings, engine config) and tokio::sync::Mutex for write-heavy state (cache writes).

**Example:**
```rust
pub struct AppState {
    pub db: SqlitePool,
    pub cache: AudioCache,
    pub tts_router: TtsRouter,
    pub language_detector: LanguageDetector,
    pub ipa_transcriber: IpaTranscriber,
}

#[tauri::command]
async fn synthesize(
    state: tauri::State<'_, AppState>,
    text: String,
    language: Option<String>,
    voice_id: Option<String>,
) -> Result<Vec<u8>, String> {
    let lang = match language {
        Some(l) => LanguageCode::from_str(&l)?,
        None => state.language_detector.detect(&text)?,
    };

    let request = SynthesisRequest { text, language: lang, voice_id, speed: 1.0 };
    let engine = state.tts_router.select_engine(&request);
    let output = synthesize_cached(&state.cache, engine, &request).await?;
    Ok(output.data)
}
```

## Data Flow

### Primary TTS Flow (User speaks a phrase)

```
User types text
    │
    ▼
Frontend: invoke("synthesize", { text, language?, voice? })
    │
    ▼
Rust Command Handler
    │
    ├── language is None? ──► Language Detector (lingua-rs) ──► detected lang
    │
    ▼
TTS Router: select engine based on (user preference, language support, connectivity)
    │
    ▼
Audio Cache: compute SHA-256(text + voice_id + speed + engine_name)
    │
    ├── Cache HIT ──► Return cached audio bytes immediately
    │
    ├── Cache MISS + Cloud engine ──► HTTP request to cloud API
    │                                      │
    │                                      ▼
    │                                 Store audio blob to filesystem
    │                                 Insert cache index row in SQLite
    │                                      │
    ├── Cache MISS + Local engine ──► Piper ONNX inference
    │                                      │
    │                                      ▼
    │                                 Store audio blob to filesystem
    │                                 Insert cache index row in SQLite
    │
    ▼
Return audio bytes to frontend
    │
    ▼
Frontend: decode audio → Web Audio API → speaker output
```

### IPA Transcription Flow

```
User requests IPA for text
    │
    ▼
Frontend: invoke("transcribe_ipa", { text, language })
    │
    ▼
IPA Transcriber
    ├── Look up words in language-specific dictionary
    ├── Unknown words: fall back to rule-based phonemizer
    │
    ▼
Return IPA string to frontend
    │
    ▼
Frontend: render IPA with clickable segments (tap to hear individual phonemes)
```

### Key Data Flows

1. **Synthesis pipeline:** Text in, audio bytes out. Passes through language detection, engine routing, cache lookup, and possibly network or local inference. The cache layer is the critical optimization point.
2. **Settings persistence:** User preferences (preferred engine, default language, voice selections, cache size limit) stored in SQLite and loaded into AppState at startup. Frontend reads via command, writes trigger state update + DB persist.
3. **Model management:** Piper ONNX models are large (15-80MB per voice). Downloaded on demand, stored in app data directory, tracked in SQLite. Frontend shows download progress via Tauri event emission.

## Scaling Considerations

| Concern | Single User Desktop | Classroom (5-30 installs) | Distribution (1000+ installs) |
|---------|---------------------|--------------------------|-------------------------------|
| Cache storage | 500MB default cap, LRU eviction | Same per-machine | Same; consider smaller default |
| Cloud API costs | Negligible with caching | Budget API keys per institution | Must have local-first default |
| Model downloads | One-time per voice | Pre-bundle common voices | CDN for model distribution |
| Database size | Trivial (<10MB) | Trivial | Trivial |

### Scaling Priorities

1. **First bottleneck:** Cloud API costs if caching is bypassed or cache hit rate is low. Prevention: aggressive caching with content-hash keys, default to local TTS for common languages.
2. **Second bottleneck:** Disk space for cached audio. Prevention: configurable LRU cache cap (default 500MB), automatic eviction of least-recently-used entries.
3. **Third bottleneck:** Piper model download size on first launch. Prevention: bundle one default voice, download additional voices on demand with progress indication.

## Anti-Patterns

### Anti-Pattern 1: Synthesizing in the Frontend

**What people do:** Call cloud TTS APIs directly from JavaScript in the WebView.
**Why it's wrong:** Exposes API keys in frontend code. Cannot share cache with local engine. Bypasses Tauri's security model. No offline fallback.
**Do this instead:** All TTS synthesis happens in Rust backend. Frontend only sends text and receives audio bytes via IPC.

### Anti-Pattern 2: Storing Audio as BLOBs in SQLite

**What people do:** Store WAV/MP3 binary data directly in SQLite rows.
**Why it's wrong:** Bloats the database file, degrades query performance, makes backup/migration painful. SQLite is optimized for structured data, not large binary blobs.
**Do this instead:** Store audio files on the filesystem organized by content hash (e.g., `cache/ab/cd/abcdef1234.wav`). SQLite stores only the cache index: hash, file path, metadata, access timestamp for LRU.

### Anti-Pattern 3: Blocking the Main Thread with TTS Inference

**What people do:** Run Piper ONNX inference synchronously in a Tauri command.
**Why it's wrong:** Blocks the Rust main thread, freezing all IPC. Even local inference takes 100-500ms per utterance.
**Do this instead:** Use async commands. Tauri runs async commands on a thread pool via `tauri::async_runtime::spawn()`. For Piper specifically, run inference in `tokio::task::spawn_blocking()` since ONNX inference is CPU-bound.

### Anti-Pattern 4: Tight Coupling Between UI and TTS Engine

**What people do:** Frontend components directly know about engine-specific parameters (Google voice names, Piper model paths).
**Why it's wrong:** Adding or changing engines requires frontend changes. Engine-specific errors leak into UI code.
**Do this instead:** TTS Router exposes a unified voice list. Frontend selects from abstract voice descriptors (name, language, quality tier). Router maps to engine-specific identifiers.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Google Cloud TTS | REST API via reqwest, API key in OS keychain | Supports 40+ languages, SSML input, multiple voices per language |
| ElevenLabs | REST API via reqwest, API key in OS keychain | Superior voice quality, limited free tier, fewer languages |
| Azure Cognitive Services TTS | REST API via reqwest | Strong multi-language support, SSML, good pricing |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Frontend <-> Rust Backend | Tauri IPC (invoke + events) | All data serialized as JSON. Audio returned as base64 or binary via custom protocol |
| TTS Router <-> TTS Engines | Rust trait dispatch | In-process, zero serialization overhead |
| Cache Layer <-> Filesystem | Direct file I/O (tokio::fs) | Hash-based directory structure prevents single-dir bloat |
| Cache Layer <-> SQLite | rusqlite or sqlx queries | Cache index, metadata, LRU timestamps |
| Backend <-> OS Keychain | tauri-plugin-keychain or keyring crate | API keys stored securely, never in config files |

## Build Order (Dependency Chain)

Components should be built in this order based on dependencies:

1. **SQLite database layer + migrations** -- Foundation that everything else depends on for persistence.
2. **App state management + Tauri command scaffolding** -- Wire up the IPC bridge with stub commands so frontend and backend can develop in parallel.
3. **Audio cache layer (hasher + filesystem store + SQLite index)** -- Must exist before TTS engines, since all synthesis flows through cache.
4. **Local TTS (Piper integration)** -- Build first because it works offline, no API keys needed, enables immediate end-to-end testing.
5. **Language detection (lingua-rs)** -- Small, self-contained module. Wire into synthesis pipeline for auto-detection.
6. **Cloud TTS integration (one provider first)** -- Add behind the same trait interface. Requires API key management.
7. **IPA transcription** -- Independent of TTS pipeline. Can be built in parallel with items 4-6, but lower priority for MVP.
8. **Frontend UI** -- Can start with item 2 (stub commands) and iterate as backend capabilities come online.
9. **Settings persistence + model management** -- Polish features after core pipeline works.

**Rationale:** The cache layer comes before TTS engines because it defines the contract (SynthesisRequest -> cache key -> AudioOutput) that engines must satisfy. Local TTS before cloud because it removes external dependencies during development. Frontend can start with mocked invoke responses and progressively connect to real backends.

## Sources

- [Tauri Architecture](https://v2.tauri.app/concept/architecture/) - Official Tauri v2 architecture docs
- [Tauri Process Model](https://v2.tauri.app/concept/process-model/) - Process isolation and security model
- [Calling Rust from Frontend](https://v2.tauri.app/develop/calling-rust/) - IPC command patterns
- [Tauri IPC Concepts](https://v2.tauri.app/concept/inter-process-communication/) - Message passing patterns
- [piper-rs](https://github.com/thewh1teagle/piper-rs) - Rust bindings for Piper TTS
- [lingua-rs](https://github.com/pemistahl/lingua-rs) - Offline language detection for Rust (75 languages)
- [Persistent State in Tauri](https://aptabase.com/blog/persistent-state-tauri-apps) - SQLite patterns for Tauri apps
- [TTS Caching at Scale](https://medium.com/@code_kartik/building-a-text-to-speech-system-for-25k-users-without-melting-a-server-78f9e21518cb) - Hash-based TTS cache strategy
- [Piper ONNX Pure Rust](https://github.com/rhasspy/piper/discussions/504) - Pure Rust ONNX inference discussion
- [Picovoice Local TTS Guide](https://picovoice.ai/blog/local-text-to-speech-with-cloud-quality/) - Local vs cloud TTS tradeoffs

---
*Architecture research for: TTS Language Learning Desktop Application*
*Researched: 2026-03-21*
