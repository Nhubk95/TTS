//! Supertonic 3 on-device TTS engine — Phase 1 integration spike.
//!
//! Mirrors `super::offline` (Kokoro) but uses `OfflineTtsSupertonicModelConfig`
//! and reads model files from the AppData directory (NOT bundled per Pitfall #3).
//!
//! Per CONTEXT D-17/D-18: production-quality code; Phase 2 will wire this into
//! the `EngineId` dispatcher without refactoring this module.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use serde::Serialize;
use serde_json::Value;
use sherpa_onnx::{
    GenerationConfig, OfflineTts, OfflineTtsConfig, OfflineTtsModelConfig,
    OfflineTtsSupertonicModelConfig,
};
use tauri::{AppHandle, Manager};
use tokio::task::spawn_blocking;

use super::offline::pcm_to_wav_bytes;

/// Subdirectory under AppData where Supertonic model lives (per D-12).
pub const SUPERTONIC_SUBDIR: &str = "models/supertonic";

/// The exact upstream model directory name (matches the extracted tarball).
pub const SUPERTONIC_MODEL_DIRNAME: &str = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11";

/// All 7 required files for Supertonic 3 inference.
pub const SUPERTONIC_REQUIRED_FILES: &[&str] = &[
    "duration_predictor.int8.onnx",
    "text_encoder.int8.onnx",
    "vector_estimator.int8.onnx",
    "vocoder.int8.onnx",
    "tts.json",
    "unicode_indexer.bin",
    "voice.bin",
];

/// Tarball download URL (recorded for `01-VERIFICATION.md`; not used at runtime).
pub const SUPERTONIC_DOWNLOAD_URL: &str =
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2";

/// The 7 Supertonic-supported languages in scope for v1.1 (per D-14, REQUIREMENTS ENG-02).
/// Each entry: (lang_code, sample_text_for_coverage_matrix).
/// Sample texts are short, language-native sentences chosen to exercise the per-language
/// path through the unicode indexer.
pub const SUPERTONIC_LANGS: &[(&str, &str)] = &[
    ("en", "The quick brown fox jumps over the lazy dog."),
    ("ja", "今日は良い天気ですね。"),
    ("ko", "안녕하세요, 반갑습니다."),
    (
        "fr",
        "Le renard brun rapide saute par-dessus le chien paresseux.",
    ),
    ("de", "Der schnelle braune Fuchs springt über den faulen Hund."),
    ("es", "El rápido zorro marrón salta sobre el perro perezoso."),
    ("vi", "Con cáo nâu nhanh nhẹn nhảy qua con chó lười."),
];

/// Languages Supertonic does NOT support — used by the D-16 probe to capture
/// the failure mode (expected: empty audio + LOGE, no panic).
pub const SUPERTONIC_UNSUPPORTED_LANGS: &[(&str, &str)] =
    &[("zh", "你好，世界。"), ("th", "สวัสดีชาวโลก")];

/// Stress loop parameters (per D-15: one voice + one language, separate from D-14 coverage).
pub const STRESS_SID: i32 = 0;
pub const STRESS_LANG: &str = "en";
pub const STRESS_TEXT: &str = "Today as always, men fall into two groups.";
pub const STRESS_CALLS: u32 = 50;

/// Default num_steps for Supertonic generation (upstream default per RESEARCH §"Pattern 3").
pub const DEFAULT_NUM_STEPS: i32 = 8;

#[derive(Serialize, Debug, Clone)]
pub struct CoverageEntry {
    pub voice_sid: i32,
    pub lang: String,
    /// "ok" | "empty" | "error"
    pub status: String,
    pub samples_len: usize,
    pub sample_rate: u32,
    pub elapsed_ms: u64,
    pub error: Option<String>,
}

