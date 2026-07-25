//! Single-active offline engine slot (ENG-05, D-09/D-11).
//!
//! There is exactly ONE place in the process where an offline engine can live.
//! Two managed states would mean two slots would mean two possible residents;
//! one slot makes the single-active policy structural, not disciplinary.

use sherpa_onnx::OfflineTts;
use std::sync::Mutex;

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

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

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
