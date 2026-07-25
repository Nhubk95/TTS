//! Single source of truth for every model number and path (D-29).
//! Populated in task 2 of plan 02-03.

#[cfg(test)]
mod tests {
    use super::*;

    /// The measured install peak: tarball + extracted payload both on disk at once.
    const MEASURED_INSTALL_PEAK: u64 = 274_090_674;

    #[test]
    fn archive_bytes_is_the_measured_transfer_size() {
        assert_eq!(SUPERTONIC_3.archive_bytes, 128_774_318);
    }

    #[test]
    fn extracted_bytes_is_the_measured_disk_size() {
        assert_eq!(SUPERTONIC_3.extracted_bytes, 145_316_356);
    }

    #[test]
    fn archive_is_smaller_than_extracted() {
        // Guards against the two figures being swapped: bzip2 always compresses.
        assert!(
            SUPERTONIC_3.archive_bytes < SUPERTONIC_3.extracted_bytes,
            "archive_bytes ({}) must be < extracted_bytes ({})",
            SUPERTONIC_3.archive_bytes,
            SUPERTONIC_3.extracted_bytes
        );
    }

    #[test]
    fn sha256_is_64_lowercase_hex_chars() {
        let d = SUPERTONIC_3.archive_sha256;
        assert_eq!(d.len(), 64, "SHA-256 hex digest must be 64 chars");
        assert!(
            d.chars().all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c)),
            "digest must be lowercase hex: {d}"
        );
        assert_eq!(
            d, "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427",
            "this is the tarball digest reproduced in Phase 1"
        );
    }

    #[test]
    fn required_files_carries_all_seven() {
        assert_eq!(SUPERTONIC_3.required_files.len(), 7);
    }

    #[test]
    fn dir_name_matches_the_upstream_tarball_top_level_dir() {
        assert_eq!(
            SUPERTONIC_3.dir_name,
            crate::tts::supertonic::SUPERTONIC_MODEL_DIRNAME
        );
        assert_eq!(SUPERTONIC_3.dir_name.len(), 43);
        assert!(SUPERTONIC_3.dir_name.starts_with("sherpa-onnx-supertonic-3-tts-int8-"));
    }

    #[test]
    fn url_is_the_supertonic_tarball() {
        assert!(SUPERTONIC_3.url.ends_with(".tar.bz2"));
        assert!(SUPERTONIC_3.url.contains(SUPERTONIC_3.dir_name));
        assert_eq!(SUPERTONIC_3.url, crate::tts::supertonic::SUPERTONIC_DOWNLOAD_URL);
    }

    #[test]
    fn identity_fields() {
        assert_eq!(SUPERTONIC_3.id, "supertonic");
        assert_eq!(SUPERTONIC_3.display_name, "Supertonic 3");
    }

    #[test]
    fn archive_file_name_appends_the_tarball_extension() {
        assert_eq!(
            SUPERTONIC_3.archive_file_name(),
            "sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2"
        );
    }

    #[test]
    fn part_file_name_appends_part_to_the_archive_name() {
        assert_eq!(
            SUPERTONIC_3.part_file_name(),
            "sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2.part"
        );
        assert_eq!(
            SUPERTONIC_3.part_file_name(),
            format!("{}.part", SUPERTONIC_3.archive_file_name())
        );
    }

    #[test]
    fn format_mb_renders_the_transfer_size_as_123() {
        assert_eq!(format_mb(SUPERTONIC_3.archive_bytes), 123);
    }

    #[test]
    fn format_mb_renders_the_disk_size_as_139() {
        assert_eq!(format_mb(SUPERTONIC_3.extracted_bytes), 139);
    }

    #[test]
    fn format_mb_of_zero_is_zero() {
        assert_eq!(format_mb(0), 0);
    }

    #[test]
    fn format_mb_is_binary_mb_rounded_to_nearest() {
        // Decimal 10^6 would give 129/145 and break parity with every figure in
        // CONTEXT and UI-SPEC. Round-to-nearest, not truncate.
        assert_eq!(format_mb(1024 * 1024), 1);
        assert_eq!(format_mb(1024 * 1024 + 1024 * 600), 2); // .586 rounds up
        assert_eq!(format_mb(1024 * 1024 + 1024 * 100), 1); // .098 rounds down
    }

    #[test]
    fn required_free_bytes_is_300_mib() {
        assert_eq!(REQUIRED_FREE_BYTES, 314_572_800);
    }

    #[test]
    fn required_free_bytes_clears_the_measured_install_peak() {
        assert_eq!(
            SUPERTONIC_3.archive_bytes + SUPERTONIC_3.extracted_bytes,
            MEASURED_INSTALL_PEAK
        );
        assert!(
            REQUIRED_FREE_BYTES > MEASURED_INSTALL_PEAK,
            "300 MiB ({REQUIRED_FREE_BYTES}) must exceed the peak ({MEASURED_INSTALL_PEAK})"
        );
        assert!(REQUIRED_FREE_BYTES > SUPERTONIC_3.archive_bytes + SUPERTONIC_3.extracted_bytes);
    }
}
