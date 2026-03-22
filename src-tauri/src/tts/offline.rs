use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
use std::path::PathBuf;
use hound::{WavSpec, WavWriter, SampleFormat};
use std::io::Cursor;
use tokio::task::spawn_blocking;
use sherpa_onnx::{
    GenerationConfig, OfflineTts, OfflineTtsConfig, OfflineTtsKokoroModelConfig,
    OfflineTtsModelConfig,
};

use super::normalize::normalize_numbers;

pub struct TtsEngineState {
    pub engine: Arc<Mutex<Option<OfflineTts>>>,
}

impl TtsEngineState {
    /// Create an uninitialized state (engine = None).
    /// The app can start even if model files are missing.
    pub fn uninitialized() -> Self {
        Self {
            engine: Arc::new(Mutex::new(None)),
        }
    }
}

/// Resolve the Kokoro model directory from Tauri's resource path.
fn get_model_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let resource_dir = app
        .path()
        .resource_dir()
        .map_err(|e| format!("Failed to resolve resource directory: {}", e))?;

    eprintln!("Resource dir: {}", resource_dir.display());

    // In production builds, Tauri bundles resources relative to the resource dir.
    // On Windows NSIS/MSI installs, the resource dir is typically next to the exe.
    let model_dir = resource_dir.join("models").join("kokoro-multi-lang-v1_0");

    if model_dir.exists() {
        eprintln!("Model dir found at: {}", model_dir.display());
        return Ok(model_dir);
    }

    // Fallback: check if models are directly in resource_dir (flat bundle)
    let flat_model_dir = resource_dir.join("kokoro-multi-lang-v1_0");
    if flat_model_dir.exists() {
        eprintln!("Model dir found (flat) at: {}", flat_model_dir.display());
        return Ok(flat_model_dir);
    }

    // Fallback: check next to the executable
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let exe_model_dir = exe_dir.join("models").join("kokoro-multi-lang-v1_0");
            if exe_model_dir.exists() {
                eprintln!("Model dir found (exe-relative) at: {}", exe_model_dir.display());
                return Ok(exe_model_dir);
            }
        }
    }

    Err(format!(
        "Model directory not found. Searched:\n  - {}\n  - {}\nPlease reinstall the application.",
        model_dir.display(),
        flat_model_dir.display()
    ))
}

/// Initialize the sherpa-onnx Kokoro TTS engine.
///
/// Loads model files from the bundled resource directory. Call once during
/// app startup via the Tauri `setup` hook.
pub fn init_engine(app: &AppHandle) -> Result<TtsEngineState, String> {
    let model_dir = get_model_dir(app)?;

    // Verify the critical model file exists before attempting to load
    let model_path = model_dir.join("model.onnx");
    if !model_path.exists() {
        return Err(format!(
            "Offline speech model not found at {}. The app may need to be reinstalled.",
            model_path.display()
        ));
    }

    eprintln!("Initializing offline TTS engine from: {}", model_dir.display());

    // Collect .fst files for rule_fsts (date/number/phone normalization)
    let fst_files: Vec<String> = ["date-zh.fst", "number-zh.fst", "phone-zh.fst"]
        .iter()
        .map(|f| model_dir.join(f))
        .filter(|p| p.exists())
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    let rule_fsts = if fst_files.is_empty() {
        None
    } else {
        Some(fst_files.join(","))
    };

    let config = OfflineTtsConfig {
        model: OfflineTtsModelConfig {
            kokoro: OfflineTtsKokoroModelConfig {
                model: Some(model_dir.join("model.onnx").to_string_lossy().into_owned()),
                voices: Some(model_dir.join("voices.bin").to_string_lossy().into_owned()),
                tokens: Some(model_dir.join("tokens.txt").to_string_lossy().into_owned()),
                data_dir: Some(
                    model_dir
                        .join("espeak-ng-data")
                        .to_string_lossy()
                        .into_owned(),
                ),
                lexicon: Some(format!(
                    "{},{}",
                    model_dir.join("lexicon-us-en.txt").to_string_lossy(),
                    model_dir.join("lexicon-zh.txt").to_string_lossy(),
                )),
                ..Default::default()
            },
            num_threads: 2,
            ..Default::default()
        },
        rule_fsts,
        max_num_sentences: 1,
        ..Default::default()
    };

    let engine = OfflineTts::create(&config).ok_or_else(|| {
        "Failed to create offline TTS engine. Model files may be corrupted.".to_string()
    })?;

    eprintln!(
        "Offline TTS engine initialized: sample_rate={}, speakers={}",
        engine.sample_rate(),
        engine.num_speakers()
    );

    Ok(TtsEngineState {
        engine: Arc::new(Mutex::new(Some(engine))),
    })
}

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

pub async fn generate_offline_audio(
    text: String,
    voice: String,
    state: tauri::State<'_, TtsEngineState>,
) -> Result<Vec<u8>, String> {
    // Parse speaker ID from voice name (frontend sends "37" for jf_alpha, etc.)
    let sid: i32 = voice.parse().unwrap_or(0);

    // Clone the Arc so we can move it into the blocking task
    let engine_arc = Arc::clone(&state.engine);

    // Normalize numbers to words before synthesis
    let normalized_text = normalize_numbers(&text);

    let result = spawn_blocking(move || {
        let guard = engine_arc
            .lock()
            .map_err(|_| "Engine lock poisoned".to_string())?;

        let engine = guard.as_ref().ok_or_else(|| {
            "The offline speech model could not be loaded. Try restarting the app.".to_string()
        })?;

        let gen_config = GenerationConfig {
            sid,
            speed: 1.0,
            ..Default::default()
        };

        let audio = engine
            .generate_with_config(&normalized_text, &gen_config, None::<fn(&[f32], f32) -> bool>)
            .ok_or_else(|| {
                "Offline speech generation failed. Try again or switch to Google Cloud.".to_string()
            })?;

        let samples = audio.samples();
        if samples.is_empty() {
            return Err("Offline engine produced no audio samples.".to_string());
        }

        let sample_rate = audio.sample_rate() as u32;
        pcm_to_wav_bytes(samples, sample_rate)
    })
    .await
    .map_err(|e| format!("Offline TTS task failed: {}", e))??;

    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_pcm_to_wav_bytes() {
        let samples = vec![0.0, 0.5, -0.5, 0.0];
        let sample_rate = 24000;
        let wav_data = pcm_to_wav_bytes(&samples, sample_rate).expect("failed to convert to wav");

        // Check if output has WAV RIFF header
        assert!(wav_data.len() > 44); // 44 bytes minimum for wav header
        assert_eq!(&wav_data[0..4], b"RIFF");
        assert_eq!(&wav_data[8..12], b"WAVE");
    }
}
