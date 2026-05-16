# Feature Research

**Domain:** TTS-based language learning desktop application
**Researched:** 2026-03-21
**Confidence:** MEDIUM-HIGH

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete or broken.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Text input with TTS playback | Core value proposition -- type text, hear pronunciation | LOW | Single text field + play button. Must feel instant (<500ms for cached, <2s for cloud). |
| Multi-language selection | Every TTS tool supports multiple languages; single-language is a non-starter | LOW | Dropdown/selector for target language. Start with 5-10 popular languages (EN, ES, FR, DE, JA, KO, ZH, PT, VI, TH). |
| Voice selection | Google TTS, Azure, ElevenLabs all offer multiple voices per language; users expect choice | MEDIUM | List available voices per engine+language combo. Show gender/style label. |
| Playback speed control | Speechify, NaturalReader, Voice Dream Reader all have this; learners need slow playback | LOW | Slider or discrete steps (0.5x, 0.75x, 1.0x, 1.25x, 1.5x). Critical for beginners hearing unfamiliar sounds. |
| Cloud TTS engine | Users expect high-quality neural voices as default | MEDIUM | Google Cloud TTS Neural2 or Azure Cognitive Services. Requires API key management. |
| Audio export (MP3) | Balabolka, NaturalReader, Speech Studio all export audio; users want to save for later practice | MEDIUM | Convert TTS output to MP3 file. Straightforward but needs encoding library. |
| Copy/paste friendly input | Users paste from textbooks, websites, dictionaries | LOW | Standard text input with paste support. Handle Unicode correctly for CJK, Arabic, Thai, etc. |
| Clean, minimal UI | TTS tools with cluttered UIs (Balabolka) lose to clean ones (Speechify); this is a utility, not a platform | MEDIUM | Single-purpose UI: input area, controls, output. No distractions. Desktop-native feel. |

### Differentiators (Competitive Advantage)

Features that set this product apart from Forvo, Speechify, NaturalReader, and online TTS tools.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Dual engine (cloud + local) | No competitor offers seamless cloud/local switching in a desktop app. Offline mode is rare and valuable for learners without reliable internet. | HIGH | Local engine (Piper, Coqui, or system TTS) as fallback/alternative. Engine selector in UI. Quality gap between cloud and local must be communicated clearly. |
| Audio caching with database | Eliminates repeated API calls for same text. Instant replay of previously heard phrases. Saves money. No competitor desktop tool does this transparently. | MEDIUM | SQLite or similar: hash(text + language + voice + speed) -> cached audio file. Show cache indicator in UI. |
| IPA phonetic transcription display | Forvo shows pronunciation but not IPA. Most TTS tools play audio only. Showing IPA alongside audio bridges hearing and reading. | MEDIUM | Use libraries like `ipa-dict` or API-based transcription. Quality varies by language -- excellent for English/French, limited for less-common languages. Flag coverage gaps. |
| Language detection with mismatch warning | No TTS tool validates that input text matches selected language before sending to engine. Prevents wasted API calls and confusing audio output. | MEDIUM | Local detection (fasttext, franc, or similar). Warn user: "This looks like Spanish but you selected French. Continue anyway?" |
| Lookup history with replay | Users frequently re-check the same words. History with one-click replay turns the app into a personal pronunciation dictionary. | LOW | Persist history in local DB. Show recent items. Search/filter history. One-click replay from cache. |
| Batch text processing | Paste a paragraph, get each sentence/phrase individually playable. Competitors require one phrase at a time. | MEDIUM | Split text by sentence boundaries. Display as clickable list. Play individual or sequential. |

### Anti-Features (Commonly Requested, Often Problematic)

