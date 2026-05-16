# Domain Pitfalls

**Domain:** TTS Language Learning Desktop App
**Researched:** 2026-03-21

## Critical Pitfalls

Mistakes that cause rewrites or major issues.

### Pitfall 1: Tauri Audio Playback Breaks Across Platforms

**What goes wrong:** Audio playback works perfectly in dev mode but fails silently or behaves differently in production builds. Tauri's webview-based audio has well-documented platform-specific failures: autoplay blocked on Windows without user interaction, no sound on Linux due to missing codec support in the system webview, incorrect playback speeds on macOS Safari-based webview.

**Why it happens:** Tauri uses the system's native webview (WebKit on macOS, WebView2 on Windows, WebKitGTK on Linux). Each has different audio codec support, autoplay policies, and security restrictions. Dev mode often uses a more permissive configuration than production.

**Consequences:** The core product is "type text, hear audio." If audio does not play, the app is literally useless. This is not a nice-to-have -- it is the entire value proposition.

**Prevention:**
- Do NOT rely on HTML5 `<audio>` tags or Web Audio API alone. Use a Rust-side audio playback library (rodio or kira) invoked via Tauri commands, bypassing webview audio entirely.
- Test production builds on all three platforms (macOS, Windows, Linux) in CI from the very first milestone.
- Build a "play audio from bytes" Tauri command early and use it as the sole audio playback path.

**Detection:** Audio works in `tauri dev` but not in `tauri build`. Audio works on your Mac but not on a teammate's Linux machine.

**Phase relevance:** Must be addressed in Phase 1 (MVP). Do not defer. Choose the Rust-side audio path from day one.

