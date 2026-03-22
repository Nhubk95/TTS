# Phase 03 Research: Offline TTS Engine Integration

## Research Goals

The goal of this research is to evaluate and select the best offline TTS engine to embed within our Tauri/Rust application, and specifically figure out how to bundle and execute it cross-platform.

### Key Questions to Answer:
1. **Engine Selection:** Kokoro vs Piper vs Sherpa-ONNX. Which engine has the best Rust bindings or ease of integration via `ort` (ONNX Runtime) or a dedicated crate?
2. **Model Bundling:** How do we bundle a 100MB-200MB model inside a Tauri application installer (`tauri.conf.json` resources) and load it at runtime?
3. **Cross-Platform Compatibility:** Does the chosen engine or ONNX Runtime rely on specific C++ toolchains or dynamic libraries that complicate GitHub Actions CI/CD for Mac/Win/Linux?
4. **Voice Metadata:** How do we query the bundled offline model to see if it supports multiple voices, so we can dynamically populate the `VoiceSelector` on the frontend as decided in `03-CONTEXT.md`?
5. **Audio Output:** How does the engine output audio? Does it output raw PCM or a WAV file? How do we ingest that byte stream into our existing Web Audio API implementation?

## Outcome Expected
A clear recommendation on the engine to use (e.g., Piper), the specific Rust crate to utilize, a concrete plan for bundling the `.onnx` models, and a rough code structure for the Tauri command implementation.
