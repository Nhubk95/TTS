//! Single-active offline engine slot (ENG-05, D-09/D-11).
//!
//! There is exactly ONE place in the process where an offline engine can live.
//! Two managed states would mean two slots would mean two possible residents;
//! one slot makes the single-active policy structural, not disciplinary.

use sherpa_onnx::OfflineTts;
use std::sync::{Arc, Mutex};

#[derive(Copy, Clone, PartialEq, Eq, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EngineId {
    Google,
    Kokoro,
    Supertonic,
}

impl EngineId {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s {
            "google" => Ok(Self::Google),
            // Accept the legacy v1.0 literal so a stale webview can never hard-fail
            // against a migrated backend (STATE-01 renames it to "kokoro").
            "kokoro" | "offline" => Ok(Self::Kokoro),
            "supertonic" => Ok(Self::Supertonic),
            other => Err(format!("Unknown engine: {other}")),
        }
    }

    pub fn is_offline(self) -> bool {
        !matches!(self, Self::Google)
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Google => "google",
            Self::Kokoro => "kokoro",
            Self::Supertonic => "supertonic",
        }
    }
}

pub struct LoadedEngine {
    pub id: EngineId,
    pub tts: OfflineTts,
    /// Read once from `engine.sample_rate()`. NEVER hardcoded (Pitfall #6:
    /// Kokoro is 24 kHz, Supertonic is 44.1 kHz).
    pub sample_rate: u32,
}

/// The ONLY place an offline engine can live.
pub struct OfflineEngineSlot {
    pub current: Mutex<Option<LoadedEngine>>,
}

impl OfflineEngineSlot {
    pub fn empty() -> Self {
        Self {
            current: Mutex::new(None),
        }
    }

    /// D-11: release whatever is resident. Idempotent. Survives a poisoned lock.
    pub fn release(&self) {
        // A poisoned mutex must still be releasable — otherwise one panicking
        // synthesis permanently strands ~280 MB. Every lock site in this file
        // therefore recovers the guard with `into_inner()` instead of unwrapping.
        let mut g = self.current.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(e) = g.take() {
            eprintln!("Releasing offline engine: {:?}", e.id);
            drop(e); // Drop -> SherpaOnnxDestroyOfflineTts
        }
    }

    pub fn resident(&self) -> Option<EngineId> {
        let g = self.current.lock().unwrap_or_else(|e| e.into_inner());
        g.as_ref().map(|e| e.id)
    }

    /// Replace the resident engine. Releases the previous one FIRST, so two
    /// engines are never live simultaneously.
    pub fn install(&self, engine: LoadedEngine) {
        let mut g = self.current.lock().unwrap_or_else(|e| e.into_inner());
        // Explicit take + drop so the outgoing engine's `Drop` runs BEFORE the
        // incoming one is stored — never two live engines, not even momentarily.
        let previous = g.take();
        if let Some(p) = &previous {
            eprintln!("Releasing offline engine: {:?}", p.id);
        }
        drop(previous);
        eprintln!("Installing offline engine: {:?}", engine.id);
        *g = Some(engine);
    }
}