**Confidence:** HIGH -- multiple GitHub issues confirm this pattern ([#9968](https://github.com/tauri-apps/tauri/issues/9968), [#6834](https://github.com/tauri-apps/tauri/issues/6834), [#9326](https://github.com/tauri-apps/tauri/issues/9326), [#4624](https://github.com/tauri-apps/tauri/issues/4624)).

---

### Pitfall 2: Language Detection Fails on Short Text (Single Words)

**What goes wrong:** Language detection libraries return wrong results or low-confidence guesses for single words or very short phrases -- which is exactly what language learners type most often.

**Why it happens:** Language detection uses statistical n-gram models trained on character frequency distributions. Single words and short phrases have too few n-grams for reliable classification. The problem worsens as the number of candidate languages increases. A word like "pain" is valid in both English and French. "Die" is English and German. Cognates and loanwords are everywhere.

**Consequences:** The app warns the user "this text doesn't match your selected language" incorrectly, or silently sends the wrong language code to the TTS engine, producing garbled pronunciation. For a pronunciation learning app, this actively teaches wrong information.

**Prevention:**
- Use lingua-rs (Rust) which is specifically designed for short text detection and outperforms alternatives like CLD2 and langdetect on short input. It uses higher-order n-grams (up to 5-grams) specifically for short text accuracy.
- Set a confidence threshold. Below that threshold, trust the user's language selection instead of overriding it. Language detection should be a "sanity check hint," not a gate.
- For single words (under ~3 characters), skip detection entirely and trust user's language setting.
- Allow the user to dismiss/override detection warnings easily.

**Detection:** Test with single common words in your target languages. If detection accuracy is below 70% for single words, the implementation needs adjustment.

**Phase relevance:** Phase 2 or 3. Do not block MVP on language detection. Ship with manual language selection first, add detection as enhancement.

**Confidence:** HIGH -- lingua-rs documentation explicitly benchmarks short-text accuracy against competitors. The problem is well-documented in NLP literature.

---

### Pitfall 3: Cloud TTS Costs Spiral Without Caching Strategy

**What goes wrong:** API costs grow unexpectedly because the same text gets synthesized repeatedly. Language learners practice the same words and phrases over and over -- that is literally how learning works. Without caching, every replay is a fresh API call.

**Why it happens:** Teams build the TTS integration first and add caching "later." But by the time caching ships, usage patterns are established, and cost has already accumulated. Also, cache key design is wrong: developers forget that the same text with different voice, speed, or language settings produces different audio.

**Consequences:** At Google Cloud TTS WaveNet pricing ($16/1M characters after free tier), a user practicing 100 unique phrases at 50 characters each, replaying each 10 times daily, generates 50,000 characters/day. Without caching, that is 1.5M characters/month per active user. With caching, it is 5,000 characters/month. That is a 300x cost difference.

**Prevention:**
- Build caching into the TTS service layer from day one, not as a separate feature.
- Cache key must include: normalized text + language code + voice ID + speed setting. Changing any parameter means a new cache entry.
- Use SQLite for cache storage: TTS audio clips are typically 10-100KB. SQLite is 35% faster than filesystem for blobs under 100KB and uses 20% less disk space.
- Implement cache-first architecture: check cache -> return if hit -> call API if miss -> store result -> return.
- Add a cache size limit with LRU eviction to prevent unbounded disk growth.

**Detection:** Monitor API call counts vs. unique text counts. If the ratio is significantly above 1.0, caching is not working.

**Phase relevance:** Must be designed into Phase 1 architecture. The cache layer should exist before the cloud TTS integration, not after.

**Confidence:** HIGH -- pricing data from official Google Cloud and Azure documentation. SQLite blob performance from official SQLite benchmarks.

---

### Pitfall 4: Local TTS Quality Gap Destroys Trust

**What goes wrong:** Users try the local/offline TTS engine, hear robotic or inaccurate pronunciation, and conclude the app is unreliable -- even though the cloud engine sounds great. The quality gap between cloud neural TTS and local TTS is jarring enough to undermine trust in the entire product.

**Why it happens:** eSpeak-NG (the most widely available local engine) produces robotic speech that is adequate for accessibility but unacceptable for pronunciation learning. Piper (neural, local) is much better but has uneven quality across languages -- some language models are excellent, others are mediocre. Developers test with English (which has the best models) and assume other languages will be similar.

**Consequences:** For a language learning app, TTS quality IS the product. If the local engine mispronounces words or sounds unnatural, users learn wrong pronunciation. This is worse than having no offline mode at all, because it actively misinforms.

**Prevention:**
- Use Piper as the local engine, NOT eSpeak-NG alone. eSpeak-NG is acceptable only as a phonemizer backend for Piper.
- Audit Piper voice model quality for each target language BEFORE promising that language in offline mode. Some languages have high-quality models, others do not.
- Display a clear quality indicator in the UI: "Cloud (high quality)" vs "Local (offline)". Set expectations explicitly.
- For languages where Piper has no good model, disable offline mode for that language rather than shipping a bad experience.
- Bundle only the voice models for languages the user actually selects -- Piper models are 60-100MB each.

**Detection:** Have a native speaker listen to 20 common phrases in each target language from the local engine. If more than 2 pronunciations are noticeably wrong, that language is not ready for offline mode.

**Phase relevance:** Phase 2 (offline/local engine). Do cloud-only MVP first. Add local engine only after validating which languages have acceptable Piper models.

**Confidence:** MEDIUM -- Piper quality varies by language model. Tested primarily via documentation and community reports, not first-hand benchmarks.

---

### Pitfall 5: IPA Display Is Harder Than It Looks

**What goes wrong:** The app shows IPA transcriptions that are wrong, incomplete, or inconsistent with what the TTS engine actually pronounces. Users see one pronunciation in IPA but hear something different from the audio.

**Why it happens:** IPA transcription and TTS synthesis are two completely separate systems with different linguistic models. The IPA library might transcribe "schedule" as /SKEdZul/ (American) while the selected TTS voice pronounces it /SEdjul/ (British). There is no standard API that returns "this is exactly what I pronounced in IPA." Additionally, free IPA libraries often lack coverage for non-European languages or produce broad transcriptions that miss important phonemic distinctions.

**Consequences:** Contradictory information (IPA says one thing, audio says another) confuses learners and destroys credibility.

**Prevention:**
- Treat IPA display as a Phase 3+ feature, not MVP. It requires significant per-language validation.
- If implementing IPA, tie it to the specific voice/engine being used, not as an independent transcription.
- Use espeak-ng's phoneme output (which Piper also uses internally) for local TTS IPA -- this guarantees consistency between what is displayed and what is spoken.
- For cloud TTS, either omit IPA or clearly label it as "approximate transcription."
- Start with languages that have well-supported IPA libraries (English, Spanish, French, German) before expanding.

**Detection:** Compare IPA transcription output with actual audio pronunciation for 50 common words per language. Any systematic mismatches indicate the IPA source and TTS engine are misaligned.

**Phase relevance:** Phase 3 or later. Explicitly defer from MVP. The audio IS the pronunciation guide; IPA is supplementary.

**Confidence:** MEDIUM -- based on documented challenges with IPA-TTS alignment and the failed multilingual IPA experiment documented by clehaxze.

## Moderate Pitfalls

### Pitfall 6: Bundling Piper Models Bloats App Size

**What goes wrong:** Each Piper voice model is 60-100MB. Bundling even 5 languages means 300-500MB in the installer. Users on slow connections abandon the download. App store size limits may be hit.

**Prevention:**
- Do NOT bundle voice models in the installer. Download them on-demand when the user selects a language for offline use.
- Show download progress and size estimate before downloading a model.
- Store models in the app's data directory, not the app bundle.
- Tauri v2 already has larger binaries than v1 (~6MB vs ~3MB base). Every additional megabyte matters more.

**Phase relevance:** Phase 2 (local TTS). Design the model download system before adding offline support.

### Pitfall 7: Cache Key Collisions Serve Wrong Audio

**What goes wrong:** Two different inputs map to the same cache key, causing the app to play the wrong audio. Example: caching by text alone without including language code -- "chat" in English vs "chat" in French are completely different pronunciations.

**Prevention:**
- Cache key = hash(normalized_text + language + voice_id + speed). All four components are required.
- Normalize text before hashing: trim whitespace, normalize unicode (NFC form), lowercase for cache purposes.
- Use content-addressable storage: SHA-256 hash of the key components as the cache entry identifier.
- Write tests that specifically verify: same text, different language = different cache entries.

**Phase relevance:** Phase 1 cache design. Get this right before storing any audio.

### Pitfall 8: Speed Adjustment Distorts Pronunciation

**What goes wrong:** Implementing speed control by simply changing audio playback rate (pitch-shifting the audio) rather than asking the TTS engine to generate at a different rate. Slowed-down audio sounds deep and distorted. Sped-up audio sounds chipmunk-like. Neither is useful for learning pronunciation.

**Prevention:**
- Use the TTS engine's native speed/rate parameter (SSML `<prosody rate="slow">` for cloud, or Piper's `length_scale` parameter for local). This produces naturally-paced speech at different speeds.
- NEVER use client-side audio playback speed manipulation as the primary speed control.
- Offer discrete speed options (0.5x, 0.75x, 1.0x, 1.25x) rather than a continuous slider -- each is a separate cached audio file.
- Note: different speed = different cache entry. Pre-generate common speeds to avoid cache misses.

**Phase relevance:** Phase 1 MVP if speed control is included. Must be designed correctly from the start.

### Pitfall 9: No Graceful Cloud-to-Local Fallback

**What goes wrong:** When the internet drops, the app shows an error instead of falling back to the local TTS engine. Or worse, it falls back silently to a much lower quality engine without telling the user.

**Prevention:**
- Implement an explicit fallback chain: cloud TTS -> local TTS -> cached audio -> error.
- Always indicate which engine produced the current audio (small label or icon).
- Pre-cache the most common phrases locally so there is always something to play.
- Set reasonable timeouts for cloud API calls (2-3 seconds, not 30 seconds default).

**Phase relevance:** Phase 2 when dual-engine is implemented.

### Pitfall 10: History Storage Grows Without Bounds

**What goes wrong:** Storing every single text+audio pair in history forever. After months of use, the database grows to gigabytes, the app slows down, and disk space complaints appear.

**Prevention:**
- Set a default history limit (e.g., last 1000 entries or last 30 days).
- Separate history metadata (text, language, timestamp) from audio blobs. Keep history metadata longer, evict audio blobs more aggressively.
- Implement a "clear history" and "export history" feature.
- Use SQLite WAL mode for better concurrent read/write performance as the database grows.

**Phase relevance:** Phase 1 database schema design. Plan for eviction from the start even if you implement it later.

## Minor Pitfalls

### Pitfall 11: Unicode Text Handling Edge Cases

**What goes wrong:** CJK characters, RTL scripts (Arabic, Hebrew), combining diacritics, and emoji break text display, language detection, or TTS input.

**Prevention:** Normalize all input text to NFC Unicode form before processing. Test with real text in target languages including Vietnamese (heavy diacritics), Arabic (RTL), Thai (no word boundaries), and CJK. Use the unicode-segmentation crate for proper text handling in Rust.

### Pitfall 12: SSML Support Assumptions

**What goes wrong:** Assuming all cloud TTS APIs support the same SSML tags. Google, Azure, and AWS each support different SSML subsets. Code written for one API's SSML breaks on another.

**Prevention:** Abstract TTS API calls behind a provider interface. Validate SSML support per provider. Use only common SSML tags in shared code, with provider-specific extensions isolated.

### Pitfall 13: Cross-Platform Keyboard Shortcuts and Text Input

**What goes wrong:** Input methods for non-Latin scripts (Chinese IME, Japanese IME, Korean IME) behave differently across platforms. Keyboard shortcuts conflict with system-level shortcuts on different OSes.

**Prevention:** Test text input with actual IME input methods on each platform. Do not intercept keyboard events that might conflict with IME composition. Use Tauri's built-in shortcut system rather than custom keyboard listeners.

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| Phase 1: MVP (cloud TTS + basic UI) | Audio playback fails in production build (Pitfall 1) | Use Rust-side audio from day one, test production builds immediately |
| Phase 1: MVP (caching) | Cache key missing language/voice component (Pitfall 7) | Design composite cache key schema before writing any cache code |
| Phase 1: MVP (speed control) | Speed via playback rate distortion (Pitfall 8) | Use TTS engine native rate parameter, not audio manipulation |
| Phase 2: Dual engine | Local TTS quality gap (Pitfall 4) | Audit Piper models per language before enabling offline |
| Phase 2: Dual engine | App size from bundled models (Pitfall 6) | On-demand model download, not bundled |
| Phase 2: Dual engine | No fallback strategy (Pitfall 9) | Design fallback chain explicitly |
| Phase 2: Language detection | Short text detection failure (Pitfall 2) | Use lingua-rs, trust user selection below confidence threshold |
| Phase 3: IPA display | IPA/audio mismatch (Pitfall 5) | Derive IPA from same phonemizer the TTS uses |
| Phase 3: History/export | Unbounded storage (Pitfall 10) | Design eviction policy into schema from Phase 1 |

## Sources

- [Tauri audio autoplay bug - Windows](https://github.com/tauri-apps/tauri/issues/9968)
- [Tauri audio not working on Linux](https://github.com/tauri-apps/tauri/issues/6834)
- [Tauri cannot play MP3](https://github.com/tauri-apps/tauri/issues/9326)
- [Tauri no sound on Windows](https://github.com/tauri-apps/tauri/issues/4624)
- [Tauri v2 bundle size increase](https://github.com/tauri-apps/tauri/issues/12820)
- [Tauri v2 app size documentation](https://v2.tauri.app/concept/size/)
- [lingua-rs - short text language detection](https://github.com/pemistahl/lingua-rs)
- [Language identification for short texts - review](https://medium.com/besedo-engineering/language-identification-for-very-short-texts-a-review-c9f2756773ad)
- [SQLite 35% faster than filesystem for small blobs](https://sqlite.org/fasterthanfs.html)
- [SQLite internal vs external blobs](https://sqlite.org/intern-v-extern-blob.html)
- [Google Cloud TTS pricing](https://cloud.google.com/text-to-speech/pricing)
- [Piper TTS - GitHub](https://github.com/rhasspy/piper)
- [Failed multilingual TTS via IPA](https://clehaxze.tw/gemlog/2023/08-16-failed-attempt-at-free-multilingual-tts-by-abusing-ipa.gmi)
- [TTS common pronunciation issues](https://murf.ai/blog/text-to-speech-voice-generation-common-issues-and-solutions)
- [TTS APIs comparison for language apps 2026](https://dev.to/pocket_linguist/text-to-speech-in-2026-comparing-5-tts-apis-for-language-apps-606)
