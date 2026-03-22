# Phase 4: Parallel Text Chunking for Offline TTS Speed - Research

**Researched:** 2026-03-22
**Domain:** sherpa-onnx streaming synthesis, Tauri IPC channels, Web Audio API queued playback
**Confidence:** HIGH

## Summary

The most important discovery is that sherpa-onnx **already performs internal sentence splitting**. The `max_num_sentences` config parameter (currently set to `1` in this project) controls how many sentences are processed before the progress callback fires. The progress callback receives the **audio samples generated so far** plus a progress float (0.0-1.0). This means we do NOT need to implement our own text splitting for the offline engine at all -- we can leverage sherpa-onnx's built-in sentence segmentation and use the progress callback to stream audio chunks to the frontend as they complete.

The architecture becomes: pass the full text to `generate_with_config()` with `max_num_sentences: 1`, use the progress callback to capture per-sentence audio, send each chunk to the frontend via a Tauri `Channel<Vec<u8>>`, and play chunks sequentially using Web Audio API's precise scheduling (`source.start(scheduledTime)`).

**Primary recommendation:** Use sherpa-onnx's built-in sentence splitting + progress callback for streaming, NOT custom text chunking. This eliminates ~60% of planned complexity.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** Split text by sentence boundaries (`.`, `?`, `!`)
- **D-02:** If a single sentence exceeds 500 characters, split further at the nearest comma
- **D-03:** Chunk threshold is ~100 characters -- text shorter than this is processed as a single call (no chunking overhead)
- **D-04:** Stream playback -- play the first chunk's audio immediately when ready, queue remaining chunks for continuous playback
- **D-05:** Punctuation-based inter-chunk silence: period = 300ms, comma = 150ms, question mark = 250ms, exclamation = 300ms
- **D-06:** User perceives reduced latency because audio starts before all chunks are synthesized
- **D-07:** Research sherpa-onnx batch API first -- if it supports batch/parallel synthesis, use that (preferred approach, no extra RAM)
- **D-08:** Fallback if no batch API: pipeline queue with single engine instance -- chunks synthesized sequentially but played as they complete (streaming feel)
- **D-09:** Current `Arc<Mutex<Option<OfflineTts>>>` pattern must be preserved -- do not create multiple engine instances (each costs ~350MB RAM)

### Claude's Discretion
- Exact sentence boundary detection implementation (regex vs library)
- Audio buffer management for streaming playback
- Error handling when a mid-stream chunk fails
- Cache key strategy for chunked text (cache whole text or individual chunks)

### Deferred Ideas (OUT OF SCOPE)
- Multiple engine instances for true parallelism -- too much RAM cost for v1
- Progress bar showing chunk completion percentage -- could add later
- Chunk-level caching (cache individual sentences for reuse) -- optimization for v2
</user_constraints>

## Standard Stack

### Core (existing -- no new dependencies needed)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| sherpa-onnx | 1.12.32 | TTS with built-in sentence splitting + progress callback | Already handles sentence segmentation internally. Progress callback delivers per-sentence audio samples. No batch API exists -- this is the correct approach. |
| tauri (Channel) | 2.x | Stream audio chunks from Rust to frontend | `Channel<Vec<u8>>` sends binary data efficiently. Recommended by Tauri docs for streaming data (not events, which are JSON-only). |
| Web Audio API | native | Queue + play audio chunks with precise timing | `AudioBufferSourceNode.start(scheduledTime)` enables gapless sequential playback with sample-level accuracy. |

### Supporting (no new crate dependencies)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| hound | 3.5.1 | WAV encoding per chunk | Already in Cargo.toml. Used by existing `pcm_to_wav_bytes`. Reuse for each chunk. |

### Why No New Dependencies

The project already has everything needed:
- sherpa-onnx handles sentence splitting internally (no need for `unicode-segmentation` or custom regex)
- Tauri's built-in `Channel` type handles streaming (no need for WebSocket or custom event batching)
- Web Audio API handles playback scheduling natively

### Alternatives Considered

