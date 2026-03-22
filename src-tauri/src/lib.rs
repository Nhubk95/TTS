mod commands;
mod state;
mod tts;

use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_secure_storage::init())
        .manage(AppState {
            http_client: reqwest::Client::new(),
        })
        .invoke_handler(tauri::generate_handler![
            commands::tts::synthesize,
            commands::tts::get_voices,
            commands::settings::test_api_key,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