/// Non-streaming offline synthesis against whatever engine is resident in the slot.
///
/// Engine-agnostic: the caller has already built the right `GenerationConfig` via
/// `commands::tts::gen_config_for`. This is the former `offline::generate_offline_audio`
/// with the state type swapped for the slot; all four error strings are preserved
/// verbatim because `src/hooks/useTts.ts` substring-matches on them.
pub async fn generate_from_slot(
    text: String,
    gen_config: sherpa_onnx::GenerationConfig,
    slot: Arc<OfflineEngineSlot>,
) -> Result<Vec<u8>, String> {
    // Normalize numbers to words before synthesis
    let normalized = crate::tts::normalize::normalize_numbers(&text);

    tokio::task::spawn_blocking(move || {
        // A poisoned lock must not strand the engine — recover the guard.
        let guard = slot.current.lock().unwrap_or_else(|e| e.into_inner());
        let loaded = guard.as_ref().ok_or_else(|| {
            "The offline speech model could not be loaded. Try restarting the app.".to_string()
        })?;

        let audio = loaded
            .tts
            .generate_with_config(&normalized, &gen_config, None::<fn(&[f32], f32) -> bool>)
            .ok_or_else(|| {
                "Offline speech generation failed. Try again or switch to Google Cloud.".to_string()
            })?;

        let samples = audio.samples();
        if samples.is_empty() {
            return Err("Offline engine produced no audio samples.".to_string());
        }

        // Pitfall #6: read the rate off the result, never hardcode it.
        let sample_rate = audio.sample_rate() as u32;
        crate::tts::offline::pcm_to_wav_bytes(samples, sample_rate)
    })
    .await
    .map_err(|e| format!("Offline TTS task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    // ---------------------------------------------------------------------
    // EngineId
    // ---------------------------------------------------------------------

    #[test]
    fn parse_google() {
        assert_eq!(EngineId::parse("google"), Ok(EngineId::Google));
    }

    #[test]
    fn parse_kokoro() {
        assert_eq!(EngineId::parse("kokoro"), Ok(EngineId::Kokoro));
    }

    /// The legacy v1.0 persisted literal must never hard-fail — a stale webview
    /// can talk to a migrated backend during the STATE-01 rename window.
    #[test]
    fn parse_legacy_offline_maps_to_kokoro() {
        assert_eq!(EngineId::parse("offline"), Ok(EngineId::Kokoro));
    }

    #[test]
    fn parse_supertonic() {
        assert_eq!(EngineId::parse("supertonic"), Ok(EngineId::Supertonic));
    }

    #[test]
    fn parse_unknown_is_err_and_names_the_input() {
        let err = EngineId::parse("nonsense").expect_err("must reject unknown engines");
        assert!(
            err.contains("nonsense"),
            "error message must name the offending value, got: {err}"
        );
    }

    #[test]
    fn parse_empty_is_err() {
        assert!(EngineId::parse("").is_err());
    }

    #[test]
    fn is_offline_matrix() {
        assert!(!EngineId::Google.is_offline());
        assert!(EngineId::Kokoro.is_offline());
        assert!(EngineId::Supertonic.is_offline());
    }

    #[test]
    fn as_str_round_trips_through_parse() {
        for id in [EngineId::Google, EngineId::Kokoro, EngineId::Supertonic] {
            assert_eq!(EngineId::parse(id.as_str()), Ok(id));
        }
        assert_eq!(EngineId::Supertonic.as_str(), "supertonic");
    }

    #[test]
    fn serializes_to_lowercase_string() {
        assert_eq!(
            serde_json::to_string(&EngineId::Supertonic).unwrap(),
            "\"supertonic\""
        );
    }

    #[test]
    fn deserializes_from_lowercase_string() {
        assert_eq!(
            serde_json::from_str::<EngineId>("\"kokoro\"").unwrap(),
            EngineId::Kokoro
        );
    }

    // ---------------------------------------------------------------------
    // OfflineEngineSlot — everything that does not need a real `OfflineTts`.
    // Real-engine install/replace behaviour is asserted by the `#[ignore]`d
    // probe in `mod rss_probe` below, which loads actual models.
    // ---------------------------------------------------------------------

    /// Poison `slot.current` by panicking while holding its guard.
    fn poison(slot: &Arc<OfflineEngineSlot>) {
        let cloned = Arc::clone(slot);
        let handle = std::thread::spawn(move || {
            let _guard = cloned.current.lock().expect("first lock cannot be poisoned");
            panic!("deliberate poison for the poison-tolerance tests");
        });
        assert!(
            handle.join().is_err(),
            "the poisoning thread was supposed to panic"
        );
        assert!(slot.current.is_poisoned(), "mutex should now be poisoned");
    }

    #[test]
    fn empty_slot_has_no_resident() {
        let slot = OfflineEngineSlot::empty();
        assert_eq!(slot.resident(), None);
    }

    #[test]
    fn release_on_empty_slot_is_idempotent() {
        let slot = OfflineEngineSlot::empty();
        slot.release();
        slot.release();
        slot.release();
        assert_eq!(slot.resident(), None);
    }

    /// A poisoned mutex must still be releasable — otherwise one panicking
    /// synthesis permanently strands ~280 MB of resident engine.
    #[test]
    fn release_survives_a_poisoned_lock() {
        let slot = Arc::new(OfflineEngineSlot::empty());
        poison(&slot);
        slot.release();
        assert_eq!(slot.resident(), None);
    }

    #[test]
    fn resident_on_a_poisoned_empty_slot_is_none() {
        let slot = Arc::new(OfflineEngineSlot::empty());
        poison(&slot);
        assert_eq!(slot.resident(), None);
    }
}

/// Real-engine lifecycle probe (D-28 early signal).
///
/// Lives inside the crate rather than in `tests/` on purpose: an integration-test
/// binary would need the `pub mod spike` facade in `lib.rs` extended, and plan 02-03
/// owns that file in this wave.
#[cfg(test)]
mod rss_probe {
    use super::*;
    use std::path::PathBuf;
    use std::process::Command;

    /// Resident set size of THIS test process in MB. Copied from
    /// `tests/supertonic_spike.rs` — this is the cargo test binary, NOT the Tauri
    /// GUI app (no WebView, no Tauri runtime, no app lifecycle). D-28's real
    /// measurement is the GUI one in plan 02-14, which this probe does NOT
    /// satisfy; it exists to answer, early, whether ONNX Runtime's arena returns
    /// memory AT ALL. Answer: essentially no — see 02-02-SUMMARY.md.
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

    fn kokoro_dir() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("models")
            .join(crate::tts::offline::KOKORO_MODEL_DIRNAME)
    }

    fn supertonic_dir() -> PathBuf {
        let home = std::env::var("HOME").expect("HOME must be set");
        crate::tts::supertonic::supertonic_model_dir_from_app_data(
            PathBuf::from(home)
                .join("Library")
                .join("Application Support")
                .join("com.tts.app"),
        )
    }

    fn load_kokoro() -> LoadedEngine {
        let dir = kokoro_dir();
        assert!(
            dir.is_dir(),
            "Kokoro model dir missing at {}. It ships in-repo under src-tauri/models/ — \
             restore it before running this probe.",
            dir.display(),
        );
        let tts = crate::tts::offline::init_kokoro_from_dir(dir)
            .unwrap_or_else(|e| panic!("Kokoro init_kokoro_from_dir failed: {e}"));
        let sample_rate = tts.sample_rate() as u32;
        LoadedEngine {
            id: EngineId::Kokoro,
            tts,
            sample_rate,
        }
    }

    fn load_supertonic() -> LoadedEngine {
        let dir = supertonic_dir();
        assert!(
            dir.is_dir(),
            "Supertonic model dir missing at {}. Install the model (Phase 1 Task 0.3) \
             before running this probe.",
            dir.display(),
        );
        let state = crate::tts::supertonic::init_engine_from_dir(dir)
            .unwrap_or_else(|e| panic!("Supertonic init_engine_from_dir failed: {e}"));
        let tts = state
            .engine
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .take()
            .expect("engine present");
        let sample_rate = tts.sample_rate() as u32;
        LoadedEngine {
            id: EngineId::Supertonic,
            tts,
            sample_rate,
        }
    }

    /// D-28 EARLY SIGNAL (headless).
    ///
    /// Loads Kokoro, releases it, loads Supertonic, releases it, loads Kokoro
    /// again, and prints process RSS at seven points.
    ///
    /// Assertions are STRUCTURAL ONLY — residency transitions and no panic. No RSS
    /// threshold is asserted: those are machine-dependent and D-28 explicitly
    /// rejected an automated memory gate. The numbers are printed and recorded,
    /// not gated.
    ///
    /// Run: cd src-tauri && cargo test --lib rss_probe -- --ignored --nocapture --test-threads=1
    #[test]
    #[ignore = "requires both models on disk; measures process RSS"]
    fn kokoro_supertonic_kokoro_round_trip_rss() {
        let slot = OfflineEngineSlot::empty();

        // Deltas are all relative to the run's baseline, so the round trip can be
        // read straight down the column.
        let baseline = rss_mb();
        eprintln!("[rss] baseline = {:.1} MB (delta {:.1})", baseline, 0.0);

        slot.install(load_kokoro());
        let after_kokoro_1 = rss_mb();
        eprintln!(
            "[rss] after_kokoro_1 = {:.1} MB (delta {:.1})",
            after_kokoro_1,
            after_kokoro_1 - baseline
        );
        assert_eq!(slot.resident(), Some(EngineId::Kokoro));

        slot.release();
        let after_release_1 = rss_mb();
        eprintln!(
            "[rss] after_release_1 = {:.1} MB (delta {:.1})",
            after_release_1,
            after_release_1 - baseline
        );

        slot.install(load_supertonic());
        let after_supertonic = rss_mb();
        eprintln!(
            "[rss] after_supertonic = {:.1} MB (delta {:.1})",
            after_supertonic,
            after_supertonic - baseline
        );
        assert_eq!(slot.resident(), Some(EngineId::Supertonic));

        slot.release();
        let after_release_2 = rss_mb();
        eprintln!(
            "[rss] after_release_2 = {:.1} MB (delta {:.1})",
            after_release_2,
            after_release_2 - baseline
        );

        slot.install(load_kokoro());
        let after_kokoro_2 = rss_mb();
        eprintln!(
            "[rss] after_kokoro_2 = {:.1} MB (delta {:.1})",
            after_kokoro_2,
            after_kokoro_2 - baseline
        );
        assert_eq!(slot.resident(), Some(EngineId::Kokoro));

        slot.release();
        let final_mb = rss_mb();
        eprintln!(
            "[rss] final = {:.1} MB (delta {:.1})",
            final_mb,
            final_mb - baseline
        );
        assert_eq!(slot.resident(), None);

        let summary = serde_json::json!({
            "baseline_mb": baseline,
            "after_kokoro_1_mb": after_kokoro_1,
            "after_release_1_mb": after_release_1,
            "after_supertonic_mb": after_supertonic,
            "after_release_2_mb": after_release_2,
            "after_kokoro_2_mb": after_kokoro_2,
            "final_mb": final_mb,
        });
        std::fs::write(
            "/tmp/engine-lifecycle-rss.json",
            serde_json::to_string_pretty(&summary).expect("summary must serialize"),
        )
        .expect("must be able to write /tmp/engine-lifecycle-rss.json");
        eprintln!("[out] wrote /tmp/engine-lifecycle-rss.json");
    }

    /// The real-engine complement to the `OfflineTts`-free unit tests: installing
    /// over an occupied slot leaves exactly one resident, the new one.
    #[test]
    #[ignore = "requires both models on disk"]
    fn slot_never_holds_two_engines() {
        let slot = OfflineEngineSlot::empty();

        slot.install(load_kokoro());
        assert_eq!(slot.resident(), Some(EngineId::Kokoro));

        slot.install(load_supertonic());
        assert_eq!(slot.resident(), Some(EngineId::Supertonic));

        slot.release();
        assert_eq!(slot.resident(), None);
    }
}