#[derive(Serialize, Debug, Clone)]
pub struct StressResult {
    pub voice_sid: i32,
    pub lang: String,
    pub total_calls: u32,
    pub successful_calls: u32,
    pub first_call_ms: u64,
    pub last_call_ms: u64,
    pub mean_call_ms: f64,
    pub max_call_ms: u64,
    pub sample_rate: u32,
    pub final_error: Option<String>,
}

#[derive(Serialize, Debug, Clone)]
pub struct UnsupportedEntry {
    pub lang: String,
    /// "ok" | "empty" | "error"
    pub status: String,
    pub samples_len: usize,
    pub elapsed_ms: u64,
    pub error: Option<String>,
}

#[derive(Serialize, Debug, Clone)]
pub struct TestSupertonicResult {
    pub mode: String,
    pub sample_rate: u32,
    pub num_speakers: i32,
    pub coverage: Option<Vec<CoverageEntry>>,
    pub stress: Option<StressResult>,
    pub unsupported: Option<Vec<UnsupportedEntry>>,
    pub total_elapsed_ms: u64,
}

pub struct SupertonicEngineState {
    pub engine: Arc<Mutex<Option<OfflineTts>>>,
}

impl SupertonicEngineState {
    /// Create an uninitialized state (engine = None).
    /// The app can start even if Supertonic model files are missing —
    /// the `test_supertonic` command will return a clear error in that case.
    pub fn uninitialized() -> Self {
        Self {
            engine: Arc::new(Mutex::new(None)),
        }
    }
}

/// Compose the Supertonic model directory from an AppData root (per D-12).
///
/// Split out from [`get_supertonic_model_dir`] so headless tests can build the
/// identical path from a known AppData root without needing an `AppHandle` and
/// without duplicating the layout string literals.
pub fn supertonic_model_dir_from_app_data(app_data: PathBuf) -> PathBuf {
    app_data
        .join(SUPERTONIC_SUBDIR)
        .join(SUPERTONIC_MODEL_DIRNAME)
}

/// Resolve the Supertonic model directory under Tauri's AppData (per D-12).
/// Returns a clear error pointing the dev at the manual download URL if missing.
///
/// On macOS, for bundle identifier `com.tts.app`, this resolves to:
///   ~/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/
fn get_supertonic_model_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve AppData directory: {}", e))?;

    let model_dir = supertonic_model_dir_from_app_data(app_data.clone());

    eprintln!("Supertonic model dir: {}", model_dir.display());

    if !model_dir.exists() {
        return Err(format!(
            "Supertonic model directory not found at {}.\n\
             Download from:\n  {}\n\
             Then extract into:\n  {}/{}",
            model_dir.display(),
            SUPERTONIC_DOWNLOAD_URL,
            app_data.display(),
            SUPERTONIC_SUBDIR,
        ));
    }
    Ok(model_dir)
}

/// Initialize the sherpa-onnx Supertonic 3 TTS engine.
///
/// Loads all 7 model files from the AppData directory. Call once during app
/// startup via the Tauri `setup` hook. Returns Err with a descriptive message
/// if any file is missing (the caller can fall back to `uninitialized()`).
pub fn init_engine(app: &AppHandle) -> Result<SupertonicEngineState, String> {
    let model_dir = get_supertonic_model_dir(app)?;
    init_engine_from_dir(model_dir)
}

/// Tauri-free core of [`init_engine`]: build the engine from an already-resolved
/// model directory.
///
/// Kept public and `AppHandle`-free so the headless spike harness
/// (`tests/supertonic_spike.rs`) exercises the exact same initialization path the
/// GUI app uses. Phase 2 can also call this directly when the Model Manager has
/// already resolved a download location.
pub fn init_engine_from_dir(model_dir: PathBuf) -> Result<SupertonicEngineState, String> {
    Ok(SupertonicEngineState {
        engine: Arc::new(Mutex::new(Some(init_supertonic_tts_from_dir(model_dir)?))),
    })
}

