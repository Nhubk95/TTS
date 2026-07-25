use tauri::ipc::{Channel, Response};
use tauri::Manager;
use crate::state::AppState;
use crate::tts::engine::{EngineId, LoadedEngine, OfflineEngineSlot};
use crate::tts::google;
use crate::tts::offline;
use crate::tts::streaming;
use crate::tts::supertonic::{self, SupertonicEngineState, TestSupertonicResult};
use sherpa_onnx::GenerationConfig;
use std::collections::HashMap;
use std::sync::Arc;

/// ENG-04 / D-15. Per-engine generation config.
///
/// `GenerationConfig::default()` gives `num_steps: 5` and `extra: None`. For Supertonic that
/// means no language and the wrong step count: `generate_with_config` returns `None` for every
/// sentence, which the streaming loop used to skip silently. Both values MUST be set per engine.
///
/// `speed` stays 1.0 for both engines on purpose: speed never reaches Rust. `useTts.ts` passes it
/// to `playAudio()`, which sets `AudioBufferSourceNode.playbackRate` with `preservesPitch = true`.
/// There is no engine-side speed knob to look for.
fn gen_config_for(engine: EngineId, sid: i32, lang: &str) -> GenerationConfig {
    match engine {
        EngineId::Supertonic => {
            let mut extra: HashMap<String, serde_json::Value> = HashMap::new();
            extra.insert(
                "lang".to_string(),
                serde_json::Value::String(lang.to_string()),
            );
            GenerationConfig {
                sid,
                speed: 1.0,
                num_steps: crate::tts::supertonic::DEFAULT_NUM_STEPS, // 8, not the crate default 5
                extra: Some(extra),
                ..Default::default()
            }
        }
        EngineId::Kokoro => GenerationConfig {
            sid,
            speed: 1.0,
            ..Default::default()
        },
        EngineId::Google => unreachable!("google never reaches the offline path"),
    }
}

/// Supertonic rejects an unsupported language with a 0 ms `None` whose error string
/// also covers "sid out of range" (Phase 1 finding). Mirror the frontend's capability
/// predicate here (Pattern 6) so the backend fails with a clear reason even if the
/// frontend is bypassed.
fn validate_language(id: EngineId, lang: &str) -> Result<(), String> {
    if id == EngineId::Supertonic
        && !crate::tts::supertonic::SUPERTONIC_LANGS
            .iter()
            .any(|(c, _)| *c == lang)
    {
        return Err(format!("Supertonic does not support language {lang}"));
    }
    Ok(())
}

/// D-09/D-13: load on demand, releasing the previous engine first. Never called for Google.
///
/// The blocking `OfflineTts::create` (~0.5–2 s) runs inside `spawn_blocking`, and the
/// `std::sync::MutexGuard` is only ever taken INSIDE that closure — never held across an `.await`.
async fn ensure_offline_engine(
    app: tauri::AppHandle,
    slot: Arc<OfflineEngineSlot>,
    id: EngineId,
) -> Result<(), String> {
    if slot.resident() == Some(id) {
        return Ok(());
    }

    let dir = match id {
        EngineId::Kokoro => crate::tts::offline::get_model_dir(&app)?,
        EngineId::Supertonic => {
            let app_data = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed to resolve AppData directory: {e}"))?;
            let d = crate::tts::supertonic::supertonic_model_dir_from_app_data(app_data);
            if !d.is_dir() {
                return Err(format!(
                    "Supertonic model directory not found at {}",
                    d.display()
                ));
            }
            d
        }
        EngineId::Google => return Err("google is not an offline engine".into()),
    };

    tokio::task::spawn_blocking(move || {
        let tts = match id {
            EngineId::Kokoro => crate::tts::offline::init_kokoro_from_dir(dir)?,
            EngineId::Supertonic => crate::tts::supertonic::init_supertonic_tts_from_dir(dir)?,
            EngineId::Google => unreachable!(),
        };
        let sample_rate = tts.sample_rate() as u32;
        slot.install(LoadedEngine {
            id,
            tts,
            sample_rate,
        });
        eprintln!("Loaded offline engine {id:?} (sample_rate={sample_rate})");
        Ok::<(), String>(())
    })
    .await
    .map_err(|e| format!("Engine load task failed: {e}"))?
}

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
    app: tauri::AppHandle,
    text: String,
    voice: String,
    lang: String,
    engine: String,
    on_chunk: Channel<streaming::ChunkEvent>,
    slot: tauri::State<'_, Arc<OfflineEngineSlot>>,
    playback_state: tauri::State<'_, streaming::PlaybackAbortState>,
) -> Result<(), String> {
    if text.trim().is_empty() {
        return Err("Text is empty".to_string());
    }

    let id = EngineId::parse(&engine)?;
    if id == EngineId::Google {
        return Err("Streaming is only available for offline engines".to_string());
    }
    validate_language(id, &lang)?;

    // Reset abort flag for new synthesis
    playback_state
        .abort_flag
        .store(false, std::sync::atomic::Ordering::Relaxed);

    let slot_arc = Arc::clone(&slot);
    ensure_offline_engine(app, Arc::clone(&slot_arc), id).await?;

    let cfg = gen_config_for(id, voice.parse().unwrap_or(0), &lang);
    let abort_flag = Arc::clone(&playback_state.abort_flag);

    streaming::synthesize_streaming_audio(text, cfg, on_chunk, slot_arc, abort_flag).await
}

