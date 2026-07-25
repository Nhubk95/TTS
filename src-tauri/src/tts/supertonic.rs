//! Supertonic 3 on-device TTS engine — Phase 1 integration spike.
//!
//! Mirrors `super::offline` (Kokoro) but uses `OfflineTtsSupertonicModelConfig`
//! and reads model files from the AppData directory (NOT bundled per Pitfall #3).
//!
//! Per CONTEXT D-17/D-18: production-quality code; Phase 2 will wire this into
//! the `EngineId` dispatcher without refactoring this module.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use sherpa_onnx::{
    OfflineTts, OfflineTtsConfig, OfflineTtsModelConfig, OfflineTtsSupertonicModelConfig,
};
use tauri::{AppHandle, Manager};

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

    let model_dir = app_data
        .join(SUPERTONIC_SUBDIR)
        .join(SUPERTONIC_MODEL_DIRNAME);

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

    Ok(SupertonicEngineState {
        engine: Arc::new(Mutex::new(Some(engine))),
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
}