/// Bare-engine core: build a plain [`OfflineTts`] from an already-resolved model directory.
///
/// This is what the `OfflineEngineSlot` lazy loader calls (ENG-05). [`init_engine_from_dir`]
/// wraps it so the Phase 1 spike harnesses (`tests/supertonic_spike.rs`,
/// `tests/supertonic_voices.rs`) keep driving the identical construction path.
/// Mirrors `offline::init_kokoro_from_dir`.
pub fn init_supertonic_tts_from_dir(model_dir: PathBuf) -> Result<OfflineTts, String> {
    // Verify all 7 expected files exist before attempting to load.
    for required in SUPERTONIC_REQUIRED_FILES {
        let p = model_dir.join(required);
        if !p.exists() {
            return Err(format!("Missing Supertonic model file: {}", p.display()));
        }
    }

    eprintln!(
        "Initializing Supertonic TTS engine from: {}",
        model_dir.display()
    );

    // Small helper to keep the config block readable.
    let p = |name: &str| Some(model_dir.join(name).to_string_lossy().into_owned());

    let config = OfflineTtsConfig {
        model: OfflineTtsModelConfig {
            supertonic: OfflineTtsSupertonicModelConfig {
                duration_predictor: p("duration_predictor.int8.onnx"),
                text_encoder: p("text_encoder.int8.onnx"),
                vector_estimator: p("vector_estimator.int8.onnx"),
                vocoder: p("vocoder.int8.onnx"),
                tts_json: p("tts.json"),
                unicode_indexer: p("unicode_indexer.bin"),
                voice_style: p("voice.bin"),
                ..Default::default()
            },
            num_threads: 2,
            debug: false,
            provider: Some("cpu".to_string()),
            ..Default::default()
        },
        max_num_sentences: 1,
        // Supertonic has no .fst rule files (unlike Kokoro).
        rule_fsts: None,
        ..Default::default()
    };

    let engine = OfflineTts::create(&config).ok_or_else(|| {
        "Failed to create Supertonic TTS engine. Check model files and sherpa-onnx version."
            .to_string()
    })?;

    let sr = engine.sample_rate();
    let nspk = engine.num_speakers();
    eprintln!(
        "Supertonic initialized: sample_rate={}, num_speakers={}",
        sr, nspk
    );

    // Sanity warnings — non-fatal so the spike can still proceed and capture the divergence.
    if sr != 44100 {
        eprintln!("WARN: Unexpected Supertonic 3 sample rate: {}", sr);
    }
    if nspk != 10 {
        eprintln!("WARN: Expected num_speakers=10 (Supertonic 3), got {}", nspk);
    }

    Ok(engine)
}

/// Synthesis outcome captured at the call site. Never panics; `None`/empty audio
/// from sherpa-onnx is mapped to `status: "error"`/`"empty"` respectively.
pub struct SynthesisOutcome {
    /// "ok" | "empty" | "error"
    pub status: String,
    pub samples_len: usize,
    pub sample_rate: u32,
    pub elapsed_ms: u64,
    pub error: Option<String>,
}

