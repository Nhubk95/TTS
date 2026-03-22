# Phase 2: Playback Controls + Voice Selection - Research

## Goal
Understand the technical requirements and constraints for implementing playback speed control, audio caching (replay), and Google TTS voices list retrieval.

## 1. Speed Control (Web Audio API)
**Current Implementation:** `src/lib/audio.ts` uses Web Audio API (`AudioBufferSourceNode`).
**Approach:**
- `AudioBufferSourceNode` has a `playbackRate` property (an AudioParam).
- To apply speed: `source.playbackRate.value = speed;` before calling `source.start()`.
- To adjust speed dynamically while playing: `if (currentSource) currentSource.playbackRate.value = speed;`.
- Speed range requested: 0.5x to 2.0x, which is well within Web Audio API limits (typically 0.0 to 100.0).
- **Pitch shift note:** Changing `playbackRate` natively alters pitch (makes it sound like a chipmunk if too fast). However, most modern browsers enable `preservesPitch = true` on `AudioBufferSourceNode` by default. We should explicitly set `source.preservesPitch = true;` to ensure consistent voice tone.

## 2. Audio Caching & Replay
**Goal:** Prevent re-fetching and re-decoding when pressing 'Play' with the same text, language, and voice.
**Current constraints:** `decodeAudioData` is asynchronous and CPU-intensive. `ArrayBuffer` can be kept, but `AudioBuffer` is better for immediate replay.
**Approach:**
- Create an in-memory cache in the frontend: `const audioCache = new Map<string, AudioBuffer>();`
- Cache key: `const key = \`${text}|${language}|${voice}\`;`
- When synthesized: decode `ArrayBuffer` → `AudioBuffer`, store in map, then play.
- On Replay: Look up key. If `AudioBuffer` exists, create a new `AudioBufferSourceNode`, attach buffer, and play instantly. No API call, no decoding.
- **Eviction:** For Phase 2, a simple strategy like retaining the last N buffers (e.g., N=10) or just keeping them indefinitely (since text clips are short) is sufficient. Since size is small, we can keep it simple first (e.g., no strict eviction unless memory grows too large).

## 3. Voice Selection (Google TTS API)
**Goal:** Query available voices, filter by language, and allow selection (including gender).
**API Endpoint:** `GET https://texttospeech.googleapis.com/v1/voices?key=API_KEY`
**Response Format:**
```json
{
  "voices": [
    {
      "languageCodes": ["en-US"],
      "name": "en-US-Standard-A",
      "ssmlGender": "MALE",
      "naturalSampleRateHertz": 24000
    }
  ]
}
```
**Approach:**
- Add a new Rust Tauri command `get_voices(api_key: String) -> Result<String, String>` in `src-tauri/src/commands/tts.rs`.
- It will make a GET request to the voices endpoint and return the JSON string.
- Frontend will parse this JSON.
- Filter voices by the currently selected language code (e.g., `voices.filter(v => v.languageCodes.includes(langCode))`).
- Format display name: `Neural2-A (MALE)` or similar.
- State: Store voices list in Zustand store, so it only needs to be fetched once per session or when explicitly refreshed.

## Validation Architecture

### Dimension 1: Pure Logic (Unit Tests)
- `audio.ts` logic for caching `AudioBuffer`s and setting `playbackRate`.
- `appStore.ts` logic for setting and retrieving speed, voices, and tracking cache keys.

### Dimension 4: System Integration Tests
- Rust command `get_voices`: Ensure it correctly parses a mock or live API key response.
- Web Audio API `playbackRate` applies correctly (difficult to unit test in Node, requires browser environment or mocking).

### Dimension 8: End-to-End Validation (Human)
- **Speed:** User plays text at 0.5x and 2.0x, confirms noticeable speed difference and pitch preservation.
- **Replay:** User presses Play twice without changing text. Network tab shows 0 requests on the second press, audio plays instantly.
- **Voices:** Dropdown populates with real Google voices (Male/Female). Selecting a different voice changes the synthesized audio.
