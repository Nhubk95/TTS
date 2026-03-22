# Phase 03 Research: Offline TTS Engine Integration

**Researched:** 2026-03-22
**Domain:** Offline TTS model selection for sherpa-onnx
**Confidence:** MEDIUM-HIGH

## Summary

sherpa-onnx (v1.12.32, latest) supports 7 TTS model families: VITS/Piper, Matcha, Kokoro, Kitten, Zipvoice, Pocket, and Supertonic. For the target languages of English and Japanese, **Kokoro-82M** is the clear best choice -- it is the only high-quality model family in sherpa-onnx that supports both English AND Japanese with multiple voices. The sherpa-onnx `kokoro-multi-lang-v1_0` package includes 53 voices across 9 languages, including 5 Japanese voices (IDs 37-41) alongside 20 American English and 8 British English voices.

A critical finding: Japanese is NOT a first-class language in sherpa-onnx's official documentation (which labels the Kokoro multi-lang models as "Chinese + English"), but the model files and voices.bin DO include Japanese voices. The original Kokoro-82M model rates its Japanese voices at C/C- quality (on the model's own grading scale), which is notably below the English voices. This means Japanese offline TTS will be functional but noticeably lower quality than English -- the user should be informed of this tradeoff.

**Primary recommendation:** Bundle `kokoro-multi-lang-v1_0` (310MB model.onnx + 26MB voices.bin) for both EN and JA. Use the int8 quantized variant if bundle size is a concern (~88MB model). English quality will be excellent; Japanese quality will be acceptable but not exceptional.

## Standard Stack

- **Engine Binding**: Prefer **`sherpa-onnx`** as the single unified Rust TTS crate. As recently confirmed, `sherpa-onnx` officially supports Kokoro AI models alongside standard VITS/Piper models, completely solving the `espeak-ng` system-level dynamic linking hell for high-quality TTS. `sherpa-onnx` is highly recommended for cross-platform desktop compilation.
- **Model Bundling**: Tauri `tauri.conf.json` -> `bundle.resources` array. Models (`.onnx` and `tokens.txt`) are declared here so they are packed into the native installer.
- **Audio Formatting**: Use the Rust **`hound`** crate to convert the raw `Vec<f32>` PCM float samples from the TTS engine into an in-memory WAV byte array (`Vec<u8>`). This allows a perfect drop-in replacement for the existing Google Cloud API response without rewriting the frontend `AudioBuffer` decoding logic.

## Offline TTS Model Comparison

### Model Family Overview

| Model Family | Sample Rate | Multi-Speaker | Japanese Support | English Support | Key Strength | Confidence |
|-------------|------------|---------------|-----------------|-----------------|--------------|------------|
| **Kokoro** | 24 kHz | Yes (53-103 voices) | Yes (5 voices, C-grade quality) | Yes (28 voices, excellent) | Best overall quality + multi-lang | HIGH |
| **VITS/Piper** | 16-22 kHz | Variable | No official sherpa-onnx model | Yes (many models, 904 speakers in libritts) | Speed, wide EN coverage | HIGH |
| **Matcha** | 22 kHz | Single speaker | No | Yes (ljspeech only) | Diffusion-based quality | MEDIUM |
| **Kitten** | 22 kHz | Yes (8 voices) | No | English only | Tiny size (25MB) | MEDIUM |
| **Supertonic** | Unknown | Yes | No (EN, KO, ES, PT, FR only) | Yes | Fastest inference (167x realtime) | MEDIUM |
| **Zipvoice** | 16 kHz | Zero-shot cloning | Unknown | Unknown | Voice cloning from audio | LOW |
| **Pocket** | Unknown | Streaming | Unknown | Unknown | Streaming voice cloning | LOW |

### Recommended Model: Kokoro-82M via `kokoro-multi-lang-v1_0`

**Architecture:** StyleTTS 2 + ISTFTNet vocoder, 82M parameters
**License:** Apache 2.0
**Sample Rate:** 24,000 Hz (fixed)

#### Available Kokoro Packages in sherpa-onnx