/// Run one Supertonic generate_with_config call.
///
/// Per CONTEXT D-08, the audio bytes are NOT persisted — we only return the outcome
/// metadata (length, sample rate, status).
pub fn synth_once(
    engine: &OfflineTts,
    text: &str,
    sid: i32,
    lang: &str,
    num_steps: i32,
    speed: f32,
) -> SynthesisOutcome {
    let mut extra: HashMap<String, Value> = HashMap::new();
    extra.insert("lang".to_string(), Value::String(lang.to_string()));

    let gen_config = GenerationConfig {
        sid,
        speed,
        num_steps,
        extra: Some(extra),
        ..Default::default()
    };

    let t0 = Instant::now();
    let audio_opt =
        engine.generate_with_config(text, &gen_config, None::<fn(&[f32], f32) -> bool>);
    let elapsed_ms = t0.elapsed().as_millis() as u64;

    match audio_opt {
        None => SynthesisOutcome {
            status: "error".to_string(),
            samples_len: 0,
            sample_rate: 0,
            elapsed_ms,
            error: Some(
                "generate_with_config returned None (likely invalid lang or sid out of range)"
                    .to_string(),
            ),
        },
        Some(audio) => {
            let samples = audio.samples();
            // Per Pitfall #6: ALWAYS read sample_rate from audio, never hardcode.
            let sample_rate = audio.sample_rate() as u32;
            if samples.is_empty() {
                SynthesisOutcome {
                    status: "empty".to_string(),
                    samples_len: 0,
                    sample_rate,
                    elapsed_ms,
                    error: Some("Empty samples returned".to_string()),
                }
            } else {
                // Exercise the WAV writer on the real sample rate without persisting
                // anything (D-08). A failure here is a real finding, so it is surfaced.
                match pcm_to_wav_bytes(samples, sample_rate) {
                    Ok(_) => SynthesisOutcome {
                        status: "ok".to_string(),
                        samples_len: samples.len(),
                        sample_rate,
                        elapsed_ms,
                        error: None,
                    },
                    Err(e) => SynthesisOutcome {
                        status: "error".to_string(),
                        samples_len: samples.len(),
                        sample_rate,
                        elapsed_ms,
                        error: Some(format!("pcm_to_wav_bytes failed: {}", e)),
                    },
                }
            }
        }
    }
}

/// 70-call coverage matrix: all voices × all supported languages.
/// Per D-14. Runs back-to-back (no inter-call sleep) under `spawn_blocking`
/// to keep the Tokio runtime responsive.
pub async fn run_coverage_matrix(
    state: tauri::State<'_, SupertonicEngineState>,
) -> Result<TestSupertonicResult, String> {
    run_coverage_matrix_with_engine(Arc::clone(&state.engine)).await
}

/// Tauri-free core of [`run_coverage_matrix`]. See that function for semantics.
pub async fn run_coverage_matrix_with_engine(
    engine_arc: Arc<Mutex<Option<OfflineTts>>>,
) -> Result<TestSupertonicResult, String> {
    let t_start = Instant::now();

    let (coverage, engine_sr, engine_nspk) =
        spawn_blocking(move || -> Result<(Vec<CoverageEntry>, u32, i32), String> {
            let guard = engine_arc
                .lock()
                .map_err(|_| "Engine lock poisoned".to_string())?;
            let engine = guard.as_ref().ok_or_else(|| {
                "Supertonic engine not initialized — verify model files at AppData path".to_string()
            })?;

            let nspk = engine.num_speakers();
            let engine_sr = engine.sample_rate() as u32;
            let mut results = Vec::with_capacity((nspk as usize) * SUPERTONIC_LANGS.len());

            for sid in 0..nspk {
                for (lang, sample_text) in SUPERTONIC_LANGS {
                    let outcome =
                        synth_once(engine, sample_text, sid, lang, DEFAULT_NUM_STEPS, 1.0);
                    eprintln!(
                        "[coverage] sid={} lang={} status={} samples={} elapsed_ms={}",
                        sid, lang, outcome.status, outcome.samples_len, outcome.elapsed_ms,
                    );
                    results.push(CoverageEntry {
                        voice_sid: sid,
                        lang: lang.to_string(),
                        status: outcome.status,
                        samples_len: outcome.samples_len,
                        sample_rate: outcome.sample_rate,
                        elapsed_ms: outcome.elapsed_ms,
                        error: outcome.error,
                    });
                }
            }
            Ok((results, engine_sr, nspk))
        })
        .await
        .map_err(|e| format!("Coverage task panicked: {}", e))??;

    Ok(TestSupertonicResult {
        mode: "coverage".to_string(),
        sample_rate: engine_sr,
        num_speakers: engine_nspk,
        coverage: Some(coverage),
        stress: None,
        unsupported: None,
        total_elapsed_ms: t_start.elapsed().as_millis() as u64,
    })
}