| Instead of | Could Use | Why Not |
|------------|-----------|---------|
| sherpa-onnx internal splitting | Custom regex/unicode-segmentation in Rust | sherpa-onnx already splits sentences; duplicating this adds complexity and potential inconsistency. Only add custom splitting for the >500 char comma-split edge case. |
| Tauri Channel | Tauri events (emit) | Events serialize to JSON (no binary support). Channel supports `Vec<u8>` and `&[u8]` directly. |
| Tauri Channel | Multiple sequential invoke calls | Channel is designed for streaming; multiple invokes create unnecessary overhead and ordering complexity. |
| Web Audio scheduling | HTMLAudioElement queue | No precise timing control. Web Audio API `start(when)` provides sample-accurate scheduling. |

## Architecture Patterns

### Recommended Architecture: Progress Callback Streaming

```
Frontend                    Rust Backend (spawn_blocking)
--------                    ----------------------------
invoke("synthesize_stream")
  with Channel ------>      Lock engine mutex
                            Call generate_with_config(full_text, callback)
                              |
                              |--- callback fires per sentence --->  Encode PCM to WAV
                              |                                      channel.send(wav_bytes)
                              |
         <--- Channel msg --- |  (frontend receives chunk)
         decode + schedule    |
         play immediately     |
                              |--- callback fires again ----------> Encode next chunk
         <--- Channel msg --- |                                     channel.send(wav_bytes)
         schedule after       |
         current chunk        |
                              |--- generate() returns (all done)
         <--- Channel msg --- |  (send "finished" signal)
```

### Pattern 1: Progress Callback as Chunk Emitter

**What:** Use sherpa-onnx's progress callback to intercept audio after each sentence, encode to WAV, and send via Tauri Channel.

**When to use:** Always for offline TTS when text length exceeds the chunk threshold (~100 chars).

**Key insight from source code analysis:** The progress callback signature is `FnMut(&[f32], f32) -> bool` where:
- `&[f32]` = all audio samples generated SO FAR (cumulative)
- `f32` = progress value 0.0 to 1.0
- Return `true` to continue, `false` to abort

**Critical detail:** The samples are CUMULATIVE, not per-sentence. Each callback invocation gives you all samples from the start. To extract only the new sentence's audio, track the previous sample count and slice.

```rust
// Pseudocode for the callback approach
let mut prev_sample_count: usize = 0;

let callback = move |samples: &[f32], progress: f32| -> bool {
    let new_samples = &samples[prev_sample_count..];
    prev_sample_count = samples.len();

    // Encode only the new samples to WAV
    let wav = pcm_to_wav_bytes(new_samples, sample_rate).unwrap();

    // Send via channel
    let _ = channel_clone.send(ChunkEvent::Audio {
        data: wav,
        progress
    });

    true // continue generating
};
```

### Pattern 2: Tauri Channel for Binary Audio Streaming

**What:** Use `tauri::ipc::Channel` to stream WAV chunks from Rust to the frontend.

**When to use:** For all chunked synthesis responses.

```rust
use tauri::ipc::Channel;
use serde::Serialize;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "event", content = "data")]
enum ChunkEvent {
    #[serde(rename_all = "camelCase")]
    Audio {
        // Base64-encoded WAV bytes (Channel serializes via serde/JSON)
        audio_base64: String,
        chunk_index: u32,
        progress: f32,
    },
    Finished {
        total_chunks: u32,
    },
    Error {
        message: String,
    },
}
```

**Important Channel limitation:** Tauri's `Channel` serializes via JSON (serde), so binary data must be base64-encoded. For audio chunks (typically 10-100KB each), this is acceptable overhead. The alternative (returning `Response` with raw bytes) only works for single-response commands, not streaming.

### Pattern 3: Web Audio Scheduled Playback Queue

**What:** Schedule each decoded AudioBuffer to play at a precise time, creating seamless sequential playback.

**When to use:** For all chunked playback.