#[tauri::command]
pub fn stop_synthesis(
    playback_state: tauri::State<'_, streaming::PlaybackAbortState>,
) {
    playback_state
        .abort_flag
        .store(true, std::sync::atomic::Ordering::Relaxed);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tts::engine::EngineId;

    #[test]
    fn gen_config_for_supertonic_sets_lang_and_num_steps() {
        let cfg = gen_config_for(EngineId::Supertonic, 3, "ja");
        assert_eq!(cfg.sid, 3);
        assert_eq!(
            cfg.num_steps,
            crate::tts::supertonic::DEFAULT_NUM_STEPS,
            "Supertonic must NOT inherit the crate default num_steps (5)"
        );
        assert_eq!(cfg.num_steps, 8);
        assert_eq!(cfg.speed, 1.0);
        let extra = cfg
            .extra
            .as_ref()
            .expect("Supertonic needs `extra`; without it generate_with_config returns None");
        assert_eq!(
            extra.get("lang"),
            Some(&serde_json::Value::String("ja".to_string())),
            "the `lang` key is the whole reason Supertonic produces audio at all"
        );
    }

    #[test]
    fn gen_config_for_supertonic_extra_has_exactly_one_key() {
        let cfg = gen_config_for(EngineId::Supertonic, 0, "en");
        let extra = cfg.extra.as_ref().expect("extra must be populated");
        assert_eq!(extra.len(), 1, "only `lang` belongs in extra, got: {extra:?}");
        assert!(extra.contains_key("lang"));
    }

    #[test]
    fn gen_config_for_kokoro_has_no_extra_and_the_default_num_steps() {
        let cfg = gen_config_for(EngineId::Kokoro, 3, "ja");
        assert_eq!(cfg.sid, 3);
        assert_eq!(cfg.speed, 1.0);
        assert!(
            cfg.extra.is_none(),
            "Kokoro takes no `extra` — a stray lang key would be meaningless to it"
        );
        assert_eq!(
            cfg.num_steps,
            GenerationConfig::default().num_steps,
            "Kokoro does not use num_steps; it must keep the crate default"
        );
    }

    /// Speed never reaches the engine — it is applied client-side via
    /// `AudioBufferSourceNode.playbackRate`. Pinned so nobody "fixes" it later.
    #[test]
    fn gen_config_for_leaves_speed_at_one_for_both_engines() {
        assert_eq!(gen_config_for(EngineId::Kokoro, 0, "en").speed, 1.0);
        assert_eq!(gen_config_for(EngineId::Supertonic, 0, "en").speed, 1.0);
    }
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
