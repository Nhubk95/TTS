---
phase: 03
slug: offline-tts-engine
date: 2026-03-22
---

# Phase 03 Validation Strategy

## 1. Nyquist Dimensions

- **Dimension 1 (Happy Path)**: User selects "Offline Engine", clicks Play, and hears audio without an internet connection.
- **Dimension 2 (Edge Cases)**: User rapid-clicks Play/Stop while offline synthesis is running. User tries to synthesize massive paragraphs.
- **Dimension 3 (Error Handling)**: Model files are missing from the `resources` directory. Network API keys are invalid but user is in offline mode (should still work).
- **Dimension 4 (State/Persistence)**: The Engine selection is persisted across app restarts securely in `appStore`.
- **Dimension 5 (Dependencies)**: `sherpa-onnx` loads correctly on the host OS without panicking due to missing C++ runtimes or `espeak` toolchains.
- **Dimension 6 (UI/UX)**: Voice selector disables/enables properly when changing engines. Speed slider retains its value and affects Web Audio API playback locally.
- **Dimension 7 (Performance)**: App does not freeze the UI thread while loading the 100MB+ ONNX model on startup. Synthesis runs on a background thread.
- **Dimension 8 (Security/Privacy)**: None specific to offline beyond ensuring no telemetry is sent when local is toggled.

## 2. Validation Architecture
- **Unit Tests**: Rust tests for `pcm_to_wav_bytes` logic using mock data. Vitest tests for the `appStore` to verify new `engine` state parameter.
- **Integration Tests**: Tauri command tests validating the `engine` routing mechanism.
- **E2E/Manual Verifications**: 
  - Turn off Wi-Fi on host machine. Start app, select Offline, type text, confirm audio plays.
  - Verify activity monitor/task manager for memory usage (model should load once).

## 3. Gaps and Mitigation
- **Gap**: Difficult to unit test the actual ONNX model output in CI without downloading a 100MB model into the GitHub Actions runner.
- **Mitigation**: CI will run unit tests for the routing and WAV formatting logic. The actual ONNX inference is moved to E2E manual testing or a lightweight dummy model for CI if possible.

## Validation Audit 2026-03-22
| Metric | Count |
|--------|-------|
| Gaps found | 3 |
| Resolved | 2 |
| Escalated | 1 |

*Escalated gap logic:* Tauri API internal routing validation postponed to manual UI E2E verification to prevent heavy `tauri::mock` overhead. Rust pure unit tests (`pcm_to_wav_bytes`) and React global state logic tests (`EngineSelector`) successfully resolved.
