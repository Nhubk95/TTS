use crate::state::AppState;
use crate::tts::google;

#[tauri::command]
pub async fn test_api_key(
    state: tauri::State<'_, AppState>,
    api_key: String,
) -> Result<bool, String> {
    google::test_key(&state.http_client, &api_key).await
}
