use tauri::ipc::{Channel, Response};
use crate::state::AppState;
use crate::tts::google;
use crate::tts::offline;
use crate::tts::streaming;
use crate::tts::supertonic::{self, SupertonicEngineState, TestSupertonicResult};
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

/// Devtools-only Supertonic spike command. Per D-09, callable from the Tauri
/// devtools console via `invoke('test_supertonic', { mode: 'coverage' })`.
///
/// Modes:
/// - `"coverage"`    — all voices × 7 langs synthesis calls (D-14)
/// - `"stress"`      — 50 consecutive same-voice/same-lang calls (D-15, Pitfall #2 gate)
/// - `"unsupported"` — probe ZH + TH for failure-mode capture (D-16)
///
/// Returns a `TestSupertonicResult` (auto-serialized to JSON by Tauri) that the
/// developer pastes into `.planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md`.
#[tauri::command]
pub async fn test_supertonic(
    mode: String,
    supertonic_state: tauri::State<'_, SupertonicEngineState>,
) -> Result<TestSupertonicResult, String> {
    match mode.as_str() {
        "coverage" => supertonic::run_coverage_matrix(supertonic_state).await,
        "stress" => supertonic::run_stress_loop(supertonic_state).await,
        "unsupported" => supertonic::run_unsupported_probe(supertonic_state).await,
        other => Err(format!(
            "Unknown mode: {}. Use 'coverage', 'stress', or 'unsupported'.",
            other
        )),
    }
}
