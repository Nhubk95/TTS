//! Model storage layout, status, removal and free-space precheck (DL-01, DL-05, DL-06, D-06).
//! Populated in task 3 of plan 02-03.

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
