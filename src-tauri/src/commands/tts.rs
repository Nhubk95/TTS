use tauri::ipc::{Channel, Response};
use crate::state::AppState;
use crate::tts::google;
use crate::tts::offline;
use crate::tts::streaming;
use std::sync::Arc;

#[tauri::command]
pub async fn synthesize(
    state: tauri::State<'_, AppState>,
    text: String,
    language_code: String,
    voice_name: String,
    api_key: String,
    engine: String,
    offline_state: tauri::State<'_, offline::TtsEngineState>,
) -> Result<Response, String> {
    if text.trim().is_empty() {
        return Err("Text is empty".to_string());
    }

    let audio_bytes = if engine == "offline" {
        offline::generate_offline_audio(text, voice_name, offline_state).await?
    } else {
        google::synthesize_speech(&state.http_client, &api_key, &text, &language_code, &voice_name).await?
    };

    Ok(Response::new(audio_bytes))
}

#[tauri::command]
pub async fn get_voices(
    state: tauri::State<'_, AppState>,
    api_key: String,
) -> Result<Vec<crate::tts::types::Voice>, String> {
    google::get_voices(&state.http_client, &api_key).await
}

#[tauri::command]
pub async fn synthesize_streaming(
    text: String,
    voice: String,
    on_chunk: Channel<streaming::ChunkEvent>,
    offline_state: tauri::State<'_, offline::TtsEngineState>,
    playback_state: tauri::State<'_, streaming::PlaybackAbortState>,
) -> Result<(), String> {
    if text.trim().is_empty() {
        return Err("Text is empty".to_string());
    }

    // Reset abort flag for new synthesis
    playback_state
        .abort_flag
        .store(false, std::sync::atomic::Ordering::Relaxed);

    let engine_arc = Arc::clone(&offline_state.engine);
    let abort_flag = Arc::clone(&playback_state.abort_flag);

    streaming::synthesize_streaming_audio(text, voice, on_chunk, engine_arc, abort_flag).await
}

#[tauri::command]
pub fn stop_synthesis(
    playback_state: tauri::State<'_, streaming::PlaybackAbortState>,
) {
    playback_state
        .abort_flag
        .store(true, std::sync::atomic::Ordering::Relaxed);
}
