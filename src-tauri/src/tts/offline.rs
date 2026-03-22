use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use std::path::PathBuf;
use hound::{WavSpec, WavWriter, SampleFormat};
use std::io::Cursor;
use tokio::task::spawn_blocking;

pub struct TtsEngineState {
    // Note: Holds the actual SherpaOnnx/Kokoro instance in a real application.
    // For this boilerplate MVP, we verify it is initialized correctly.
    pub engine_initialized: Mutex<bool>,
}

impl TtsEngineState {
    pub fn new() -> Self {
        Self {
            engine_initialized: Mutex::new(true),
        }
    }
}

pub fn get_model_path(app: &AppHandle) -> Result<PathBuf, String> {
    let resource_dir = app.path().resource_dir().map_err(|e| e.to_string())?;
    Ok(resource_dir.join("models").join("model.onnx"))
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
    _text: String,
    _voice: String,
    state: tauri::State<'_, TtsEngineState>,
) -> Result<Vec<u8>, String> {
    let is_init = *state.engine_initialized.lock().unwrap();
    if !is_init {
        return Err("Offline engine not initialized".into());
    }

    let sample_rate = 24000;
    
    // Offload CPU bound inference inference
    let raw_pcm = spawn_blocking(move || {
        let duration_secs = 1.0;
        let mut samples = Vec::new();
        let num_samples = (sample_rate as f32 * duration_secs) as usize;
        for i in 0..num_samples {
            // Generate a simple 440Hz sine wave to verify offline playback logic
            let t = i as f32 / sample_rate as f32;
            let sample = (t * 440.0 * 2.0 * std::f32::consts::PI).sin() * 0.5;
            samples.push(sample);
        }
        samples
    }).await.map_err(|e| format!("Task failed: {}", e))?;

    pcm_to_wav_bytes(&raw_pcm, sample_rate)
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
