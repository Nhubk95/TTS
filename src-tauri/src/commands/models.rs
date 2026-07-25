//! Tauri command surface for the on-demand model manager (DL-01..DL-06).
//!
//! Every function here is a thin wrapper: the real work lives in `models::store` (pure
//! path-in/result-out) and `models::download` (pure, Tauri-free). This module owns exactly
//! three things the pure layers deliberately do not:
//!   * `AppHandle` path resolution,
//!   * the IPC `Channel` and its emit rate,
//!   * translating `download.rs`'s error-prefix contract into a machine-readable `kind`.

use std::path::PathBuf;

use tauri::Manager;

use crate::models::manifest::{REQUIRED_FREE_BYTES, SUPERTONIC_3};
use crate::models::store;

/// Resolve `<app_data>/models/supertonic`. Does not create it — callers that write do.
///
/// Pitfall 6: `app_data_dir()` RESOLVES a path, it does not create one. On a fresh v1.1
/// install `~/Library/Application Support/com.tts.app/` may genuinely not exist (Kokoro loads
/// from `resource_dir()` and the Google key lives in the OS keychain), so every consumer of
/// this path must tolerate its absence. `store::ensure_free_space` and
/// `download::install_from_archive` both `create_dir_all`; `store::model_status_at` and
/// `store::remove_model_at` both read a missing dir as "nothing here".
fn supertonic_models_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve AppData directory: {e}"))?;
    Ok(store::models_dir_from_app_data(app_data))
}

/// Maps `download.rs`'s error-message prefixes onto the `kind` the UI switches on.
/// The prefixes are a contract between the two modules — see `models/download.rs`.
pub(crate) fn map_failure_kind(_message: &str) -> &'static str {
    unimplemented!("task 1")
}

#[derive(serde::Serialize)]
pub struct FreeSpaceInfo {
    pub ok: bool,
    pub available_bytes: u64,
    pub required_bytes: u64,
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    // --- map_failure_kind -------------------------------------------------

    #[test]
    fn map_failure_kind_recognizes_network() {
        assert_eq!(map_failure_kind("network: HTTP 500"), "network");
    }

    #[test]
    fn map_failure_kind_recognizes_disk() {
        assert_eq!(map_failure_kind("disk: No space left on device"), "disk");
    }

    #[test]
    fn map_failure_kind_recognizes_integrity() {
        assert_eq!(
            map_failure_kind("integrity: expected abc, got def"),
            "integrity"
        );
    }

    #[test]
    fn map_failure_kind_recognizes_cancelled() {
        assert_eq!(map_failure_kind("cancelled"), "cancelled");
    }

    #[test]
    fn map_failure_kind_falls_back_to_unknown() {
        assert_eq!(map_failure_kind("something unexpected"), "unknown");
    }

    // --- FreeSpaceInfo ----------------------------------------------------

    #[test]
    fn free_space_info_serializes_with_camel_case_keys() {
        let json = serde_json::to_string(&FreeSpaceInfo {
            ok: false,
            available_bytes: 12,
            required_bytes: 34,
        })
        .unwrap();
        assert_eq!(
            json,
            r#"{"ok":false,"availableBytes":12,"requiredBytes":34}"#
        );
    }

    // --- ModelStatusInfo as the command returns it ------------------------

    /// D-29: one call must carry BOTH size figures, so no UI surface ever hardcodes
    /// 123 or 139. Asserted at the JSON boundary because that is what the webview sees.
    #[test]
    fn model_status_info_from_a_missing_fixture_carries_both_size_figures() {
        let tmp = TempDir::new().unwrap();
        let info = store::model_status_at(tmp.path(), &SUPERTONIC_3);
        let json = serde_json::to_value(&info).unwrap();

        assert_eq!(json["state"], "missing");
        assert_eq!(json["archiveBytes"], SUPERTONIC_3.archive_bytes);
        assert_eq!(json["extractedBytes"], SUPERTONIC_3.extracted_bytes);
        assert_ne!(json["archiveBytes"], json["extractedBytes"]);
        assert_eq!(json["downloadedBytes"], 0);
        assert_eq!(json["bytesOnDisk"], 0);
    }

    #[test]
    fn required_bytes_comes_from_the_manifest_constant() {
        // No new literal: 300 MiB lives in manifest.rs and nowhere else.
        assert_eq!(REQUIRED_FREE_BYTES, 300 * 1024 * 1024);
    }
}