```typescript
// Web Audio API queued playback pattern
let nextStartTime = 0;

function scheduleChunk(audioBuffer: AudioBuffer, silenceMs: number) {
    const ctx = getAudioContext();
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = speed;
    source.connect(ctx.destination);

    const startAt = nextStartTime <= ctx.currentTime
        ? ctx.currentTime  // first chunk or catch-up
        : nextStartTime;

    source.start(startAt);
    // Schedule next chunk after this one + silence gap
    nextStartTime = startAt + audioBuffer.duration + (silenceMs / 1000);
}
```

### Pattern 4: Short Text Bypass

**What:** Text shorter than ~100 characters skips chunking entirely and uses the existing single-call path.

**When to use:** Always check text length before deciding on chunked vs single-call synthesis.

```rust
if text.len() < 100 {
    // Use existing generate_offline_audio (single Response)
    return Ok(Response::new(audio_bytes));
} else {
    // Use streaming path with Channel
    synthesize_chunked(text, voice, channel, engine_state).await
}
```

### Anti-Patterns to Avoid

- **Custom sentence splitting when sherpa-onnx already does it:** The engine splits text internally. Adding a separate splitting layer creates potential mismatches (engine sees partial sentences, double-splitting, etc.). Only add custom pre-splitting for the >500 char comma-split requirement.
- **Holding the Mutex lock across the entire generate() call without yielding:** The progress callback runs inside the locked scope. This is unavoidable since `generate_with_config` is a synchronous C call, but the lock is held in a `spawn_blocking` task so it does not block the async runtime.
- **Creating multiple OfflineTts instances:** Each instance loads the full model (~350MB RAM). Always reuse the single shared instance.
- **Using Tauri events for binary audio:** Events serialize to JSON with no binary support. Use Channel instead.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Sentence splitting | Custom regex sentence parser | sherpa-onnx internal splitting via `max_num_sentences: 1` + progress callback | Engine already handles Unicode sentence boundaries, edge cases with abbreviations, etc. |
| Audio streaming IPC | Custom WebSocket server or batched invoke calls | `tauri::ipc::Channel<ChunkEvent>` | Built-in, ordered delivery, designed for exactly this use case |
| Gapless audio queue | Custom timing loop with setTimeout | Web Audio API `source.start(scheduledTime)` | Sample-accurate scheduling built into the browser API |
| WAV encoding | Custom WAV header construction | Existing `pcm_to_wav_bytes` with `hound` crate | Already implemented and tested in this project |

**Key insight:** The biggest "don't hand-roll" is sentence splitting. sherpa-onnx's `max_num_sentences: 1` with the progress callback gives us per-sentence audio automatically. The only custom splitting needed is for the D-02 edge case (sentences > 500 chars that need comma-splitting before being passed to the engine).

## Common Pitfalls

### Pitfall 1: Cumulative Samples in Progress Callback
**What goes wrong:** Treating the callback's `&[f32]` as per-sentence samples when they are actually ALL samples generated so far (cumulative).
**Why it happens:** The callback signature `(&[f32], f32)` suggests per-chunk data, but sherpa-onnx accumulates all samples.
**How to avoid:** Track `prev_sample_count` and slice `&samples[prev_count..]` to extract only the new sentence's audio.
**Warning signs:** First chunk sounds correct, subsequent chunks replay earlier audio.

### Pitfall 2: Mutex Held During Entire Generation
**What goes wrong:** The `Arc<Mutex<Option<OfflineTts>>>` lock is held for the entire duration of `generate_with_config()`, which may take seconds for long text.
**Why it happens:** `generate_with_config` is a synchronous C FFI call. The callback runs inside this call. The lock cannot be released mid-generation.
**How to avoid:** This is acceptable because the call runs in `spawn_blocking`. Other Tauri commands trying to use the engine will queue. The user cannot trigger a second synthesis while one is running (UI prevents it). Add a "stop" mechanism using the callback's `return false` to abort early.
**Warning signs:** UI freezes (if not using `spawn_blocking`), or concurrent synthesis requests deadlock.

