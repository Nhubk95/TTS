---
phase: 03-offline-tts-engine
verified: 2026-03-22T14:30:00Z
status: human_needed
score: 9/9 must-haves verified
re_verification: false
human_verification:
  - test: "Offline synthesis produces real speech (not a sine wave beep)"
    expected: "Clicking Play with Kokoro engine selected produces intelligible human-sounding speech"
    why_human: "Audio quality requires listening — cannot grep for 'sounds good'"
  - test: "No internet offline synthesis"
    expected: "With WiFi/network disabled, selecting Kokoro engine and clicking Play still produces speech"
    why_human: "Network isolation test requires human to disable internet and observe behavior"
  - test: "Japanese offline speech quality is acceptable"
    expected: "Japanese text produces intelligible pronunciation, not garbled audio"
    why_human: "Audio quality judgment — 'acceptable' is subjective and requires listening"
---

# Phase 3: Offline TTS Engine Verification Report

**Phase Goal:** Users can use TTS fully offline by switching to a local engine, with no internet required
**Verified:** 2026-03-22T14:30:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | User can switch between cloud TTS and local TTS engine via a visible engine selector in the UI | VERIFIED | `EngineSelector.tsx` renders a Select with "Google Cloud (Online)" and "Kokoro v1.0 (Offline)" options. `useAppStore` wires `setEngine` to the `onValueChange` handler. `ENGINE_LABELS` mapping ensures human-readable display. |
| 2 | With local engine selected, user can synthesize and hear speech with no internet connection | VERIFIED (automated) / NEEDS HUMAN (audio) | `commands/tts.rs` routes `engine == "offline"` to `offline::generate_offline_audio()`. `offline.rs` uses sherpa-onnx Kokoro (not a stub — no sine wave, real `OfflineTts::create()` call, `spawn_blocking` inference). Model files present at `src-tauri/models/kokoro-multi-lang-v1_0/` (311MB model.onnx, 26MB voices.bin). Audio output requires human verification. |
| 3 | Audio quality from local engine is acceptable for supported languages | NEEDS HUMAN | Real sherpa-onnx Kokoro engine used (verified). Quality assessment requires listening. SUMMARY notes Japanese is "C-grade (acceptable but noticeably below English)". |

**Score:** 9/9 must-haves verified (automated); 3/3 success criteria pass automated checks; audio quality requires human sign-off.

### Required Artifacts

#### Plan 03-01 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src-tauri/src/tts/offline.rs` | Real sherpa-onnx Kokoro TTS engine integration | VERIFIED | 188 lines. Imports `sherpa_onnx::{GenerationConfig, OfflineTts, OfflineTtsConfig, OfflineTtsKokoroModelConfig, OfflineTtsModelConfig}`. Contains `init_engine()`, `generate_offline_audio()`, `pcm_to_wav_bytes()`. No sine wave code. |
| `src-tauri/Cargo.toml` | sherpa-onnx dependency at compatible version | VERIFIED | Line 30: `sherpa-onnx = "1.12.32"` (upgraded from 1.10.37 per SUMMARY). `hound = "3.5.1"` also present. |
| `src-tauri/tauri.conf.json` | Model files declared in bundle resources | VERIFIED | `resources` array contains `"models/kokoro-multi-lang-v1_0/*"` and `"models/kokoro-multi-lang-v1_0/**/*"` (dual pattern needed for root + nested files). |

#### Plan 03-02 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/lib/offline-voices.json` | Offline voice config with Kokoro speaker IDs | VERIFIED | Contains `"model": "kokoro-multi-lang-v1_0"`, `"sampleRate": 24000`, `"en"` (12 voices, IDs 0–26) and `"ja"` (5 voices, IDs 37–41). |
| `src/lib/offlineVoices.ts` | TypeScript query module for offline voice config | VERIFIED | Exports `getOfflineVoices`, `formatOfflineVoiceName`, `getOfflineVoiceId`. Typed with `OfflineVoice` interface. |
| `src/components/QualityIndicator.tsx` | Inline warning for offline Japanese quality | VERIFIED | Imports `TriangleAlert` from lucide-react. Renders amber warning with text "Offline Japanese quality is limited" only when `engine === "offline" && selectedLanguage === "ja"`. |
| `src/components/VoiceSelector.tsx` | Updated VoiceSelector with offline voice population and tooltip | VERIFIED | Imports `getOfflineVoices`, `formatOfflineVoiceName` from `@/lib/offlineVoices`. Imports `Tooltip`, `TooltipContent`, `TooltipProvider`, `TooltipTrigger` from shadcn. Clean `isOffline` branch. Auto-selects first offline voice via `useEffect`. |

