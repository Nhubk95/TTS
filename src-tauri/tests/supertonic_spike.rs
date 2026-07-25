//! Phase 1 headless Supertonic 3 integration spike.
//!
//! These tests drive the real Supertonic model through the exact same engine code
//! the GUI app uses (via the `tts_lib::spike` facade), so the spike is repeatable
//! and re-runnable in Phase 2 / CI instead of living only in a devtools transcript.
//!
//! Every test that touches real model files is `#[ignore]`d, so a checkout without
//! the ~139 MB model (e.g. CI) still passes `cargo test`.
//!
//! Run the spike:
//!
//! ```bash
//! cd src-tauri
//! cargo test --test supertonic_spike -- --ignored --nocapture --test-threads=1
//! ```
//!
//! `--test-threads=1` is required: each test loads its own copy of the model, and
//! the RSS numbers are only meaningful without concurrent engines resident.
//!
//! Prerequisite (Task 0.3): the Supertonic 3 tarball extracted to
//! `~/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/`
//!
//! Outputs consumed by `01-VERIFICATION.md`:
//! - `/tmp/supertonic-coverage.json`
//! - `/tmp/supertonic-stress.json`
//! - `/tmp/supertonic-unsupported.json`

use std::path::PathBuf;
use std::process::Command;

use tts_lib::spike::{
    self, SupertonicEngineState, SUPERTONIC_LANGS, SUPERTONIC_UNSUPPORTED_LANGS, STRESS_CALLS,
    DEFAULT_NUM_STEPS,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Resident set size of *this test process* in MB.
///
/// NOTE: this is the test binary, NOT the Tauri GUI app. The two are not
/// interchangeable — the GUI additionally hosts a WebView, the Kokoro engine and
/// the Tauri runtime. Recorded separately in `01-VERIFICATION.md`.
fn rss_mb() -> f64 {
    let pid = std::process::id().to_string();
    let out = Command::new("ps")
        .args(["-o", "rss=", "-p", &pid])
        .output()
        .expect("ps must be available on macOS");
    String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse::<f64>()
        .map(|kb| kb / 1024.0)
        .unwrap_or(-1.0)
}

/// The AppData root the app resolves on macOS for bundle id `com.tts.app`.
fn app_data_root() -> PathBuf {
    let home = std::env::var("HOME").expect("HOME must be set");
    PathBuf::from(home)
        .join("Library")
        .join("Application Support")
        .join("com.tts.app")
}

/// Initialize Supertonic from the real AppData path, or panic with the same
/// actionable message the app would print.
fn init_supertonic() -> SupertonicEngineState {
    let model_dir = spike::supertonic_model_dir_from_app_data(app_data_root());
    assert!(
        model_dir.is_dir(),
        "Supertonic model dir missing at {}. Run the Task 0.3 download first.",
        model_dir.display(),
    );

    let before = rss_mb();
    let state = spike::init_engine_from_dir(model_dir)
        .unwrap_or_else(|e| panic!("Supertonic init_engine_from_dir failed: {}", e));
    let after = rss_mb();
    eprintln!(
        "[rss] test-process RSS before engine load = {:.1} MB, after = {:.1} MB (delta {:.1} MB)",
        before,
        after,
        after - before,
    );

    state
}

/// Read `(sample_rate, num_speakers)` off the loaded engine.
fn engine_props(state: &SupertonicEngineState) -> (i32, i32) {
    let guard = state.engine.lock().expect("engine lock");
    let engine = guard.as_ref().expect("engine initialized");
    (engine.sample_rate(), engine.num_speakers())
}

fn write_json(path: &str, value: &spike::TestSupertonicResult) {
    let json = serde_json::to_string_pretty(value).expect("result serializes");
    std::fs::write(path, json).unwrap_or_else(|e| panic!("failed writing {}: {}", path, e));
    eprintln!("[out] wrote {}", path);
}

// ---------------------------------------------------------------------------
// D-14 — 70-call coverage matrix
// ---------------------------------------------------------------------------

#[tokio::test]
#[ignore = "requires the Supertonic 3 model on disk (Task 0.3)"]
async fn coverage_matrix_all_langs() {
    let state = init_supertonic();
    let (sr, nspk) = engine_props(&state);
    eprintln!("[init] sample_rate={} num_speakers={}", sr, nspk);

    let result = spike::run_coverage_matrix_with_engine(state.engine.clone())
        .await
        .expect("coverage matrix must not error");

    write_json("/tmp/supertonic-coverage.json", &result);

    let coverage = result.coverage.as_ref().expect("coverage populated");
    let expected = (nspk as usize) * SUPERTONIC_LANGS.len();
    let ok = coverage.iter().filter(|e| e.status == "ok").count();
    let empty = coverage.iter().filter(|e| e.status == "empty").count();
    let errored = coverage.iter().filter(|e| e.status == "error").count();

    eprintln!(
        "[coverage] {} entries: {} ok / {} empty / {} error (total {} ms)",
        coverage.len(),
        ok,
        empty,
        errored,
        result.total_elapsed_ms,
    );
    for e in coverage.iter().filter(|e| e.status != "ok") {
        eprintln!(
            "[coverage][FAIL] sid={} lang={} status={} error={:?}",
            e.voice_sid, e.lang, e.status, e.error,
        );
    }

    assert_eq!(
        coverage.len(),
        expected,
        "expected {} entries ({} voices x {} langs)",
        expected,
        nspk,
        SUPERTONIC_LANGS.len(),
    );
    assert_eq!(
        ok,
        expected,
        "every voice x lang pair must synthesize; {} of {} failed",
        expected - ok,
        expected,
    );
}

// ---------------------------------------------------------------------------
// D-15 / Pitfall #2 — 50-call instance reuse
// ---------------------------------------------------------------------------

#[tokio::test]
#[ignore = "requires the Supertonic 3 model on disk (Task 0.3)"]
async fn stress_loop_fifty_calls() {
    let state = init_supertonic();

    let result = spike::run_stress_loop_with_engine(state.engine.clone())
        .await
        .expect("stress loop must not error");

    write_json("/tmp/supertonic-stress.json", &result);

    let stress = result.stress.as_ref().expect("stress populated");
    eprintln!(
        "[stress] {}/{} ok | first={}ms last={}ms mean={:.1}ms max={}ms | err={:?}",
        stress.successful_calls,
        stress.total_calls,
        stress.first_call_ms,
        stress.last_call_ms,
        stress.mean_call_ms,
        stress.max_call_ms,
        stress.final_error,
    );

    assert_eq!(
        stress.successful_calls, STRESS_CALLS,
        "Pitfall #2 gate: all {} reuse calls must succeed on one OfflineTts instance",
        STRESS_CALLS,
    );

    // Silent degradation guard: a reuse bug often shows up as latency creep or a
    // stall rather than an outright failure. Generous bound + additive floor so
    // ordinary scheduler noise on short calls does not make this flaky.
    let ceiling = stress.first_call_ms * 5 + 500;
    assert!(
        stress.max_call_ms <= ceiling,
        "latency blow-up across reuse: max={}ms exceeds {}ms (first={}ms)",
        stress.max_call_ms,
        ceiling,
        stress.first_call_ms,
    );
}

// ---------------------------------------------------------------------------
// D-16 — ZH + TH unsupported-language probe
// ---------------------------------------------------------------------------

#[tokio::test]
#[ignore = "requires the Supertonic 3 model on disk (Task 0.3)"]
async fn unsupported_langs_zh_th() {
    let state = init_supertonic();

    // Reaching the assertions at all proves no panic/abort crossed the FFI
    // boundary, which is the actual thing D-16 is probing for.
    let result = spike::run_unsupported_probe_with_engine(state.engine.clone())
        .await
        .expect("unsupported probe must return a result, not an error");

    write_json("/tmp/supertonic-unsupported.json", &result);

    let unsupported = result.unsupported.as_ref().expect("unsupported populated");
    assert_eq!(unsupported.len(), SUPERTONIC_UNSUPPORTED_LANGS.len());

    for entry in unsupported {
        eprintln!(
            "[unsupported] lang={} status={} samples={} error={:?}",
            entry.lang, entry.status, entry.samples_len, entry.error,
        );
        assert_ne!(
            entry.status, "ok",
            "lang={} is expected to be unsupported by Supertonic, but synthesis succeeded \
             — this would CHANGE the Phase 2 UI-04 design",
            entry.lang,
        );
    }
}

// ---------------------------------------------------------------------------
// Pitfall #6 — sample rate is read, never hardcoded
// ---------------------------------------------------------------------------

#[tokio::test]
#[ignore = "requires the Supertonic 3 model on disk (Task 0.3)"]
async fn sample_rate_read_not_hardcoded() {
    let state = init_supertonic();
    let (engine_sr, _) = engine_props(&state);

    let guard = state.engine.lock().expect("engine lock");
    let engine = guard.as_ref().expect("engine initialized");

    // One call per supported language: whatever the engine reports at init must be
    // what each generation result carries.
    for (lang, text) in SUPERTONIC_LANGS {
        let outcome = spike::synth_once(engine, text, 0, lang, DEFAULT_NUM_STEPS, 1.0);
        eprintln!(
            "[sample_rate] lang={} status={} sample_rate={} (engine reports {})",
            lang, outcome.status, outcome.sample_rate, engine_sr,
        );
        assert_eq!(outcome.status, "ok", "lang={} failed to synthesize", lang);
        assert_eq!(
            outcome.sample_rate as i32, engine_sr,
            "lang={}: per-call sample rate diverged from the engine's",
            lang,
        );
    }
}

// ---------------------------------------------------------------------------
// Human listen check (audibility — the one thing automation cannot assert)
// ---------------------------------------------------------------------------

/// Synthesizes one English and one Japanese sentence and plays each through
/// `afplay`, deleting the temp file immediately after playback.
///
/// This exists because Phase 1 has no user-facing way to hear Supertonic: the
/// engine selector is Phase 2 work (ENG-01 UI half), so the app's UI can only
/// play Google/Kokoro. Without this, the audibility criterion is unverifiable.
///
/// D-08 note: audio is written to the OS temp dir purely as a pipe to `afplay`
/// and removed in the same test. This is deliberately NOT a sample collection —
/// nothing is retained, and Phase 3 still builds its own JA corpus from scratch.
///
/// ```bash
/// cargo test --test supertonic_spike listen_check -- --ignored --nocapture
/// ```
#[tokio::test]
#[ignore = "plays audio out loud; run manually for the human listen check"]
async fn listen_check() {
    let state = init_supertonic();
    let guard = state.engine.lock().expect("engine lock");
    let engine = guard.as_ref().expect("engine initialized");

    let cases = [
        ("en", "The quick brown fox jumps over the lazy dog."),
        ("ja", "今日は良い天気ですね。"),
    ];

    for (lang, text) in cases {
        let mut extra = std::collections::HashMap::new();
        extra.insert(
            "lang".to_string(),
            serde_json::Value::String(lang.to_string()),
        );
        let gen_config = sherpa_onnx::GenerationConfig {
            sid: 0,
            speed: 1.0,
            num_steps: DEFAULT_NUM_STEPS,
            extra: Some(extra),
            ..Default::default()
        };
        let audio = engine
            .generate_with_config(text, &gen_config, None::<fn(&[f32], f32) -> bool>)
            .unwrap_or_else(|| panic!("lang={} produced no audio", lang));

        let sr = audio.sample_rate() as u32;
        let wav = spike::pcm_to_wav_bytes(audio.samples(), sr).expect("wav encode");

        let path = std::env::temp_dir().join(format!("supertonic-listen-{}.wav", lang));
        std::fs::write(&path, &wav).expect("write temp wav");

        eprintln!(
            "\n>>> PLAYING lang={} at {} Hz ({:.1}s): \"{}\"",
            lang,
            sr,
            audio.samples().len() as f32 / sr as f32,
            text,
        );
        let status = Command::new("afplay")
            .arg(&path)
            .status()
            .expect("afplay must be available on macOS");

        // Ephemeral by construction — nothing is collected (D-08).
        let _ = std::fs::remove_file(&path);
        assert!(status.success(), "afplay failed for lang={}", lang);
    }

    eprintln!(
        "\n>>> If both sentences were intelligible and at natural pitch/speed, \
         the listen check PASSES."
    );
}

// ---------------------------------------------------------------------------
// D-02 — Kokoro regression after the sherpa-onnx 1.13.x bump
// ---------------------------------------------------------------------------

/// Loads the in-repo Kokoro model and synthesizes one English sentence.
///
/// The Kokoro config is rebuilt here rather than calling `offline::init_engine`,
/// which is `AppHandle`-bound — D-18 forbids refactoring `offline.rs` in Phase 1.
/// This mirrors `offline.rs::init_engine` field-for-field; if the two drift, this
/// test stops being a faithful regression check, so Phase 2 should collapse them
/// once `offline.rs` is free to change.
#[tokio::test]
#[ignore = "requires the in-repo Kokoro model files"]
async fn kokoro_still_works() {
    use sherpa_onnx::{
        GenerationConfig, OfflineTts, OfflineTtsConfig, OfflineTtsKokoroModelConfig,
        OfflineTtsModelConfig,
    };

    let model_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("models")
        .join("kokoro-multi-lang-v1_0");
    assert!(
        model_dir.join("model.onnx").is_file(),
        "Kokoro model.onnx missing at {}",
        model_dir.display(),
    );

    let fst_files: Vec<String> = ["date-zh.fst", "number-zh.fst", "phone-zh.fst"]
        .iter()
        .map(|f| model_dir.join(f))
        .filter(|p| p.exists())
        .map(|p| p.to_string_lossy().into_owned())
        .collect();

    let config = OfflineTtsConfig {
        model: OfflineTtsModelConfig {
            kokoro: OfflineTtsKokoroModelConfig {
                model: Some(model_dir.join("model.onnx").to_string_lossy().into_owned()),
                voices: Some(model_dir.join("voices.bin").to_string_lossy().into_owned()),
                tokens: Some(model_dir.join("tokens.txt").to_string_lossy().into_owned()),
                data_dir: Some(
                    model_dir
                        .join("espeak-ng-data")
                        .to_string_lossy()
                        .into_owned(),
                ),
                lexicon: Some(format!(
                    "{},{}",
                    model_dir.join("lexicon-us-en.txt").to_string_lossy(),
                    model_dir.join("lexicon-zh.txt").to_string_lossy(),
                )),
                ..Default::default()
            },
            num_threads: 2,
            ..Default::default()
        },
        rule_fsts: if fst_files.is_empty() {
            None
        } else {
            Some(fst_files.join(","))
        },
        max_num_sentences: 1,
        ..Default::default()
    };

    let engine = OfflineTts::create(&config).expect("Kokoro engine must still build on 1.13.x");
    let kokoro_sr = engine.sample_rate();
    eprintln!(
        "[kokoro] sample_rate={} num_speakers={}",
        kokoro_sr,
        engine.num_speakers(),
    );

    let gen_config = GenerationConfig {
        sid: 0,
        speed: 1.0,
        ..Default::default()
    };
    let audio = engine
        .generate_with_config(
            "The quick brown fox jumps over the lazy dog.",
            &gen_config,
            None::<fn(&[f32], f32) -> bool>,
        )
        .expect("Kokoro generation must still return audio");

    let samples = audio.samples();
    eprintln!(
        "[kokoro] generated {} samples at {} Hz",
        samples.len(),
        audio.sample_rate(),
    );
    assert!(!samples.is_empty(), "Kokoro produced no samples");
    assert_eq!(
        audio.sample_rate(),
        kokoro_sr,
        "Kokoro per-call sample rate diverged from engine's",
    );

    // Kokoro and Supertonic must not silently share a sample rate assumption.
    let wav = spike::pcm_to_wav_bytes(samples, audio.sample_rate() as u32)
        .expect("Kokoro PCM must still convert to WAV");
    assert_eq!(&wav[0..4], b"RIFF");
}
