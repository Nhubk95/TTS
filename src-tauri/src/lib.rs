mod commands;
mod models;
mod state;
mod tts;

/// Phase 1 spike surface: re-exports the engine internals that the headless
/// harness in `tests/supertonic_spike.rs` drives, so the spike exercises exactly
/// the same code path the GUI app uses.
///
/// Deliberately a narrow facade rather than `pub mod tts` — publishing the whole
/// module would also expose `streaming`/`google` internals that Phase 1 must not
/// touch. Retired together with the `test_supertonic` command in Phase 2 (D-09).
pub mod spike {
    pub use crate::tts::offline::pcm_to_wav_bytes;
    pub use crate::tts::supertonic::*;
}

use state::AppState;
use tauri::Manager;
use crate::tts::offline::TtsEngineState;
use crate::tts::streaming::PlaybackAbortState;
use crate::tts::supertonic::SupertonicEngineState;
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_secure_storage::init())
        .manage(AppState {
            http_client: reqwest::Client::new(),
        })
        .setup(|app| {
            let engine_state = crate::tts::offline::init_engine(&app.handle())
                .unwrap_or_else(|e| {
                    eprintln!("Warning: Failed to initialize offline TTS engine: {}", e);
                    TtsEngineState::uninitialized()
                });
            app.manage(engine_state);

            // NEW (Phase 1 spike): initialize Supertonic alongside Kokoro.
            // Falls back to uninitialized() if model files are missing at AppData path —
            // the test_supertonic command will then return a clear error.
            let supertonic_state = crate::tts::supertonic::init_engine(&app.handle())
                .unwrap_or_else(|e| {
                    eprintln!("Warning: Failed to initialize Supertonic TTS engine: {}", e);
                    SupertonicEngineState::uninitialized()
                });
            app.manage(supertonic_state);

            app.manage(std::sync::Arc::new(
                crate::tts::engine::OfflineEngineSlot::empty(),
            ));

            app.manage(PlaybackAbortState {
                abort_flag: Arc::new(AtomicBool::new(false)),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::tts::synthesize,
            commands::tts::synthesize_streaming,
            commands::tts::stop_synthesis,
            commands::tts::get_voices,
            commands::settings::test_api_key,
            commands::tts::test_supertonic,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
