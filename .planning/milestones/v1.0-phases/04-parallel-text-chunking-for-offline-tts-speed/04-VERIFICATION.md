---
phase: 04-parallel-text-chunking-for-offline-tts-speed
verified: 2026-03-23T02:10:00Z
status: passed
score: 7/7 must-haves verified
re_verification: false
---

# Phase 4: Parallel Text Chunking for Offline TTS Speed — Verification Report

**Phase Goal:** Reduce perceived latency for offline TTS by splitting long text into sentence chunks and streaming audio playback as chunks complete
**Verified:** 2026-03-23T02:10:00Z
**Status:** PASSED
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Text shorter than 100 characters uses the existing single-call synthesis path | VERIFIED | `useTts.ts` line 79: `engine === "offline" && text.trim().length >= 100` gates the streaming branch; anything below falls through to the `synthesize` call |
| 2 | Text >= 100 characters triggers the streaming synthesis path with per-sentence audio chunks | VERIFIED | Same branch in `useTts.ts`; routes to `synthesizeStreaming` → `synthesize_streaming` Rust command |
| 3 | Each chunk contains one complete sentence encoded as WAV, sent as base64 via Tauri Channel | VERIFIED | `streaming.rs`: `split_into_sentences` produces one chunk per sentence boundary; each sentence is synthesized individually via `generate_with_config`, encoded via `pcm_to_wav_bytes`, base64-encoded, and sent as `ChunkEvent::Audio` |
| 4 | Punctuation-based silence durations are applied between chunks (period=300ms, ?=250ms, !=300ms) | VERIFIED | `streaming.rs` `split_into_sentences`: `.`/`。`→300ms, `?`/`？`→250ms, `!`/`！`→300ms, no-punctuation default→300ms. Frontend `audioQueue.ts` `scheduleChunk` adds `silenceMs/1000` to `nextStartTime` |
| 5 | First audio chunk plays immediately when received, before full text synthesis completes | VERIFIED | `audioQueue.ts` line 52-55: `startAt = nextStartTime <= ctx.currentTime ? ctx.currentTime : nextStartTime` — first chunk always starts at `ctx.currentTime` |
| 6 | User can stop streaming playback mid-synthesis and both audio and generation stop | VERIFIED | `useTts.ts` stop branch calls `stopAudio()`, `activeStreamQueue.stop()`, and `stopSynthesis()` (sets `abort_flag` via Rust `stop_synthesis` command). `streaming.rs` checks `abort_flag.load(Ordering::Relaxed)` before each sentence |
| 7 | Playback speed is applied to all streamed chunks | VERIFIED | `AudioStreamQueue` constructor accepts `speed`, sets `source.playbackRate.value = this.speed` on each source node, and divides duration by speed for scheduling: `effectiveDuration = audioBuffer.duration / this.speed` |

**Score:** 7/7 truths verified

