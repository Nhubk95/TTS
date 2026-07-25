mod commands;
mod models;
mod state;
mod tts;

/// Spike surface: re-exports the engine internals that the headless harnesses in
/// `tests/supertonic_spike.rs` and `tests/supertonic_voices.rs` drive, so they
/// exercise exactly the same code path the GUI app uses.
///
/// Deliberately a narrow facade rather than `pub mod tts` — publishing the whole
/// module would also expose `google` internals the harnesses have no business with.
///
/// The devtools `test_supertonic` command it was born alongside is **retired**
/// (D-09, plan 02-06), but this facade is deliberately **kept**: it is the surface
/// the regression harness for that very refactor depends on. Removing the command
/// is safe; removing the facade is not.
pub mod spike {
    pub use crate::tts::engine::{generate_from_slot, EngineId, LoadedEngine, OfflineEngineSlot};
    pub use crate::tts::offline::pcm_to_wav_bytes;
    pub use crate::tts::streaming::{sentence_silence_ms, sentence_text, split_into_sentences};
    pub use crate::tts::supertonic::*;
}

use state::AppState;
use tauri::Manager;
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
            // D-09: NOTHING offline initializes here. Offline engines load lazily on
            // first Play, so a Cloud-only user carries zero engines instead of the
            // ~630 MB two-engine residency this hook used to create before the user
            // had touched anything.
            app.manage(std::sync::Arc::new(
                crate::tts::engine::OfflineEngineSlot::empty(),
            ));

            app.manage(PlaybackAbortState {
                abort_flag: Arc::new(AtomicBool::new(false)),
            });

            // D-07. Two flags, two jobs: `flag` is the cancel signal the download loop polls,
            // `in_progress` stops D-25's two download entry points racing on the same `.part`.
            app.manage(commands::models::DownloadCancelState {
                flag: Arc::new(AtomicBool::new(false)),
                in_progress: Arc::new(AtomicBool::new(false)),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::tts::synthesize,
            commands::tts::synthesize_streaming,
            commands::tts::stop_synthesis,
            commands::tts::release_offline_engine,
            commands::tts::get_voices,
            commands::models::model_status,
            commands::models::check_model_free_space,
            commands::models::start_model_download,
            commands::models::cancel_model_download,
            commands::models::remove_model,
            commands::settings::test_api_key,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
