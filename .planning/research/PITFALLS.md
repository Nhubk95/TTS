# Pitfalls Research — Adding Supertonic TTS Engine (v1.1 Milestone)

**Domain:** Multi-engine on-device TTS integration into existing Tauri desktop app
**Researched:** 2026-05-16
**Confidence:** HIGH (primary risks well-documented in upstream issues and ecosystem)
**Scope:** Pitfalls specific to ADDING Supertonic alongside the existing Kokoro (sherpa-onnx) + Google Cloud engines. Does NOT re-cover generic TTS-app pitfalls already in `research/research/PITFALLS.md`.

---

## TL;DR Decision Pivot

**The single most important finding:** Supertonic is already integrated into **sherpa-onnx v1.12.29+** (current npm `sherpa-onnx@1.13.2`, published ~3 days before this research). Examples exist in `nodejs-addon-examples/test_tts_non_streaming_supertonic_en*.js`. This means **the integration path is "add a second sherpa-onnx model config" — NOT "bring in a separate ONNX Runtime + Supertonic native binding"**.

This pivot eliminates ~60% of the integration risks the original framing assumed (no second ONNX Runtime, no DLL hell, no separate dylib bundling, no second native addon — sherpa-onnx already ships everything needed). The remaining pitfalls are concentrated around: model bundling/download UX, JA quality measurement, voice-character bias in comparison, and sherpa-onnx instance-reuse bugs.

**Blocker check:**
- License: BigScience Open RAIL-M (model) + MIT (sample code). Commercial closed-source distribution **permitted with conditions** — EULA must (a) incorporate Attachment A use restrictions, (b) bundle a copy of the license, (c) disclaim that output is machine-generated. Not a blocker. (HIGH confidence — full license text reviewed.)
- Coexistence: sherpa-onnx loads one ONNX Runtime per process; serving both Kokoro and Supertonic from the same `sherpa-onnx` npm package eliminates the dual-runtime conflict that would otherwise be a blocker.

---

## Critical Pitfalls

### Pitfall 1: Building a Standalone Supertonic Integration Instead of Using sherpa-onnx's

**What goes wrong:**
The team reads "we need Supertonic for Japanese" and pulls in either (a) `onnxruntime-node` + custom inference code modeled on `supertonic/nodejs/example_onnx.js`, or (b) `ort` 2.0 in the Rust backend with the model files bundled directly. Either path doubles the ONNX Runtime binary footprint (sherpa-onnx already ships one), creates a second native module surface to maintain, breaks the existing audio pipeline abstraction, and reintroduces every native-binary-distribution problem the v1.0 sherpa-onnx integration already solved.

**Why it happens:**
The Supertonic GitHub README is more discoverable than the sherpa-onnx changelog. Default research instinct is "find the official binding." Supertonic publishes `nodejs`, `rust`, `java` etc. example folders, making them look like first-class integration paths. The fact that sherpa-onnx v1.12.29 (Mar 2026) added Supertonic2 support and v1.13.x added Supertonic3 is buried in release notes.

