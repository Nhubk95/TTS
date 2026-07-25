//! Model storage layout, status, removal and free-space precheck (DL-01, DL-05, DL-06, D-06).
//!
//! Everything here is pure path-in / result-out: no Tauri, no `AppHandle`, no network.
//! Plan 02-08 wraps these in commands; plan 02-05 owns the download itself.

use std::fs;
use std::path::{Path, PathBuf};

use crate::models::manifest::{ModelManifest, REQUIRED_FREE_BYTES};

/// Extraction scratch dirs are named `.staging-<pid>`. `remove_model_at` matches on the
/// prefix rather than reconstructing the pid, so a staging dir left behind by a crashed
/// earlier run is still cleaned up.
pub const STAGING_PREFIX: &str = ".staging-";

/// DL-01/DL-06 status, a flat struct rather than a tagged enum so one command call gives
/// the frontend every number it needs and D-29's two figures always travel together.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatusInfo {
    /// "missing" | "partial" | "installed"
    pub state: String,
    /// Length of the `.part` file; 0 when there is none. Drives "Resume (X of 123 MB)".
    pub downloaded_bytes: u64,
    /// Manifest transfer size — the progress denominator (123 MB).
    pub archive_bytes: u64,
    /// Manifest disk size — the CTA / prompt / Settings figure (139 MB).
    pub extracted_bytes: u64,
    /// Measured size of the installed directory; 0 when not installed.
    pub bytes_on_disk: u64,
}

/// `<app_data>/models/supertonic` — the parent that holds the final dir, the `.part`,
/// any stray tarball, and staging dirs. Derived from the same `SUPERTONIC_SUBDIR` that
/// `supertonic::supertonic_model_dir_from_app_data` uses, so the two can never diverge.
pub fn models_dir_from_app_data(app_data: PathBuf) -> PathBuf {
    app_data.join(crate::tts::supertonic::SUPERTONIC_SUBDIR)
}

/// Pure core: inspect a models dir and classify it. Order matters (Pitfall #8 — the final
/// dir, a `.part`, and a completed `.tar.bz2` can all coexist):
///   1. final dir present AND every `manifest.required_files` entry present -> Installed
///   2. `.part` present with length in `1..archive_bytes`                   -> Partial
///   3. otherwise                                                          -> Missing
///
/// `dir.exists()` alone is never enough: a half-extracted directory must read as Missing so
/// DL-01's download prompt fires instead of D-14's "failed to load" toast. And a stray
/// completed tarball is not an install — it is something Remove has to clean up.
pub fn model_status_at(models_dir: &Path, manifest: &ModelManifest) -> ModelStatusInfo {
    let status = |state: &str, downloaded_bytes: u64, bytes_on_disk: u64| ModelStatusInfo {
        state: state.to_string(),
        downloaded_bytes,
        archive_bytes: manifest.archive_bytes,
        extracted_bytes: manifest.extracted_bytes,
        bytes_on_disk,
    };

    let final_dir = models_dir.join(manifest.dir_name);
    if final_dir.is_dir()
        && manifest
            .required_files
            .iter()
            .all(|f| final_dir.join(f).is_file())
    {
        return status("installed", 0, dir_size(&final_dir).unwrap_or(0));
    }

    if let Ok(md) = fs::metadata(models_dir.join(manifest.part_file_name())) {
        let len = md.len();
        // At or over `archive_bytes` the partial is corrupt, not resumable: reporting
        // Missing means 02-05's downloader discards it and restarts from zero rather
        // than sending an unsatisfiable Range.
        if md.is_file() && len > 0 && len < manifest.archive_bytes {
            return status("partial", len, 0);
        }
    }

    status("missing", 0, 0)
}

/// Recursive byte total. Returns `Ok(0)` for a path that does not exist.
pub fn dir_size(dir: &Path) -> Result<u64, String> {
    let Ok(md) = fs::metadata(dir) else {
        return Ok(0);
    };
    if md.is_file() {
        return Ok(md.len());
    }

    let mut total = 0u64;
    let entries =
        fs::read_dir(dir).map_err(|e| format!("Failed to read {}: {e}", dir.display()))?;
    for entry in entries {
        let entry = entry.map_err(|e| format!("Failed to read {}: {e}", dir.display()))?;
        let file_type = entry
            .file_type()
            .map_err(|e| format!("Failed to stat {}: {e}", entry.path().display()))?;
        if file_type.is_dir() {
            total += dir_size(&entry.path())?;
        } else if file_type.is_file() {
            total += entry.metadata().map(|m| m.len()).unwrap_or(0);
        }
    }
    Ok(total)
}

