# Roadmap: TTS Language Learning App

## Overview

This roadmap delivers a desktop TTS pronunciation tool in three phases. Phase 1 establishes the Tauri desktop shell and core cloud TTS loop -- users can type text, select a language, and hear it spoken. Phase 2 adds full playback controls (speed adjustment, replay, stop) and voice selection within languages. Phase 3 integrates the local/offline TTS engine so users can switch between cloud and local, with local working fully offline.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Desktop Shell + Cloud TTS Loop** - Tauri app with text input, language selection, and cloud TTS playback
- [ ] **Phase 2: Playback Controls + Voice Selection** - Speed adjustment, replay, stop, and per-language voice selection
- [ ] **Phase 3: Offline TTS Engine** - Local engine integration with cloud/local switching and full offline support

## Phase Details

### Phase 1: Desktop Shell + Cloud TTS Loop
**Goal**: Users can type text in any supported language and hear it spoken via cloud TTS in a native desktop app
**Depends on**: Nothing (first phase)
**Requirements**: TTS-01, TTS-02, UI-01, UI-02, UI-03
**Success Criteria** (what must be TRUE):
  1. User can type a word, sentence, or paragraph into a text input area and hear it spoken aloud via Google Cloud TTS
  2. User can select a target language from a list of 5-10 supported languages, and audio is synthesized in that language
  3. App launches as a native desktop window on macOS (cross-platform builds for Windows/Linux verified in CI or manual test)
  4. User can enter Unicode text in CJK, Arabic, Thai, and other non-Latin scripts and hear correct pronunciation
  5. UI displays a clean, minimal layout with text input area, language selector, and a play button
**Plans**: 4 plans

Plans:
- [x] 01-01-PLAN.md -- Scaffold Tauri 2 + React project with all dependencies and configuration
- [x] 01-02-PLAN.md -- Implement Rust backend TTS commands (synthesize, test_api_key)
- [ ] 01-03-PLAN.md -- Build frontend UI components, state management, hooks, and App layout
- [ ] 01-04-PLAN.md -- Add unit tests and verify full TTS loop end-to-end

### Phase 2: Playback Controls + Voice Selection
**Goal**: Users have full control over how audio is played back, including speed, replay, stop, and which voice speaks
**Depends on**: Phase 1
**Requirements**: TTS-05, PLAY-01, PLAY-02, PLAY-03
**Success Criteria** (what must be TRUE):
  1. User can adjust playback speed to 0.5x, 0.75x, 1.0x, 1.25x, or 1.5x and hear the difference in speech rate
  2. User can replay the last generated audio without waiting for re-synthesis
  3. User can stop audio playback mid-sentence and it stops immediately
  4. User can choose from available voices (male/female, accents) for the selected language when the engine offers multiple options
**Plans**: TBD

Plans:
- [ ] 02-01: TBD
- [ ] 02-02: TBD

### Phase 3: Offline TTS Engine
**Goal**: Users can use TTS fully offline by switching to a local engine, with no internet required
**Depends on**: Phase 2
**Requirements**: TTS-03, TTS-04
**Success Criteria** (what must be TRUE):
  1. User can switch between cloud TTS and local TTS engine via a visible engine selector in the UI
  2. With local engine selected, user can synthesize and hear speech with no internet connection
  3. Audio quality from local engine is acceptable for supported languages (clear, intelligible pronunciation)
**Plans**: 2 plans

Plans:
- [x] 03-01-PLAN.md -- Integrate sherpa-onnx Kokoro engine in Rust backend with model bundling
- [x] 03-02-PLAN.md -- Wire frontend offline voices, quality warnings, error handling, engine persistence

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Desktop Shell + Cloud TTS Loop | 0/4 | Not started | - |
| 2. Playback Controls + Voice Selection | 0/2 | Not started | - |
| 3. Offline TTS Engine | 0/2 | Not started | - |

### Phase 4: Parallel text chunking for offline TTS speed

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 3
**Plans:** 3/3 plans complete

Plans:
- [x] TBD (run /gsd:plan-phase 4 to break down) (completed 2026-03-22)