| Package | Languages | Speakers | model.onnx Size | voices.bin Size | Int8 Available | Download URL |
|---------|-----------|----------|-----------------|-----------------|----------------|-------------|
| `kokoro-multi-lang-v1_1` | CN + EN (labeled) | 103 | ~310MB | ~26MB | Yes | `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_1.tar.bz2` |
| `kokoro-int8-multi-lang-v1_1` | CN + EN (labeled) | 103 | ~88MB | ~26MB | This IS int8 | `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2` |
| **`kokoro-multi-lang-v1_0`** | EN + JA + ZH + more | 53 | 310MB | 26MB | No | `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2` |
| `kokoro-en-v0_19` | EN only | 11 | 330MB | 5.5MB | No | `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2` |

**CRITICAL NOTE on v1_1 vs v1_0 for Japanese:**
- `v1_1` is based on `Kokoro-82M-v1.1-zh` which was retrained to focus on Chinese + English. It DROPPED Japanese and other non-CN/EN voices. Do NOT use v1_1 if Japanese is needed.
- `v1_0` is based on the original `Kokoro-82M v1.0` which includes all 9 languages including Japanese. Use THIS version.

#### Kokoro v1_0 Voice Map (All 53 Voices)

**English - American (20 voices, IDs 0-19):**
af_alloy, af_aoede, af_bella, af_heart, af_jessica, af_kore, af_nicole, af_nova, af_river, af_sarah, af_sky, am_adam, am_echo, am_eric, am_fenrir, am_liam, am_michael, am_onyx, am_puck, am_santa

**English - British (8 voices, IDs 20-27):**
bf_alice, bf_emma, bf_isabella, bf_lily, bm_daniel, bm_fable, bm_george, bm_lewis

**Spanish (3 voices, IDs 28-30):**
ef_dora, em_alex, ff_siwis

**Hindi (4 voices, IDs 31-34):**
hf_alpha, hf_beta, hm_omega, hm_psi

**Italian (2 voices, IDs 35-36):**
if_sara, im_nicola

**Japanese (5 voices, IDs 37-41):**
| ID | Name | Gender | Kokoro Quality Grade |
|----|------|--------|---------------------|
| 37 | jf_alpha | Female | C+ |
| 38 | jf_gongitsune | Female | C |
| 39 | jf_nezumi | Female | C- |
| 40 | jf_tebukuro | Female | C |
| 41 | jm_kumo | Male | C- |

**Portuguese (3 voices, IDs 42-44):**
pf_dora, pm_alex, pm_santa

**Chinese/Mandarin (8 voices, IDs 45-52):**
zf_xiaobei, zf_xiaoni, zf_xiaoxiao, zf_xiaoyi, zm_yunjian, zm_yunxi, zm_yunxia, zm_yunyang

#### Required Files for kokoro-multi-lang-v1_0

| File | Size | Purpose |
|------|------|---------|
| `model.onnx` | 310MB | Neural network model |
| `voices.bin` | 26MB | Voice style vectors for all 53 speakers |
| `tokens.txt` | ~few KB | Token vocabulary |
| `espeak-ng-data/` | ~few MB | Phonemization data (bundled, no system install needed) |
| `lexicon-us-en.txt` | ~few MB | US English pronunciation lexicon |
| `lexicon-gb-en.txt` | ~few MB | GB English pronunciation lexicon |
| `lexicon-zh.txt` | ~few MB | Chinese pronunciation lexicon |
| Various `.fst` files | ~few KB | Date/number/phone normalization |

**Total bundle size estimate:** ~350-400MB uncompressed

#### Kokoro Configuration for sherpa-onnx

```bash
# CLI example (translates directly to Rust API parameters)
sherpa-onnx-offline-tts \
  --kokoro-model=./kokoro-multi-lang-v1_0/model.onnx \
  --kokoro-voices=./kokoro-multi-lang-v1_0/voices.bin \
  --kokoro-tokens=./kokoro-multi-lang-v1_0/tokens.txt \
  --kokoro-data-dir=./kokoro-multi-lang-v1_0/espeak-ng-data \
  --kokoro-lexicon=./kokoro-multi-lang-v1_0/lexicon-us-en.txt,./kokoro-multi-lang-v1_0/lexicon-zh.txt \
  --num-threads=2 \
  --sid=37 \  # jf_alpha (Japanese female)
  --output-filename="output.wav" \
  "Your text here"
```