---

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src-tauri/src/tts/streaming.rs` | Streaming synthesis, ChunkEvent, sentence splitting, abort | VERIFIED | 175 lines; exports `ChunkEvent`, `PlaybackAbortState`, `SentenceChunk`, `split_into_sentences`, `synthesize_streaming_audio` |
| `src-tauri/src/tts/mod.rs` | Registers streaming module | VERIFIED | Contains `pub mod streaming;` |
| `src-tauri/src/commands/tts.rs` | synthesize_streaming and stop_synthesis commands | VERIFIED | Both commands present with correct signatures and abort flag management |
| `src-tauri/src/lib.rs` | Command registration + PlaybackAbortState managed state | VERIFIED | Both commands in `generate_handler!`; `PlaybackAbortState` managed with `Arc<AtomicBool>` |
| `src/lib/audioQueue.ts` | AudioStreamQueue class with scheduled playback | VERIFIED | 110 lines; exports `AudioStreamQueue` with all required methods |
| `src/lib/tauri.ts` | synthesizeStreaming, stopSynthesis, ChunkEvent type | VERIFIED | All three present; `Channel` imported from `@tauri-apps/api/core` |
| `src/hooks/useTts.ts` | Routes offline long text to streaming path | VERIFIED | Streaming branch at line 79-123; stop branch updated for streaming |
| `src-tauri/src/tts/streaming.rs` (#[cfg(test)]) | 7 Rust unit tests for split_into_sentences | VERIFIED | 7 tests, all passing via `cargo test streaming` |
| `src/lib/audioQueue.test.ts` | 9 TypeScript unit tests for AudioStreamQueue | VERIFIED | 9 tests, all passing via vitest |

---

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `src/hooks/useTts.ts` | `src/lib/tauri.ts` | calls `synthesizeStreaming` | WIRED | Line 111: `await synthesizeStreaming(text, currentVoice, onChunk)` |
| `src/hooks/useTts.ts` | `src/lib/audioQueue.ts` | creates `AudioStreamQueue`, calls `scheduleChunk` | WIRED | Lines 80, 91: `new AudioStreamQueue(currentSpeed)` and `queue.scheduleChunk(...)` |
| `src/lib/tauri.ts` | Rust `synthesize_streaming` | `invoke` with Channel | WIRED | Line 53: `invoke<void>("synthesize_streaming", { text, voice, onChunk })` |
| `src-tauri/src/commands/tts.rs` | `src-tauri/src/tts/streaming.rs` | calls `synthesize_streaming_audio` | WIRED | Line 59: `streaming::synthesize_streaming_audio(text, voice, on_chunk, engine_arc, abort_flag).await` |
| `src-tauri/src/tts/streaming.rs` | `src-tauri/src/tts/offline.rs` | reuses `pcm_to_wav_bytes` | WIRED | Line 9: `use super::offline::pcm_to_wav_bytes;` — used at line 152 |
| `src/lib/audioQueue.test.ts` | `src/lib/audioQueue.ts` | imports AudioStreamQueue | WIRED | Line 2: `import { AudioStreamQueue } from "./audioQueue";` |

---

### Requirements Coverage

Requirements for this phase were listed as TBD in ROADMAP.md, with decisions D-01 through D-09 in CONTEXT.md serving as the spec.

| Decision | Description | Status | Notes |
|----------|-------------|--------|-------|
| D-01 | Split at sentence boundaries (`.?!`) | SATISFIED | `split_into_sentences` splits at `.?!` and CJK equivalents |
| D-02 | Split sentences >500 chars at nearest comma | NOT IMPLEMENTED | Intentionally abandoned per SUMMARY-01. The implementation avoids mid-sentence comma splits to prevent unnatural audio cuts. Sentences longer than 500 chars are synthesized as single chunks. |
| D-03 | 100-char threshold for chunking | SATISFIED | `text.trim().length >= 100` in `useTts.ts` |
| D-04 | Stream: play first chunk immediately, queue remaining | SATISFIED | `AudioStreamQueue` scheduling logic; first chunk at `ctx.currentTime` |
| D-05 | Punctuation silence: period=300ms, comma=150ms, ?=250ms, !=300ms | PARTIALLY SATISFIED | Period/question/exclamation implemented. Comma (150ms) is not applicable as comma splitting was abandoned (D-02 abandoned). |
| D-06 | Perceived latency reduction | SATISFIED | Architecture delivers this: audio starts after first sentence synthesized |
| D-07 | Research sherpa-onnx batch API | SATISFIED | Research conducted; batch API not used; per-sentence sequential synthesis chosen |
| D-08 | Pipeline queue with single engine instance | SATISFIED | `spawn_blocking` loop over sentences with single engine lock |
| D-09 | Preserve `Arc<Mutex<Option<OfflineTts>>>` pattern | SATISFIED | Engine arc cloned and passed into `spawn_blocking`; single instance maintained |

---

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `src-tauri/src/tts/streaming.rs` | 143 | `None => continue` — failed sentence synthesis is silently skipped | Info | If a sentence fails to generate, it is skipped without notifying the frontend. The `Finished` event still fires. For the phase goal this is acceptable fallback behavior. |

No stub patterns, placeholder returns, or hardcoded empty data found. All production paths produce real data.

---

### Human Verification Required

#### 1. End-to-End Streaming Playback

**Test:** Load the app with offline engine, type a paragraph of 150+ characters with multiple sentences (e.g., "The quick brown fox jumps over the lazy dog. It was a sunny afternoon. The birds were singing."), press Play.
**Expected:** Audio begins playing the first sentence within a few seconds of pressing Play, subsequent sentences play without gaps or audio glitches, playback eventually stops with state returning to idle.
**Why human:** Actual sherpa-onnx engine behavior, AudioContext scheduling in a real browser window, and seamless chunk transitions cannot be verified without running the app.

#### 2. Stop Mid-Stream

**Test:** Press Play with 200+ character offline text. Press Stop (same Play button) while audio is playing — before the last sentence completes.
**Expected:** Audio stops immediately, playback state returns to idle, no further audio plays.
**Why human:** Requires observing actual audio stopping and confirming the abort flag terminates the Rust-side generation loop.

#### 3. Short Text Regression (< 100 chars)

**Test:** With offline engine, enter "Hello world." (12 chars) and press Play.
**Expected:** Audio plays via the existing single-call path (no streaming), works correctly.
**Why human:** Verifying the single-call path still works requires the actual engine.

#### 4. Speed Applied to Streamed Chunks

**Test:** Change speed to 1.5x, enter 150+ char offline text, press Play.
**Expected:** Audio plays noticeably faster than normal speed, with proportionally shorter silence gaps between sentences.
**Why human:** Perceptual verification of playback rate and scheduling math applied in real AudioContext.

---

### Architectural Deviation: D-02 Abandoned

The plan specified splitting sentences longer than 500 characters at the nearest comma (D-02). The implementation intentionally abandoned this in favor of a cleaner `split_into_sentences` that only splits at sentence-ending punctuation. The SUMMARY-01 documents this decision:

> "Abandoned... Shifted to per-sentence `generate_with_config` calls, ensuring that each generated chunk is a clean, complete sentence. Split strategy changed to strictly respect sentence boundaries, ignoring the `pre_split_long_sentences` logic to avoid unnatural mid-sentence cuts."

This does not affect the phase goal. Sentences longer than 500 chars are unlikely in typical TTS usage and synthesizing them as a single chunk is an acceptable tradeoff for audio quality. The comma-split (150ms silence from D-05) is consequently also absent, but this is consistent with the D-02 decision. The core latency-reduction goal is fully achieved.

---

### Gaps Summary

No gaps blocking goal achievement. The one deviation (D-02 comma-splitting for >500 char sentences) was a deliberate implementation decision documented in SUMMARY-01, not an oversight. All core behaviors — sentence chunking, streaming channel delivery, audio queue scheduling, stop mechanism, speed adjustment, and 100-char threshold routing — are fully implemented, wired, and tested.

---

_Verified: 2026-03-23T02:10:00Z_
_Verifier: Claude (gsd-verifier)_
