---
phase: 01-desktop-shell-cloud-tts
verified: 2026-03-23T02:10:00Z
status: gaps_found
score: 3/5 success criteria verified
gaps:
  - truth: "User can select a target language from a list of 5-10 supported languages, and audio is synthesized in that language"
    status: failed
    reason: "LANGUAGES array in src/lib/languages.ts contains only 2 entries (English and Japanese). Both TTS-02 in REQUIREMENTS.md and Success Criterion 2 in ROADMAP.md explicitly require 5-10 supported languages."
    artifacts:
      - path: "src/lib/languages.ts"
        issue: "Only 2 languages defined (en, ja). Requirement specifies 5-10."
    missing:
      - "Add at least 3 more LanguageConfig entries (e.g. zh, ko, fr, de, es) to LANGUAGES array in src/lib/languages.ts"
      - "Ensure each entry has a valid googleLanguageCode and defaultVoice (Neural2 or Wavenet)"
  - truth: "User can type a word, sentence, or paragraph into a text input area and hear it spoken aloud via Google Cloud TTS"
    status: partial
    reason: "The TTS pipeline is fully implemented, but appStore.ts defaults selectedLanguage to 'en-US' while getLanguage() searches by code field ('en', 'ja'). On first launch, getLanguage('en-US') returns undefined, causing useTts to show 'Please select a language.' toast and refuse to synthesize. The user must manually pick from the dropdown before TTS works."
    artifacts:
      - path: "src/stores/appStore.ts"
        issue: "Line 37: selectedLanguage defaults to 'en-US' but language codes in languages.ts are 'en' and 'ja' — not 'en-US'."
    missing:
      - "Change default selectedLanguage from 'en-US' to 'en' in appStore.ts initial state"
human_verification:
  - test: "Verify full TTS loop on fresh install"
    expected: "Type text, click Play without touching language selector — should synthesize in English immediately"
    why_human: "Requires running the app with no persisted Zustand state (localStorage cleared) to confirm the default language bug is present or fixed"
  - test: "Verify UI layout matches UI-01 requirement"
    expected: "Clean, minimal desktop UI with text input area, language selector, engine selector, voice selector, and playback controls all visible and functional"
    why_human: "Visual inspection required — code has all components but layout quality and usability are subjective"
---

# Phase 1: Desktop Shell + Cloud TTS Loop Verification Report

**Phase Goal:** Users can type text in any supported language and hear it spoken via cloud TTS in a native desktop app
**Verified:** 2026-03-23T02:10:00Z
**Status:** gaps_found
**Re-verification:** No — initial structured verification (prior file had no frontmatter)

## Goal Achievement

### Observable Truths (from ROADMAP.md Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | User can type text and hear it spoken via Google Cloud TTS | PARTIAL | Pipeline fully wired but `selectedLanguage` defaults to `"en-US"` while `getLanguage()` keys on `"en"` — first-launch TTS fails with "Please select a language." |
| 2 | User can select from 5-10 supported languages | FAILED | Only 2 languages in `src/lib/languages.ts` (en, ja). Requirement states 5-10. |
| 3 | App launches as native desktop window on macOS | VERIFIED | Tauri 2 scaffold confirmed. `cargo check` passes (0.21s, already compiled). Window 1024x768, min 400x500. |
| 4 | User can enter Unicode text (CJK, etc.) and hear correct pronunciation | VERIFIED | React Textarea handles arbitrary UTF-8. Japanese (`ja-JP-Neural2-B`) is wired. Human-verified per 01-04-SUMMARY. |
| 5 | UI displays clean minimal layout with text input, language selector, play button | VERIFIED | App.tsx: LanguageSelector, TextInput, PlayButton, SpeedSelector, EngineSelector, VoiceSelector all rendered. shadcn components used throughout. |