/// DL-05 / D-26. Deletes, in this order: the final install dir,
/// `<dir_name>.tar.bz2.part`, `<dir_name>.tar.bz2`, and every entry whose name starts
/// with `.staging-`. Returns total bytes reclaimed.
///
/// The stray `.tar.bz2` matters: any machine that did a Phase-1 manual install has a
/// completed 128,774,318-byte archive sitting next to the model. Leaving it would tell the
/// user they freed 139 MB while 123 MB of dead archive remained.
///
/// Optional artifacts are deleted best-effort. The final dir is not: if it exists and
/// `remove_dir_all` fails, this returns `Err` — the user must never be told the removal
/// succeeded when the model is still installed.
pub fn remove_model_at(models_dir: &Path, manifest: &ModelManifest) -> Result<u64, String> {
    let mut reclaimed = 0u64;

    let final_dir = models_dir.join(manifest.dir_name);
    if final_dir.is_dir() {
        let size = dir_size(&final_dir).unwrap_or(0);
        fs::remove_dir_all(&final_dir).map_err(|e| {
            format!(
                "Failed to remove the installed model at {}: {e}",
                final_dir.display()
            )
        })?;
        reclaimed += size;
    }

    for name in [manifest.part_file_name(), manifest.archive_file_name()] {
        let path = models_dir.join(&name);
        if let Ok(md) = fs::metadata(&path) {
            if md.is_file() {
                let len = md.len();
                if fs::remove_file(&path).is_ok() {
                    reclaimed += len;
                }
            }
        }
    }

    if let Ok(entries) = fs::read_dir(models_dir) {
        for entry in entries.flatten() {
            if !entry.file_name().to_string_lossy().starts_with(STAGING_PREFIX) {
                continue;
            }
            let path = entry.path();
            let size = dir_size(&path).unwrap_or(0);
            let removed = if path.is_dir() {
                fs::remove_dir_all(&path).is_ok()
            } else {
                fs::remove_file(&path).is_ok()
            };
            if removed {
                reclaimed += size;
            }
        }
    }

    Ok(reclaimed)
}

/// D-06. `Ok(available)` when there is room, `Err(available)` when there is not, so the
/// caller can show both figures in the low-disk warning.
pub fn ensure_free_space(models_dir: &Path) -> Result<u64, u64> {
    // Pitfall #6: `statvfs` / `GetDiskFreeSpaceExW` need an existing path, and on a fresh
    // v1.1 install `app_data_dir()` may genuinely not exist — Tauri's path API resolves a
    // path, it does not create one.
    let _ = fs::create_dir_all(models_dir);
    // `unwrap_or(u64::MAX)` is deliberate: an unreadable filesystem must not block a
    // download that would otherwise succeed. If space genuinely runs out, the download
    // itself fails with an honest disk error.
    let available = fs4::available_space(models_dir).unwrap_or(u64::MAX);
    ensure_free_space_with(available)
}

