# Requirements: TTS Language Learning App

**Defined:** 2026-03-21
**Core Value:** Nguoi hoc ngoai ngu co the nghe chinh xac cach phat am cua bat ky tu, cau hay doan van ban nao

## v1 Requirements

Requirements for MVP release. Validate core TTS loop with dual engine.

### Core TTS

- [x] **TTS-01**: User can enter text (word, sentence, or paragraph) and hear it spoken aloud
- [ ] **TTS-02**: User can select target language from supported list (5-10 languages)
- [x] **TTS-03**: User can switch between cloud TTS engine (Google Cloud TTS) and local TTS engine (Piper/sherpa-onnx)
- [x] **TTS-04**: Local TTS engine works fully offline without internet connection
- [ ] **TTS-05**: User can select voice (male/female, accent) when engine supports multiple voices for the selected language

### Playback Controls

- [ ] **PLAY-01**: User can adjust playback speed (0.5x, 0.75x, 1.0x, 1.25x, 1.5x)
- [ ] **PLAY-02**: User can replay the same audio without re-generating
- [ ] **PLAY-03**: User can stop playback mid-sentence

### UI

- [ ] **UI-01**: Clean, minimal desktop UI with text input area, language selector, engine selector, voice selector, and playback controls
- [x] **UI-02**: App runs as native desktop application (cross-platform: macOS, Windows, Linux)
- [ ] **UI-03**: Unicode text input works correctly for all supported languages (CJK, Arabic, Thai, etc.)

## v2 Requirements

Deferred to after MVP validation. Tracked but not in current roadmap.

### Audio Management

- **AUDIO-01**: Audio caching — database mapping text+params to audio files, instant replay from cache
- **AUDIO-02**: Export audio as MP3 file for offline listening

### Language Intelligence

- **LANG-01**: Local language detection validates text matches selected language, warns if mismatch
- **LANG-02**: IPA phonetic transcription displayed alongside audio playback

### User Data

- **DATA-01**: Lookup history — view and replay previously converted text
- **DATA-02**: Search and filter history entries

### Enhanced TTS

- **ETTS-01**: Batch text processing — split paragraph into sentences, play individually
- **ETTS-02**: Additional cloud TTS providers (Azure, ElevenLabs)

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Speech recognition / pronunciation scoring | Entirely different domain (ASR). ELSA Speak, BoldVoice are dedicated products |
| Translation | Google Translate already does this. Users can paste pre-translated text |
| Flashcard / spaced repetition | Anki, Quizlet own this space. Separate product |
| AI conversation partner | Requires ASR + LLM + TTS pipeline. Different architecture |
| Gamification (badges, streaks) | Utility app, not engagement platform |
| Real-time streaming TTS | Minimal UX gain for lookup tool. Standard request-response is fine |
| Voice cloning | Ethical concerns, massive complexity. ElevenLabs' territory |
| Mobile app | Desktop-first per project scope |
| Web app | Desktop-only |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| TTS-01 | Phase 1 | Complete |
| TTS-02 | Phase 1 | Pending |
| TTS-03 | Phase 3 | Complete |
| TTS-04 | Phase 3 | Complete |
| TTS-05 | Phase 2 | Pending |
| PLAY-01 | Phase 2 | Pending |
| PLAY-02 | Phase 2 | Pending |
| PLAY-03 | Phase 2 | Pending |
| UI-01 | Phase 1 | Pending |
| UI-02 | Phase 1 | Complete |
| UI-03 | Phase 1 | Pending |

**Coverage:**
- v1 requirements: 11 total
- Mapped to phases: 11
- Unmapped: 0

---
*Requirements defined: 2026-03-21*
*Last updated: 2026-03-21 after roadmap creation*