### Alternative: VITS/Piper for English (if Japanese not needed)

Piper models offer wider English voice variety but have NO official Japanese models in sherpa-onnx. The `vits-piper-en_US-libritts_r-medium` model has 904 speakers but only English.

Notable Piper models:
- `vits-piper-en_US-libritts_r-medium`: 904 speakers, medium quality
- `vits-piper-en_US-lessac-medium`: Single speaker, good quality
- `vits-melo-tts-zh_en`: Chinese + English, 1 speaker

**Piper does have community Japanese models** on HuggingFace (`rhasspy/piper-voices`), but these lack the embedded metadata sherpa-onnx requires and would need manual conversion. The Piper project has been archived (development moved to `OHF-Voice/piper1-gpl`).

### Not Recommended for This Project

| Model | Why Not |
|-------|---------|
| Kitten | English only, no Japanese |
| Supertonic | No Japanese (EN, KO, ES, PT, FR only) |
| Matcha | Single speaker, English only in sherpa-onnx |
| Zipvoice/Pocket | Too new, poor documentation, unclear language support |

## Quality Assessment

### Kokoro-82M Quality Context

**English:** Kokoro has a 44% win rate on TTS Arena V2 (community head-to-head comparisons), making it one of the top open-source TTS models. Quality is rated 5/5 by multiple sources. English voices are the strongest in the model.

**Japanese:** The Kokoro model's own quality grading gives Japanese voices C to C+ grades (on an A-F scale), significantly below English voices. This means:
- Pronunciation will be intelligible and mostly correct
- Prosody and naturalness will be noticeably below cloud TTS (Google)
- The model uses espeak-ng for Japanese phonemization, which is acknowledged as an area needing improvement
- For a language learning app, this is a meaningful limitation -- users should see a clear indication that offline Japanese quality is lower

**Inference Speed:** On desktop hardware (not Raspberry Pi), Kokoro processes text in under 0.3 seconds for typical sentences. On a Raspberry Pi 4, RTF is ~3.2 with 4 threads. Desktop will be significantly faster.

**RAM:** sherpa-onnx TTS requires approximately 1.5GB RAM at runtime.

### Comparison with Cloud TTS

| Aspect | Google Cloud TTS | Kokoro Offline |
|--------|-----------------|----------------|
| English quality | Excellent (WaveNet/Neural2) | Excellent (near-cloud quality) |
| Japanese quality | Excellent (400+ voices) | Acceptable (C-grade, 5 voices) |
| Latency | Network-dependent (200-800ms) | <300ms on desktop |
| Voices | 400+ across 50+ languages | 53 across 9 languages |
| Offline | No | Yes |
| Cost | 1M chars/month free, then paid | Free forever |

## Architecture Patterns

1. **Singleton Managed State**: A 100MB+ ONNX model takes hundreds of milliseconds to load and uses significant RAM. Load the model *once* during application startup using Tauri's `setup` hook and store it in `app.manage(Mutex<Option<TtsEngine>>)`.
2. **Resource Path Resolution**: Never use hardcoded paths like `./models/`. Always use `app_handle.path().resource_dir()` to dynamically locate the bundled models in production compiled apps.
3. **Async / Off-thread Inference**: Neural network inference blocks the thread. Wrap the synthesis call in `tokio::task::spawn_blocking` within the Tauri command so the desktop UI remains responsive during generation.
4. **Unified Command Interface**: Extend the existing `synthesize` Tauri command to accept an `engine` parameter (e.g., `"google"` or `"offline"`), so the frontend doesn't need completely disparate logic branches for playing audio.
5. **Voice Selection by Speaker ID**: The Kokoro model uses integer speaker IDs (0-52). Map voice names to IDs in the frontend. When the user selects "Japanese - Alpha (Female)", send `sid=37` to the backend.

## Don't Hand-Roll