/// Testable seam for [`ensure_free_space`] — the threshold comparison with no filesystem.
pub fn ensure_free_space_with(available: u64) -> Result<u64, u64> {
    if available >= REQUIRED_FREE_BYTES {
        Ok(available)
    } else {
        Err(available)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::manifest::{REQUIRED_FREE_BYTES, SUPERTONIC_3};
    use std::fs;
    use tempfile::TempDir;

    /// A manifest with a deliberately tiny `archive_bytes` so the oversized-`.part`
    /// case can be exercised with 1,000 bytes instead of 123 MB.
    fn tiny_manifest() -> ModelManifest {
        ModelManifest {
            id: "tiny",
            display_name: "Tiny",
            url: "https://example.invalid/tiny.tar.bz2",
            archive_sha256: SUPERTONIC_3.archive_sha256,
            archive_bytes: 1_000,
            extracted_bytes: 2_000,
            dir_name: SUPERTONIC_3.dir_name,
            required_files: SUPERTONIC_3.required_files,
        }
    }

    /// Create the final install dir with the first `count` required files, 10 bytes each,
    /// so `bytes_on_disk` is exactly `count * 10`.
    fn install_files(models_dir: &Path, manifest: &ModelManifest, count: usize) {
        let dir = models_dir.join(manifest.dir_name);
        fs::create_dir_all(&dir).unwrap();
        for f in manifest.required_files.iter().take(count) {
            fs::write(dir.join(f), b"0123456789").unwrap();
        }
    }

    fn write_bytes(path: &Path, len: usize) {
        fs::write(path, vec![b'x'; len]).unwrap();
    }

    // --- layout -----------------------------------------------------------

    #[test]
    fn models_dir_from_app_data_appends_the_supertonic_subdir() {
        let root = PathBuf::from("/tmp/app-data-root");
        let dir = models_dir_from_app_data(root.clone());
        assert_eq!(dir, root.join("models").join("supertonic"));
        // Must be the parent of the dir supertonic.rs loads the engine from.
        assert_eq!(
            crate::tts::supertonic::supertonic_model_dir_from_app_data(root),
            dir.join(SUPERTONIC_3.dir_name)
        );
    }

    // --- status -----------------------------------------------------------

    #[test]
    fn empty_dir_reports_missing() {
        let tmp = TempDir::new().unwrap();
        let s = model_status_at(tmp.path(), &SUPERTONIC_3);
        assert_eq!(s.state, "missing");
        assert_eq!(s.downloaded_bytes, 0);
        assert_eq!(s.bytes_on_disk, 0);
    }

    #[test]
    fn all_seven_files_report_installed_with_exact_bytes_on_disk() {
        let tmp = TempDir::new().unwrap();
        install_files(tmp.path(), &SUPERTONIC_3, 7);
        let s = model_status_at(tmp.path(), &SUPERTONIC_3);
        assert_eq!(s.state, "installed");
        assert_eq!(s.bytes_on_disk, 70, "7 files x 10 bytes");
        assert_eq!(s.downloaded_bytes, 0);
    }

    #[test]
    fn six_of_seven_files_report_missing() {
        let tmp = TempDir::new().unwrap();
        install_files(tmp.path(), &SUPERTONIC_3, 6);
        let s = model_status_at(tmp.path(), &SUPERTONIC_3);
        assert_eq!(
            s.state, "missing",
            "a half-extracted dir must fire DL-01's prompt, not D-14's load failure"
        );
    }

    #[test]
    fn part_file_reports_partial_with_its_length() {
        let tmp = TempDir::new().unwrap();
        write_bytes(&tmp.path().join(SUPERTONIC_3.part_file_name()), 5_000);
        let s = model_status_at(tmp.path(), &SUPERTONIC_3);
        assert_eq!(s.state, "partial");
        assert_eq!(s.downloaded_bytes, 5_000);
        assert_eq!(s.bytes_on_disk, 0);
    }

    #[test]
    fn zero_length_part_reports_missing() {
        let tmp = TempDir::new().unwrap();
        write_bytes(&tmp.path().join(SUPERTONIC_3.part_file_name()), 0);
        assert_eq!(model_status_at(tmp.path(), &SUPERTONIC_3).state, "missing");
    }

    #[test]
    fn final_dir_wins_over_a_leftover_part() {
        let tmp = TempDir::new().unwrap();
        install_files(tmp.path(), &SUPERTONIC_3, 7);
        write_bytes(&tmp.path().join(SUPERTONIC_3.part_file_name()), 5_000);
        let s = model_status_at(tmp.path(), &SUPERTONIC_3);
        assert_eq!(s.state, "installed");
        assert_eq!(s.bytes_on_disk, 70);
    }

    #[test]
    fn oversized_part_reports_missing() {
        let tmp = TempDir::new().unwrap();
        let m = tiny_manifest();
        // Exactly archive_bytes is already corrupt: a complete file would not be a .part.
        write_bytes(&tmp.path().join(m.part_file_name()), 1_000);
        assert_eq!(
            model_status_at(tmp.path(), &m).state,
            "missing",
            "an oversized/corrupt partial must not offer a resume"
        );

        write_bytes(&tmp.path().join(m.part_file_name()), 1_500);
        assert_eq!(model_status_at(tmp.path(), &m).state, "missing");
    }

    #[test]
    fn stray_complete_tarball_is_not_an_install() {
        let tmp = TempDir::new().unwrap();
        // Pitfall #8: a Phase-1 manual install leaves this behind.
        write_bytes(&tmp.path().join(SUPERTONIC_3.archive_file_name()), 4_096);
        let s = model_status_at(tmp.path(), &SUPERTONIC_3);
        assert_eq!(s.state, "missing");
        assert_eq!(s.downloaded_bytes, 0);
    }

    #[test]
    fn every_status_carries_both_manifest_size_figures() {
        let tmp = TempDir::new().unwrap();
        let missing = model_status_at(tmp.path(), &SUPERTONIC_3);
        write_bytes(&tmp.path().join(SUPERTONIC_3.part_file_name()), 5_000);
        let partial = model_status_at(tmp.path(), &SUPERTONIC_3);
        install_files(tmp.path(), &SUPERTONIC_3, 7);
        let installed = model_status_at(tmp.path(), &SUPERTONIC_3);

        for s in [&missing, &partial, &installed] {
            assert_eq!(s.archive_bytes, SUPERTONIC_3.archive_bytes);
            assert_eq!(s.extracted_bytes, SUPERTONIC_3.extracted_bytes);
        }
        // D-29's two figures always travel together, and never as the same number.
        assert_ne!(missing.archive_bytes, missing.extracted_bytes);
    }

    // --- dir_size ---------------------------------------------------------

    #[test]
    fn dir_size_sums_a_nested_tree() {
        let tmp = TempDir::new().unwrap();
        let nested = tmp.path().join("a").join("b");
        fs::create_dir_all(&nested).unwrap();
        write_bytes(&tmp.path().join("top.bin"), 100);
        write_bytes(&tmp.path().join("a").join("mid.bin"), 20);
        write_bytes(&nested.join("leaf.bin"), 3);
        assert_eq!(dir_size(tmp.path()).unwrap(), 123);
    }

    #[test]
    fn dir_size_of_a_missing_path_is_zero() {
        let tmp = TempDir::new().unwrap();
        assert_eq!(dir_size(&tmp.path().join("nope")).unwrap(), 0);
    }

    // --- remove -----------------------------------------------------------

    #[test]
    fn remove_model_at_reclaims_all_four_artifact_kinds() {
        let tmp = TempDir::new().unwrap();
        let dir = tmp.path();
        install_files(dir, &SUPERTONIC_3, 7); // 70
        write_bytes(&dir.join(SUPERTONIC_3.part_file_name()), 500);
        write_bytes(&dir.join(SUPERTONIC_3.archive_file_name()), 4_096);
        let staging = dir.join(".staging-12345");
        fs::create_dir_all(&staging).unwrap();
        write_bytes(&staging.join("scratch.bin"), 7);

        let reclaimed = remove_model_at(dir, &SUPERTONIC_3).unwrap();
        assert_eq!(reclaimed, 70 + 500 + 4_096 + 7);
        assert!(!dir.join(SUPERTONIC_3.dir_name).exists());
        assert!(!dir.join(SUPERTONIC_3.part_file_name()).exists());
        assert!(!dir.join(SUPERTONIC_3.archive_file_name()).exists());
        assert!(!staging.exists());
    }

    #[test]
    fn remove_model_at_leaves_the_models_dir_empty() {
        let tmp = TempDir::new().unwrap();
        let dir = tmp.path();
        install_files(dir, &SUPERTONIC_3, 7);
        write_bytes(&dir.join(SUPERTONIC_3.part_file_name()), 500);
        write_bytes(&dir.join(SUPERTONIC_3.archive_file_name()), 4_096);
        fs::create_dir_all(dir.join(".staging-1")).unwrap();
        fs::create_dir_all(dir.join(".staging-2")).unwrap();

        remove_model_at(dir, &SUPERTONIC_3).unwrap();
        assert_eq!(
            fs::read_dir(dir).unwrap().count(),
            0,
            "Remove must not leave any entry behind"
        );
        assert_eq!(model_status_at(dir, &SUPERTONIC_3).state, "missing");
    }

    #[test]
    fn remove_model_at_on_an_empty_dir_is_ok_zero() {
        let tmp = TempDir::new().unwrap();
        assert_eq!(remove_model_at(tmp.path(), &SUPERTONIC_3).unwrap(), 0);
    }

    #[test]
    fn remove_model_at_on_a_nonexistent_dir_is_ok_zero() {
        let tmp = TempDir::new().unwrap();
        let never = tmp.path().join("never-created");
        assert_eq!(remove_model_at(&never, &SUPERTONIC_3).unwrap(), 0);
    }

    #[test]
    fn remove_model_at_reclaims_a_partial_only_layout() {
        let tmp = TempDir::new().unwrap();
        write_bytes(&tmp.path().join(SUPERTONIC_3.part_file_name()), 5_000);
        assert_eq!(remove_model_at(tmp.path(), &SUPERTONIC_3).unwrap(), 5_000);
    }

    // --- free space -------------------------------------------------------

    #[test]
    fn ensure_free_space_with_at_the_threshold_is_ok() {
        assert_eq!(
            ensure_free_space_with(REQUIRED_FREE_BYTES),
            Ok(REQUIRED_FREE_BYTES)
        );
    }

    #[test]
    fn ensure_free_space_with_below_threshold_is_err() {
        assert_eq!(
            ensure_free_space_with(REQUIRED_FREE_BYTES - 1),
            Err(REQUIRED_FREE_BYTES - 1)
        );
        assert_eq!(ensure_free_space_with(0), Err(0));
    }

    #[test]
    fn ensure_free_space_with_u64_max_is_ok() {
        // An unreadable filesystem falls back to u64::MAX and must not block.
        assert_eq!(ensure_free_space_with(u64::MAX), Ok(u64::MAX));
    }

    #[test]
    fn ensure_free_space_creates_the_dir_and_does_not_panic() {
        let tmp = TempDir::new().unwrap();
        // Pitfall #6: on a fresh install this path does not exist yet.
        let fresh = tmp.path().join("models").join("supertonic");
        assert!(!fresh.exists());
        let _ = ensure_free_space(&fresh); // machine-dependent value — only assert no panic
        assert!(fresh.is_dir(), "the precheck must create the path it queries");
    }
}
