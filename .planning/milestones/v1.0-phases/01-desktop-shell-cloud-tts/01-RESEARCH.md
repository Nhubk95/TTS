# Phase 1: Desktop Shell + Cloud TTS Loop - Research

**Researched:** 2026-03-22
**Domain:** Tauri 2 desktop app with Google Cloud TTS integration
**Confidence:** HIGH

## Summary

Phase 1 delivers the foundational Tauri 2 desktop application with React frontend, Google Cloud TTS integration via Rust backend, and Web Audio API playback. The tech stack is well-established: Tauri 2.10.x scaffolding with `npm create tauri-app@latest`, React 19, TypeScript 5, Vite 6, Tailwind CSS 4, and shadcn/ui.

The critical integration path is: user text -> Tauri IPC invoke -> Rust reqwest HTTP call to Google Cloud TTS REST API -> base64-decode audio -> return bytes to frontend via `tauri::ipc::Response` -> Web Audio API `decodeAudioData` -> playback. API key authentication uses the `X-Goog-Api-Key` header (NOT query parameter as initially discussed -- the header approach is officially recommended and avoids key exposure in URLs).

For API key storage, `tauri-plugin-secure-storage` (v1.4.0) uses the system keyring (macOS Keychain, Windows Credential Manager, Linux Secret Service). For toast notifications, sonner is the shadcn/ui-blessed choice (shadcn deprecated their own toast in favor of sonner). Zustand 5 handles client state with a straightforward `create<State>()(...)` pattern.

**Primary recommendation:** Build Rust backend TTS command first (reqwest + base64 decode), then wire frontend playback. Use `tauri::ipc::Response` for binary audio transfer to avoid double-serialization overhead of Vec<u8> -> number[] -> Uint8Array.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** v1 supports English (EN) and Japanese (JA) only
- **D-02:** Language list is config-driven (not hardcoded) -- adding languages requires only config changes, no code changes
- **D-03:** Language config includes: code, display name, Google TTS language code, default voice
- **D-04:** Centered single-column layout -- text input area on top, controls below
- **D-05:** Default window size 1024x768
- **D-06:** Light theme only for v1
- **D-07:** Language selector as dropdown above text input area
- **D-08:** Play button below text input -- single button that toggles to Stop when audio is playing
- **D-09:** Use reqwest (Rust HTTP client) to call Google Cloud TTS REST API directly -- no Google SDK
- **D-10:** API endpoint: `POST https://texttospeech.googleapis.com/v1/text:synthesize` with API key auth
- **D-11:** Request body: `{ input: {text}, voice: {languageCode, name}, audioConfig: {audioEncoding: "MP3"} }`
- **D-12:** Response contains base64 audio -- decode in Rust, send to frontend for playback
- **D-13:** Settings UI screen where user pastes Google Cloud TTS API key
- **D-14:** Settings includes "Test" button to verify key works
- **D-15:** API key stored encrypted in local storage (Tauri secure store or SQLite)
- **D-16:** Settings accessible via gear icon in main UI
- **D-17:** Play button = send to TTS + play audio in one action (not separate generate/play steps)
- **D-18:** Loading spinner on Play button while waiting for API response
- **D-19:** Button transitions: [Play] -> [loading...] -> [Stop] -> [Play]
- **D-20:** When user edits text after audio generated, old audio is kept -- user must press Play again to regenerate
- **D-21:** First launch without API key: popup prompt when user first presses Play, directing to Settings
- **D-22:** Toast notifications for all errors (API failure, network down, invalid key)
- **D-23:** Toasts appear at top-right, auto-dismiss after 5 seconds
- **D-24:** Error messages are user-friendly, not raw API errors
- **D-25:** Web Audio API for playback in webview -- simplest approach for MVP
- **D-26:** Audio data flows: Rust (reqwest) -> decode base64 -> send bytes to frontend via Tauri command -> Web Audio API plays
- **D-27:** Tauri 2 + React 19 + TypeScript 5 + Vite 6
- **D-28:** Tailwind CSS 4 + shadcn/ui for components
- **D-29:** Zustand 5 for client state (audio state, settings, UI state)
- **D-30:** reqwest for HTTP calls in Rust backend

### Claude's Discretion
- Exact toast component (sonner vs radix-toast vs custom)
- Loading spinner animation style
- Exact spacing/padding between UI elements
- Settings screen layout details
- Error message wording
- Tauri command naming conventions