Features that seem good but create problems for this type of product.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Speech recognition / pronunciation scoring | "Let me practice and get feedback" | Massive complexity (ASR + scoring model). Completely different domain from TTS. ELSA Speak, BoldVoice are dedicated products for this. Doubles scope. | Link to dedicated pronunciation feedback tools. Stay focused on TTS playback. |
| Built-in translation | "Translate and hear" | Scope creep into translation product territory. Google Translate already does this. Adds API cost, UI complexity, and maintenance burden. | Users can paste pre-translated text. Out of scope per PROJECT.md. |
| Flashcard / spaced repetition system | "Help me memorize vocabulary" | Anki, Quizlet own this space. Building SRS is a separate product. Dilutes core TTS value. | Export history to Anki-compatible format (CSV). Let dedicated SRS tools handle memorization. |
| AI conversation partner | "Let me practice speaking with AI" | Requires real-time ASR + LLM + TTS pipeline. Latency-sensitive. Completely different architecture. Products like Gliglish and TalkPal are dedicated to this. | Out of scope. This is a pronunciation reference tool, not a conversation simulator. |
| Gamification (badges, streaks, leaderboards) | "Make it fun and engaging" | Adds social/engagement layer complexity. Users of a pronunciation utility want quick answers, not gamification. Retention comes from utility, not dopamine loops. | Track usage stats simply (words looked up, time spent). No social features. |
| Real-time streaming TTS | "Stream audio as I type" | Adds WebSocket complexity, buffering logic, and latency management for minimal UX gain in a lookup tool. Users type, then press play. | Standard request-response TTS is fine. Typing triggers no audio; explicit play button triggers audio. |
| Voice cloning | "I want to hear MY voice in another language" | Ethical concerns, massive model complexity, cloud dependency. ElevenLabs' territory. | Offer diverse voice selection instead. |
| Mobile companion app | "Use on my phone too" | Splits development effort. Desktop-first per PROJECT.md. Mobile TTS apps already saturate the market. | Desktop only. Revisit mobile only after desktop is validated and successful. |

## Feature Dependencies

```
[Text Input + Language Selection]
    +-- requires --> [TTS Engine Integration (cloud)]
    |                   +-- enables --> [Audio Playback]
    |                   +-- enables --> [Audio Export (MP3)]
    |                   +-- enables --> [Audio Caching]
    |                                      +-- enables --> [History with Replay]
    |
    +-- requires --> [TTS Engine Integration (local)]
    |                   +-- enables --> [Offline Mode]
    |
    +-- enables --> [Language Detection + Mismatch Warning]

[Voice Selection]
    +-- requires --> [TTS Engine Integration] (must query available voices)

[Playback Speed Control]
    +-- requires --> [Audio Playback]

[IPA Display]
    +-- independent of --> [TTS Engine] (separate lookup pipeline)
    +-- enhances --> [Audio Playback] (show IPA alongside audio controls)

[Batch Text Processing]
    +-- requires --> [Text Input]
    +-- enhances --> [Audio Playback] (sentence-by-sentence navigation)
    +-- enhances --> [Audio Caching] (cache each segment individually)

[History with Replay]
    +-- requires --> [Audio Caching]
    +-- requires --> [Local Database]
```

### Dependency Notes

- **Audio Caching requires Local Database:** Cache lookup needs persistent storage mapping text+params to audio files.
- **History requires Audio Caching:** Replay from history only works if audio is cached; re-generating defeats the purpose.
- **Voice Selection requires Engine Integration:** Available voices depend on which engine is active and which language is selected.
- **IPA Display is independent of TTS:** IPA transcription uses different data sources (dictionaries, libraries) than audio generation. Can be built in parallel.
- **Batch Processing enhances Caching:** Each sentence segment should be cached individually for granular replay.
- **Local TTS Engine is independent of Cloud TTS:** Can be developed and tested separately. Quality expectations differ.

## MVP Definition

### Launch With (v1)

Minimum viable product -- validate that users want a desktop TTS pronunciation tool.

- [ ] Text input field with play button -- core interaction loop
- [ ] Cloud TTS engine (one provider, likely Google Cloud TTS) -- high-quality audio out of the box
- [ ] Multi-language selection (5-8 languages) -- enough to be useful
- [ ] Voice selection per language -- let users pick preferred voice
- [ ] Playback speed control -- essential for learners
- [ ] Audio caching with local database -- instant replay, reduced API cost
- [ ] Basic lookup history -- recent items list with replay

### Add After Validation (v1.x)

Features to add once core TTS loop is working and users confirm value.

- [ ] Local TTS engine (offline mode) -- add when cloud-only proves limiting for users
- [ ] IPA phonetic transcription -- add when core playback is solid; independent development track
- [ ] Audio export to MP3 -- add when users request saving audio
- [ ] Language detection + mismatch warning -- add when users report confusion from wrong-language input
- [ ] Batch text processing (paragraph splitting) -- add when users report wanting to work with longer texts

