//! D-17 manual listen check: assign Male/Female labels to Supertonic's 10 speaker ids.
//!
//! The sid -> gender mapping is UNDOCUMENTED upstream. Phase 1 flagged it as unresolved and
//! D-17 forbids assuming `sid 0-4 = male`. This harness plays each sid so a human can label it.
//! Its output is the literal content of `src/lib/supertonicVoices.ts`.
//!
//! Run: cd src-tauri && cargo test --test supertonic_voices listen_all_ten_sids -- --ignored --nocapture
//!
//! Prerequisite: the Supertonic 3 model extracted to
//! `~/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/`
//!
//! This test asserts only what a machine can assert: 10 speakers, every sid generates audio,
//! every result is 44.1 kHz. Gender is NOT machine-assertable — that is the whole point.

use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Command;

use tts_lib::spike::{self, DEFAULT_NUM_STEPS};

/// The AppData root the app resolves on macOS for bundle id `com.tts.app`.
/// Copied verbatim from `tests/supertonic_spike.rs`.
fn app_data_root() -> PathBuf {
    let home = std::env::var("HOME").expect("HOME must be set");
    PathBuf::from(home)
        .join("Library")
        .join("Application Support")
        .join("com.tts.app")
}

#[test]
#[ignore = "plays audio out loud; run manually for the D-17 listen check"]
fn listen_all_ten_sids() {
    let model_dir = spike::supertonic_model_dir_from_app_data(app_data_root());
    assert!(
        model_dir.is_dir(),
        "Supertonic model dir missing at {}",
        model_dir.display(),
    );

    let state = spike::init_engine_from_dir(model_dir)
        .unwrap_or_else(|e| panic!("Supertonic init_engine_from_dir failed: {}", e));

    // Lock once and hold the guard for the whole loop — one engine, ten generations.
    let guard = state.engine.lock().expect("engine lock");
    let engine = guard.as_ref().expect("engine initialized");

    let n = engine.num_speakers();
    assert_eq!(n, 10, "Supertonic 3 must report 10 speakers, got {n}");

    eprintln!(
        "\n>>> D-17 listen check: {n} speaker ids, same English sentence each time, 400 ms apart.\n\
         >>> Note Male or Female for every `=== sid N ===` heading below."
    );

    for sid in 0..n {
        eprintln!("\n=== sid {sid} — listen and note Male or Female ===");

        // A full sentence, not a two-word clip: vocal register is not reliably
        // judgeable from a fragment.
        let text = format!(
            "Hello. This is voice number {}, reading a short sentence so you can hear the pitch.",
            sid + 1
        );

        let mut extra: HashMap<String, serde_json::Value> = HashMap::new();
        extra.insert(
            "lang".to_string(),
            serde_json::Value::String("en".to_string()),
        );
        let gen_config = sherpa_onnx::GenerationConfig {
            sid,
            speed: 1.0,
            num_steps: DEFAULT_NUM_STEPS,
            extra: Some(extra),
            ..Default::default()
        };

        let audio = engine
            .generate_with_config(&text, &gen_config, None::<fn(&[f32], f32) -> bool>)
            .unwrap_or_else(|| panic!("sid {sid} produced no audio"));

        // Pitfall #6: read the sample rate off the result, never hardcode it.
        let sr = audio.sample_rate() as u32;
        assert_eq!(sr, 44100, "sid {sid} sample rate");

        let wav = spike::pcm_to_wav_bytes(audio.samples(), sr).expect("wav encode");
        let path = std::env::temp_dir().join(format!("supertonic-voice-sid{sid}.wav"));
        std::fs::write(&path, &wav)
            .unwrap_or_else(|e| panic!("write temp wav {}: {}", path.display(), e));

        eprintln!(
            "[sid {sid}] samples={} sample_rate={} wav_bytes={} duration={:.1}s",
            audio.samples().len(),
            sr,
            wav.len(),
            audio.samples().len() as f32 / sr as f32,
        );

        // `afplay` is macOS-only. On a platform without it, leave the file in place and
        // tell the human where it is rather than failing the harness.
        match Command::new("afplay").arg(&path).status() {
            Ok(status) if status.success() => {
                // Ephemeral by construction — nothing is collected.
                let _ = std::fs::remove_file(&path);
            }
            Ok(status) => {
                eprintln!(
                    "[manual] afplay exited with {status}; play this file yourself: {}",
                    path.display(),
                );
            }
            Err(e) => {
                eprintln!(
                    "[manual] afplay unavailable ({e}); play this file yourself: {}",
                    path.display(),
                );
            }
        }

        // Keep consecutive voices from running together.
        std::thread::sleep(std::time::Duration::from_millis(400));
    }

    eprintln!(
        "\n=== D-17 RESULT TEMPLATE — fill in and paste back ===\n\
         sid 0 = ?\n\
         sid 1 = ?\n\
         sid 2 = ?\n\
         sid 3 = ?\n\
         sid 4 = ?\n\
         sid 5 = ?\n\
         sid 6 = ?\n\
         sid 7 = ?\n\
         sid 8 = ?\n\
         sid 9 = ?\n\
         (Male/Female per sid; the 5 male sids become Male 1..5 in sid order, the 5 female sids \
         become Female 1..5 in sid order)\n\
         Mark a sid `Male?` / `Female?` if it is genuinely ambiguous, and say if the split is not 5/5."
    );
}
