---
phase: 01-desktop-shell-cloud-tts
plan: 02
subsystem: api
tags: [tauri, rust, reqwest, google-cloud-tts, ipc]

requires:
  - phase: 01-01
    provides: Tauri project scaffold with Cargo.toml dependencies (reqwest, base64, serde, tauri-plugin-secure-storage)
provides:
  - synthesize Tauri command returning binary audio via ipc::Response
  - test_api_key Tauri command for API key validation
  - Google Cloud TTS HTTP client module (tts::google)
  - AppState with shared reqwest::Client
affects: [01-03, 01-04]

tech-stack:
  added: []
  patterns: [tauri-async-command-with-managed-state, binary-ipc-response, x-goog-api-key-header-auth]

key-files:
  created:
    - src-tauri/src/state.rs
    - src-tauri/src/commands/mod.rs
    - src-tauri/src/commands/tts.rs
    - src-tauri/src/commands/settings.rs
    - src-tauri/src/tts/mod.rs
    - src-tauri/src/tts/google.rs
    - src-tauri/src/tts/types.rs
  modified:
    - src-tauri/src/lib.rs

key-decisions:
  - "Registered commands in lib.rs (not main.rs) to match existing Tauri scaffold pattern using tts_lib::run()"

patterns-established:
  - "Pattern: Tauri async commands with managed AppState containing shared reqwest::Client"
  - "Pattern: Binary audio returned via tauri::ipc::Response to avoid JSON number[] serialization"
  - "Pattern: Google Cloud TTS auth via X-Goog-Api-Key header (not query param)"

requirements-completed: [TTS-01]

duration: 1min
completed: 2026-03-22
---

# Phase 01 Plan 02: Rust TTS Backend Summary

**Google Cloud TTS integration via reqwest with synthesize and test_api_key Tauri commands returning binary audio through ipc::Response**

## Performance

- **Duration:** 1 min
- **Started:** 2026-03-22T08:44:49Z
- **Completed:** 2026-03-22T08:45:52Z
- **Tasks:** 1
- **Files modified:** 8

## Accomplishments
- Implemented Google Cloud TTS HTTP client with correct X-Goog-Api-Key header authentication
- Created synthesize command returning audio bytes via tauri::ipc::Response (avoids JSON number[] overhead)
- Created test_api_key command that validates API keys by sending a minimal synthesis request
- Established AppState pattern with shared reqwest::Client for connection pooling

## Task Commits

Each task was committed atomically:

1. **Task 1: Implement Rust backend -- TTS synthesize and test_api_key commands** - `aca4324` (feat)

## Files Created/Modified
- `src-tauri/src/state.rs` - AppState struct with shared reqwest::Client
- `src-tauri/src/tts/types.rs` - SynthesisRequest, SynthesisResponse, and related types for Google TTS API
- `src-tauri/src/tts/google.rs` - Google Cloud TTS HTTP client (synthesize_speech, test_key functions)
- `src-tauri/src/tts/mod.rs` - TTS module declaration
- `src-tauri/src/commands/tts.rs` - Tauri synthesize command with input validation
- `src-tauri/src/commands/settings.rs` - Tauri test_api_key command
- `src-tauri/src/commands/mod.rs` - Commands module declaration
- `src-tauri/src/lib.rs` - Updated with module declarations, AppState management, and command registration

## Decisions Made
- Registered commands in lib.rs rather than main.rs because the existing Tauri scaffold uses lib.rs with a `run()` function (supporting both desktop and mobile entry points)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Commands registered in lib.rs instead of main.rs**
- **Found during:** Task 1 (Rust backend implementation)
- **Issue:** Plan specified modifying main.rs for command registration, but the project scaffold uses lib.rs with `tts_lib::run()` -- main.rs only calls that function
- **Fix:** Added module declarations, managed state, and command handler registration in lib.rs instead
- **Files modified:** src-tauri/src/lib.rs
- **Verification:** cargo check passes
- **Committed in:** aca4324

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Necessary adaptation to match existing project structure. No scope creep.

## Issues Encountered
None

## Known Stubs
None - all functions are fully implemented with real Google Cloud TTS API integration.

## User Setup Required
None - no external service configuration required at this stage. API key is provided at runtime by the user via the frontend settings UI (Plan 03/04).

## Next Phase Readiness
- Rust backend is complete and ready for frontend integration (Plans 03-04)
- Frontend can invoke `synthesize` and `test_api_key` commands via Tauri IPC
- synthesize returns ArrayBuffer (binary audio) directly usable with Web Audio API

## Self-Check: PASSED

All 7 created files verified on disk. Task commit aca4324 verified in git log.

---
*Phase: 01-desktop-shell-cloud-tts*
*Completed: 2026-03-22*
