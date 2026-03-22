# Phase 1: Desktop Shell + Cloud TTS Loop - Context

**Gathered:** 2026-03-21
**Status:** Ready for planning

<domain>
## Phase Boundary

Users can type text in any supported language and hear it spoken via cloud TTS in a native desktop app. This phase delivers the end-to-end loop: text input → language selection → Google Cloud TTS API call → audio playback. No voice selection, speed control, or offline engine — those are Phase 2 and 3.

</domain>

<decisions>
## Implementation Decisions

### Supported Languages
- **D-01:** v1 supports English (EN) and Japanese (JA) only
- **D-02:** Language list is config-driven (not hardcoded) — adding languages requires only config changes, no code changes
- **D-03:** Language config includes: code, display name, Google TTS language code, default voice

### UI Layout
- **D-04:** Centered single-column layout — text input area on top, controls below
- **D-05:** Default window size 1024x768
- **D-06:** Light theme only for v1
- **D-07:** Language selector as dropdown above text input area
- **D-08:** Play button below text input — single button that toggles to Stop when audio is playing

### TTS API Integration
- **D-09:** Use reqwest (Rust HTTP client) to call Google Cloud TTS REST API directly — no Google SDK
- **D-10:** API endpoint: `POST https://texttospeech.googleapis.com/v1/text:synthesize?key=API_KEY`
- **D-11:** Request body: `{ input: {text}, voice: {languageCode, name}, audioConfig: {audioEncoding: "MP3"} }`
- **D-12:** Response contains base64 audio — decode in Rust, send to frontend for playback

### API Key Management
- **D-13:** Settings UI screen where user pastes Google Cloud TTS API key
- **D-14:** Settings includes "Test" button to verify key works
- **D-15:** API key stored encrypted in local storage (Tauri secure store or SQLite)
- **D-16:** Settings accessible via gear icon in main UI

### Application Flow
- **D-17:** Play button = send to TTS + play audio in one action (not separate generate/play steps)
- **D-18:** Loading spinner on Play button while waiting for API response
- **D-19:** Button transitions: [▶ Play] → [loading...] → [■ Stop] → [▶ Play]
- **D-20:** When user edits text after audio generated, old audio is kept — user must press Play again to regenerate
- **D-21:** First launch without API key: popup prompt when user first presses Play, directing to Settings

### Error Handling
- **D-22:** Toast notifications for all errors (API failure, network down, invalid key)
- **D-23:** Toasts appear at top-right, auto-dismiss after 5 seconds
- **D-24:** Error messages are user-friendly, not raw API errors

### Audio Playback
- **D-25:** Web Audio API for playback in webview — simplest approach for MVP
- **D-26:** Audio data flows: Rust (reqwest) → decode base64 → send bytes to frontend via Tauri command → Web Audio API plays

### Tech Stack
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

</decisions>

<specifics>
## Specific Ideas

- Centered layout inspiration: simple utility tool feel, not a platform
- Play button should feel responsive — spinner immediately on click, no perceived lag
- Settings should have a "Test" button so user knows their API key works before trying TTS
- Language dropdown should show both native name and English name (e.g., "日本語 (Japanese)")

</specifics>

<canonical_refs>
## Canonical References

No external specs — requirements are fully captured in decisions above and these planning docs:

### Project context
- `.planning/PROJECT.md` — Core value, constraints, key decisions
- `.planning/REQUIREMENTS.md` — v1 requirements TTS-01, TTS-02, UI-01, UI-02, UI-03
- `.planning/ROADMAP.md` — Phase 1 success criteria

### Research
- `.planning/research/ARCHITECTURE.md` — System structure, component boundaries, data flow
- `.planning/research/STACK.md` — Technology choices and rationale
- `.planning/research/PITFALLS.md` — Known risks (audio playback, API cost, Unicode)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- None — greenfield project, no existing code

### Established Patterns
- None yet — this phase establishes the foundational patterns

### Integration Points
- Tauri IPC: frontend React ↔ Rust backend via `#[tauri::command]` handlers
- Google Cloud TTS REST API: Rust backend calls via reqwest
- Web Audio API: frontend plays audio bytes received from Rust

</code_context>

<deferred>
## Deferred Ideas

- Audio caching with database mapping — v2 (AUDIO-01)
- Voice selection per language — Phase 2 (TTS-05)
- Speed control — Phase 2 (PLAY-01)
- Offline TTS engine — Phase 3 (TTS-03, TTS-04)
- Language detection validation — v2 (LANG-01)
- IPA phonetic transcription — v2 (LANG-02)

</deferred>

---

*Phase: 01-desktop-shell-cloud-tts*
*Context gathered: 2026-03-21*
