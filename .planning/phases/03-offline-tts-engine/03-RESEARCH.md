# Phase 03 Research: Offline TTS Engine Integration

## Standard Stack
- **Engine Binding**: Prefer **`sherpa-onnx`** as the single unified Rust TTS crate. As recently confirmed, `sherpa-onnx` officially supports Kokoro AI models alongside standard VITS/Piper models, completely solving the `espeak-ng` system-level dynamic linking hell for high-quality TTS. `sherpa-onnx` is highly recommended for cross-platform desktop compilation.
- **Model Bundling**: Tauri `tauri.conf.json` -> `bundle.resources` array. Models (`.onnx` and `tokens.txt`) are declared here so they are packed into the native installer.
- **Audio Formatting**: Use the Rust **`hound`** crate to convert the raw `Vec<f32>` PCM float samples from the TTS engine into an in-memory WAV byte array (`Vec<u8>`). This allows a perfect drop-in replacement for the existing Google Cloud API response without rewriting the frontend `AudioBuffer` decoding logic.

## Architecture Patterns
1. **Singleton Managed State**: A 100MB+ ONNX model takes hundreds of milliseconds to load and uses significant RAM. Load the model *once* during application startup using Tauri's `setup` hook and store it in `app.manage(Mutex<Option<TtsEngine>>)`.
2. **Resource Path Resolution**: Never use hardcoded paths like `./models/`. Always use `app_handle.path().resource_dir()` to dynamically locate the bundled models in production compiled apps.
3. **Async / Off-thread Inference**: Neural network inference blocks the thread. Wrap the synthesis call in `tokio::task::spawn_blocking` within the Tauri command so the desktop UI remains responsive during generation.
4. **Unified Command Interface**: Extend the existing `synthesize` Tauri command to accept an `engine` parameter (e.g., `"google"` or `"offline"`), so the frontend doesn't need completely disparate logic branches for playing audio.

## Don't Hand-Roll
- **WAV encapsulation**: Do not prepend binary WAV headers manually in JavaScript or Rust. Use the robust `hound` crate in Rust to encode the PCM vector to WAV bytes safely.
- **ONNX bindings**: Do not manually wrap `ort` (ONNX Runtime) unless absolutely necessary. Rely on the higher-level abstraction crates (`sherpa-onnx` or `kokoros`) which handle the text-to-token preparation natively.
- **Asset path joining**: Do not concatenate strings for paths. Use `std::path::PathBuf` and Tauri's path resolver to ensure Windows/macOS path slash compatibility.

## Common Pitfalls
1. **CI/CD Build Failures**: Crates relying on `espeak-ng-sys` or `onnxruntime-sys` often fail on GitHub Actions unless the runner installs the OS-level libraries (e.g., `apt-get install libespeak-ng-dev`). If using `kokoros` or a similar espeak-dependent tree, coordinate the CI workflow updates carefully.
2. **Main Thread Blocking**: Initializing the TTS engine (loading ONNX into RAM) directly in a synchronous command will freeze the Tauri window.
3. **Missing Bundled Files**: Failing to include all required configuration files (like `lexicon.txt` or `tokens.txt` alongside `model.onnx`) in the Tauri `resources` array will result in runtime panics in production despite working in `tauri dev`.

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
