//! Single source of truth for every model number and path (D-29).
//!
//! There are TWO size figures and they are NOT interchangeable:
//!   * `archive_bytes`   = 128,774,318 = 123 MB — the TRANSFER size. Used ONLY as the
//!     progress denominator and in the "Resume (X of 123 MB)" label, so the bar reaches 100%.
//!   * `extracted_bytes` = 145,316,356 = 139 MB — the DISK size. Used in the Download CTA,
//!     the prompt body, the Settings detail row, and the removal confirm — everywhere the
//!     user is told what this costs them to keep.
//!
//! Both are measured facts (verified 2026-07-25 against the live endpoint and the extracted
//! model on disk), and every UI surface derives from here. Nothing downstream may re-state
//! either number: that is what stops 123 and 139 drifting apart.

/// Everything the downloader, the installer, the status check and the UI need to know
/// about one downloadable model.
pub struct ModelManifest {
    pub id: &'static str,
    pub display_name: &'static str,
    pub url: &'static str,
    pub archive_sha256: &'static str,
    /// Transfer size — the progress denominator (123 MB). NOT the disk cost.
    pub archive_bytes: u64,
    /// Disk size once installed — the CTA / prompt / Settings figure (139 MB).
    pub extracted_bytes: u64,
    /// Top-level directory name inside the tarball, and the final install dir name.
    pub dir_name: &'static str,
    pub required_files: &'static [&'static str],
}

impl ModelManifest {
    /// `<dir_name>.tar.bz2` — the completed archive, and the tail of `url`.
    pub fn archive_file_name(&self) -> String {
        format!("{}.tar.bz2", self.dir_name)
    }

    /// `<dir_name>.tar.bz2.part` — the resume target (D-07).
    pub fn part_file_name(&self) -> String {
        format!("{}.part", self.archive_file_name())
    }
}

/// The one Supertonic 3 manifest. `url`, `dir_name` and `required_files` are *references*
/// to the constants `tts::supertonic` already owns — deliberately not copies, so changing
/// the upstream release in one place moves the manifest with it.
pub const SUPERTONIC_3: ModelManifest = ModelManifest {
    id: "supertonic",
    display_name: "Supertonic 3",
    url: crate::tts::supertonic::SUPERTONIC_DOWNLOAD_URL,
    archive_sha256: "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427",
    archive_bytes: 128_774_318,   // VERIFIED 2026-07-25 (live content-range) = 123 MB
    extracted_bytes: 145_316_356, // VERIFIED 2026-07-25 (9 files on disk)    = 139 MB
    dir_name: crate::tts::supertonic::SUPERTONIC_MODEL_DIRNAME,
    required_files: crate::tts::supertonic::SUPERTONIC_REQUIRED_FILES,
};

/// D-06 precheck: archive + extracted + headroom. The measured install peak (both present
/// at once) is 274,090,674 bytes; 300 MiB leaves ~40 MB of headroom.
pub const REQUIRED_FREE_BYTES: u64 = 300 * 1024 * 1024;

/// The ONE formatter for every size shown to the user.
///
/// Binary MB (bytes / 1024 / 1024), rounded to the nearest integer, so
/// 128,774,318 -> 123 and 145,316,356 -> 139. Decimal 10^6 would render 129 and 145
/// and break parity with every figure already written down in CONTEXT and UI-SPEC.
pub fn format_mb(bytes: u64) -> u64 {
    (bytes as f64 / 1024.0 / 1024.0).round() as u64
}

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
        assert!(SUPERTONIC_3.dir_name.starts_with("sherpa-onnx-supertonic-3-tts-int8-"));
        // No trailing separator, no extension — it is a bare directory name.
        assert!(!SUPERTONIC_3.dir_name.ends_with('/'));
        assert!(!SUPERTONIC_3.dir_name.contains(".tar"));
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