### Deferred Ideas (OUT OF SCOPE)
- Audio caching with database mapping -- v2 (AUDIO-01)
- Voice selection per language -- Phase 2 (TTS-05)
- Speed control -- Phase 2 (PLAY-01)
- Offline TTS engine -- Phase 3 (TTS-03, TTS-04)
- Language detection validation -- v2 (LANG-01)
- IPA phonetic transcription -- v2 (LANG-02)
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| TTS-01 | User can enter text and hear it spoken aloud | Tauri IPC command -> reqwest -> Google Cloud TTS -> base64 decode -> Web Audio API playback. Full data flow documented. |
| TTS-02 | User can select target language from supported list | Config-driven language list (EN, JA). Language config maps to Google TTS `languageCode` and `voice.name` params. |
| UI-01 | Clean, minimal desktop UI with text input area, language selector, and playback controls | shadcn/ui components (Select for dropdown, Textarea for input, Button for play/stop). Sonner for toasts. Centered single-column layout. |
| UI-02 | App runs as native desktop application (cross-platform) | Tauri 2.10.x with `npm create tauri-app@latest`. Builds for macOS, Windows, Linux. |
| UI-03 | Unicode text input works correctly for all supported languages (CJK, Arabic, Thai, etc.) | Tauri webview uses system webview which handles Unicode natively. React textarea with UTF-8. Japanese input (IME) works in webview by default. |
</phase_requirements>

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Tauri | 2.10.x | Desktop shell | Official stable v2. Native webview, Rust backend. |
| React | 19.x | UI framework | Default Tauri template option. Largest ecosystem. |
| TypeScript | 5.x | Type safety | Non-negotiable for typed IPC contracts. |
| Vite | 6.x | Build tool | Default Tauri bundler. Fast HMR. |
| reqwest | 0.12.x | HTTP client (Rust) | Standard Rust HTTP client. Tauri uses it internally. |
| base64 | 0.22.x | Base64 decode (Rust) | Decode Google TTS response audio. Lightweight. |
| serde + serde_json | 1.x | Serialization (Rust) | Required for Tauri command data exchange. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| tauri-plugin-secure-storage | 1.4.x | Encrypted API key storage | Stores Google Cloud TTS API key in system keyring |
| Tailwind CSS | 4.x | Utility styling | All component styling |
| shadcn/ui | latest | UI components | Select, Button, Textarea, Dialog, etc. |
| sonner | 2.x | Toast notifications | Error toasts, success messages (shadcn-blessed) |
| Zustand | 5.x | Client state | Audio state, UI state, settings |
| @tauri-apps/api | 2.x | Frontend IPC | invoke() calls to Rust backend |
| @tauri-apps/plugin-secure-storage | 2.x | Frontend secure storage API | Read/write API key from frontend Settings UI |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| sonner | radix-toast (shadcn Toast) | shadcn deprecated their toast in favor of sonner. Sonner has better DX, auto-dismiss, promise integration. Use sonner. |
| tauri-plugin-secure-storage | tauri-plugin-store | Store plugin is unencrypted -- not suitable for API keys |
| tauri-plugin-secure-storage | Stronghold plugin | Stronghold is deprecated, will be removed in Tauri v3 |
| `tauri::ipc::Response` | Return Vec<u8> directly | Vec<u8> serializes to number[] in JSON (double traversal). `ipc::Response` bypasses JSON for binary data. |

**Installation:**

Frontend:
```bash
npm create tauri-app@latest -- --template react-ts
cd <app-name>
npm install zustand sonner @tauri-apps/plugin-secure-storage
npx shadcn@latest init
npx shadcn@latest add button select textarea dialog
```

Rust (Cargo.toml):
```toml
[dependencies]
tauri = { version = "2.10", features = [] }
tauri-plugin-secure-storage = "1.4"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
reqwest = { version = "0.12", default-features = false, features = ["json", "rustls-tls"] }
base64 = "0.22"
tokio = { version = "1", features = ["full"] }
```

## Architecture Patterns

