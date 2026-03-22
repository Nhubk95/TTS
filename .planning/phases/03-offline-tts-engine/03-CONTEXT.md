---
phase: 03
slug: offline-tts-engine
status: ready
---

# Phase 03 Context

## 1. Engine Choice
**Decision**: Embed a dedicated Offline AI Engine (e.g., Kokoro, Piper, or Sherpa-ONNX).
**Reason**: Provides higher quality and consistent voices across all platforms compared to relying on native macOS/Windows APIs.

## 2. Model Management
**Decision**: Bundle basic offline models directly inside the application.
**Reason**: Allows immediate out-of-the-box offline functionality without requiring an initial internet download, accepting the trade-off of a larger application bundle size (100MB-200MB+).

## 3. Engine Switching UI
**Decision**: Add a new Dropdown menu (Select) in the main interface to switch between TTS engines (e.g., "Google Cloud", "Kokoro Local", etc.).
**Reason**: Makes the engine state explicit and quickly accessible globally, consistent with the other top-level controls (Language and Voice selectors).

## 4. Offline UX Graces
**Decision**: When offline/local engine is selected, disable the Voice Selector (and show a tooltip to indicate it's using the default offline voice). Continue allowing Speed adjustment via the Web Audio API mechanism established in Phase 2.
**Reason**: Keeps the interface clean without hiding controls entirely, preserving muscle memory while communicating capability limits.

<decision_log>
- Embedded offline AI engine selected over OS native.
- Models will be bundled directly.
- Add an "EngineSelector" dropdown component.
- Disable VoiceSelector during offline mode but retain SpeedSelector.
</decision_log>
