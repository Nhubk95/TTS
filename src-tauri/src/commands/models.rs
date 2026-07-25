//! Tauri command surface for the on-demand model manager (DL-01..DL-06).
//!
//! Every function here is a thin wrapper: the real work lives in `models::store` (pure
//! path-in/result-out) and `models::download` (pure, Tauri-free). This module owns exactly
//! three things the pure layers deliberately do not:
//!   * `AppHandle` path resolution,
//!   * the IPC `Channel` and its emit rate,
//!   * translating `download.rs`'s error-prefix contract into a machine-readable `kind`.

use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::sync::Arc;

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
///
/// `extract:` deliberately collapses onto `"integrity"` rather than becoming a sixth kind:
/// an unreadable tarball that passed SHA-256 is, from the user's point of view, the same
/// event as a corrupted download, and D-08's "Download was corrupted — check your connection
/// and try again" is the right copy for it. Keeping the kind set at five means 02-11's
/// frontend union needs no extra arm for a case no user can distinguish.
pub(crate) fn map_failure_kind(message: &str) -> &'static str {
    if message.starts_with("network:") {
        "network"
    } else if message.starts_with("disk:") {
        "disk"
    } else if message.starts_with("integrity:") || message.starts_with("extract:") {
        "integrity"
    } else if message == "cancelled" || message.starts_with("cancelled") {
        "cancelled"
    } else {
        "unknown"
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FreeSpaceInfo {
    pub ok: bool,
    pub available_bytes: u64,
    pub required_bytes: u64,
}

/// DL-01 / DL-06. One call gives the frontend everything it needs: which state the model is
/// in, how many bytes are already downloaded (for "Resume (X of 123 MB)"), and BOTH manifest
/// figures so the UI never hardcodes 123 or 139 (D-29).
///
/// D-13 calls this on every engine selection, so it must stay cheap: the only filesystem work
/// is 7 `is_file()` probes plus a `read_dir` walk of one flat 9-file directory.
#[tauri::command]
pub fn model_status(app: tauri::AppHandle) -> Result<store::ModelStatusInfo, String> {
    let dir = supertonic_models_dir(&app)?;
    Ok(store::model_status_at(&dir, &SUPERTONIC_3))
}

/// D-06. Called before the download starts, and again by the dialog's `Check again` button.
///
/// Never an `Err` for the "not enough room" case — insufficient space is a fact about the
/// machine, not a failure of the query, and the UI needs both figures to write the warning.
#[tauri::command]
pub fn check_model_free_space(app: tauri::AppHandle) -> Result<FreeSpaceInfo, String> {
    let dir = supertonic_models_dir(&app)?;
    let (ok, available) = match store::ensure_free_space(&dir) {
        Ok(a) => (true, a),
        Err(a) => (false, a),
    };
    Ok(FreeSpaceInfo {
        ok,
        available_bytes: available,
        required_bytes: REQUIRED_FREE_BYTES,
    })
}

/// DL-05 / D-26. Releases the resident engine FIRST, then deletes the files.
///
/// The order is not cosmetic: deleting model files while an engine still holds open handles is
/// undefined on Windows and leaves a live session pointing at nothing on macOS. Aborting
/// in-flight synthesis first (the same flag `stop_synthesis` uses) means the release path never
/// has to coordinate with a running generation loop (D-12).
///
/// Returns bytes reclaimed. `store::remove_model_at` errs only if the installed directory
/// exists and cannot be removed — the user must never be told the model is gone while it is
/// still on disk.
#[tauri::command]
pub fn remove_model(
    app: tauri::AppHandle,
    slot: tauri::State<'_, Arc<crate::tts::engine::OfflineEngineSlot>>,
    playback_state: tauri::State<'_, crate::tts::streaming::PlaybackAbortState>,
) -> Result<u64, String> {
    playback_state.abort_flag.store(true, Ordering::Relaxed);
    slot.release();
    let dir = supertonic_models_dir(&app)?;
    store::remove_model_at(&dir, &SUPERTONIC_3)
}

/// DL-02. What the webview sees while a download runs. Mirrors `streaming::ChunkEvent`'s
/// serde shape exactly (`tag`/`content`, camelCase) so the frontend's discriminated union for
/// downloads looks identical to the one it already has for streaming synthesis.
#[derive(Clone, serde::Serialize)]
pub enum DownloadEvent {
    Progress { downloaded_bytes: u64, total_bytes: u64 },
    Verifying,
    Installing,
    Done { bytes_on_disk: u64 },
    /// `kind` is one of "network" | "disk" | "integrity" | "cancelled" | "unknown".
    Failed { kind: String, message: String },
}

/// D-07. Managed cancel flag, mirroring `streaming::PlaybackAbortState`.
pub struct DownloadCancelState {
    pub flag: Arc<std::sync::atomic::AtomicBool>,
}

/// Minimum bytes between two `Progress` sends. Named, not inlined, so the emit rate is
/// auditable rather than buried in a constructor.
pub(crate) const PROGRESS_MIN_BYTES: u64 = 1024 * 1024;

/// Minimum wall-clock gap between two `Progress` sends, for the slow-connection case where
/// 1 MiB takes a long time and the UI would otherwise look frozen.
pub(crate) const PROGRESS_MIN_INTERVAL: std::time::Duration =
    std::time::Duration::from_millis(250);

pub(crate) struct ProgressThrottle {
    last_sent_bytes: u64,
    last_sent_at: std::time::Instant,
    min_bytes: u64,
    min_interval: std::time::Duration,
    started: bool,
}

impl ProgressThrottle {
    pub(crate) fn new() -> Self {
        Self::with(PROGRESS_MIN_BYTES, PROGRESS_MIN_INTERVAL)
    }

    pub(crate) fn with(min_bytes: u64, min_interval: std::time::Duration) -> Self {
        Self {
            last_sent_bytes: 0,
            last_sent_at: std::time::Instant::now(),
            min_bytes,
            min_interval,
            started: false,
        }
    }

    /// Returns true when this sample should be emitted.
    pub(crate) fn should_emit(&mut self, _downloaded: u64, _total: u64) -> bool {
        unimplemented!("task 2")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;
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

    /// 02-05 returns a FIFTH prefix the plan's mapper did not list. An unreadable tarball
    /// must get D-08's "corrupted" copy, not the generic unknown fallback.
    #[test]
    fn map_failure_kind_treats_extract_as_integrity() {
        assert_eq!(
            map_failure_kind("extract: archive is missing model.onnx"),
            "integrity"
        );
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

    // --- DownloadEvent wire format ----------------------------------------
    //
    // Asserted as exact strings, not round-trips: this IS the contract 02-11's
    // TypeScript union is written against, and a silent serde-shape change would
    // break the dialog with no Rust test failing.

    fn json(event: &DownloadEvent) -> String {
        serde_json::to_string(event).unwrap()
    }

    #[test]
    fn download_event_progress_serializes_camel_case_under_data() {
        assert_eq!(
            json(&DownloadEvent::Progress {
                downloaded_bytes: 5,
                total_bytes: 10,
            }),
            r#"{"event":"progress","data":{"downloadedBytes":5,"totalBytes":10}}"#
        );
    }

    #[test]
    fn download_event_verifying_serializes_with_no_data() {
        assert_eq!(json(&DownloadEvent::Verifying), r#"{"event":"verifying"}"#);
    }

    #[test]
    fn download_event_installing_serializes_with_no_data() {
        assert_eq!(json(&DownloadEvent::Installing), r#"{"event":"installing"}"#);
    }

    #[test]
    fn download_event_done_carries_bytes_on_disk() {
        assert_eq!(
            json(&DownloadEvent::Done { bytes_on_disk: 7 }),
            r#"{"event":"done","data":{"bytesOnDisk":7}}"#
        );
    }

    #[test]
    fn download_event_failed_carries_kind_and_message() {
        assert_eq!(
            json(&DownloadEvent::Failed {
                kind: "integrity".into(),
                message: "x".into(),
            }),
            r#"{"event":"failed","data":{"kind":"integrity","message":"x"}}"#
        );
    }

    // --- ProgressThrottle -------------------------------------------------

    #[test]
    fn throttle_emits_the_first_sample_so_the_bar_leaves_zero_immediately() {
        let mut t = ProgressThrottle::new();
        assert!(t.should_emit(1, 1_000_000));
    }

    /// The interval is disabled (1 hour) so only the byte threshold is under test —
    /// a wall-clock-dependent assertion here would be flaky on a loaded machine.
    #[test]
    fn throttle_coalesces_a_chunk_storm_into_a_handful_of_samples() {
        let chunk = 8 * 1024u64;
        let calls = 1_000u64;
        let total = chunk * calls;
        let mut t = ProgressThrottle::with(1024 * 1024, Duration::from_secs(3600));

        let mut emitted = Vec::new();
        for i in 1..=calls {
            let downloaded = chunk * i;
            if t.should_emit(downloaded, total) {
                emitted.push(downloaded);
            }
        }

        assert!(
            emitted.len() <= 128,
            "1,000 chunk callbacks must not become 1,000 IPC messages, got {}",
            emitted.len()
        );
        // Exact: the first sample, one per 1 MiB crossed over 7.8 MiB, then the final 100%.
        assert_eq!(emitted.len(), 9, "emitted: {emitted:?}");
        assert_eq!(*emitted.first().unwrap(), chunk);
        assert_eq!(*emitted.last().unwrap(), total);
        for w in emitted[..emitted.len() - 1].windows(2) {
            assert!(
                w[1] - w[0] >= 1024 * 1024,
                "consecutive samples must be >= 1 MiB apart: {w:?}"
            );
        }
    }

    /// The bar must reach 100%. A final chunk smaller than the threshold, arriving
    /// inside the interval, would otherwise leave the UI parked at 99%.
    #[test]
    fn throttle_always_emits_the_completing_sample() {
        let mut t = ProgressThrottle::with(u64::MAX, Duration::from_secs(3600));
        assert!(t.should_emit(5, 10), "first sample always emits");
        assert!(!t.should_emit(6, 10), "throttled: no bytes threshold, no time");
        assert!(t.should_emit(10, 10), "downloaded == total must always emit");
    }

    /// The time component is exercised with a zero interval, which is always elapsed —
    /// no sleep, no flake.
    #[test]
    fn throttle_emits_on_the_interval_even_below_the_byte_threshold() {
        let mut t = ProgressThrottle::with(u64::MAX, Duration::ZERO);
        assert!(t.should_emit(1, 1_000_000));
        assert!(t.should_emit(2, 1_000_000), "a zero interval is always elapsed");
    }

    #[test]
    fn throttle_defaults_are_the_documented_one_mib_and_250_ms() {
        let t = ProgressThrottle::new();
        assert_eq!(t.min_bytes, PROGRESS_MIN_BYTES);
        assert_eq!(t.min_interval, PROGRESS_MIN_INTERVAL);
        assert_eq!(PROGRESS_MIN_BYTES, 1024 * 1024);
        assert_eq!(PROGRESS_MIN_INTERVAL, Duration::from_millis(250));
    }
}