### Recommended Project Structure
```
src-tauri/
  src/
    main.rs              # Tauri entry, register commands + plugins
    commands/
      mod.rs
      tts.rs             # synthesize command
      settings.rs        # get/set API key, test key
    tts/
      mod.rs
      google.rs          # Google Cloud TTS client
      types.rs           # SynthesisRequest, language config types
    state.rs             # AppState with reqwest::Client
  Cargo.toml
  tauri.conf.json
  capabilities/
    default.json         # Permissions for secure-storage, etc.

src/
  components/
    TextInput.tsx         # Textarea for text entry
    LanguageSelector.tsx  # Dropdown (shadcn Select)
    PlayButton.tsx        # Play/Stop toggle with loading state
    SettingsDialog.tsx    # API key settings modal
    Toaster.tsx           # Sonner Toaster provider
  hooks/
    useTts.ts             # invoke("synthesize") + audio playback
    useSettings.ts        # API key CRUD via secure-storage
  stores/
    appStore.ts           # Zustand store: audio state, UI state
  lib/
    audio.ts              # Web Audio API helpers
    languages.ts          # Language config (EN, JA)
    tauri.ts              # Typed invoke wrappers
  App.tsx
  main.tsx
  app.css                 # Tailwind CSS 4 import
```

### Pattern 1: Tauri Async Command with Managed State

**What:** All TTS synthesis happens in an async Rust command that receives shared state (reqwest client, config) via `tauri::State<>`.
**When to use:** Every Tauri command that needs HTTP client or app configuration.

```rust
// Source: https://v2.tauri.app/develop/calling-rust/
use tauri::ipc::Response;

pub struct AppState {
    pub http_client: reqwest::Client,
}

#[tauri::command]
async fn synthesize(
    state: tauri::State<'_, AppState>,
    text: String,
    language_code: String,
    voice_name: String,
    api_key: String,
) -> Result<Response, String> {
    let body = serde_json::json!({
        "input": { "text": text },
        "voice": {
            "languageCode": language_code,
            "name": voice_name
        },
        "audioConfig": {
            "audioEncoding": "MP3"
        }
    });

    let resp = state.http_client
        .post("https://texttospeech.googleapis.com/v1/text:synthesize")
        .header("X-Goog-Api-Key", &api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("API error ({}): {}", status, body));
    }

    #[derive(serde::Deserialize)]
    struct TtsResponse {
        #[serde(rename = "audioContent")]
        audio_content: String,
    }

    let tts_resp: TtsResponse = resp.json().await
        .map_err(|e| format!("Parse error: {}", e))?;

    let audio_bytes = base64::engine::general_purpose::STANDARD
        .decode(&tts_resp.audio_content)
        .map_err(|e| format!("Decode error: {}", e))?;

    Ok(Response::new(audio_bytes))
}
```

### Pattern 2: Web Audio API Playback from Binary IPC Response

**What:** Frontend receives raw audio bytes from Tauri command, decodes with Web Audio API, and plays.
**When to use:** Every time audio is returned from the synthesize command.

```typescript
// Source: https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData
const audioContext = new AudioContext();
let currentSource: AudioBufferSourceNode | null = null;

async function playAudio(audioBytes: ArrayBuffer): Promise<void> {
  // Stop any currently playing audio
  if (currentSource) {
    currentSource.stop();
    currentSource = null;
  }

  const audioBuffer = await audioContext.decodeAudioData(audioBytes);
  const source = audioContext.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(audioContext.destination);
  source.onended = () => { currentSource = null; };
  source.start();
  currentSource = source;
}

function stopAudio(): void {
  if (currentSource) {
    currentSource.stop();
    currentSource = null;
  }
}
```

### Pattern 3: Config-Driven Language List

**What:** Languages defined in a TypeScript config object. Adding a language requires zero code changes.
**When to use:** Language selector dropdown, TTS request parameter mapping.

```typescript
// src/lib/languages.ts
export interface LanguageConfig {
  code: string;          // Internal code (e.g., "en")
  displayName: string;   // "English"
  nativeName: string;    // "English" / "日本語"
  googleLanguageCode: string; // "en-US"
  defaultVoice: string;  // "en-US-Neural2-A"
}

export const LANGUAGES: LanguageConfig[] = [
  {
    code: "en",
    displayName: "English",
    nativeName: "English",
    googleLanguageCode: "en-US",
    defaultVoice: "en-US-Neural2-A",
  },
  {
    code: "ja",
    displayName: "Japanese",
    nativeName: "日本語",
    googleLanguageCode: "ja-JP",
    defaultVoice: "ja-JP-Neural2-B",
  },
];
```

### Pattern 4: Zustand Store for Audio + UI State

**What:** Single Zustand store managing audio playback state, loading state, and selected language.