### Pitfall 3: Channel Base64 Overhead for Large Audio
**What goes wrong:** Each WAV chunk (~10-100KB raw) gets base64-encoded by Channel serialization, adding ~33% size overhead.
**Why it happens:** Tauri Channel uses JSON serialization (serde), which cannot represent raw bytes.
**How to avoid:** This is acceptable for sentence-sized audio chunks (typically 10-50KB). If a sentence produces >500KB audio, it may cause slight delay. The D-03 threshold (100 chars) and D-02 splitting (500 chars) keep chunks reasonable.
**Warning signs:** Noticeable delay between chunks for very long sentences.

### Pitfall 4: AudioContext Suspended State
**What goes wrong:** First chunk arrives but no sound plays because `AudioContext` is in "suspended" state (browser autoplay policy).
**Why it happens:** Browsers require user gesture to start AudioContext.
**How to avoid:** The existing `playAudio` function already handles this with `ctx.resume()`. The streaming path must also call `resume()` before scheduling the first chunk.
**Warning signs:** Silent playback with no errors.

### Pitfall 5: Race Condition on Stop
**What goes wrong:** User presses stop, but callbacks continue sending chunks, frontend receives stale audio.
**Why it happens:** The progress callback runs synchronously inside the C FFI call. Setting a "stop requested" flag may not be seen immediately.
**How to avoid:** Use an `AtomicBool` shared between the Tauri command and the callback. When stop is requested, set the flag. The callback checks it and returns `false` to abort. On the frontend, ignore chunks received after stop.
**Warning signs:** Audio plays briefly after user presses stop.

### Pitfall 6: Scheduling Drift in Web Audio Queue
**What goes wrong:** Gaps or overlaps between chunks when using `AudioBufferSourceNode.start(when)`.
**Why it happens:** Calculating `nextStartTime` incorrectly, or not accounting for the AudioContext clock.
**How to avoid:** Always base `nextStartTime` on the previous chunk's start time + its duration (from `audioBuffer.duration`), not on `currentTime`. For the first chunk, use `currentTime` (play immediately).
**Warning signs:** Audible clicks or silence between sentences.

## Code Examples

### Example 1: Streaming Synthesis Command (Rust)

```rust
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::ipc::Channel;
use serde::Serialize;
use base64::Engine as _;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "event", content = "data")]
enum ChunkEvent {
    #[serde(rename_all = "camelCase")]
    Audio {
        audio_base64: String,
        chunk_index: u32,
        progress: f32,
    },
    Finished {
        total_chunks: u32,
    },
}

#[tauri::command]
pub async fn synthesize_streaming(
    text: String,
    voice: String,
    on_chunk: Channel<ChunkEvent>,
    offline_state: tauri::State<'_, TtsEngineState>,
) -> Result<(), String> {
    let sid: i32 = voice.parse().unwrap_or(0);
    let engine_arc = Arc::clone(&offline_state.engine);

    spawn_blocking(move || {
        let guard = engine_arc.lock().map_err(|_| "Engine lock poisoned")?;
        let engine = guard.as_ref().ok_or("Engine not initialized")?;
        let sample_rate = engine.sample_rate() as u32;

        let mut prev_len: usize = 0;
        let mut chunk_index: u32 = 0;
        let channel_clone = on_chunk.clone();

        let gen_config = GenerationConfig {
            sid,
            speed: 1.0,
            ..Default::default()
        };

        let _audio = engine.generate_with_config(
            &text,
            &gen_config,
            Some(move |samples: &[f32], progress: f32| -> bool {
                // Extract only new samples (callback gives cumulative samples)
                let new_samples = &samples[prev_len..];
                prev_len = samples.len();

                if !new_samples.is_empty() {
                    if let Ok(wav) = pcm_to_wav_bytes(new_samples, sample_rate) {
                        let b64 = base64::engine::general_purpose::STANDARD.encode(&wav);
                        let _ = channel_clone.send(ChunkEvent::Audio {
                            audio_base64: b64,
                            chunk_index,
                            progress,
                        });
                        chunk_index += 1;
                    }
                }
                true // continue
            }),
        );

        let _ = on_chunk.send(ChunkEvent::Finished {
            total_chunks: chunk_index,
        });

        Ok(())
    })
    .await
    .map_err(|e| format!("Task failed: {}", e))?
}
```

