use tauri::ipc::Response;

use crate::state::AppState;
use crate::tts::google;

#[tauri::command]
pub async fn synthesize(
    state: tauri::State<'_, AppState>,
    text: String,
    language_code: String,
    voice_name: String,
    api_key: String,
) -> Result<Response, String> {
    if text.trim().is_empty() {
        return Err("Text is empty".to_string());
    }

    let audio_bytes =
        google::synthesize_speech(&state.http_client, &api_key, &text, &language_code, &voice_name)
            .await?;

    Ok(Response::new(audio_bytes))
}