```typescript
// src/stores/appStore.ts
import { create } from 'zustand';

type PlaybackState = 'idle' | 'loading' | 'playing';

interface AppState {
  text: string;
  selectedLanguage: string;
  playbackState: PlaybackState;
  hasApiKey: boolean;

  setText: (text: string) => void;
  setSelectedLanguage: (lang: string) => void;
  setPlaybackState: (state: PlaybackState) => void;
  setHasApiKey: (has: boolean) => void;
}

export const useAppStore = create<AppState>()((set) => ({
  text: '',
  selectedLanguage: 'en',
  playbackState: 'idle',
  hasApiKey: false,

  setText: (text) => set({ text }),
  setSelectedLanguage: (selectedLanguage) => set({ selectedLanguage }),
  setPlaybackState: (playbackState) => set({ playbackState }),
  setHasApiKey: (hasApiKey) => set({ hasApiKey }),
}));
```

### Anti-Patterns to Avoid

- **Returning Vec<u8> directly from Tauri commands:** Serializes to JSON number[] array, causing double traversal for large audio data. Use `tauri::ipc::Response` instead.
- **Storing API key in tauri-plugin-store:** Store plugin saves unencrypted JSON files. Use `tauri-plugin-secure-storage` which uses the OS keyring.
- **Calling Google TTS from frontend JavaScript:** Exposes API key in webview. All API calls must go through Rust backend.
- **Creating AudioContext on page load:** Some browsers require user interaction before creating AudioContext. Create lazily on first play button click.
- **Using API key as URL query parameter:** The `?key=API_KEY` approach exposes the key in logs and network traces. Use `X-Goog-Api-Key` header instead.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Encrypted storage | Custom encryption + file storage | tauri-plugin-secure-storage | Uses OS keyring (macOS Keychain, Windows Credential Manager). Battle-tested. |
| Toast notifications | Custom notification system | sonner (via shadcn) | Positioning, auto-dismiss, animations, accessibility all handled. |
| UI components | Custom dropdown, dialog, button | shadcn/ui (Radix primitives) | Accessible, keyboard-navigable, well-tested. |
| HTTP client | Raw fetch or custom HTTP | reqwest (Rust) | Connection pooling, TLS, timeout handling built in. |
| Audio decoding | Manual MP3 parsing | Web Audio API decodeAudioData | Browser-native MP3 decoder, handles all formats. |

**Key insight:** Phase 1 is an integration phase -- the value is in wiring existing, battle-tested components together, not building custom solutions. Every "custom" piece increases bug surface.

## Common Pitfalls

### Pitfall 1: Google Cloud TTS API Key Authentication
**What goes wrong:** Using `?key=API_KEY` query parameter or `Authorization: Bearer API_KEY` header.
**Why it happens:** Google APIs have multiple auth methods. TTS docs primarily show OAuth, but API keys work via header.
**How to avoid:** Use `X-Goog-Api-Key: <key>` header exclusively. Never put keys in URLs.
**Warning signs:** 401/403 errors mentioning "OAuth" or "invalid credentials".

### Pitfall 2: AudioContext Requires User Gesture
**What goes wrong:** `new AudioContext()` created on app load, but some browsers suspend it until a user gesture.
**Why it happens:** Browser autoplay policy prevents audio without user interaction.
**How to avoid:** Create AudioContext lazily on first play button click. Call `audioContext.resume()` if state is "suspended".
**Warning signs:** Audio doesn't play on first click, no error thrown.

### Pitfall 3: Tauri Binary Data Serialization Overhead
**What goes wrong:** Returning `Vec<u8>` from Tauri commands serializes to JSON number[], then frontend converts to Uint8Array. Two full traversals.
**Why it happens:** Default Tauri serialization uses JSON for all return types.
**How to avoid:** Use `tauri::ipc::Response::new(data)` to bypass JSON and send raw binary.
**Warning signs:** Noticeable delay on large audio responses, high memory spike.

### Pitfall 4: Reqwest TLS Backend Selection
**What goes wrong:** Build fails on some platforms due to missing OpenSSL headers.
**Why it happens:** reqwest defaults to `native-tls` which requires system OpenSSL on Linux.
**How to avoid:** Use `default-features = false` and enable `rustls-tls` feature. Rustls is pure Rust, no system dependencies.
**Warning signs:** Compile errors mentioning openssl-sys on Linux/CI.

### Pitfall 5: Tauri Capabilities / Permissions Not Set
**What goes wrong:** Plugin calls fail at runtime with permission errors.
**Why it happens:** Tauri 2 has a capabilities system. Plugins need explicit permission grants.
**How to avoid:** Add plugin permissions to `src-tauri/capabilities/default.json`. Each plugin documents required permissions.
**Warning signs:** Runtime error "not allowed" or "permission denied" from invoke.

