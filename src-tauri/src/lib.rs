mod commands;
mod state;
mod tts;

use state::AppState;
use tauri::Manager;
use crate::tts::offline::TtsEngineState;
use crate::tts::streaming::PlaybackAbortState;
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
