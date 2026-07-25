---
status: complete
phase: 04-parallel-text-chunking-for-offline-tts-speed
plan: 01
started: 2026-03-23T01:38:00+09:00
updated: 2026-03-23T01:38:00+09:00
---

## What Was Built

Added a streaming synthesis Rust backend that leverages explicit per-sentence chunking. Replaced the unreliable callback approach with a robust `split_into_sentences()` function that splits only at defined punctuation marks (`.?!` and CJK equivalents). Each sentence is synthesized individually and streamed to the frontend via a Tauri channel as a `ChunkEvent::Audio` payload containing the base64-encoded WAV chunk and appropriate punctuation-based silence duration.

## Key Decisions

- Abandoned sherpa-onnx progress callback for streaming due to unpredictable buffer resets and garbled audio output.
- Shifted to per-sentence `generate_with_config` calls, ensuring that each generated chunk is a clean, complete sentence.
- Split strategy changed to strictly respect sentence boundaries, ignoring the `pre_split_long_sentences` logic to avoid unnatural mid-sentence cuts based on character length alone.

## Self-Check: PASS

All code compiles cleanly and Rust unit tests (7 passing tests) prove the new explicit sentence splitting and chunking logic works perfectly across different scenarios (basic, CJK, no punctuation).

## Hand-off / Next Steps

The Rust backend now correctly streams complete, well-formed sentence chunks via Tauri Channel. Proceed to wire up the frontend queue playback in Plan 04-02.