### Pitfall 6: Japanese IME Input in Textarea
**What goes wrong:** Composition events (IME for Japanese input) fire intermediate states, causing premature text processing.
**Why it happens:** React's onChange fires during IME composition in some browsers.
**How to avoid:** Track `isComposing` state via `onCompositionStart`/`onCompositionEnd`. Don't process text mid-composition.
**Warning signs:** Japanese input appears garbled or triggers actions before user confirms characters.

## Code Examples

### Tauri Main Setup with Plugins and Commands

```rust
// src-tauri/src/main.rs
// Source: https://v2.tauri.app/develop/calling-rust/
mod commands;
mod state;
mod tts;

use state::AppState;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_secure_storage::init())
        .manage(AppState {
            http_client: reqwest::Client::new(),
        })
        .invoke_handler(tauri::generate_handler![
            commands::tts::synthesize,
            commands::settings::test_api_key,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

### Frontend Invoke with Binary Response

```typescript
// Source: https://v2.tauri.app/develop/calling-rust/
import { invoke } from '@tauri-apps/api/core';

async function synthesize(
  text: string,
  languageCode: string,
  voiceName: string,
  apiKey: string
): Promise<ArrayBuffer> {
  // tauri::ipc::Response returns as ArrayBuffer
  const response = await invoke<ArrayBuffer>('synthesize', {
    text,
    languageCode,
    voiceName,
    apiKey,
  });
  return response;
}
```

### Settings: Secure Storage for API Key

```typescript
// Source: tauri-plugin-secure-storage docs
// Note: exact JS API may vary -- verify during implementation
import { Store } from '@tauri-apps/plugin-secure-storage';

const STORAGE_KEY = 'google_tts_api_key';

export async function saveApiKey(key: string): Promise<void> {
  const store = new Store();
  await store.set(STORAGE_KEY, key);
}

export async function getApiKey(): Promise<string | null> {
  const store = new Store();
  return await store.get(STORAGE_KEY);
}

export async function deleteApiKey(): Promise<void> {
  const store = new Store();
  await store.delete(STORAGE_KEY);
}
```

### Sonner Toast Integration

```tsx
// Source: https://ui.shadcn.com/docs/components/radix/sonner
// In main.tsx or App.tsx:
import { Toaster } from 'sonner';

function App() {
  return (
    <>
      <MainLayout />
      <Toaster position="top-right" richColors closeButton />
    </>
  );
}

// Usage in any component:
import { toast } from 'sonner';

toast.error('Failed to synthesize speech. Check your API key.');
toast.success('API key verified successfully!');
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Tauri v1 IPC | Tauri v2 `invoke` + `tauri::ipc::Response` | Aug 2024 (Tauri 2.0 stable) | Binary data transfer without JSON overhead |
| Tauri Stronghold | tauri-plugin-secure-storage | 2025 | Stronghold deprecated, secure-storage uses system keyring |
| shadcn Toast component | sonner integration | Feb 2025 (shadcn Tailwind v4 update) | shadcn deprecated own toast, recommends sonner |
| Tailwind CSS 3 directives | Tailwind CSS 4 `@import "tailwindcss"` | 2025 | No more `@tailwind base/components/utilities`, single import |
| `create` with no type args | `create<State>()(...)` double parentheses | Zustand 5 | TypeScript inference requires the curried form |

**Deprecated/outdated:**
- tauri-plugin-stronghold: Will be removed in Tauri v3. Use secure-storage instead.
- shadcn Toast: Deprecated in favor of sonner. Don't install the toast component.
- `@tailwind base; @tailwind components; @tailwind utilities;`: Tailwind v4 uses `@import "tailwindcss";`

## Open Questions

1. **tauri-plugin-secure-storage JavaScript API shape**
   - What we know: The Rust crate is v1.4.0, uses keyring v3, has a `SecureStorageExt` trait. npm package is `@tauri-apps/plugin-secure-storage`.
   - What's unclear: Exact frontend JS API methods (set/get/delete signatures). Documentation coverage is only 14%.
   - Recommendation: During implementation, check the npm package types or source code for exact API. Fallback: write a Tauri command wrapper that calls the Rust API directly.

