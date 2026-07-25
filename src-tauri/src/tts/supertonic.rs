//! Supertonic 3 on-device TTS engine — Phase 1 integration spike.
//!
//! Mirrors `super::offline` (Kokoro) but uses `OfflineTtsSupertonicModelConfig`
//! and reads model files from the AppData directory (NOT bundled per Pitfall #3).
//!
//! Per CONTEXT D-17/D-18: production-quality code; Phase 2 will wire this into
//! the `EngineId` dispatcher without refactoring this module.

use std::sync::{Arc, Mutex};
use sherpa_onnx::OfflineTts;

pub struct SupertonicEngineState {
    pub engine: Arc<Mutex<Option<OfflineTts>>>,
}

impl SupertonicEngineState {
    /// Create an uninitialized state (engine = None).
    /// The app can start even if Supertonic model files are missing —
    /// the `test_supertonic` command will return a clear error in that case.
    pub fn uninitialized() -> Self {
        Self {
            engine: Arc::new(Mutex::new(None)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_uninitialized_state() {
        let state = SupertonicEngineState::uninitialized();
        let guard = state.engine.lock().expect("lock not poisoned");
        assert!(guard.is_none(), "uninitialized state must have engine=None");
    }
}