### Example 2: Frontend Streaming Playback (TypeScript)

```typescript
import { invoke, Channel } from "@tauri-apps/api/core";

type ChunkEvent =
  | { event: "audio"; data: { audioBase64: string; chunkIndex: number; progress: number } }
  | { event: "finished"; data: { totalChunks: number } }
  | { event: "error"; data: { message: string } };

async function synthesizeStreaming(
  text: string,
  voice: string,
  speed: number,
  onProgress?: (progress: number) => void
): Promise<void> {
  const ctx = getAudioContext();
  if (ctx.state === "suspended") await ctx.resume();

  let nextStartTime = 0;

  const onChunk = new Channel<ChunkEvent>();
  onChunk.onmessage = async (msg) => {
    if (msg.event === "audio") {
      // Decode base64 to ArrayBuffer
      const binary = atob(msg.data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

      const audioBuffer = await ctx.decodeAudioData(bytes.buffer);
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.playbackRate.value = speed;
      source.connect(ctx.destination);

      // Schedule: first chunk plays immediately, subsequent chunks queue
      const startAt = nextStartTime <= ctx.currentTime
        ? ctx.currentTime
        : nextStartTime;
      source.start(startAt);

      // Add inter-sentence silence (e.g., 300ms for period)
      const silenceMs = 300; // Could vary by punctuation
      nextStartTime = startAt + audioBuffer.duration + silenceMs / 1000;

      onProgress?.(msg.data.progress);
    } else if (msg.event === "finished") {
      // Synthesis complete
    }
  };

  await invoke("synthesize_streaming", { text, voice, onChunk });
}
```

### Example 3: Stop Mechanism with AtomicBool

