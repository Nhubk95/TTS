# Phase 04: Parallel Text Chunking for Offline TTS Speed - Context

**Gathered:** 2026-03-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Split long text into chunks and process them with reduced perceived latency for the offline TTS engine. Text below the chunk threshold is processed as a single call (current behavior). This phase focuses on the Rust backend chunking logic and frontend streaming playback — no new UI components.

</domain>

<decisions>
## Implementation Decisions

### Text Splitting Strategy
- **D-01:** Split text by sentence boundaries (`.`, `?`, `!`)
- **D-02:** If a single sentence exceeds 500 characters, split further at the nearest comma
- **D-03:** Chunk threshold is ~100 characters — text shorter than this is processed as a single call (no chunking overhead)

### Playback Behavior
- **D-04:** Stream playback — play the first chunk's audio immediately when ready, queue remaining chunks for continuous playback
- **D-05:** Punctuation-based inter-chunk silence: period = 300ms, comma = 150ms, question mark = 250ms, exclamation = 300ms
- **D-06:** User perceives reduced latency because audio starts before all chunks are synthesized

### Concurrency Model
- **D-07:** Research sherpa-onnx batch API first — if it supports batch/parallel synthesis, use that (preferred approach, no extra RAM)
- **D-08:** Fallback if no batch API: pipeline queue with single engine instance — chunks synthesized sequentially but played as they complete (streaming feel)
- **D-09:** Current `Arc<Mutex<Option<OfflineTts>>>` pattern must be preserved — do not create multiple engine instances (each costs ~350MB RAM)

### Claude's Discretion
- Exact sentence boundary detection implementation (regex vs library)
- Audio buffer management for streaming playback
- Error handling when a mid-stream chunk fails
- Cache key strategy for chunked text (cache whole text or individual chunks)

</decisions>

<canonical_refs>
## Canonical References

No external specs — requirements are fully captured in decisions above.

### Key source files
- `src-tauri/src/tts/offline.rs` — Current single-call synthesis with `generate_offline_audio`, `pcm_to_wav_bytes`, `TtsEngineState`
- `src/hooks/useTts.ts` — Frontend synthesis flow, cache key logic, playback state management
- `src/lib/audio.ts` — Audio playback functions (`playAudio`, `stopAudio`, `hasAudioCached`)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `TtsEngineState` (Arc<Mutex<Option<OfflineTts>>>) — thread-safe engine sharing, reuse as-is
- `pcm_to_wav_bytes` — WAV encoding, reuse per-chunk
- `playAudio` / `stopAudio` in audio.ts — existing playback, needs extension for queue
- Cache system with `hasAudioCached` — may need adaptation for chunked keys

### Established Patterns
- `spawn_blocking` for TTS calls — keeps UI responsive
- Engine lock pattern: lock → generate → unlock → encode WAV
- Frontend `playbackState`: "idle" | "loading" | "playing" — streaming may need "buffering" state

### Integration Points
- `generate_offline_audio` in offline.rs — entry point to modify for chunking
- `synthesize` Tauri command in commands/tts.rs — may need streaming variant or chunked response
- `useTts.handlePlay` — needs to handle streamed audio chunks instead of single response

</code_context>

<deferred>
## Deferred Ideas

- Multiple engine instances for true parallelism — too much RAM cost for v1
- Progress bar showing chunk completion percentage — could add later
- Chunk-level caching (cache individual sentences for reuse) — optimization for v2

</deferred>

---

*Phase: 04-parallel-text-chunking-for-offline-tts-speed*
*Context gathered: 2026-03-22*