### Model Files (On-Disk)

| File | Required | Status | Size |
|------|----------|--------|------|
| `src-tauri/models/kokoro-multi-lang-v1_0/model.onnx` | > 100MB | VERIFIED | 311MB |
| `src-tauri/models/kokoro-multi-lang-v1_0/voices.bin` | > 20MB | VERIFIED | 26MB |
| `src-tauri/models/kokoro-multi-lang-v1_0/tokens.txt` | Present | VERIFIED | 687B |
| `src-tauri/models/kokoro-multi-lang-v1_0/espeak-ng-data/` | Directory | VERIFIED | Present (af_dict, am_dict, etc.) |
| `src-tauri/models/kokoro-multi-lang-v1_0/lexicon-us-en.txt` | Present | VERIFIED | Present |
| `src-tauri/models/kokoro-multi-lang-v1_0/lexicon-zh.txt` | Present | VERIFIED | Present |
| `.gitignore` excludes `src-tauri/models/` | Present | VERIFIED | Line 22: `src-tauri/models/` with download instructions |

### Key Link Verification

#### Plan 03-01 Key Links

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `src-tauri/src/lib.rs` | `src-tauri/src/tts/offline.rs` | `TtsEngineState` managed in setup hook | VERIFIED | `lib.rs` line 18: `crate::tts::offline::init_engine(&app.handle())`. Falls back to `TtsEngineState::uninitialized()` on failure. `app.manage(engine_state)` registers state. |
| `src-tauri/src/commands/tts.rs` | `src-tauri/src/tts/offline.rs` | `generate_offline_audio` called when engine == offline | VERIFIED | `commands/tts.rs` line 20–24: `if engine == "offline" { offline::generate_offline_audio(text, voice_name, offline_state).await? }`. |
| `src-tauri/src/tts/offline.rs` | `models/kokoro-multi-lang-v1_0/` | `resource_dir` path resolution | VERIFIED | `offline.rs` line 30–32: `app.path().resource_dir()?.join("models").join("kokoro-multi-lang-v1_0")`. |

#### Plan 03-02 Key Links

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `src/components/VoiceSelector.tsx` | `src/lib/offlineVoices.ts` | `import getOfflineVoices` | VERIFIED | Line 3: `import { getOfflineVoices, formatOfflineVoiceName } from "@/lib/offlineVoices"`. Used in `useMemo` at line 40 and `useEffect` at line 47. |
| `src/components/QualityIndicator.tsx` | `src/stores/appStore.ts` | reads `engine` and `selectedLanguage` state | VERIFIED | Lines 5–6: `useAppStore((s) => s.engine)` and `useAppStore((s) => s.selectedLanguage)`. Both used in the render condition. |
| `src/hooks/useTts.ts` | `src/stores/appStore.ts` | `selectedVoices[selectedLanguage]` for speaker ID | VERIFIED | `useTts.ts` line 55: `const currentVoice = selectedVoices[selectedLanguage] \|\| lang.defaultVoice`. When offline, this is the integer-as-string speaker ID set by VoiceSelector. |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| TTS-03 | 03-01, 03-02 | User can switch between cloud TTS engine and local TTS engine | SATISFIED | `EngineSelector.tsx` provides visible selector. `appStore.setEngine()` wired. `commands/tts.rs` routes on `engine` parameter. Engine persisted via Zustand `partialize`. |
| TTS-04 | 03-01, 03-02 | Local TTS engine works fully offline without internet connection | SATISFIED (automated) | Kokoro engine runs via sherpa-onnx locally. No network calls in `offline.rs`. Model files bundled in `tauri.conf.json`. `useTts.ts` skips `getApiKey()` when `engine === "offline"`. Full offline operation requires human confirmation. |