```rust
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

// In the Tauri command:
let abort_flag = Arc::new(AtomicBool::new(false));
let abort_clone = abort_flag.clone();

// Store abort_flag somewhere accessible for the stop command
// (e.g., in a TtsPlaybackState managed state)

let callback = move |samples: &[f32], progress: f32| -> bool {
    if abort_clone.load(Ordering::Relaxed) {
        return false; // Abort generation
    }
    // ... send chunk ...
    true
};

// Separate stop command:
#[tauri::command]
fn stop_synthesis(playback: tauri::State<'_, TtsPlaybackState>) {
    playback.abort_flag.store(true, Ordering::Relaxed);
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Custom text splitting + sequential generate() calls | sherpa-onnx internal splitting + progress callback | Always available (since early versions) | Eliminates need for custom sentence parser. Single generate() call with streaming output. |
| Tauri events for data streaming | Tauri Channel API | Tauri 2.0 (2024) | Ordered delivery, designed for streaming, better than events for throughput. |
| Single invoke returning full audio | Channel-based streaming | This phase | Perceived latency drops from "total synthesis time" to "first sentence synthesis time". |

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 4.1.0 (frontend) + cargo test (Rust) |
| Config file | vitest.config.ts, Cargo.toml |
| Quick run command | `npm test` |
| Full suite command | `npm test && cd src-tauri && cargo test` |

### Phase Requirements to Test Map

Note: Phase 4 has no formal requirement IDs in REQUIREMENTS.md (it maps to deferred v2 ETTS-01). Testing is based on the CONTEXT.md decisions.

| Decision | Behavior | Test Type | Automated Command | File Exists? |
|----------|----------|-----------|-------------------|-------------|
| D-03 | Text <100 chars uses single-call path | unit (Rust) | `cd src-tauri && cargo test chunking` | No -- Wave 0 |
| D-04 | First chunk plays immediately | unit (TS) | `npm test -- --grep "streaming"` | No -- Wave 0 |
| D-05 | Inter-chunk silence matches punctuation | unit (TS) | `npm test -- --grep "silence"` | No -- Wave 0 |
| Callback | Cumulative samples correctly sliced | unit (Rust) | `cd src-tauri && cargo test chunk_extraction` | No -- Wave 0 |
| Channel | ChunkEvent serialization round-trips | unit (Rust) | `cd src-tauri && cargo test chunk_event` | No -- Wave 0 |

### Sampling Rate
- **Per task commit:** `npm test`
- **Per wave merge:** `npm test && cd src-tauri && cargo test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src-tauri/src/tts/chunking.rs` (or inline in offline.rs) -- test cumulative sample extraction logic
- [ ] `src/lib/audioQueue.ts` (or extension to audio.ts) -- test scheduled playback queue
- [ ] `src/lib/audioQueue.test.ts` -- covers queue scheduling, silence gaps, stop behavior

## Open Questions

1. **Exact punctuation detection for inter-chunk silence**
   - What we know: D-05 specifies different silence durations by punctuation type
   - What's unclear: The progress callback does not indicate WHICH punctuation ended the sentence. We may need to inspect the original text to determine the ending punctuation.
   - Recommendation: Before calling generate(), scan the text for sentence boundaries. Map chunk_index to the corresponding sentence-ending punctuation. This requires a lightweight pre-scan (not full splitting -- just finding `.`, `?`, `!` positions).

2. **Channel serialization format for binary audio**
   - What we know: Tauri Channel serializes via serde JSON. Binary data must be base64-encoded.
   - What's unclear: Whether there is a more efficient path (e.g., Channel<&[u8]> as shown in Tauri docs for file streaming).
   - Recommendation: Start with base64 in a JSON ChunkEvent. If performance is insufficient, investigate Channel<&[u8]> which may bypass JSON for raw bytes. The Tauri docs show `Channel<&[u8]>` for file streaming, suggesting it may work for raw audio too.

3. **Does `max_num_sentences: 1` handle CJK text correctly?**
   - What we know: CJK sentences use different punctuation (e.g., Chinese: `。`, `？`, `！`).
   - What's unclear: Whether sherpa-onnx's internal sentence splitting handles CJK sentence boundaries.
   - Recommendation: Test with Chinese/Japanese text early. If splitting fails, may need to pre-split CJK text and call generate() per-sentence manually.

## Sources

### Primary (HIGH confidence)
- sherpa-onnx Rust crate source code (v1.12.32) at `~/.cargo/registry/src/.../sherpa-onnx-1.12.32/src/tts.rs` -- direct inspection of OfflineTts API, progress callback signature, Send/Sync traits
- Tauri v2 official docs: [Calling Frontend from Rust](https://v2.tauri.app/develop/calling-frontend/) -- Channel API for streaming
- Tauri v2 official docs: [Calling Rust from Frontend](https://v2.tauri.app/develop/calling-rust/) -- Channel with binary data, Response type

### Secondary (MEDIUM confidence)
- [DeepWiki sherpa-onnx TTS](https://deepwiki.com/k2-fsa/sherpa-onnx/3.2-text-to-speech-(tts)) -- confirmed max_num_sentences controls callback frequency, cumulative samples in callback
- [sherpa-onnx GitHub](https://github.com/k2-fsa/sherpa-onnx) -- Python example confirms max_num_sentences is "batch size to avoid OOM"
- [MDN AudioBufferSourceNode](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode) -- start(when) for precise scheduling
- [Tauri GitHub issue #13405](https://github.com/tauri-apps/tauri/issues/13405) -- confirms Channel supports binary data, events do not

### Tertiary (LOW confidence)
- Web Audio gapless playback community patterns -- general approach verified but exact implementation needs testing

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- no new dependencies needed, all capabilities verified in source code
- Architecture: HIGH -- progress callback behavior verified by reading sherpa-onnx Rust source directly. Tauri Channel pattern from official docs.
- Pitfalls: HIGH -- cumulative samples behavior confirmed from source code. Mutex behavior understood from existing code.
- Playback queue: MEDIUM -- Web Audio scheduling is well-documented but edge cases (playback rate interaction, AudioContext timing) need testing

**Research date:** 2026-03-22
**Valid until:** 2026-04-22 (stable -- sherpa-onnx API unlikely to change, Tauri Channel API is stable)