### Future Consideration (v2+)

Features to defer until product-market fit is established.

- [ ] Additional cloud TTS providers (Azure, ElevenLabs) -- only if Google quality is insufficient for certain languages
- [ ] Anki export from history -- only if users explicitly request SRS integration
- [ ] SSML pronunciation control -- advanced feature for power users drilling specific phonemes
- [ ] Keyboard shortcuts / global hotkey -- quality of life for power users
- [ ] Expanded language support (20+ languages) -- driven by user demand data

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Text input + TTS playback | HIGH | LOW | P1 |
| Multi-language selection | HIGH | LOW | P1 |
| Cloud TTS engine (Google) | HIGH | MEDIUM | P1 |
| Voice selection | HIGH | LOW | P1 |
| Playback speed control | HIGH | LOW | P1 |
| Audio caching + local DB | HIGH | MEDIUM | P1 |
| Basic lookup history | MEDIUM | LOW | P1 |
| Clean minimal UI | HIGH | MEDIUM | P1 |
| Local TTS engine (offline) | MEDIUM | HIGH | P2 |
| IPA transcription display | MEDIUM | MEDIUM | P2 |
| Audio export (MP3) | MEDIUM | LOW | P2 |
| Language detection warning | MEDIUM | MEDIUM | P2 |
| Batch text processing | MEDIUM | MEDIUM | P2 |
| Additional TTS providers | LOW | MEDIUM | P3 |
| SSML pronunciation control | LOW | MEDIUM | P3 |
| Anki export | LOW | LOW | P3 |
| Global hotkey | LOW | LOW | P3 |

**Priority key:**
- P1: Must have for launch
- P2: Should have, add when possible
- P3: Nice to have, future consideration

## Competitor Feature Analysis

| Feature | Forvo | Speechify / NaturalReader | Google Translate TTS | Online TTS (TTSMaker) | Our Approach |
|---------|-------|--------------------------|---------------------|-----------------------|--------------|
| Audio quality | Native speakers (best) | Neural TTS (good) | Neural TTS (good) | Varies | Cloud neural TTS + local fallback |
| Offline support | No | Limited | No | No | Yes (local TTS engine) |
| IPA display | No | No | No | No | Yes (differentiator) |
| Speed control | No | Yes | No | Yes | Yes |
| Audio export | No | Yes (paid) | No | Yes | Yes |
| Language detection | N/A | No | Auto-detect | No | Yes (with warning) |
| Audio caching | N/A | No | No | No | Yes (transparent, local) |
| History/replay | No | No | No | No | Yes |
| Voice selection | N/A (human) | Yes | Limited | Yes | Yes |
| Batch processing | No | Yes (documents) | No | Yes | Yes (sentence-level) |
| Desktop native | No (web) | Yes (Electron) | No (web) | No (web) | Yes |
| Cost | Free (ads) / paid | Subscription | Free | Free / paid | One-time or free (user pays own API key) |

## Sources

- [Preply - Best TTS Apps for Language Learning](https://preply.com/en/blog/the-best-text-to-speech-apps/)
- [DEV Community - TTS in 2026: Comparing 5 TTS APIs for Language Apps](https://dev.to/pocket_linguist/text-to-speech-in-2026-comparing-5-tts-apis-for-language-apps-606)
- [Inworld - Best TTS API for Language Learning](https://inworld.ai/resources/best-voice-ai-for-language-learning-apps)
- [Murf AI - Best Text to Speech Apps](https://murf.ai/blog/best-text-to-speech-apps)
- [BoldVoice - Best Pronunciation Apps 2025](https://www.boldvoice.com/blog/best-english-pronunciation-apps)
- [GetPronounce - Best English Pronunciation Apps 2025](https://www.getpronounce.com/blog/best-english-pronunciation-apps-2025)
- [Forvo - Pronunciation Dictionary](https://forvo.com/)
- [toPhonetics - IPA Transcription](https://tophonetics.com/)
- [MindInventory - Language Learning App Development](https://www.mindinventory.com/blog/how-to-build-language-learning-app/)
- [Reapmind - How to Build an AI-Powered Language Learning App](https://reapmind.com/how-to-build-an-ai-powered-language-learning-app-features-process-costs-2025-guide/)

---
*Feature research for: TTS language learning desktop application*
*Researched: 2026-03-21*
