---
phase: 03-offline-tts-engine
plan: 02
subsystem: ui
tags: [kokoro, offline-tts, voice-selector, quality-indicator, zustand, shadcn]

requires:
  - phase: 03-01
    provides: "Rust sherpa-onnx backend with synthesize command accepting engine parameter"
provides:
  - "Offline voice config JSON with Kokoro speaker IDs for EN and JA"
  - "VoiceSelector populated from offline config when engine is offline"
  - "QualityIndicator warning for offline Japanese"
  - "Engine persistence across app restarts"
  - "Offline-specific error handling in useTts hook"
affects: []

tech-stack:
  added: [shadcn-tooltip]
  patterns: [offline-voice-json-config, engine-aware-voice-population]

key-files:
  created:
    - src/lib/offline-voices.json
    - src/lib/offlineVoices.ts
    - src/components/QualityIndicator.tsx
  modified:
    - src/components/VoiceSelector.tsx
    - src/components/EngineSelector.tsx
    - src/components/LanguageSelector.tsx
    - src/App.tsx
    - src/hooks/useTts.ts
    - src/stores/appStore.ts
    - src/stores/appStore.test.ts

key-decisions:
  - "Used bundled JSON config for offline voices rather than runtime discovery"
  - "Speaker ID stored as string in appStore.selectedVoices, passed through to backend unchanged"
  - "Engine label mapping in EngineSelector to show human-readable text instead of internal value"

patterns-established:
  - "Offline voice config pattern: JSON file -> TypeScript query module -> component consumption"
  - "Engine-aware branching: isOffline conditional in VoiceSelector for clean separation"

requirements-completed: [TTS-03, TTS-04]

duration: 3min
completed: 2026-03-22
---

# Phase 03 Plan 02: Offline Voice UI Integration Summary

**Offline voice selection from bundled Kokoro config, quality warning for Japanese, engine persistence, and UI alignment fixes from verification**

## Performance

- **Duration:** 3 min (fixes only; Tasks 1-2 completed by prior executor)
- **Started:** 2026-03-22T13:58:52Z
- **Completed:** 2026-03-22T14:01:35Z
- **Tasks:** 3 (2 prior + 1 checkpoint with 3 fixes)
- **Files modified:** 10

## Accomplishments
- Offline voice config JSON with 12 EN voices and 5 JA voices mapped to Kokoro speaker IDs
- VoiceSelector dynamically populates from offline config with tooltip for disabled states
- QualityIndicator shows amber warning for offline Japanese quality
- Engine selection persisted via Zustand partialize
- Offline-specific error messages in useTts hook (model not loaded, model missing, generic failure)
- Three UI issues fixed from human verification checkpoint

## Task Commits

Each task was committed atomically:

1. **Task 1: Create offline voice config and update VoiceSelector + QualityIndicator** - `30daf92` (feat)
2. **Task 2: Update useTts hook for offline error handling and voice ID routing** - `ca0e67b` (feat)
3. **Task 3 fixes (from human verification):**
   - **Fix 1: Align LanguageSelector** - `4bd717e` (fix)
   - **Fix 2: EngineSelector display label** - `e462715` (fix)
   - **Fix 3: Right-align Play/Speed controls** - `a0b5245` (fix)

## Files Created/Modified
- `src/lib/offline-voices.json` - Kokoro v1.0 voice mapping (EN: 12 voices, JA: 5 voices)
- `src/lib/offlineVoices.ts` - TypeScript query module for offline voice config
- `src/components/QualityIndicator.tsx` - Amber warning for offline Japanese quality
- `src/components/VoiceSelector.tsx` - Offline voice population with tooltip for disabled states
- `src/components/EngineSelector.tsx` - Fixed display label to show human-readable engine name
- `src/components/LanguageSelector.tsx` - Added wrapper div and label for row alignment
- `src/App.tsx` - Added QualityIndicator, right-aligned Play/Speed controls
- `src/hooks/useTts.ts` - Offline error handling, cache key scoping, API key skip
- `src/stores/appStore.ts` - Engine persistence in partialize
- `src/stores/appStore.test.ts` - Engine state tests

## Decisions Made
- Used bundled JSON config for offline voices rather than runtime discovery -- simpler, no async loading
- Speaker ID stored as string in selectedVoices, passed through to backend unchanged -- no translation layer needed
- Engine label mapping as a const object in EngineSelector rather than modifying Select value rendering

## Deviations from Plan

### Auto-fixed Issues (from Task 3 human verification)

**1. [Rule 1 - Bug] LanguageSelector misaligned with sibling selectors**
- **Found during:** Task 3 (human verification checkpoint)
- **Issue:** LanguageSelector lacked the wrapper div, label, and consistent SelectTrigger styling that EngineSelector and VoiceSelector had
- **Fix:** Added wrapper `div` with `flex flex-col gap-2 flex-1 min-w-0`, "Language" label, and matching SelectTrigger classes (h-10, px-4, shadow-sm, etc.)
- **Files modified:** src/components/LanguageSelector.tsx
- **Committed in:** 4bd717e

**2. [Rule 1 - Bug] EngineSelector showed internal value instead of display label**
- **Found during:** Task 3 (human verification checkpoint)
- **Issue:** `<SelectValue>` rendered "google" or "offline" instead of "Google Cloud (Online)" or "Kokoro v1.0 (Offline)"
- **Fix:** Replaced `<SelectValue>` with custom `<span>` using ENGINE_LABELS mapping, matching the pattern used by VoiceSelector
- **Files modified:** src/components/EngineSelector.tsx
- **Committed in:** e462715

**3. [Rule 1 - Bug] Play button and SpeedSelector left-aligned instead of right-aligned**
- **Found during:** Task 3 (human verification checkpoint)
- **Issue:** Controls row used `justify-start`, should be `justify-end` relative to text input
- **Fix:** Changed `justify-start` to `justify-end` on the controls flex container
- **Files modified:** src/App.tsx
- **Committed in:** a0b5245

---

**Total deviations:** 3 auto-fixed (3 bugs from verification)
**Impact on plan:** All fixes are visual alignment and display corrections. No scope creep.

## Issues Encountered
None beyond the verification feedback items.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Offline TTS engine fully integrated end-to-end (Rust backend + React frontend)
- Voice selection, quality warnings, error handling, and persistence all functional
- Ready for Phase 4 or additional language support

## Self-Check: PASSED

All 10 files verified present. All 5 commit hashes verified in git log.

---
*Phase: 03-offline-tts-engine*
*Completed: 2026-03-22*