- **WAV encapsulation**: Do not prepend binary WAV headers manually in JavaScript or Rust. Use the robust `hound` crate in Rust to encode the PCM vector to WAV bytes safely.
- **ONNX bindings**: Do not manually wrap `ort` (ONNX Runtime) unless absolutely necessary. Rely on the higher-level abstraction crates (`sherpa-onnx` or `kokoros`) which handle the text-to-token preparation natively.
- **Asset path joining**: Do not concatenate strings for paths. Use `std::path::PathBuf` and Tauri's path resolver to ensure Windows/macOS path slash compatibility.
- **Voice-to-language mapping**: Do not hardcode language-to-voice mappings in the frontend. Use a JSON config file (bundled as a resource) that maps language codes to available offline voice IDs, names, and genders. This makes it easy to add languages later without code changes.

## Common Pitfalls

1. **CI/CD Build Failures**: Crates relying on `espeak-ng-sys` or `onnxruntime-sys` often fail on GitHub Actions unless the runner installs the OS-level libraries (e.g., `apt-get install libespeak-ng-dev`). If using `kokoros` or a similar espeak-dependent tree, coordinate the CI workflow updates carefully.
2. **Main Thread Blocking**: Initializing the TTS engine (loading ONNX into RAM) directly in a synchronous command will freeze the Tauri window.
3. **Missing Bundled Files**: Failing to include all required configuration files (like `lexicon.txt` or `tokens.txt` alongside `model.onnx`) in the Tauri `resources` array will result in runtime panics in production despite working in `tauri dev`.
4. **Wrong Kokoro Version for Japanese**: The `kokoro-multi-lang-v1_1` model dropped Japanese voices (it focuses on CN+EN with 103 speakers). Only `kokoro-multi-lang-v1_0` contains the Japanese voices. Using v1_1 with a Japanese speaker ID will produce garbage output.
5. **Japanese Phonemization Quality**: espeak-ng's Japanese phonemization is acknowledged as an area needing structural improvements by the espeak-ng developers. Mispronunciations are possible, especially for uncommon kanji readings or compound words. There is no Japanese-specific lexicon file in the sherpa-onnx Kokoro package (only EN and ZH lexicons exist).
6. **Bundle Size Surprise**: The full `kokoro-multi-lang-v1_0` package is ~350-400MB. This will make the app installer significantly larger. Consider: (a) downloading models on first launch instead of bundling, or (b) using the int8 quantized model if one becomes available for v1_0.

## Code Examples

### 1. Robust Resource Path Resolution
```rust
use tauri::{AppHandle, Manager};
use std::path::PathBuf;

fn get_model_path(app: &AppHandle) -> Result<PathBuf, String> {
    let resource_dir = app.path().resource_dir().map_err(|e| e.to_string())?;
    Ok(resource_dir.join("models").join("tts_model.onnx"))
}
```

### 2. Converting PCM to WAV Bytes in Rust
```rust
use std::io::Cursor;
use hound::{WavSpec, WavWriter, SampleFormat};

pub fn pcm_to_wav_bytes(samples: &[f32], sample_rate: u32) -> Result<Vec<u8>, String> {
    let spec = WavSpec {
        channels: 1,
        sample_rate,
        bits_per_sample: 32,
        sample_format: SampleFormat::Float,
    };

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut writer = WavWriter::new(&mut cursor, spec).map_err(|e| e.to_string())?;
        for &sample in samples {
            writer.write_sample(sample).map_err(|e| e.to_string())?;
        }
    }
    Ok(cursor.into_inner())
}
```

### 3. Offline Voice Configuration JSON
```json
{
  "kokoro-multi-lang-v1_0": {
    "sampleRate": 24000,
    "voices": {
      "en": [
        { "id": 0, "name": "Alloy", "gender": "female", "accent": "American" },
        { "id": 3, "name": "Heart", "gender": "female", "accent": "American" },
        { "id": 11, "name": "Adam", "gender": "male", "accent": "American" },
        { "id": 20, "name": "Alice", "gender": "female", "accent": "British" },
        { "id": 23, "name": "Lily", "gender": "female", "accent": "British" },
        { "id": 24, "name": "Daniel", "gender": "male", "accent": "British" }
      ],
      "ja": [
        { "id": 37, "name": "Alpha", "gender": "female" },
        { "id": 38, "name": "Gongitsune", "gender": "female" },
        { "id": 39, "name": "Nezumi", "gender": "female" },
        { "id": 40, "name": "Tebukuro", "gender": "female" },
        { "id": 41, "name": "Kumo", "gender": "male" }
      ]
    }
  }
}
```