/// 50-call reuse stress loop: same voice + same lang, back-to-back (no sleep).
/// Per D-15. Back-to-back pacing is intentional — it's the worst case for
/// revealing `OfflineTts` internal-state bugs (Pitfall #2).
pub async fn run_stress_loop(
    state: tauri::State<'_, SupertonicEngineState>,
) -> Result<TestSupertonicResult, String> {
    run_stress_loop_with_engine(Arc::clone(&state.engine)).await
}

/// Tauri-free core of [`run_stress_loop`]. See that function for semantics.
pub async fn run_stress_loop_with_engine(
    engine_arc: Arc<Mutex<Option<OfflineTts>>>,
) -> Result<TestSupertonicResult, String> {
    let t_start = Instant::now();

    let (stress, engine_sr, engine_nspk) =
        spawn_blocking(move || -> Result<(StressResult, u32, i32), String> {
            let guard = engine_arc
                .lock()
                .map_err(|_| "Engine lock poisoned".to_string())?;
            let engine = guard
                .as_ref()
                .ok_or_else(|| "Supertonic engine not initialized".to_string())?;

            let engine_sr = engine.sample_rate() as u32;
            let engine_nspk = engine.num_speakers();

            let mut successful = 0u32;
            let mut elapsed_per_call: Vec<u64> = Vec::with_capacity(STRESS_CALLS as usize);
            let mut first_call_ms = 0u64;
            let mut last_call_ms = 0u64;
            let mut final_error: Option<String> = None;
            let mut sample_rate_seen: u32 = 0;

            for i in 0..STRESS_CALLS {
                let outcome = synth_once(
                    engine,
                    STRESS_TEXT,
                    STRESS_SID,
                    STRESS_LANG,
                    DEFAULT_NUM_STEPS,
                    1.0,
                );
                if i == 0 {
                    first_call_ms = outcome.elapsed_ms;
                }
                if i == STRESS_CALLS - 1 {
                    last_call_ms = outcome.elapsed_ms;
                }
                elapsed_per_call.push(outcome.elapsed_ms);
                if outcome.status == "ok" {
                    successful += 1;
                    sample_rate_seen = outcome.sample_rate;
                } else if final_error.is_none() {
                    final_error = outcome.error.clone();
                }
                eprintln!(
                    "[stress] iter={} status={} samples={} elapsed_ms={}",
                    i, outcome.status, outcome.samples_len, outcome.elapsed_ms,
                );
            }

            let mean_call_ms = if STRESS_CALLS > 0 {
                elapsed_per_call.iter().sum::<u64>() as f64 / STRESS_CALLS as f64
            } else {
                0.0
            };
            let max_call_ms = *elapsed_per_call.iter().max().unwrap_or(&0);

            Ok((
                StressResult {
                    voice_sid: STRESS_SID,
                    lang: STRESS_LANG.to_string(),
                    total_calls: STRESS_CALLS,
                    successful_calls: successful,
                    first_call_ms,
                    last_call_ms,
                    mean_call_ms,
                    max_call_ms,
                    sample_rate: sample_rate_seen,
                    final_error,
                },
                engine_sr,
                engine_nspk,
            ))
        })
        .await
        .map_err(|e| format!("Stress task panicked: {}", e))??;

    Ok(TestSupertonicResult {
        mode: "stress".to_string(),
        sample_rate: engine_sr,
        num_speakers: engine_nspk,
        coverage: None,
        stress: Some(stress),
        unsupported: None,
        total_elapsed_ms: t_start.elapsed().as_millis() as u64,
    })
}

/// Unsupported-language probe: send `lang="zh"` and `lang="th"` to Supertonic and
/// capture the failure mode (expected: empty audio + `Invalid language` LOGE on
/// stderr, no panic). Per D-16.
pub async fn run_unsupported_probe(
    state: tauri::State<'_, SupertonicEngineState>,
) -> Result<TestSupertonicResult, String> {
    run_unsupported_probe_with_engine(Arc::clone(&state.engine)).await
}