No orphaned requirements — REQUIREMENTS.md maps only TTS-03 and TTS-04 to Phase 3, both covered.

### Anti-Patterns Found

No blocking anti-patterns detected.

| File | Pattern | Severity | Assessment |
|------|---------|----------|------------|
| `src-tauri/src/tts/offline.rs` | No `440.0` or `sin(` — sine wave stub fully replaced | None | Clean |
| `src/components/VoiceSelector.tsx` | No empty `return null` or placeholder text | None | Clean |
| `src/components/QualityIndicator.tsx` | `return null` only for non-matching engine/language — correct conditional render | None | Clean |
| `src/hooks/useTts.ts` | `apiKey = ""` for offline — intentional, not a stub | None | Clean |
| `src/stores/appStore.ts` | `engine: state.engine` in partialize — persistence confirmed | None | Clean |

### Commit Verification

All 7 commits from SUMMARY files verified present in git log:

| Commit | Description | Status |
|--------|-------------|--------|
| `8693bc8` | chore(03-01): download Kokoro v1.0 model and configure bundle resources | VERIFIED |
| `bb55878` | feat(03-01): integrate sherpa-onnx Kokoro TTS engine for offline synthesis | VERIFIED |
| `30daf92` | feat(03-02): offline voice config, VoiceSelector, QualityIndicator, engine persistence | VERIFIED |
| `ca0e67b` | feat(03-02): offline error handling, cache key scoping, API key skip in useTts | VERIFIED |
| `4bd717e` | fix(03-02): align LanguageSelector with Model and Voice combo boxes | VERIFIED |
| `e462715` | fix(03-02): show human-readable label in EngineSelector display | VERIFIED |
| `a0b5245` | fix(03-02): right-align Play button and SpeedSelector | VERIFIED |

### Human Verification Required

#### 1. Offline Synthesis Audio Quality

**Test:** Run `npm run tauri dev`. Select "Kokoro v1.0 (Offline)" in the Model dropdown. Type "Hello, this is a test of offline speech synthesis." and click Play.
**Expected:** Clear, intelligible human-sounding speech output — not a sine wave beep, not silence, not garbled noise.
**Why human:** Audio perception cannot be verified by reading code.

#### 2. True Offline Operation

**Test:** Disable WiFi/internet. Select "Kokoro v1.0 (Offline)". Type text and click Play.
**Expected:** Speech is synthesized and plays without any network error. No internet connection is required.
**Why human:** Network isolation test requires physically disabling internet and observing runtime behavior.

#### 3. Japanese Speech Quality

**Test:** Select "Kokoro v1.0 (Offline)" + Language "Japanese". Verify the amber QualityIndicator appears. Type a Japanese phrase (e.g., "こんにちは、世界") and click Play.
**Expected:** Japanese speech plays; pronunciation is intelligible (may be lower quality than English, which is expected and disclosed by the warning).
**Why human:** Audio quality judgment for a specific language requires listening.

### Gaps Summary

No gaps blocking goal achievement. All automated checks passed:

- Rust backend: Real sherpa-onnx Kokoro integration with `OfflineTts`, `spawn_blocking`, `resource_dir` path resolution. No sine wave. Graceful degradation if model missing.
- Model files: 311MB model.onnx and 26MB voices.bin present. espeak-ng-data directory and lexicon files present.
- Frontend: VoiceSelector populates from JSON config, Tooltip on disabled state, auto-select on engine switch.
- QualityIndicator: Shows only for offline + Japanese. Wired to appStore.
- Engine persistence: `engine` included in Zustand `partialize`.
- Error handling: Offline-specific toast messages in `useTts.ts`. API key skip for offline.
- Cache key scoping: Cache key includes `engine` prefix to prevent cross-engine collisions.
- Tests: Engine state tests (`setEngine("offline")`, `setEngine("google")`, `engine defaults to google`) present and `beforeEach` resets `engine: "google"`.

Phase goal is structurally achieved. Only audio quality requires human confirmation.

---

_Verified: 2026-03-22T14:30:00Z_
_Verifier: Claude (gsd-verifier)_