2. **`tauri::ipc::Response` with invoke() return type**
   - What we know: Rust side uses `Response::new(Vec<u8>)`. Frontend invoke() should receive ArrayBuffer.
   - What's unclear: Whether invoke() auto-detects the Response type or needs special handling.
   - Recommendation: Test during first integration. If ArrayBuffer doesn't work, fallback to base64-encoding in Rust and decoding in JS.

3. **Google Cloud TTS default voices for EN and JA**
   - What we know: API supports Neural2 and Wavenet voices. General format is `{lang}-{region}-Neural2-{letter}`.
   - What's unclear: Exact voice IDs to use as defaults. Need to pick good-sounding defaults.
   - Recommendation: Use `en-US-Neural2-A` (female) and `ja-JP-Neural2-B` (female) as defaults. Verify availability with a test API call during settings validation.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (frontend) + cargo test (Rust) |
| Config file | None -- Wave 0 must create vitest.config.ts |
| Quick run command | `npx vitest run --reporter=verbose` |
| Full suite command | `npx vitest run && cd src-tauri && cargo test` |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| TTS-01 | Text input -> TTS API call -> audio playback | integration | Manual -- requires API key and audio output | No, Wave 0 |
| TTS-02 | Language selection maps to correct Google TTS params | unit | `npx vitest run src/lib/languages.test.ts` | No, Wave 0 |
| UI-01 | UI components render correctly | unit | `npx vitest run src/components/` | No, Wave 0 |
| UI-02 | Tauri app builds and launches | smoke | `npm run tauri build -- --debug` | No, manual |
| UI-03 | Unicode text handled in textarea | unit | `npx vitest run src/components/TextInput.test.tsx` | No, Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run --reporter=verbose`
- **Per wave merge:** `npx vitest run && cd src-tauri && cargo test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `vitest.config.ts` -- Vitest configuration for React + TypeScript
- [ ] `src/lib/languages.test.ts` -- covers TTS-02 (language config maps correctly)
- [ ] `src/components/TextInput.test.tsx` -- covers UI-03 (Unicode handling)
- [ ] `src-tauri/src/tts/google.rs` unit tests -- covers TTS-01 request building (mock HTTP)
- [ ] Framework install: `npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom`

## Sources

### Primary (HIGH confidence)
- [Tauri v2 Create Project](https://v2.tauri.app/start/create-project/) - Official scaffolding guide
- [Tauri Calling Rust from Frontend](https://v2.tauri.app/develop/calling-rust/) - IPC commands, State, Response, error handling
- [Google Cloud TTS text.synthesize](https://docs.cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize) - API reference, request/response schema
- [Google Cloud API Key Auth](https://docs.cloud.google.com/docs/authentication/api-keys-use) - X-Goog-Api-Key header method
- [MDN decodeAudioData](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData) - Web Audio API MP3 decoding
- [shadcn/ui Vite Installation](https://ui.shadcn.com/docs/installation/vite) - Setup with Tailwind v4
- [shadcn/ui Sonner](https://ui.shadcn.com/docs/components/radix/sonner) - Toast component integration
- [Tauri Store Plugin](https://v2.tauri.app/plugin/store/) - Non-encrypted store API
- [tauri-plugin-secure-storage crate](https://docs.rs/tauri-plugin-secure-storage/latest/tauri_plugin_secure_storage/) - Encrypted storage via keyring

### Secondary (MEDIUM confidence)
- [Tauri Discussion: Vec<u8> to Uint8Array](https://github.com/tauri-apps/tauri/discussions/6286) - Binary data transfer patterns
- [Zustand GitHub](https://github.com/pmndrs/zustand) - v5 TypeScript patterns
- [Google Cloud TTS Developer Guide (VideoSDK)](https://www.videosdk.live/developer-hub/tts/google-cloud-text-to-speech-api) - Practical API usage examples

### Tertiary (LOW confidence)
- tauri-plugin-secure-storage frontend JS API -- only 14% doc coverage, needs verification during implementation

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - All libraries are well-documented, official Tauri plugins, standard React ecosystem
- Architecture: HIGH - Follows standard Tauri patterns from official docs, data flow is straightforward
- Pitfalls: HIGH - Known issues documented in Tauri discussions and MDN, verified with multiple sources
- Google TTS integration: HIGH - Official REST API docs, verified auth method
- Secure storage API: MEDIUM - Rust crate documented, frontend JS API needs verification

**Research date:** 2026-03-22
**Valid until:** 2026-04-22 (stable ecosystem, 30-day validity)