**Consequences:**
- +30-50MB installer growth from a second `libonnxruntime` (the v1.0 sherpa-onnx already bundles ~15MB unpacked + native deps per platform).
- Two distinct paths to test on macOS / Windows / Linux for code-signing, sandboxing, dylib resolution.
- Future sherpa-onnx upgrades become risky (might pull in a third ONNX Runtime version).
- The Tauri + onnxruntime issue reproduction (https://github.com/bogdibota/tauri-onnxruntime) shows that direct `onnxruntime` Rust integration with Tauri historically fails AppImage bundling on Linux ("Could not find dependency: libonnxruntime.so.1.8.1"). Tauri's bundler is fragile around standalone dylibs.

**How to avoid:**
- **Use the existing `sherpa-onnx` npm package** (currently 1.13.2). Run `npm view sherpa-onnx version` before starting the phase to confirm it ≥ 1.12.29.
- Reference the official Supertonic test files: `nodejs-addon-examples/test_tts_non_streaming_supertonic_en.js`, `_async.js`, `_play_async.js`.
- The Supertonic OfflineTts config in sherpa-onnx takes 8 files (`duration_predictor.int8.onnx`, `text_encoder.int8.onnx`, `vector_estimator.int8.onnx`, `vocoder.int8.onnx`, `tts.json`, `unicode_indexer.bin`, `voice.bin`, plus `lexicon`/tokens depending on language). Wire them through the existing `OfflineTtsModelConfig` shape, not a new module.
- Encode the engine selection as data ("kokoro" vs "supertonic") in the existing TTS service layer, not as a parallel codepath.

**Warning signs:**
- A new `Cargo.toml` entry for `ort` or `onnxruntime`.
- A new `package.json` entry for `onnxruntime-node`.
- A `src-tauri/binaries/` entry for any `*onnxruntime*` sidecar.
- Discussion drifting toward "should we cross-compile ONNX Runtime ourselves?"

**Phase to address:**
**Phase 1 of v1.1 (Integration spike).** First commit should be a working `OfflineTts` instance pointed at Supertonic via sherpa-onnx, before any UI work. If that does not synthesize audio in <1 day of effort, escalate; do not fall back to building a parallel integration.

**Confidence:** HIGH — confirmed via sherpa-onnx release notes (v1.12.29 "Add Supertonic2 TTS support", v1.13.x "Release Supertonic3 TTS models"), the existing nodejs example files in master, and the discussion thread at https://github.com/k2-fsa/sherpa-onnx/discussions/2833 where a maintainer explicitly says "It is supported now."

---

### Pitfall 2: sherpa-onnx OfflineTts Instance Reuse Crash on Second Generate Call

**What goes wrong:**
The app reuses a single `OfflineTts` instance across multiple synthesis calls (the natural pattern — create once, generate many times). The first `generate()` returns audio. The second call crashes the process with a `GatherElements`/`ScatterND` shape error or hangs. The user clicks "Play" a second time and the entire app freezes.

**Why it happens:**
sherpa-onnx has documented bugs (Issue [#1081](https://github.com/k2-fsa/sherpa-onnx/issues/1081) — VITS GatherElements out-of-range, Issue [#943](https://github.com/k2-fsa/sherpa-onnx/issues/943) — ScatterND shape mismatch with ONNX Runtime 1.18) where the `OfflineTts` instance accumulates internal state between generations. The official workaround is "release and reinitialize the instance for each generation." Supertonic uses a different model architecture (flow-matching, multi-component) so the same exact bug may not reproduce — but the underlying lesson is: **do not assume instance reuse is safe across model upgrades.**

**Consequences:**
- App becomes unusable after one playback for whichever engine is affected.
- Sporadic crashes look like "the app is buggy" but reproduce only on the second-or-later call, making bug reports hard to read.
- For a language-learning app where the *point* is to replay phrases, this is catastrophic.

**How to avoid:**
- Test reuse explicitly: in the integration spike (Phase 1 of v1.1), generate the same phrase 10× from one `OfflineTts` instance. If it crashes, switch to a per-call create/release pattern.
- Cache audio aggressively (already on the v1.1 roadmap as "Audio caching"). Cache means most "second plays" are cache hits, not re-generations — which masks the bug, but also reduces its blast radius.
- Wrap the engine in a "synthesis worker" abstraction that can transparently switch between instance-reuse and per-call-recreate based on a runtime flag. Test both modes in CI.
- Pin a known-good sherpa-onnx version after the integration spike; do not auto-upgrade.

**Warning signs:**
- First playback always works; second playback errors or hangs.
- Test suite passes for single calls but fails for repeated calls on the same instance.
- Stack traces mentioning `GatherElements`, `ScatterND`, `Out of range value in index tensor`, or `shape equal to indices.shape[:-1]`.

**Phase to address:**
**Phase 1 of v1.1 (Integration spike) — Day 1 test.** Before writing any UI, write a Rust or Node script that loops `generate()` 50 times and asserts each call returns audio. Run this for both Kokoro and Supertonic on macOS, Windows, and Linux.

**Confidence:** HIGH — both linked issues are real and reproducible (one as recent as still-open .NET reproduction). Medium uncertainty on whether Supertonic specifically reproduces the bug, since the architecture differs from VITS — that is why the test must be run.

---

### Pitfall 3: Bundling 400MB+ of Models Doubles the Installer

**What goes wrong:**
The v1.0 app ships with the Kokoro model (~350MB) bundled in the installer. v1.1 adds the Supertonic model (~404MB total ONNX assets per Hugging Face). Naive integration ships both bundled, producing a ~800MB+ installer that (a) hits Windows Defender SmartScreen reputation issues on slow downloads, (b) breaks any future "lean installer" plans, (c) is larger than most desktop apps users tolerate, (d) doubles the macOS notarization upload time per CI run.

**Why it happens:**
The path-of-least-resistance is "do what we did for Kokoro." The v1.0 PROJECT.md explicitly notes "Bundle size: ~350MB for offline model (accepted)" — but that was the budget for *one* model. The acceptance was for a single high-quality engine that justified the trade. A second bundled model isn't covered by that decision.

**Consequences:**
- The CLAUDE.md and prior research already flag this in moderate Pitfall #6 — for *one* engine. For two, the trade-off math inverts. Most users will not need Supertonic if they're not learning JA/ZH/KO; bundling it for everyone is waste.
- Slow installer downloads cause abandonment. SmartScreen reputation builds slower for unsigned-from-large-download apps (although the v1.0 app already has signing in place — verify).
- macOS notarization upload of large signed bundles is brittle; large `externalBin` configurations are also linked to the macOS notarization bug ([tauri #11992](https://github.com/tauri-apps/tauri/issues/11992)) where the main binary fails notarization with "The signature of the binary is invalid" when sidecars are present.

**How to avoid:**
- **First-run / on-demand download** of any model larger than ~50MB. Build a model-manager UI (download progress, cancel, retry, integrity check, removal) before adding the second engine. Use Tauri 2's emit-events-from-Rust-command pattern for progress reporting (well-documented).
- **Per-language model splitting**: if Supertonic ships as one universal model file set (~400MB), it is monolithic — there is nothing to split. Confirm this in the integration spike. If sherpa-onnx offers per-language subsets, prefer those.
- **Storage location**: models go in the app's data directory (`AppDataDir` via Tauri's `path` API), NEVER the app bundle. This also makes uninstall + redownload trivial.
- **Integrity check**: SHA-256 of each model file checked against a manifest before first load. Detects corrupted downloads from flaky networks.
- **Resumable downloads**: HTTP Range requests so a dropped connection at 90% does not start from zero.
- Document the rule: "any binary asset > 50MB must be downloaded, not bundled" as a project invariant.

**Warning signs:**
- Final installer size > 500MB.
- `tauri build` output time grows by >50%.
- macOS notarization failures with "signature of the binary is invalid" — almost always means an `externalBin` registration is wrong; this is a real Tauri bug.
- Reports of failed installs from users in countries with slow/expensive bandwidth.

**Phase to address:**
**Phase 2 of v1.1 (Model Manager) — must precede the Supertonic engine integration into the UI.** The model download infrastructure ships before the UI lets users select Supertonic. The v1.0 bundled-Kokoro pattern should be retired (Kokoro becomes downloadable too) — but that's a v1.2 concern, not a v1.1 blocker. For v1.1, just ensure Supertonic does not duplicate the Kokoro-bundled mistake.

**Confidence:** HIGH on size (Hugging Face Supertonic-3 page documents ~404MB total). HIGH on the macOS notarization bug being real and Tauri-version-dependent. MEDIUM on user tolerance numbers (depends on app category).

---

### Pitfall 4: "Better Japanese" Is Undefined Until You Measure It in This App

**What goes wrong:**
The milestone goal is "Supertonic for Japanese quality." The team integrates Supertonic, listens to a sample, says "sounds better," ships it. Users with native Japanese ears compare it side-by-side with Kokoro and find Supertonic actually *worse* on pitch accent (the single most identifiable marker of non-native/synthetic Japanese, per the National Institute for Japanese Language and Linguistics). The amber warning that was on Kokoro JA now gets transferred to Supertonic JA. Worse, because the team committed to "Supertonic for JA," they've removed the Kokoro JA option, leaving JA users with the worse engine.

**Why it happens:**
- **No published Japanese-specific benchmark** for Supertonic vs Kokoro JA. The SupertonicTTS arXiv paper (2503.23108) reports WER 2.64 / CER 0.83 against VALL-E and DiTTo-TTS — not against Kokoro, and not specifically on Japanese. Supertonic 3's model card mentions "competitive WER/CER" with notably higher errors on some languages (JA shows 4.61 CER on Minimax-MLS-test). Kokoro doesn't publish comparable benchmarks. **You cannot tell from existing public data which is better for JA.**
- **MOS evaluation has well-documented biases**: reference-matching bias (raters reward similarity to a reference over actual naturalness), listener variance, scale compression, context sensitivity. Comparing on English samples then assuming JA holds is a categorical mistake.
- **Voice-character mismatch confuses everything**: if Kokoro JA uses a "young female news reader" voice and Supertonic ships with a "middle-aged male narrator" voice, raters will judge the voice persona, not the engine quality. The two systems do not have matched voices.

**Consequences:**
- The headline justification for the milestone ("better JA") may be unverifiable or wrong.
- Removing the Kokoro JA option in favor of Supertonic could degrade the JA learner experience.
- If you ship without a measurement methodology, you cannot answer "is the upgrade actually working?" three months from now when a user complains.

**How to avoid:**
- **Build an A/B comparison tool inside the app**, gated behind a debug/eval flag. Same text, same approximate voice characteristic (both female, both neutral), Kokoro vs Supertonic. Hide the engine label.
- **Recruit at least 3 native Japanese speakers** for blind side-by-side preference testing. Sample size <11 is below the published JA TTS evaluation norm (the Style-BERT-VITS2 benchmark used 11 raters × 60 audios each), but 3 catches gross failures. Use a 5-point Likert scale per published methodology: naturalness, phoneme duration, intonation/pitch-accent correctness.
- **Test the failure cases known for Kokoro in sherpa-onnx**: 中国人 (Chūgokujin), つまり, ちょっと, ちょ-prefixed words (these specific words are documented as broken in the sherpa-onnx Kokoro port — Issues [#133 kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx/issues/133), [#2004 sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/issues/2004)). If Supertonic gets these right, that is a concrete win to point to.
- **Test pitch-accent minimal pairs**: 橋 (hashi, bridge — LH) vs 箸 (hashi, chopsticks — HL) vs 端 (hashi, edge — LH). These are the textbook examples.
- **Do not remove Kokoro JA when shipping Supertonic JA.** Keep both, let the user pick (with a recommendation badge if measurement shows one is clearly better). This is the only safe path given the measurement uncertainty.
- **Document the measurement** so it can be re-run when sherpa-onnx upgrades the model.

**Warning signs:**
- Team conversations using "sounds better to me" without naming the rater or the sample set.
- Pull requests that *remove* Kokoro JA voice options.
- No JA-specific test files in the test suite.
- Voice list on the Supertonic side is shorter / has different gender distribution than Kokoro JA (forces unmatched comparison).

**Phase to address:**
**Phase 3 of v1.1 (Quality validation) — explicitly named phase.** Do not bundle this into "general testing." It needs its own dedicated effort with native-speaker recruiting (informal — coworkers, friends, online community).

**Confidence:** HIGH on "no published benchmark exists for Kokoro vs Supertonic JA" (verified across multiple sources). HIGH on MOS evaluation pitfalls (extensively documented in TTS literature). MEDIUM on specific JA failure-case words (documented in 2 GitHub issues for sherpa-onnx Kokoro port, single source per word).

---

### Pitfall 5: Memory Doubles When Both Engines Are Loaded Simultaneously

**What goes wrong:**
Naive design: load Kokoro at app startup, load Supertonic at app startup, keep both `OfflineTts` instances alive for the app lifetime so engine switching is instant. Result: ~700MB+ resident RAM just for models, before any inference, before any UI, before the OS file cache fights with the app for memory. On a 8GB laptop where the user has Chrome + IDE + the TTS app open, the app gets swapped to disk and inference becomes seconds-per-character. On Windows where peak working set is measured, antivirus flags the app as suspicious.

**Why it happens:**
- The Tauri value proposition is "small RAM footprint" (30-40MB documented vs Electron's 200-300MB). Adding 700MB of models destroys that selling point.
- Engineers often pick the wrong default — eager-load for "smooth UX" without measuring the cost.
- ONNX Runtime has documented memory leaks on session creation/destruction ([Issue #25325](https://github.com/microsoft/onnxruntime/issues/25325) — Node.js binding, RSS grew from 325MB to 9.12GB across 100 load/release cycles in v1.22). So the alternative (load-on-demand, release after) *also* has risks.

**Consequences:**
- App becomes the "memory hog" in user's task manager.
- Performance degrades on 8GB machines (still common, especially in language-learning demographics including students with cheaper laptops).
- Eager-load + ONNX-Runtime-memory-leak combo means RAM grows over a long session.
- Lazy-load + frequent-switching combo *also* triggers the load/release leak.

**How to avoid:**
- **Lazy-load with single-active-engine policy**: keep only the most recently used engine in memory. When the user switches engines, release the previous one. Cap at one engine resident at a time.
- **Track and budget RSS**: log the app's process memory after each model load. If a user loads Kokoro (350MB), then switches to Supertonic (400MB+), then back, total residency should remain ~400MB, not climb to 1GB.
- **Test session-release behavior on the actual sherpa-onnx version you ship**: the ONNX Runtime memory leak issue is version-dependent. sherpa-onnx 1.13.2 bundles its own ONNX Runtime — check which version. If leaks reproduce, pin an older sherpa-onnx where they don't, or accept the eager-load + 700MB cost with documentation.
- **Document the memory budget** in PROJECT.md as a constraint: "Peak RSS during normal use < 500MB; absolute ceiling 800MB."
- **Audio caching reduces the pressure**: most replays should hit the cache, not re-invoke the engine, so cold engines can stay cold.

**Warning signs:**
- `Activity Monitor` (macOS) or `Task Manager` (Windows) shows the app > 800MB.
- RAM usage grows over a 1-hour session.
- App becomes sluggish after 50+ synthesis calls.
- Users on 8GB laptops report slowness; users on 16GB+ machines don't.

**Phase to address:**
**Phase 1 of v1.1 (Integration spike) — measurement.** Phase 2 of v1.1 (Engine management) — implement the lifecycle. Both should happen before user-facing engine-switching ships.

**Confidence:** HIGH on the trade-off existing. HIGH on the ONNX Runtime memory leak being documented and version-dependent. MEDIUM on the exact RAM numbers (depend on sherpa-onnx's chosen quantization for Supertonic — the example references `int8` which is smaller).

---

## Moderate Pitfalls

### Pitfall 6: Audio Sample Rate Mismatch Between Engines

**What goes wrong:** Supertonic outputs 44.1 kHz / 16-bit per its own docs; Kokoro outputs 24 kHz (sherpa-onnx default for many models). The frontend audio pipeline (Web Audio API or Rust-side rodio/kira) expects a specific sample rate, or worse, was hardcoded to 24 kHz during v1.0 development. Result: Supertonic audio plays at wrong pitch (~1.8× faster, chipmunk-sounding) or fails to play.

**Prevention:**
- Read `audio.sampleRate` from each `OfflineTts.generate()` return value — never hardcode.
- Resample to a common rate (e.g., 24 kHz or 44.1 kHz) before passing to the player, OR pass through and let the playback layer handle it.
- Test by listening to a 1 kHz sine wave generated through each engine — pitch should be identical (or differ by exactly the resampling ratio).

**Phase relevance:** Phase 1 of v1.1 (Integration spike). Catches at first audible test.

**Confidence:** HIGH — Supertonic README explicitly states 44.1 kHz; sherpa-onnx returns `sampleRate` from generation; mismatch is a well-known TTS integration footgun.

---

### Pitfall 7: Voice ID Ranges and Speaker IDs Are Engine-Specific

**What goes wrong:** Kokoro's 53 voices use one ID scheme (often 0-52 with named voices via lookup table). Supertonic uses speaker IDs like `sid: 6` (per the sherpa-onnx example) with a different range. The app's settings store has `voiceId: 14` — which means different things to different engines. Switching engines + keeping voice ID = wrong voice or out-of-range error.

**Prevention:**
- Engine + voice ID stored as a tuple: `{ engine: 'kokoro', voiceId: 14 }` vs `{ engine: 'supertonic', voiceId: 6 }`.
- Migration on engine switch: pick a sensible default voice for the new engine (e.g., same gender if known), don't preserve the numeric ID.
- Voice-list API returns engine-specific voice metadata (gender, language, sample preview); UI never shows raw numeric IDs to users.

**Phase relevance:** Phase 2 of v1.1 (Engine management) — settings schema design.

**Confidence:** HIGH — direct read of the sherpa-onnx Supertonic example file confirms `sid` is an integer with engine-specific meaning.

---

### Pitfall 8: Language Coverage Mismatch (Supertonic ≠ Kokoro Languages)

**What goes wrong:** Kokoro 1.0 covers 9 specific languages (EN, JA, ZH, KO, FR, DE, ES, VI, TH per PROJECT.md). Supertonic 3 covers 31 languages but the overlap is not 9-for-9. Specifically, Vietnamese and Thai may differ in support. Currently the app's language selector is "9 languages." If the user selects an engine that doesn't support the chosen language, the engine should fail gracefully — not crash, not silently use the wrong language.

**Prevention:**
- Build a `supportedLanguages(engine: Engine): Language[]` function.
- UI grays out unsupported language+engine combinations OR shows a tooltip.
- Engine-switching auto-falls-back to the cloud engine if the target engine doesn't support the current language.
- Verify Supertonic's 31-language list explicitly includes: EN, JA, ZH, KO, FR, DE, ES, VI, TH (the v1.0 set). Supertonic's docs confirm JA, KO, ES, FR, DE, VI, IT, ID and 23 more — but ZH is **not** explicitly listed in the 31-language enumeration provided by the upstream. **Verify ZH support before assuming.**

**Phase relevance:** Phase 1 of v1.1 — language matrix must be confirmed before the Supertonic engine is exposed in the UI.

**Confidence:** MEDIUM — Supertonic publishes a language list but it requires verification against the v1.0 language set. ZH support for Supertonic is the specific question mark.

---

### Pitfall 9: macOS Notarization Breaks When Adding `externalBin` Configurations

**What goes wrong:** v1.0 ships without `externalBin` (sherpa-onnx is an npm-installed native addon, not a Tauri sidecar). v1.1 attempt adds a Supertonic-specific helper as a sidecar (because the team didn't realize sherpa-onnx covers it). macOS build then fails notarization with `The signature of the binary is invalid` / status code 4000.

**Prevention:**
- Don't add `externalBin` if you can avoid it (back-references Pitfall 1).
- If you must add one (e.g., for a future Epitran IPA sidecar per the original tech stack), test notarization on every CI build, not just at release.
- Track tauri-apps/tauri#11992 for a fix. Current workaround per the issue: remove the `externalBin` config.
- Verify CI signing config includes `APPLE_TEAM_ID` env var (introduced in Tauri 1.5+).

**Phase relevance:** Phase 1 of v1.1 if any sidecar is added. Otherwise N/A.

**Confidence:** HIGH — Tauri Issue #11992 is real, open, and well-documented. Workaround is to avoid `externalBin`, which aligns with the Pitfall-1 recommendation.

---

### Pitfall 10: ONNX Runtime Mutex Cleanup Warning on macOS Exit

**What goes wrong:** App exits cleanly on Linux/Windows but on macOS prints `pthread_mutex_lock` / mutex cleanup warnings to stderr during shutdown. Users see these in Console.app or via `tail -f /var/log/system.log` and file bug reports. Crash reporter tools (Sentry, etc.) may flag these as crashes when they're benign.

**Prevention:**
- The Supertonic Rust example uses `libc::_exit()` and `mem::forget()` to bypass clean shutdown. Don't replicate this — it's a workaround for a standalone-CLI tool, inappropriate for a Tauri app where Tauri owns the exit path.
- Filter the warning at the macOS Console level (low priority).
- If crash reporters fire on it, configure them to ignore the specific stderr pattern.
- Track upstream onnxruntime issues; this has been known since at least 2024.

**Phase relevance:** Phase 1 of v1.1 — observe in dev; defer fix unless user-visible.

**Confidence:** MEDIUM — Supertonic Rust README documents it; sherpa-onnx may or may not exhibit the same behavior (they wrap ONNX Runtime in their own native addon which may handle shutdown differently).

---

### Pitfall 11: Supertonic `auto_download` / Cache Directory Bug Leaks Models to User Home

**What goes wrong:** Supertonic's Python SDK has [Issue #117](https://github.com/supertone-inc/supertonic/issues/117) — `SUPERTONIC_CACHE_DIR` env var is ignored when a model name is passed (the default code path). Models cache to `~/.cache/supertonic3/`. Even though we're using sherpa-onnx (which manages model paths separately), if anyone bypasses sherpa-onnx and runs the Supertonic Python SDK during development, models get stashed in a place the user never sees.

**Prevention:**
- Use sherpa-onnx for inference (not the Supertonic SDK).
- If anything (e.g., a model conversion script) runs the Supertonic Python SDK, set `model_dir` explicitly as a positional argument, not via env var.
- All app-managed model storage goes through Tauri's `path::AppDataDir()` — never `~/.cache`.

**Phase relevance:** Phase 2 of v1.1 — model manager design.

**Confidence:** HIGH — documented bug with reproduction code in the Supertonic repo issue.

---

### Pitfall 12: BigScience Open RAIL-M License Compliance Gaps in EULA

**What goes wrong:** The Supertonic model is under BigScience Open RAIL-M (not the more permissive MIT of the code). The app ships without (a) bundling the LICENSE file, (b) incorporating Attachment A use restrictions in the EULA, (c) a notice that generated audio is machine-generated. Legally exposed; license non-compliance.

**Prevention:**
- Bundle the OpenRAIL-M LICENSE file at `resources/licenses/supertonic-MODEL-LICENSE`.
- EULA additions:
  1. Reference the BigScience Open RAIL-M license by URL.
  2. Incorporate Attachment A use restrictions verbatim (the list of 13 prohibited uses — illegal activity, harming minors, disinformation, defamation, impersonation/deepfakes without consent, automated legal decisions, discrimination, medical advice, law enforcement).
  3. Disclaim: "Audio generated by this application is machine-generated using AI text-to-speech."
- Add a "Licenses" or "About" screen showing all bundled OSS / model licenses (also good practice for the Kokoro + sherpa-onnx + Apache 2.0 stack).
- Display a one-time notice on first use of the Supertonic engine: "This engine uses the Supertonic-3 model under BigScience Open RAIL-M license."

**Phase relevance:** Phase 4 of v1.1 (Release prep) — legal/compliance gate before shipping. Should not block development phases.

**Confidence:** HIGH — full license text reviewed; restrictions are clear; commercial closed-source distribution explicitly permitted under these conditions.

---

### Pitfall 13: Voice Builder / Custom Voices Don't Survive Across Supertonic Versions

**What goes wrong:** A user (or the team) creates a custom Supertonic voice using the upstream Voice Builder tool. When Supertonic upgrades from v2 to v3, those custom voices break. ([Issue #97](https://github.com/supertone-inc/supertonic/issues/97), [#119](https://github.com/supertone-inc/supertonic/issues/119) — open, unresolved.)

**Prevention:**
- Do not expose Voice Builder / custom voice import in v1.1. The feature is unstable upstream.
- If it's a future requirement (v1.2+), pin to a specific Supertonic model version and don't auto-upgrade.

**Phase relevance:** N/A for v1.1 if custom voices are out of scope. Document the scope decision.

**Confidence:** MEDIUM — documented in two open Supertonic issues; affects only the custom-voice path which v1.1 likely doesn't need.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Bundle Supertonic model in installer (mirror Kokoro v1.0 pattern) | Skip the model-manager UI work | 800MB+ installer; user abandonment; future "lean install" requires retrofit | Never — even v1.1 should download |
| Eager-load both engines at startup | Instant engine switching | 700MB+ RSS; bad UX on 8GB laptops; ONNX Runtime memory leak compounds | Only with explicit memory budget approval |
| Bundle Supertonic as a Tauri sidecar (`externalBin`) | Familiar pattern from sidecar examples | macOS notarization breakage; doubled ONNX Runtime size; second native binary to maintain | Never (sherpa-onnx already covers it) |
| Hardcode 24 kHz sample rate in player | Skip resampling logic | Supertonic plays at wrong speed/pitch on first run | Never |
| Single shared `voiceId` integer across engines | Simpler settings shape | Wrong voice on engine switch; out-of-range crashes | Never |
| Skip native-speaker JA quality test | Faster shipping | Cannot defend the "better JA" claim; risk of shipping worse engine for JA | Never |
| Pin to onnxruntime-node directly instead of sherpa-onnx | Looks "closer to upstream" | Doubled native binary footprint; reproduces every Tauri+ONNX bundling bug from scratch | Never |
| Skip EULA license-restriction additions | Ship faster | Legal exposure; model license non-compliance | Never |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| sherpa-onnx Supertonic OfflineTts | Reusing one instance across many calls | Test with 50+ generations in a loop on Day 1; fall back to per-call create/release if instance state corrupts |
| sherpa-onnx model file layout | Assuming one `.onnx` file | Supertonic needs 8 files: `duration_predictor`, `text_encoder`, `vector_estimator`, `vocoder` (each `.int8.onnx`), `tts.json`, `unicode_indexer.bin`, `voice.bin`, plus tokens/lexicon per language |
| Tauri model storage | Writing to `~/.cache` or app bundle | Always use `tauri::Manager::path().app_data_dir()` |
| Engine selection in TTS service | Branching at the API layer | Engine encoded as data; one synthesis method, dispatches by config |
| Audio sample rate | Hardcoded `sampleRate: 24000` | Read from `audio.sampleRate` after generation; resample at the playback layer |
| Cache key | Re-use v1.0 cache key (text+lang+voice+speed) | Add `engine` to the cache key; otherwise Kokoro and Supertonic outputs collide |
| macOS bundle config | Adding `externalBin` for "Supertonic helper" | Don't add sidecars; use the sherpa-onnx path that v1.0 already established |
| Tauri code-signing on macOS | Assuming v1.0 signing config works for v1.1 | Re-test full notarization end-to-end after any change to native deps |
| First-run download | Blocking the UI on a 400MB download | Background download with progress, app remains usable on cloud engine |
| ONNX Runtime version | Auto-updating sherpa-onnx for "latest fixes" | Pin sherpa-onnx version; test before any upgrade; Issue #943 shows ORT version regression risk |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Both engines resident in RAM | App > 700MB RSS; sluggish on 8GB machines | Single-active-engine policy with lazy load/release | Always on 8GB; degrades all systems over long sessions |
| Frequent engine switching with load/release | RAM grows over time, never reclaimed | Cap switch frequency; cache audio so cache hits don't load engines; pin sherpa-onnx version with no known leak | After ~10-50 engine switches |
| Synchronous generate() blocking the UI thread | UI freezes during 2-5 sec synthesis | Use the async API variants (`test_tts_non_streaming_supertonic_en_async.js` pattern); spawn in worker | First call on long text |
| No cache; same phrase regenerated | Latency spikes; cloud cost (if mixing); battery drain | Audio caching with `engine` in the key (already on v1.1 roadmap) | After ~10 replays of any single phrase |
| Streaming long text without chunking | First-audio-latency ≥ 10 seconds | Sentence-level chunking (v1.0 already implements this — verify Supertonic supports the same callback pattern) | Texts > 100 chars |
| Loading the wrong-language model into Supertonic | Pronounced as English even when JA was selected | Verify the `extra: {lang: 'ja'}` config parameter for every generation | First JA test |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Bundling unsigned `onnxruntime.dll` on Windows | SmartScreen blocks the installer; users distrust | Use sherpa-onnx (already-shipped, already-signed in v1.0) instead of bundling onnxruntime separately |
| Loading model files from a writable path without integrity check | Malicious replacement of model file could in theory affect inference behavior | SHA-256 manifest check before load; store in app-controlled directory |
| Allowing arbitrary file paths to be passed to OfflineTts constructor | Path traversal if user-controlled text or URL ever influences path | Whitelist paths to the app data directory; never accept user-provided model paths |
| EULA missing Open RAIL-M restrictions | Legal exposure; model license violation | EULA includes Attachment A use restrictions and machine-generated disclaimer (Pitfall 12) |
| Plain HTTP download of model files | MITM injection of malicious model | HTTPS only; checksum verification against manifest |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| First-run blocks app behind a 400MB Supertonic download | User thinks the app is broken; abandons install | Cloud engine works immediately; "Download offline JA engine" is a deliberate user action with clear progress |
| No indication of which engine produced the audio | User can't tell why JA suddenly sounds different one day | Small engine label/badge near the play button |
| Engine selector exposes "kokoro" and "supertonic" as raw names | Meaningless to users | "Standard offline" vs "High-quality offline (Japanese)" or similar user-facing labels |
| Removing Kokoro JA when Supertonic JA ships | Regression for users who preferred Kokoro voice characteristics | Keep both; recommend one with a badge |
| No download cancel/retry UI | User stuck if a download fails 90% in | Cancel button; resumable downloads; explicit retry on failure |
| Download starts automatically without consent on metered connection | Bill shock; ToS violations on some platforms | Confirm before downloading > 50MB; detect metered connection where possible |
| Same voice slot index across engines | "Voice 5" sounds completely different after engine switch | Voice picker shows engine-specific voices; switching engines resets to "best default" for that engine |
| No model size shown before download | User downloads 400MB without realizing | "Supertonic (Japanese, 404MB) — Download" |
| Silent fallback to wrong engine when target unsupported | Wrong language pronounced as wrong language | Explicit notification: "Supertonic does not support Thai; falling back to Cloud TTS" |

## "Looks Done But Isn't" Checklist

- [ ] **Supertonic engine integration:** Often missing the second-call stability test — verify 50 consecutive `generate()` calls on one instance succeed
- [ ] **Model download:** Often missing integrity check — verify SHA-256 matches manifest before first load
- [ ] **Model download:** Often missing resume support — kill the network mid-download and verify resume from byte offset
- [ ] **Engine switching:** Often missing memory release — verify RSS drops after switching away from an engine
- [ ] **Voice selection:** Often missing per-engine voice metadata — verify gender/sample-clip is shown for each Supertonic voice
- [ ] **Language coverage:** Often missing the unsupported-language UI path — verify what happens when a Supertonic-unsupported language is selected
- [ ] **Sample rate:** Often missing per-engine handling — verify Supertonic 44.1 kHz output plays at correct pitch
- [ ] **Cache key:** Often missing `engine` component — verify Kokoro and Supertonic for the same text/voice produce two cache entries
- [ ] **Cross-platform builds:** Often missing Linux verification — `tauri build` AppImage on Linux + run the integration tests against the built binary
- [ ] **macOS notarization:** Often missing post-build notarization test — full notarize loop in CI for every release candidate
- [ ] **License compliance:** Often missing EULA update — verify Open RAIL-M Attachment A restrictions present in shipped EULA text
- [ ] **License compliance:** Often missing bundled LICENSE file — verify the model LICENSE ships with the installer
- [ ] **JA quality validation:** Often missing native-speaker test — at least 3 native speakers blind-rated A/B before "better JA" is claimed
- [ ] **JA quality validation:** Often missing specific failure-case tests — verify 中国人, つまり, ちょっと pronunciations
- [ ] **First-run flow:** Often missing the "cloud engine works without download" path — verify a brand-new install with no model downloads can synthesize via Google Cloud TTS

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Built standalone Supertonic instead of sherpa-onnx (Pitfall 1) | HIGH | Rip out the standalone integration; refactor to sherpa-onnx; re-test all platforms; treat as a Phase-0 do-over before any UI work |
| `OfflineTts` instance crashes on second call (Pitfall 2) | LOW-MEDIUM | Wrap engine in a per-call create/release abstraction; cache audio so most repeat plays hit the cache; document the performance trade-off (extra ~200ms per cold synthesis) |
| Shipped with bundled Supertonic in installer (Pitfall 3) | HIGH | Issue a patch release that strips the model from the installer + adds the download UI; users have to download on next launch; communicate clearly |
| Shipped without JA validation, users report bad Japanese (Pitfall 4) | MEDIUM | Add the validation tool in a patch release; collect feedback; decide whether to re-default JA to Kokoro or keep Supertonic — but you'll have lost user trust either way |
| Both engines always resident, OOM reports (Pitfall 5) | LOW | Implement single-active-engine policy in a patch; release Kokoro/Supertonic instance on switch; ship with explicit "Free engine memory" toggle |
| Sample rate mismatch (Pitfall 6) | LOW | Read `sampleRate` from generation result; either resample or pass through; one-line fix once diagnosed; easy to detect (sounds wrong immediately) |
| Voice ID confusion (Pitfall 7) | LOW-MEDIUM | Add `engine` to the voice tuple in storage; migrate existing settings; default to engine-appropriate voice on load |
| macOS notarization breakage (Pitfall 9) | LOW | Remove the `externalBin` config; re-notarize; the issue is well-documented and the workaround is clear |
| EULA license non-compliance (Pitfall 12) | LOW (technically); HIGH (legally) | Add license text to EULA + bundle LICENSE file in next release; consult counsel about prior exposure |
| Custom voice incompatibility on Supertonic upgrade (Pitfall 13) | MEDIUM | Pin Supertonic model version; or remove custom-voice support; or re-create voices in the new format |

## Pitfall-to-Phase Mapping

Suggested v1.1 phase structure derived from the pitfalls:

| Pitfall | Prevention Phase | Verification Approach |
|---------|------------------|----------------------|
| **P1** Standalone vs sherpa-onnx integration | Phase 1: Integration spike | First commit uses sherpa-onnx; no `onnxruntime-node` / `ort` in deps |
| **P2** OfflineTts instance reuse crash | Phase 1: Integration spike | Loop test 50 generations per engine per platform in CI |
| **P3** Installer bloat from bundled model | Phase 2: Model Manager | Installer size diff < 50MB vs v1.0; Supertonic model downloaded on demand |
| **P4** Undefined "better JA" | Phase 3: Quality Validation | A/B comparison tool exists; ≥3 native speakers' ratings recorded; pitch-accent test cases pass |
| **P5** Memory pressure from dual engines | Phase 2: Engine Management | RSS monitoring in tests; single-active-engine policy enforced |
| **P6** Sample rate mismatch | Phase 1: Integration spike | Sine-wave parity test; `sampleRate` never hardcoded |
| **P7** Voice ID confusion | Phase 2: Engine Management / Settings | Settings schema has `{engine, voiceId}` tuple; migration tested |
| **P8** Language coverage mismatch | Phase 1: Integration spike | `supportedLanguages(engine)` function exists; UI gates appropriately |
| **P9** macOS notarization breakage | Phase 1 + Phase 4: Release prep | No `externalBin` added; full notarize loop in release CI |
| **P10** ONNX mutex cleanup warning | Phase 1: Integration spike | Observe in dev; suppress in crash reporter; otherwise ignore |
| **P11** Supertonic cache directory bug | Phase 2: Model Manager | All model storage routed through `app_data_dir()` |
| **P12** Open RAIL-M license compliance | Phase 4: Release prep | EULA updated; LICENSE bundled; About screen lists licenses |
| **P13** Voice Builder incompatibility | N/A (out of scope) | Decision documented in PROJECT.md; feature explicitly deferred |

### Recommended Phase Structure (Implied by the Pitfall Mapping)

1. **Phase 1 — Integration Spike** (1-2 days, exit-criteria-driven)
   - Wire sherpa-onnx Supertonic into the existing TTS service abstraction
   - Run cross-platform stability tests (50-call loop, sample rate parity, JA failure-case words)
   - Confirm language coverage matrix
   - Exit gate: working Supertonic audio on macOS + Windows + Linux + JA failure cases pass

2. **Phase 2 — Engine Management + Model Manager** (3-5 days)
   - First-run / on-demand download UX with progress + resume + integrity check
   - Single-active-engine memory policy
   - Settings schema migration for `{engine, voiceId}` tuple
   - Cache key includes `engine`
   - Exit gate: brand-new install can use cloud engine immediately; offline engines downloadable; memory stays under budget

3. **Phase 3 — Quality Validation** (2-4 days, mostly off-machine)
   - A/B comparison tool (dev-only flag)
   - Native-speaker JA evaluation (≥ 3 raters)
   - Document findings; decide JA default (Kokoro or Supertonic) per evidence
   - Exit gate: defensible claim about JA quality based on actual measurements

4. **Phase 4 — Release Prep** (1-2 days)
   - EULA + LICENSE updates for Open RAIL-M compliance
   - About screen with all licenses
   - Full CI notarization loop verified on macOS
   - Documentation update (CLAUDE.md, PROJECT.md, README)

## Sources

- [Supertonic GitHub repo](https://github.com/supertone-inc/supertonic) — official repo, README, issues
- [Supertonic 3 on Hugging Face](https://huggingface.co/Supertone/supertonic-3) — model card, sample rate, file size
- [Supertonic LICENSE (BigScience Open RAIL-M)](https://huggingface.co/Supertone/supertonic/blob/main/LICENSE) — full license text, use restrictions, commercial use clauses
- [SupertonicTTS paper (arXiv 2503.23108)](https://arxiv.org/abs/2503.23108) — original research paper, architecture
- [Supertonic Issue #117 — Cache directory bug](https://github.com/supertone-inc/supertonic/issues/117)
- [Supertonic Issue #97 — Voice Builder incompatibility](https://github.com/supertone-inc/supertonic/issues/97)
- [Supertonic Issue #119 — Voice Builder v3 compatibility](https://github.com/supertone-inc/supertonic/issues/119)
- [sherpa-onnx Discussion #2833 — Supertonic integration confirmation](https://github.com/k2-fsa/sherpa-onnx/discussions/2833)
- [sherpa-onnx Issue #1081 — OfflineTts second-call crash](https://github.com/k2-fsa/sherpa-onnx/issues/1081)
- [sherpa-onnx Issue #943 — ScatterND error with ONNX Runtime 1.18](https://github.com/k2-fsa/sherpa-onnx/issues/943)
- [sherpa-onnx Issue #2004 — Kokoro phoneme handling](https://github.com/k2-fsa/sherpa-onnx/issues/2004)
- [sherpa-onnx Releases](https://github.com/k2-fsa/sherpa-onnx/releases) — v1.12.29 Supertonic2 add, v1.13.x Supertonic3
- [sherpa-onnx nodejs-addon-examples README](https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/README.md) — Supertonic test files, model URLs
- [sherpa-onnx Supertonic Node.js example](https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/test_tts_non_streaming_supertonic_en.js) — 8-file model layout, voice config
- [kokoro-onnx Issue #133 — Japanese pronunciation errors](https://github.com/thewh1teagle/kokoro-onnx/issues/133) — 中国人, つまり, ちょっと
- [Tauri Issue #11992 — macOS ExternalBin notarization bug](https://github.com/tauri-apps/tauri/issues/11992)
- [Tauri + ONNX Runtime reproduction repo](https://github.com/bogdibota/tauri-onnxruntime) — AppImage bundling failure
- [ONNX Runtime Issue #25325 — Node.js binding memory leak](https://github.com/microsoft/onnxruntime/issues/25325) — 325MB → 9.12GB across 100 cycles
- [ort crate (pyke)](https://crates.io/crates/ort) — load-dynamic feature for Rust ONNX Runtime
- [Tauri Sidecar documentation](https://v2.tauri.app/develop/sidecar/)
- [Tauri macOS Bundle docs](https://v2.tauri.app/distribute/macos-application-bundle/) — frameworks/dylib configuration
- [Bundling dylibs in Tauri (Unstack guide)](https://unstack.in/blog/post-2025-04-25-bundling-libraries-in-tauri-app/) — dylibbundler workflow
- [MOS test methodology critical analysis](https://openreview.net/pdf?id=bnVBXj-mOc) — listener variance, reference-matching bias
- [TTS state-of-the-art with human fooling rates (arXiv 2508.04179)](https://arxiv.org/html/2508.04179v1) — evaluation methodology pitfalls
- [Japanese TTS benchmark with VITS / Style-BERT-VITS2 (arXiv 2505.17320)](https://arxiv.org/html/2505.17320v1) — JA TTS evaluation methodology (11 raters, 60 audios)
- [MarkTechPost — Supertonic v3 release coverage](https://www.marktechpost.com/2026/05/15/supertone-releases-supertonic-v3-on-device-text-to-speech-model-with-31-language-support-fewer-reading-failures-and-expression-tags/) — language list, model size

---

*Pitfalls research for: adding Supertonic on-device TTS engine to existing Tauri/React/sherpa-onnx app (v1.1)*
*Researched: 2026-05-16*
*Primary downstream consumer: gsd-roadmapper (risk-mitigation tasks, verification rigor flags)*