/// Tauri-free core of [`run_unsupported_probe`]. See that function for semantics.
pub async fn run_unsupported_probe_with_engine(
    engine_arc: Arc<Mutex<Option<OfflineTts>>>,
) -> Result<TestSupertonicResult, String> {
    let t_start = Instant::now();

    let (unsupported, engine_sr, engine_nspk) =
        spawn_blocking(move || -> Result<(Vec<UnsupportedEntry>, u32, i32), String> {
            let guard = engine_arc
                .lock()
                .map_err(|_| "Engine lock poisoned".to_string())?;
            let engine = guard
                .as_ref()
                .ok_or_else(|| "Supertonic engine not initialized".to_string())?;

            let engine_sr = engine.sample_rate() as u32;
            let engine_nspk = engine.num_speakers();

            let mut results = Vec::with_capacity(SUPERTONIC_UNSUPPORTED_LANGS.len());
            for (lang, sample_text) in SUPERTONIC_UNSUPPORTED_LANGS {
                let outcome = synth_once(engine, sample_text, 0, lang, DEFAULT_NUM_STEPS, 1.0);
                eprintln!(
                    "[unsupported] lang={} status={} samples={} elapsed_ms={}",
                    lang, outcome.status, outcome.samples_len, outcome.elapsed_ms,
                );
                results.push(UnsupportedEntry {
                    lang: lang.to_string(),
                    status: outcome.status,
                    samples_len: outcome.samples_len,
                    elapsed_ms: outcome.elapsed_ms,
                    error: outcome.error,
                });
            }
            Ok((results, engine_sr, engine_nspk))
        })
        .await
        .map_err(|e| {
            format!(
                "Unsupported probe task panicked (UNEXPECTED — Supertonic should not panic on lang mismatch): {}",
                e,
            )
        })??;

    Ok(TestSupertonicResult {
        mode: "unsupported".to_string(),
        sample_rate: engine_sr,
        num_speakers: engine_nspk,
        coverage: None,
        stress: None,
        unsupported: Some(unsupported),
        total_elapsed_ms: t_start.elapsed().as_millis() as u64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_uninitialized_state() {
        let state = SupertonicEngineState::uninitialized();
        let guard = state.engine.lock().expect("lock not poisoned");
        assert!(guard.is_none(), "uninitialized state must have engine=None");
    }

    #[test]
    fn test_required_files_list_has_seven_entries() {
        // Supertonic 3 ships exactly 7 model files. If upstream layout changes,
        // catch it here.
        assert_eq!(SUPERTONIC_REQUIRED_FILES.len(), 7);
        assert!(SUPERTONIC_REQUIRED_FILES.contains(&"duration_predictor.int8.onnx"));
        assert!(SUPERTONIC_REQUIRED_FILES.contains(&"text_encoder.int8.onnx"));
        assert!(SUPERTONIC_REQUIRED_FILES.contains(&"vector_estimator.int8.onnx"));
        assert!(SUPERTONIC_REQUIRED_FILES.contains(&"vocoder.int8.onnx"));
        assert!(SUPERTONIC_REQUIRED_FILES.contains(&"tts.json"));
        assert!(SUPERTONIC_REQUIRED_FILES.contains(&"unicode_indexer.bin"));
        assert!(SUPERTONIC_REQUIRED_FILES.contains(&"voice.bin"));
    }

    #[test]
    fn test_model_subdir_and_dirname_constants() {
        // Per D-12, the AppData layout is fixed. Catch accidental renames.
        assert_eq!(SUPERTONIC_SUBDIR, "models/supertonic");
        assert_eq!(
            SUPERTONIC_MODEL_DIRNAME,
            "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
        );
    }

    #[test]
    fn test_download_url_targets_sherpa_onnx_releases() {
        // The download URL is the source of truth for 01-VERIFICATION.md.
        assert!(
            SUPERTONIC_DOWNLOAD_URL.starts_with("https://github.com/k2-fsa/sherpa-onnx/releases")
        );
        assert!(SUPERTONIC_DOWNLOAD_URL.ends_with(".tar.bz2"));
        assert!(SUPERTONIC_DOWNLOAD_URL.contains(SUPERTONIC_MODEL_DIRNAME));
    }

    #[test]
    fn test_supertonic_langs_has_seven_entries() {
        // D-14: 7 supported languages = EN, JA, KO, FR, DE, ES, VI.
        assert_eq!(SUPERTONIC_LANGS.len(), 7);
        let codes: Vec<&str> = SUPERTONIC_LANGS.iter().map(|(c, _)| *c).collect();
        assert!(codes.contains(&"en"));
        assert!(codes.contains(&"ja"));
        assert!(codes.contains(&"ko"));
        assert!(codes.contains(&"fr"));
        assert!(codes.contains(&"de"));
        assert!(codes.contains(&"es"));
        assert!(codes.contains(&"vi"));
        // ZH and TH MUST NOT appear here — they belong to the unsupported probe.
        assert!(!codes.contains(&"zh"));
        assert!(!codes.contains(&"th"));
    }

    #[test]
    fn test_supertonic_unsupported_langs_has_zh_and_th() {
        // D-16: probe captures the failure mode for ZH + TH.
        assert_eq!(SUPERTONIC_UNSUPPORTED_LANGS.len(), 2);
        let codes: Vec<&str> = SUPERTONIC_UNSUPPORTED_LANGS
            .iter()
            .map(|(c, _)| *c)
            .collect();
        assert!(codes.contains(&"zh"));
        assert!(codes.contains(&"th"));
    }

    #[test]
    fn test_sample_texts_are_non_empty_and_language_appropriate() {
        for (code, text) in SUPERTONIC_LANGS {
            assert!(!text.is_empty(), "lang={} sample text is empty", code);
        }
        // Spot-check language-appropriate scripts:
        let ja = SUPERTONIC_LANGS.iter().find(|(c, _)| *c == "ja").unwrap().1;
        assert!(
            ja.chars().any(|c| ('\u{3040}'..='\u{30FF}').contains(&c)),
            "JA sample should contain hiragana/katakana, got: {}",
            ja,
        );
        let ko = SUPERTONIC_LANGS.iter().find(|(c, _)| *c == "ko").unwrap().1;
        assert!(
            ko.chars().any(|c| ('\u{AC00}'..='\u{D7A3}').contains(&c)),
            "KO sample should contain hangul, got: {}",
            ko,
        );
    }

    #[test]
    fn test_stress_constants_match_d15() {
        // D-15: 50 calls, same voice + same lang. SID=0, lang=en.
        assert_eq!(STRESS_CALLS, 50);
        assert_eq!(STRESS_SID, 0);
        assert_eq!(STRESS_LANG, "en");
        assert!(!STRESS_TEXT.is_empty());
    }

    #[test]
    fn test_result_structs_serialize_to_json() {
        // Ensure the Tauri command return type round-trips through serde_json.
        let entry = CoverageEntry {
            voice_sid: 0,
            lang: "en".to_string(),
            status: "ok".to_string(),
            samples_len: 12345,
            sample_rate: 44100,
            elapsed_ms: 250,
            error: None,
        };
        let json = serde_json::to_string(&entry).expect("CoverageEntry serializes");
        assert!(json.contains("voice_sid"));
        assert!(json.contains("\"status\":\"ok\""));

        let result = TestSupertonicResult {
            mode: "coverage".to_string(),
            sample_rate: 44100,
            num_speakers: 10,
            coverage: Some(vec![entry]),
            stress: None,
            unsupported: None,
            total_elapsed_ms: 1000,
        };
        let json = serde_json::to_string(&result).expect("TestSupertonicResult serializes");
        assert!(json.contains("\"mode\":\"coverage\""));
    }
}