## Open Questions

1. **Japanese lexicon file missing**
   - What we know: The sherpa-onnx kokoro-multi-lang-v1_0 package includes lexicon files for US-EN, GB-EN, and ZH, but NOT for Japanese.
   - What is unclear: Whether Japanese works through espeak-ng phonemization alone (without a lexicon) or if quality degrades significantly without one.
   - Recommendation: Test Japanese synthesis with the v1_0 model early in implementation. If quality is unacceptable, consider creating a custom Japanese lexicon or falling back to Google Cloud for Japanese.

2. **Int8 quantization for v1_0**
   - What we know: Int8 is available for v1_1 (~88MB vs ~310MB) but v1_0 does not have an official int8 variant.
   - What is unclear: Whether the v1_0 model can be quantized to int8 using the same script, and what quality impact that has on Japanese voices specifically.
   - Recommendation: Start with the full fp32 v1_0 model. If bundle size is a problem, investigate quantization later.

3. **Model download vs bundle strategy**
   - What we know: CONTEXT.md says "Bundle basic offline models directly inside the application" (accepting 100-200MB+ bundle size).
   - What is unclear: Whether 350-400MB (the full kokoro-multi-lang-v1_0 package) exceeds acceptable bundle size.
   - Recommendation: Follow the CONTEXT.md decision and bundle. If too large, offer a "download on first use" option as a future enhancement.

## Sources

### Primary (HIGH confidence)
- [sherpa-onnx GitHub](https://github.com/k2-fsa/sherpa-onnx) - v1.12.32, latest release
- [sherpa-onnx Kokoro pretrained models docs](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/kokoro.html) - model packages, speaker IDs, config
- [sherpa-onnx generate_voices_bin.py](https://github.com/k2-fsa/sherpa-onnx/blob/master/scripts/kokoro/v1.0/generate_voices_bin.py) - confirmed all 53 voices including Japanese IDs 37-41
- [Kokoro-82M HuggingFace](https://huggingface.co/hexgrad/Kokoro-82M) - model architecture, Apache license
- [Kokoro-82M VOICES.md](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) - quality grades per voice, language list

### Secondary (MEDIUM confidence)
- [sherpa-onnx TTS samples page](https://k2-fsa.github.io/sherpa/onnx/tts/all/) - confirmed Japanese NOT listed on official samples page
- [sherpa-onnx issue #3028](https://github.com/k2-fsa/sherpa-onnx/issues/3028) - Japanese TTS models officially requested, not yet added
- [Kokoro-82M-v1.1-zh HuggingFace](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) - confirmed v1.1 dropped non-CN/EN voices
- [Inferless TTS comparison](https://www.inferless.com/learn/comparing-different-text-to-speech---tts--models-part-2) - Kokoro speed and quality rankings
- [KittenTTS GitHub](https://github.com/KittenML/KittenTTS) - English-only, 25MB model
- [Supertonic GitHub](https://github.com/supertone-inc/supertonic) - no Japanese, 66M params
- [DeepWiki sherpa-onnx TTS](https://deepwiki.com/k2-fsa/sherpa-onnx/3.2-text-to-speech-(tts)) - model family overview

### Tertiary (LOW confidence)
- [TTS Arena](https://tts.ai/tts-arena/?lang=en) - Kokoro 44% win rate (community-based, methodology unclear)
- espeak-ng Japanese phonemization quality (inferred from roadmap comments, not tested)

## Metadata

**Confidence breakdown:**
- Model selection (Kokoro v1_0): HIGH - verified voice list, download URLs, configuration from official sources
- English quality: HIGH - multiple sources confirm excellent quality, community rankings
- Japanese quality: MEDIUM - voice files confirmed present, but quality grades are C/C-, no independent verification of sherpa-onnx Japanese output
- Bundle size estimates: MEDIUM - model.onnx size confirmed (310MB), total package size estimated
- Alternative models: HIGH - confirmed none support both EN and JA in sherpa-onnx

**Research date:** 2026-03-22
**Valid until:** 2026-04-22 (30 days - sherpa-onnx releases frequently, new models may appear)