**Score:** 3/5 success criteria verified (2 failed/partial)

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src-tauri/Cargo.toml` | Rust deps including reqwest | VERIFIED | Has reqwest 0.11, base64, tokio, serde, tauri-plugin-secure-storage, sherpa-onnx |
| `src-tauri/tauri.conf.json` | Window 1024x768, identifier | VERIFIED | width:1024, height:768, minWidth:400, minHeight:500, identifier:"com.tts.app" |
| `src-tauri/capabilities/default.json` | secure-storage permission | VERIFIED | Includes "secure-storage:default" |
| `package.json` | zustand, sonner deps | VERIFIED | zustand 5.0.12, sonner 2.0.7, tauri-plugin-secure-storage 1.4.0 |
| `src-tauri/src/commands/tts.rs` | synthesize Tauri command | VERIFIED | Implements synthesize, synthesize_streaming, stop_synthesis, get_voices |
| `src-tauri/src/commands/settings.rs` | test_api_key Tauri command | VERIFIED | Delegates to google::test_key |
| `src-tauri/src/tts/google.rs` | Google Cloud TTS HTTP client | VERIFIED | POSTs to googleapis.com/v1/text:synthesize with X-Goog-Api-Key header, base64 decodes response |
| `src-tauri/src/state.rs` | AppState with reqwest::Client | VERIFIED | Struct with http_client: reqwest::Client |
| `src/lib/languages.ts` | Config-driven language list EN + JA | STUB | Only 2 entries. Requirement and success criterion specify 5-10 languages. |
| `src/stores/appStore.ts` | Zustand store for app state | PARTIAL | Fully implemented but defaults selectedLanguage to "en-US" which is incompatible with getLanguage() lookup |
| `src/hooks/useTts.ts` | TTS invoke + audio playback hook | VERIFIED | Full state machine, synthesize invoke, playAudio call, error handling |
| `src/hooks/useSettings.ts` | API key CRUD via secure-storage | VERIFIED | Uses tauri-plugin-secure-storage.secureStorage.getItem/setItem/removeItem |
| `src/components/PlayButton.tsx` | Play/Stop/Loading toggle | VERIFIED | Three states with icons, spinner, aria-labels, calls useTts.handlePlay |
| `src/components/SettingsDialog.tsx` | Settings modal with API key mgmt | VERIFIED | Test/Save/Remove with inline confirm, toast notifications |
| `src/App.tsx` | Main app layout wiring all components | VERIFIED | Renders all components including LanguageSelector, TextInput, PlayButton, SettingsDialog, ApiKeyPrompt, Toaster |
| `vitest.config.ts` | Vitest test config | VERIFIED | jsdom environment, path alias @/* resolved |
| `src/lib/languages.test.ts` | Language config unit tests | VERIFIED | 7 tests, all pass |
| `src/stores/appStore.test.ts` | Zustand store unit tests | VERIFIED | 13 tests (expanded beyond plan), all pass |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `src/hooks/useTts.ts` | `src/lib/tauri.ts` | `invoke('synthesize')` | WIRED | Line 126: `await synthesize(text, lang.googleLanguageCode, currentVoice, apiKey, engine)` |
| `src/hooks/useTts.ts` | `src/lib/audio.ts` | `playAudio()` call | WIRED | Line 135: `await playAudio(audioBytes, cacheKey, currentSpeed)` |
| `src/components/PlayButton.tsx` | `src/stores/appStore.ts` | `useAppStore` hook | WIRED | Line 16: `const playbackState = useAppStore((s) => s.playbackState)` |
| `src/App.tsx` | `src/components/LanguageSelector.tsx` | component composition | WIRED | Line 3 import + line 37 `<LanguageSelector />` |
| `src-tauri/src/lib.rs` | `src-tauri/src/commands/tts.rs` | `generate_handler!` macro | WIRED | `commands::tts::synthesize, commands::tts::synthesize_streaming, commands::tts::stop_synthesis, commands::tts::get_voices` |
| `src-tauri/src/commands/tts.rs` | `src-tauri/src/tts/google.rs` | function call | WIRED | `google::synthesize_speech(&state.http_client, &api_key, &text, &language_code, &voice_name)` |
| `vitest.config.ts` | `package.json` | test script | WIRED | package.json scripts.test = "vitest run --reporter=verbose" |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| TTS-01 | 01-02, 01-04 | User can enter text and hear it spoken | SATISFIED | synthesize Rust command + useTts hook + PlayButton fully wired. 32 unit tests pass. Human verified per 01-04-SUMMARY. |
| TTS-02 | 01-03 | User can select target language (5-10 languages) | BLOCKED | Only 2 languages in LANGUAGES array. Requirement specifies 5-10. Also default "en-US" mismatch breaks initial play. |
| UI-01 | 01-03 | Clean minimal desktop UI with all controls | NEEDS HUMAN | Components all exist and are wired (LanguageSelector, TextInput, PlayButton, EngineSelector, VoiceSelector, SpeedSelector). Visual quality requires human inspection. |
| UI-02 | 01-01 | Native desktop application | SATISFIED | Tauri 2 shell. cargo check passes. Window configured. |
| UI-03 | 01-03 | Unicode text input for all scripts | SATISFIED | React Textarea accepts arbitrary UTF-8. Japanese input human-verified. |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `src/stores/appStore.ts` | 37 | `selectedLanguage: "en-US"` default while codes are `"en"/"ja"` | Blocker | `getLanguage("en-US")` returns `undefined` on first launch, blocking TTS synthesis |
| `src/lib/languages.ts` | 9-24 | Only 2 LANGUAGES entries vs required 5-10 | Blocker | TTS-02 requirement and ROADMAP Success Criterion 2 not met |

### Human Verification Required

#### 1. First-launch TTS behavior

**Test:** Clear localStorage (or use a fresh profile), launch app, type "Hello world", click Play without touching the language dropdown.
**Expected:** Should synthesize English speech immediately. Currently expected to fail with "Please select a language." toast due to `"en-US"` default.
**Why human:** Requires running the app with no persisted Zustand state to reproduce the fresh-install path.

#### 2. UI-01 visual quality check

**Test:** Launch app, inspect the overall layout: text input area, language selector, engine selector, voice selector, playback controls.
**Expected:** Clean, minimal desktop layout per UI-01 requirement — controls are clearly labeled, appropriately sized, and usable.
**Why human:** Visual design quality and usability cannot be verified programmatically.

### Gaps Summary

Two gaps block Phase 1 goal achievement:

**Gap 1 — Language count (TTS-02, Success Criterion 2).** `src/lib/languages.ts` provides only English and Japanese. Both the REQUIREMENTS.md definition of TTS-02 and the ROADMAP success criterion explicitly specify 5-10 supported languages. This is a content gap, not a wiring gap — the infrastructure supports N languages; the config just needs entries added.

**Gap 2 — Default language mismatch (Success Criterion 1).** The Zustand store initializes `selectedLanguage` to `"en-US"`, but `getLanguage()` matches on the `code` field (`"en"`, `"ja"`). Since `persist` middleware saves this value to localStorage, a returning user who previously selected "English" from the dropdown is unaffected. However, a fresh install (or cleared storage) starts with `"en-US"`, which `getLanguage()` cannot resolve, causing every Play press to show "Please select a language." error toast. This is a one-line fix in appStore.ts (change default from `"en-US"` to `"en"`).

**Root cause linkage:** Both gaps share a common concern — language configuration completeness. Fixing the default language is a trivial one-line fix. Expanding to 5-10 languages requires adding entries to languages.ts.

---

_Verified: 2026-03-23T02:10:00Z_
_Verifier: Claude (gsd-verifier)_
