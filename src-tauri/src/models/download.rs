//! On-demand model download, verification and install (DL-03, DL-04, DL-06).
//!
//! Deliberately Tauri-free: no `AppHandle`, no `Channel`, no commands. Plan 02-08 wraps these
//! functions and owns the IPC. `on_progress` is a plain `FnMut(u64, u64)` so the unit tests can
//! capture every tick.
//!
//! ## Error prefix contract
//!
//! Every `Err` returned from this module starts with one of `network:`, `disk:`, `integrity:`,
//! `extract:`, or is exactly `cancelled`. Plan 02-08 maps those prefixes onto
//! `DownloadEvent::Failed { kind }` so the UI can tell "check your connection" from
//! "download was corrupted" — the prefixes are a contract, not cosmetics. Do not reword them
//! and do not add a sixth without updating 02-08.

use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use reqwest::header::{CONTENT_RANGE, RANGE};
use reqwest::StatusCode;
use sha2::{Digest, Sha256};

use crate::models::manifest::{format_mb, ModelManifest, REQUIRED_FREE_BYTES};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DownloadOutcome {
    pub bytes: u64,
}

/// DL-03. Resume-capable chunked download into `part_path`.
///
/// `on_progress` is called raw — once per received chunk. The CALLER throttles (02-08 does,
/// because thousands of IPC messages over a 123 MB transfer is its own bug).
pub async fn download_with_range(
    client: &reqwest::Client,
    url: &str,
    part_path: &Path,
    expected_total: u64,
    cancel: Arc<AtomicBool>,
    mut on_progress: impl FnMut(u64, u64),
) -> Result<DownloadOutcome, String> {
    // Where to resume from. A `.part` at or over `expected_total` is corrupt, not resumable:
    // restart clean rather than send an unsatisfiable Range (Pitfall 5). This mirrors
    // `store::model_status_at`, which reports such a partial as Missing for the same reason.
    let mut offset = match std::fs::metadata(part_path) {
        Ok(m) if m.len() < expected_total => m.len(),
        Ok(_) => {
            let _ = std::fs::remove_file(part_path);
            0
        }
        Err(_) => 0,
    };

    let mut req = client.get(url);
    if offset > 0 {
        // VERIFIED 2026-07-25: reqwest 0.11's `remove_sensitive_headers` strips only
        // AUTHORIZATION, COOKIE, cookie2, PROXY_AUTHORIZATION and WWW_AUTHENTICATE on a
        // cross-host redirect, so `Range` survives the hop to release-assets.githubusercontent.com.
        req = req.header(RANGE, format!("bytes={offset}-"));
    }

    let mut resp = req.send().await.map_err(|e| format!("network: {e}"))?;

    let mut file: File = match resp.status() {
        StatusCode::PARTIAL_CONTENT if offset > 0 => {
            // Sanity-check the server's view of the total against the manifest before appending
            // a single byte — a disagreement means we would be splicing two different files.
            if let Some(cr) = resp
                .headers()
                .get(CONTENT_RANGE)
                .and_then(|v| v.to_str().ok())
            {
                if let Some(total) = cr.rsplit('/').next().and_then(|t| t.parse::<u64>().ok()) {
                    if total != expected_total {
                        // The `.part` is deliberately left alone: a disagreeing server is not a
                        // reason to throw away bytes that may well be good.
                        return Err(format!(
                            "network: server reports {total} bytes, manifest expects {expected_total}"
                        ));
                    }
                }
            }
            OpenOptions::new()
                .append(true)
                .open(part_path)
                .map_err(|e| format!("disk: {e}"))?
        }
        StatusCode::OK => {
            // The server ignored `Range` — a proxy, captive portal or CDN failover dropped it and
            // this is the FULL body. Truncate and restart; appending would corrupt the file and
            // surface D-08's "corrupted" copy for a protocol mismatch (Pitfall 5).
            offset = 0;
            File::create(part_path).map_err(|e| format!("disk: {e}"))?
        }
        StatusCode::RANGE_NOT_SATISFIABLE => {
            let _ = std::fs::remove_file(part_path);
            return Err("network: partial download was invalid; restart".into());
        }
        s => return Err(format!("network: HTTP {s}")),
    };

    let mut downloaded = offset;
    // `chunk()` is NOT behind reqwest 0.11's `stream` feature (the async-iterator API is), so no
    // extra feature flag and no trait import is needed here.
    while let Some(chunk) = resp.chunk().await.map_err(|e| format!("network: {e}"))? {
        if cancel.load(Ordering::Relaxed) {
            file.flush().map_err(|e| format!("disk: {e}"))?;
            // D-07: the `.part` is deliberately KEPT so the next Download click resumes.
            return Err("cancelled".into());
        }
        file.write_all(&chunk).map_err(|e| format!("disk: {e}"))?;
        downloaded += chunk.len() as u64;
        on_progress(downloaded, expected_total);
    }
    file.flush().map_err(|e| format!("disk: {e}"))?;
    Ok(DownloadOutcome { bytes: downloaded })
}

/// DL-04. Streams in 8 KB blocks — constant memory over a 123 MB file.
///
/// D-08 is absolute: this must pass before a single model file is touched.
pub fn verify_sha256(path: &Path, expected_hex: &str) -> Result<(), String> {
    let mut file = File::open(path).map_err(|e| format!("disk: {e}"))?;
    let mut hasher = Sha256::new();
    std::io::copy(&mut file, &mut hasher).map_err(|e| format!("disk: {e}"))?;
    let got = hex_lower(&hasher.finalize());
    if got.eq_ignore_ascii_case(expected_hex) {
        Ok(())
    } else {
        Err(format!("integrity: expected {expected_hex}, got {got}"))
    }
}

/// DL-06. Extract to a staging dir, validate all required files, then atomically rename in.
///
/// Called ONLY after [`verify_sha256`] has passed — D-08's rule is absolute: never touch model
/// files that have not been verified.
///
/// Staging-then-rename is not optional: extracting over the final path means a crash mid-extract
/// leaves a directory that passes `exists()` but fails the 7-file check, which is exactly the
/// state that makes D-14's "failed to load" toast fire where DL-01's download prompt should have.
///
/// Deletes the source archive on success, reclaiming its 123 MB. Returns the installed size.
pub fn install_from_archive(
    archive: &Path,
    models_dir: &Path,
    manifest: &ModelManifest,
) -> Result<u64, String> {
    // Pitfall 6: on a fresh v1.1 install the AppData directory may genuinely not exist yet —
    // Tauri's path API resolves a path, it does not create one.
    std::fs::create_dir_all(models_dir).map_err(|e| format!("disk: {e}"))?;

    // Named by pid so a staging dir abandoned by a crashed earlier run is still recognisable —
    // `store::remove_model_at` matches on the `.staging-` prefix, not on our pid.
    let staging = models_dir.join(format!(".staging-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&staging);
    std::fs::create_dir_all(&staging).map_err(|e| format!("disk: {e}"))?;

    let f = File::open(archive).map_err(|e| format!("disk: {e}"))?;
    // The tarball holds exactly one top-level dir with 9 flat files (verified 2026-07-25).
    tar::Archive::new(bzip2::read::BzDecoder::new(f))
        .unpack(&staging)
        .map_err(|e| {
            let _ = std::fs::remove_dir_all(&staging);
            format!("extract: {e}")
        })?;

    let extracted = staging.join(manifest.dir_name);
    for name in manifest.required_files {
        if !extracted.join(name).exists() {
            let _ = std::fs::remove_dir_all(&staging);
            return Err(format!("extract: archive is missing {name}"));
        }
    }

    let final_dir = models_dir.join(manifest.dir_name);
    let _ = std::fs::remove_dir_all(&final_dir);
    // Same parent -> same volume -> the rename is atomic, so the directory becomes visible
    // complete or not at all.
    std::fs::rename(&extracted, &final_dir).map_err(|e| format!("disk: {e}"))?;
    let _ = std::fs::remove_dir_all(&staging);
    let _ = std::fs::remove_file(archive);

    crate::models::store::dir_size(&final_dir)
}

/// Phase of the install, reported to the caller so it can drive the UI states in
/// UI-SPEC §"Model Manager dialog". Deliberately NOT a Tauri type — plan 02-08 maps these onto
/// `DownloadEvent` and the `Channel`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InstallPhase {
    Downloading { downloaded: u64, total: u64 },
    Verifying,
    Installing,
    Done { bytes_on_disk: u64 },
}

/// D-06 + D-07 + D-08 orchestration: precheck disk, download (resuming if possible), verify,
/// then install — with exactly one silent retry on an integrity failure.
pub async fn download_and_install(
    client: &reqwest::Client,
    manifest: &ModelManifest,
    models_dir: &Path,
    cancel: Arc<AtomicBool>,
    on_phase: impl FnMut(InstallPhase),
) -> Result<u64, String> {
    // Pitfall 6 again: the path must exist before `statvfs` / `GetDiskFreeSpaceExW` can be asked
    // about it. D-06: the precheck runs BEFORE any network call.
    std::fs::create_dir_all(models_dir).map_err(|e| format!("disk: {e}"))?;
    let space = crate::models::store::ensure_free_space(models_dir);
    download_and_install_with_space(space, client, manifest, models_dir, cancel, on_phase).await
}

/// Testable seam for [`download_and_install`]: the free-space verdict is passed in rather than
/// measured, mirroring `store::ensure_free_space_with`. Lets a test prove that an insufficient-space
/// verdict is refused before a single connection is opened, without needing a nearly-full disk.
pub async fn download_and_install_with_space(
    space: Result<u64, u64>,
    client: &reqwest::Client,
    manifest: &ModelManifest,
    models_dir: &Path,
    cancel: Arc<AtomicBool>,
    mut on_phase: impl FnMut(InstallPhase),
) -> Result<u64, String> {
    if let Err(available) = space {
        return Err(format!(
            "disk: not enough free space — {} MB available, {} MB required",
            format_mb(available),
            format_mb(REQUIRED_FREE_BYTES)
        ));
    }
    std::fs::create_dir_all(models_dir).map_err(|e| format!("disk: {e}"))?;

    let part = models_dir.join(manifest.part_file_name());

    // Exactly two attempts — D-08's "one automatic clean retry from zero". Only an integrity
    // failure consumes it; a `network:`, `disk:` or `cancelled` failure returns straight out.
    for attempt in 0..2 {
        download_with_range(
            client,
            manifest.url,
            &part,
            manifest.archive_bytes,
            cancel.clone(),
            |downloaded, total| on_phase(InstallPhase::Downloading { downloaded, total }),
        )
        .await?;

        on_phase(InstallPhase::Verifying);
        match verify_sha256(&part, manifest.archive_sha256) {
            Ok(()) => break,
            Err(_) if attempt == 0 => {
                // First mismatch: discard and restart from zero, emitting NO phase at all.
                // UI-SPEC is explicit that the first mismatch produces no UI — the dialog stays
                // in the Downloading state with its progress reset.
                let _ = std::fs::remove_file(&part);
                continue;
            }
            // Second mismatch: surfaces D-08's "Download was corrupted" copy. The `.part` is left
            // in place deliberately — it is a complete-length file, so `store::model_status_at`
            // reads it as Missing and the next attempt discards it rather than resuming it.
            Err(e) => return Err(e),
        }
    }

    // D-08: only verified bytes reach the extractor.
    on_phase(InstallPhase::Installing);
    let bytes = install_from_archive(&part, models_dir, manifest)?;
    on_phase(InstallPhase::Done {
        bytes_on_disk: bytes,
    });
    Ok(bytes)
}

fn hex_lower(bytes: &[u8]) -> String {
    use std::fmt::Write as _;
    bytes
        .iter()
        .fold(String::with_capacity(bytes.len() * 2), |mut s, b| {
            let _ = write!(s, "{b:02x}");
            s
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::fs;
    use std::sync::atomic::{AtomicBool, AtomicUsize};
    use tempfile::TempDir;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpStream;

    // --- the HTTP double --------------------------------------------------
    //
    // ~60 lines of `tokio::net::TcpListener` instead of a mock-server dependency. It exists to
    // control the status line and `Content-Range` header BYTE FOR BYTE, which is the only way to
    // exercise DL-03's four status branches: a real server will never hand us a `200` in answer
    // to a `Range` request on demand.

    /// Deterministic body: 0,1,2,...,255,0,1,... `len` bytes long.
    fn body_of(len: usize) -> Vec<u8> {
        (0u8..=255).cycle().take(len).collect()
    }

    fn sha256_hex(bytes: &[u8]) -> String {
        use std::fmt::Write as _;
        let digest = Sha256::digest(bytes);
        digest.iter().fold(String::new(), |mut s, b| {
            let _ = write!(s, "{b:02x}");
            s
        })
    }

    /// Read the request head and return the value of its `Range` header, if any.
    async fn read_request_range(stream: &mut TcpStream) -> Option<String> {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 1024];
        loop {
            let n = stream.read(&mut chunk).await.ok()?;
            if n == 0 {
                break;
            }
            buf.extend_from_slice(&chunk[..n]);
            if buf.windows(4).any(|w| w == b"\r\n\r\n") {
                break;
            }
        }
        let text = String::from_utf8_lossy(&buf).to_string();
        text.lines()
            .find(|l| l.to_ascii_lowercase().starts_with("range:"))
            .and_then(|l| l.split_once(':'))
            .map(|(_, v)| v.trim().to_string())
    }

    async fn write_response(
        stream: &mut TcpStream,
        status_line: &str,
        extra_headers: &[String],
        body: &[u8],
    ) {
        let mut head = String::new();
        head.push_str(status_line);
        head.push_str("\r\n");
        for h in extra_headers {
            head.push_str(h);
            head.push_str("\r\n");
        }
        // `Connection: close` keeps reqwest's pool from reusing a socket the double has already
        // finished with — the retry tests need each attempt to be its own accept().
        head.push_str("Connection: close\r\n");
        head.push_str(&format!("Content-Length: {}\r\n\r\n", body.len()));
        // Writes are best-effort: on the Content-Range-mismatch path the client bails out
        // before reading the body, so a broken pipe here is expected, not a failure.
        let _ = stream.write_all(head.as_bytes()).await;
        let _ = stream.write_all(body).await;
        let _ = stream.flush().await;
        let _ = stream.shutdown().await;
    }

    /// Minimal one-shot HTTP/1.1 server. Returns `(base_url, handle)` where the handle yields the
    /// request's `Range` header value so a test can assert exactly what was sent.
    async fn spawn_double(
        status_line: &'static str,
        extra_headers: Vec<String>,
        body: Vec<u8>,
    ) -> (String, tokio::task::JoinHandle<Option<String>>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let handle = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.ok()?;
            let range = read_request_range(&mut stream).await;
            write_response(&mut stream, status_line, &extra_headers, &body).await;
            range
        });
        (format!("http://127.0.0.1:{port}/model.tar.bz2"), handle)
    }

    fn client() -> reqwest::Client {
        reqwest::Client::new()
    }

    fn ok_200() -> &'static str {
        "HTTP/1.1 200 OK"
    }

    fn partial_206() -> &'static str {
        "HTTP/1.1 206 Partial Content"
    }

    // --- verify_sha256 ----------------------------------------------------

    #[test]
    fn verify_sha256_on_a_matching_file_is_ok() {
        let tmp = TempDir::new().unwrap();
        let path = tmp.path().join("blob.bin");
        let body = body_of(4_096);
        fs::write(&path, &body).unwrap();
        assert_eq!(verify_sha256(&path, &sha256_hex(&body)), Ok(()));
    }

    #[test]
    fn verify_sha256_with_one_byte_flipped_is_an_integrity_error() {
        let tmp = TempDir::new().unwrap();
        let path = tmp.path().join("blob.bin");
        let body = body_of(4_096);
        let expected = sha256_hex(&body);
        let mut corrupt = body.clone();
        corrupt[1_000] ^= 0xFF;
        fs::write(&path, &corrupt).unwrap();

        let err = verify_sha256(&path, &expected).unwrap_err();
        assert!(err.starts_with("integrity:"), "got: {err}");
        assert!(err.contains(&expected), "the error names the expected digest: {err}");
    }

    #[test]
    fn verify_sha256_is_case_insensitive_about_the_expected_hex() {
        let tmp = TempDir::new().unwrap();
        let path = tmp.path().join("blob.bin");
        let body = body_of(1_024);
        fs::write(&path, &body).unwrap();
        assert_eq!(
            verify_sha256(&path, &sha256_hex(&body).to_uppercase()),
            Ok(())
        );
    }

    #[test]
    fn verify_sha256_on_a_missing_path_is_a_disk_error() {
        let tmp = TempDir::new().unwrap();
        let err = verify_sha256(&tmp.path().join("nope.bin"), &sha256_hex(b"x")).unwrap_err();
        assert!(err.starts_with("disk:"), "got: {err}");
    }

    // --- download_with_range: the four status branches --------------------

    #[tokio::test]
    async fn download_fresh_writes_the_whole_body_and_reports_a_final_full_progress_tick() {
        let tmp = TempDir::new().unwrap();
        let part = tmp.path().join("model.tar.bz2.part");
        let body = body_of(1_024);
        let (url, dbl) = spawn_double(ok_200(), vec![], body.clone()).await;

        let mut progress: Vec<(u64, u64)> = Vec::new();
        let out = download_with_range(
            &client(),
            &url,
            &part,
            1_024,
            Arc::new(AtomicBool::new(false)),
            |d, t| progress.push((d, t)),
        )
        .await
        .unwrap();

        assert_eq!(out.bytes, 1_024);
        assert_eq!(fs::read(&part).unwrap(), body);
        assert_eq!(progress.last().copied(), Some((1_024, 1_024)));
        assert_eq!(dbl.await.unwrap(), None, "a fresh download sends no Range");
    }

    #[tokio::test]
    async fn download_resume_appends_from_the_existing_part_offset() {
        let tmp = TempDir::new().unwrap();
        let part = tmp.path().join("model.tar.bz2.part");
        let body = body_of(1_024);
        fs::write(&part, &body[..512]).unwrap();

        let (url, dbl) = spawn_double(
            partial_206(),
            vec![
                "Content-Range: bytes 512-1023/1024".into(),
                "Accept-Ranges: bytes".into(),
            ],
            body[512..].to_vec(),
        )
        .await;

        let out = download_with_range(
            &client(),
            &url,
            &part,
            1_024,
            Arc::new(AtomicBool::new(false)),
            |_, _| {},
        )
        .await
        .unwrap();

        assert_eq!(out.bytes, 1_024, "the outcome counts the resumed prefix too");
        assert_eq!(
            fs::read(&part).unwrap(),
            body,
            "the resumed file must byte-for-byte equal the original"
        );
        assert_eq!(dbl.await.unwrap().as_deref(), Some("bytes=512-"));
    }

    #[tokio::test]
    async fn download_range_ignored_200_truncates_the_part_instead_of_appending() {
        // Pitfall 5: a proxy, captive portal or CDN failover drops the Range header and answers
        // with a perfectly valid 200 and the FULL body. Appending would leave 1,536 bytes and
        // surface D-08's "corrupted" copy for a protocol mismatch.
        let tmp = TempDir::new().unwrap();
        let part = tmp.path().join("model.tar.bz2.part");
        let body = body_of(1_024);
        fs::write(&part, &body[..512]).unwrap();

        let (url, dbl) = spawn_double(ok_200(), vec![], body.clone()).await;

        let out = download_with_range(
            &client(),
            &url,
            &part,
            1_024,
            Arc::new(AtomicBool::new(false)),
            |_, _| {},
        )
        .await
        .unwrap();

        assert_eq!(out.bytes, 1_024);
        let on_disk = fs::read(&part).unwrap();
        assert_eq!(on_disk.len(), 1_024, "must be truncated, never 1536");
        assert_eq!(on_disk, body);
        assert_eq!(
            dbl.await.unwrap().as_deref(),
            Some("bytes=512-"),
            "the Range WAS sent — the server chose to ignore it"
        );
    }

    #[tokio::test]
    async fn download_416_deletes_the_part_and_errs() {
        let tmp = TempDir::new().unwrap();
        let part = tmp.path().join("model.tar.bz2.part");
        fs::write(&part, body_of(512)).unwrap();

        let (url, _dbl) =
            spawn_double("HTTP/1.1 416 Range Not Satisfiable", vec![], vec![]).await;

        let err = download_with_range(
            &client(),
            &url,
            &part,
            1_024,
            Arc::new(AtomicBool::new(false)),
            |_, _| {},
        )
        .await
        .unwrap_err();

        assert!(err.starts_with("network:"), "got: {err}");
        assert!(!part.exists(), "an unsatisfiable partial must be discarded");
    }

    #[tokio::test]
    async fn download_oversized_part_is_discarded_and_restarts_from_zero_without_a_range() {
        let tmp = TempDir::new().unwrap();
        let part = tmp.path().join("model.tar.bz2.part");
        fs::write(&part, body_of(2_000)).unwrap(); // > expected_total of 1,024

        let body = body_of(1_024);
        let (url, dbl) = spawn_double(ok_200(), vec![], body.clone()).await;

        let out = download_with_range(
            &client(),
            &url,
            &part,
            1_024,
            Arc::new(AtomicBool::new(false)),
            |_, _| {},
        )
        .await
        .unwrap();

        assert_eq!(out.bytes, 1_024);
        assert_eq!(fs::read(&part).unwrap(), body);
        assert_eq!(
            dbl.await.unwrap(),
            None,
            "no unsatisfiable Range may be sent for a corrupt oversized partial"
        );
    }

    #[tokio::test]
    async fn download_content_range_mismatch_errs_and_leaves_the_part_alone() {
        let tmp = TempDir::new().unwrap();
        let part = tmp.path().join("model.tar.bz2.part");
        fs::write(&part, body_of(512)).unwrap();

        let (url, _dbl) = spawn_double(
            partial_206(),
            vec!["Content-Range: bytes 512-999/1000".into()],
            body_of(488),
        )
        .await;

        let err = download_with_range(
            &client(),
            &url,
            &part,
            1_024,
            Arc::new(AtomicBool::new(false)),
            |_, _| {},
        )
        .await
        .unwrap_err();

        assert!(err.contains("1000"), "names the server's total: {err}");
        assert!(err.contains("1024"), "names the manifest total: {err}");
        assert_eq!(
            fs::metadata(&part).unwrap().len(),
            512,
            "a disagreeing server is not a reason to throw away good bytes"
        );
    }

    #[tokio::test]
    async fn download_http_500_is_a_network_error_naming_the_status() {
        let tmp = TempDir::new().unwrap();
        let part = tmp.path().join("model.tar.bz2.part");
        let (url, _dbl) =
            spawn_double("HTTP/1.1 500 Internal Server Error", vec![], vec![]).await;

        let err = download_with_range(
            &client(),
            &url,
            &part,
            1_024,
            Arc::new(AtomicBool::new(false)),
            |_, _| {},
        )
        .await
        .unwrap_err();

        assert!(err.starts_with("network:"), "got: {err}");
        assert!(err.contains("500"), "got: {err}");
    }

    #[tokio::test]
    async fn download_cancelled_keeps_the_part_on_disk() {
        // D-07: both explicit Cancel and an unexpected quit keep the partial, so the next
        // Download click reads "Resume (X of 123 MB)".
        let tmp = TempDir::new().unwrap();
        let part = tmp.path().join("model.tar.bz2.part");
        let (url, _dbl) = spawn_double(ok_200(), vec![], body_of(1_024)).await;

        let err = download_with_range(
            &client(),
            &url,
            &part,
            1_024,
            Arc::new(AtomicBool::new(true)), // pre-cancelled
            |_, _| {},
        )
        .await
        .unwrap_err();

        assert_eq!(err, "cancelled");
        assert!(part.exists(), "D-07 requires the partial to survive a cancel");
    }

    #[tokio::test]
    async fn download_progress_is_monotonic_with_a_constant_total() {
        let tmp = TempDir::new().unwrap();
        let part = tmp.path().join("model.tar.bz2.part");
        let body = body_of(300_000); // big enough to arrive as several chunks
        let (url, _dbl) = spawn_double(ok_200(), vec![], body.clone()).await;

        let mut progress: Vec<(u64, u64)> = Vec::new();
        download_with_range(
            &client(),
            &url,
            &part,
            300_000,
            Arc::new(AtomicBool::new(false)),
            |d, t| progress.push((d, t)),
        )
        .await
        .unwrap();

        assert!(!progress.is_empty());
        assert!(
            progress.windows(2).all(|w| w[0].0 <= w[1].0),
            "downloaded must never go backwards: {progress:?}"
        );
        assert!(progress.iter().all(|(_, t)| *t == 300_000));
        assert_eq!(progress.last().copied(), Some((300_000, 300_000)));
    }

    // --- install_from_archive ---------------------------------------------
    //
    // The whole point of this fixture is that a ~1 KB archive exercises the same code path as the
    // real 123 MB tarball. No unit test in this file touches the network or the real release.

    /// Build a `.tar.bz2` at `dest` containing `<dir_name>/<name>` for each `files` entry, and
    /// return the total uncompressed stub byte count so a caller can assert `dir_size`.
    ///
    /// Also settles the LOW-confidence research item that `bzip2 0.6`'s pure-Rust backend
    /// round-trips: written with `bzip2::write::BzEncoder`, read back by
    /// `bzip2::read::BzDecoder` inside `install_from_archive`.
    fn build_fixture_archive(dest: &Path, dir_name: &str, files: &[&str]) -> u64 {
        let f = File::create(dest).unwrap();
        let enc = bzip2::write::BzEncoder::new(f, bzip2::Compression::default());
        let mut builder = tar::Builder::new(enc);
        let mut total = 0u64;
        for name in files {
            let content = format!("stub-{name}").into_bytes();
            total += content.len() as u64;
            let mut header = tar::Header::new_gnu();
            header.set_size(content.len() as u64);
            header.set_mode(0o644);
            header.set_cksum();
            builder
                .append_data(&mut header, format!("{dir_name}/{name}"), &content[..])
                .unwrap();
        }
        builder.into_inner().unwrap().finish().unwrap();
        total
    }

    fn required() -> &'static [&'static str] {
        crate::models::manifest::SUPERTONIC_3.required_files
    }

    fn staging_entries(models_dir: &Path) -> Vec<String> {
        fs::read_dir(models_dir)
            .map(|rd| {
                rd.flatten()
                    .map(|e| e.file_name().to_string_lossy().to_string())
                    .filter(|n| n.starts_with(crate::models::store::STAGING_PREFIX))
                    .collect()
            })
            .unwrap_or_default()
    }

    #[test]
    fn install_from_archive_extracts_all_seven_files_and_returns_their_byte_total() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().join("models").join("supertonic");
        fs::create_dir_all(&models_dir).unwrap();
        let m = &crate::models::manifest::SUPERTONIC_3;
        let archive = tmp.path().join("fixture.tar.bz2");
        let expected = build_fixture_archive(&archive, m.dir_name, required());

        let bytes = install_from_archive(&archive, &models_dir, m).unwrap();

        assert_eq!(bytes, expected, "returns the measured installed size");
        let installed = models_dir.join(m.dir_name);
        for name in required() {
            assert!(installed.join(name).is_file(), "missing {name}");
        }
        assert_eq!(
            crate::models::store::model_status_at(&models_dir, m).state,
            "installed"
        );
    }

    #[test]
    fn install_from_archive_leaves_no_staging_dir_and_deletes_the_source_archive() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().to_path_buf();
        let m = &crate::models::manifest::SUPERTONIC_3;
        let archive = models_dir.join(m.part_file_name());
        build_fixture_archive(&archive, m.dir_name, required());

        install_from_archive(&archive, &models_dir, m).unwrap();

        assert!(
            staging_entries(&models_dir).is_empty(),
            "staging must be cleaned up: {:?}",
            staging_entries(&models_dir)
        );
        assert!(
            !archive.exists(),
            "the archive must be deleted so its 123 MB is reclaimed"
        );
    }

    #[test]
    fn install_from_archive_creates_the_models_dir_when_it_does_not_exist() {
        // Pitfall 6: on a fresh v1.1 install the AppData path has never been written to.
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().join("never").join("created");
        let m = &crate::models::manifest::SUPERTONIC_3;
        let archive = tmp.path().join("fixture.tar.bz2");
        build_fixture_archive(&archive, m.dir_name, required());

        assert!(!models_dir.exists());
        install_from_archive(&archive, &models_dir, m).unwrap();
        assert!(models_dir.join(m.dir_name).is_dir());
    }

    #[test]
    fn install_from_archive_with_a_missing_required_file_errs_and_installs_nothing() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().to_path_buf();
        let m = &crate::models::manifest::SUPERTONIC_3;
        let archive = models_dir.join("fixture.tar.bz2");
        // Drop the first required file — a 6-of-7 archive must never become an install.
        build_fixture_archive(&archive, m.dir_name, &required()[1..]);

        let err = install_from_archive(&archive, &models_dir, m).unwrap_err();

        assert!(err.starts_with("extract:"), "got: {err}");
        assert!(err.contains(required()[0]), "names the missing file: {err}");
        assert!(staging_entries(&models_dir).is_empty());
        assert!(
            !models_dir.join(m.dir_name).exists(),
            "no half-installed directory may be left visible"
        );
    }

    #[test]
    fn install_from_archive_with_a_corrupt_archive_errs_and_leaves_no_staging_dir() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().to_path_buf();
        let m = &crate::models::manifest::SUPERTONIC_3;
        let archive = models_dir.join("fixture.tar.bz2");
        fs::write(&archive, b"not a bzip2 archive at all").unwrap();

        let err = install_from_archive(&archive, &models_dir, m).unwrap_err();

        assert!(err.starts_with("extract:"), "got: {err}");
        assert!(staging_entries(&models_dir).is_empty());
        assert!(!models_dir.join(m.dir_name).exists());
    }

    #[test]
    fn install_from_archive_replaces_an_existing_install() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().to_path_buf();
        let m = &crate::models::manifest::SUPERTONIC_3;
        let old = models_dir.join(m.dir_name);
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("stale-leftover.bin"), b"from a previous release").unwrap();
        for name in required() {
            fs::write(old.join(name), b"old").unwrap();
        }

        let archive = models_dir.join("fixture.tar.bz2");
        let expected = build_fixture_archive(&archive, m.dir_name, required());
        let bytes = install_from_archive(&archive, &models_dir, m).unwrap();

        assert_eq!(bytes, expected);
        assert!(
            !old.join("stale-leftover.bin").exists(),
            "a replace must not merge the old contents in"
        );
        assert_eq!(
            fs::read(old.join(required()[0])).unwrap(),
            format!("stub-{}", required()[0]).into_bytes()
        );
    }

    // --- download_and_install ---------------------------------------------

    /// Serves one queued response per incoming connection, in order, and counts accepted
    /// connections — that counter is how the retry tests assert "exactly two attempts, never
    /// three".
    async fn spawn_double_seq(
        responses: Vec<(&'static str, Vec<u8>)>,
    ) -> (String, Arc<AtomicUsize>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let attempts = Arc::new(AtomicUsize::new(0));
        let counter = attempts.clone();
        tokio::spawn(async move {
            for (status_line, body) in responses {
                let Ok((mut stream, _)) = listener.accept().await else {
                    return;
                };
                counter.fetch_add(1, Ordering::Relaxed);
                let _ = read_request_range(&mut stream).await;
                write_response(&mut stream, status_line, &[], &body).await;
            }
        });
        (format!("http://127.0.0.1:{port}/model.tar.bz2"), attempts)
    }

    /// A manifest pointing at the local double. `Box::leak` is TEST-ONLY: `ModelManifest`'s fields
    /// are `&'static str`, and leaking two small strings for the life of a test binary is the
    /// cheapest way to satisfy that without making the real manifest own a `String`.
    fn double_manifest(url: &str, sha256_hex: &str, archive_bytes: u64) -> ModelManifest {
        ModelManifest {
            id: "test",
            display_name: "Test Model",
            url: Box::leak(url.to_string().into_boxed_str()),
            archive_sha256: Box::leak(sha256_hex.to_string().into_boxed_str()),
            archive_bytes,
            extracted_bytes: archive_bytes * 2,
            dir_name: crate::models::manifest::SUPERTONIC_3.dir_name,
            required_files: required(),
        }
    }

    fn label(p: &InstallPhase) -> &'static str {
        match p {
            InstallPhase::Downloading { .. } => "downloading",
            InstallPhase::Verifying => "verifying",
            InstallPhase::Installing => "installing",
            InstallPhase::Done { .. } => "done",
        }
    }

    fn labels(phases: &[InstallPhase]) -> Vec<&'static str> {
        phases.iter().map(label).collect()
    }

    /// Build the fixture archive outside `models_dir` and return `(bytes, extracted_total)`.
    fn fixture_bytes(tmp: &TempDir, files: &[&str]) -> (Vec<u8>, u64) {
        let path = tmp.path().join("fixture-source.tar.bz2");
        let total =
            build_fixture_archive(&path, crate::models::manifest::SUPERTONIC_3.dir_name, files);
        let bytes = fs::read(&path).unwrap();
        fs::remove_file(&path).unwrap();
        (bytes, total)
    }

    #[tokio::test]
    async fn download_and_install_happy_path_emits_the_four_phases_in_order() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().join("models").join("supertonic");
        let (archive, extracted_total) = fixture_bytes(&tmp, required());
        let (url, attempts) = spawn_double_seq(vec![(ok_200(), archive.clone())]).await;
        let m = double_manifest(&url, &sha256_hex(&archive), archive.len() as u64);

        let mut phases: Vec<InstallPhase> = Vec::new();
        let bytes = download_and_install(
            &client(),
            &m,
            &models_dir,
            Arc::new(AtomicBool::new(false)),
            |p| phases.push(p),
        )
        .await
        .unwrap();

        assert_eq!(bytes, extracted_total);
        assert_eq!(attempts.load(Ordering::Relaxed), 1);

        let ls = labels(&phases);
        assert_eq!(ls.first(), Some(&"downloading"), "phases: {ls:?}");
        assert!(ls.iter().filter(|l| **l == "downloading").count() >= 1);
        assert_eq!(
            &ls[ls.len() - 3..],
            &["verifying", "installing", "done"],
            "phases: {ls:?}"
        );
        assert_eq!(
            phases.last(),
            Some(&InstallPhase::Done {
                bytes_on_disk: extracted_total
            })
        );
        assert_eq!(
            crate::models::store::model_status_at(&models_dir, &m).state,
            "installed"
        );
    }

    #[tokio::test]
    async fn download_and_install_deletes_the_part_and_leaves_no_staging_dir() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().join("models").join("supertonic");
        let (archive, _) = fixture_bytes(&tmp, required());
        let (url, _) = spawn_double_seq(vec![(ok_200(), archive.clone())]).await;
        let m = double_manifest(&url, &sha256_hex(&archive), archive.len() as u64);

        download_and_install(
            &client(),
            &m,
            &models_dir,
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .await
        .unwrap();

        assert!(
            !models_dir.join(m.part_file_name()).exists(),
            "the archive must be reclaimed after a successful install"
        );
        assert!(staging_entries(&models_dir).is_empty());
    }

    #[tokio::test]
    async fn download_and_install_retries_once_silently_on_a_first_mismatch() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().join("models").join("supertonic");
        let (good, extracted_total) = fixture_bytes(&tmp, required());
        let mut bad = good.clone();
        bad[0] ^= 0xFF; // same length, different digest

        let (url, attempts) =
            spawn_double_seq(vec![(ok_200(), bad), (ok_200(), good.clone())]).await;
        let m = double_manifest(&url, &sha256_hex(&good), good.len() as u64);

        let mut phases: Vec<InstallPhase> = Vec::new();
        let bytes = download_and_install(
            &client(),
            &m,
            &models_dir,
            Arc::new(AtomicBool::new(false)),
            |p| phases.push(p),
        )
        .await
        .unwrap();

        assert_eq!(bytes, extracted_total, "the second attempt still installs");
        assert_eq!(attempts.load(Ordering::Relaxed), 2);

        let ls = labels(&phases);
        assert_eq!(
            ls.iter().filter(|l| **l == "verifying").count(),
            2,
            "one verify per attempt: {ls:?}"
        );
        assert_eq!(ls.iter().filter(|l| **l == "installing").count(), 1);
        assert_eq!(ls.iter().filter(|l| **l == "done").count(), 1);

        // UI-SPEC is explicit: the first mismatch produces NO UI. The phase immediately after the
        // first Verifying must therefore be the restarted download, not an error or a new state.
        let first_verify = ls.iter().position(|l| *l == "verifying").unwrap();
        assert_eq!(
            ls[first_verify + 1], "downloading",
            "no phase may be emitted between the first mismatch and the restart: {ls:?}"
        );
    }

    #[tokio::test]
    async fn download_and_install_second_mismatch_errs_after_exactly_two_attempts() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().join("models").join("supertonic");
        let (good, _) = fixture_bytes(&tmp, required());
        let mut bad = good.clone();
        bad[0] ^= 0xFF;

        let (url, attempts) =
            spawn_double_seq(vec![(ok_200(), bad.clone()), (ok_200(), bad.clone())]).await;
        let m = double_manifest(&url, &sha256_hex(&good), good.len() as u64);

        let mut phases: Vec<InstallPhase> = Vec::new();
        let err = download_and_install(
            &client(),
            &m,
            &models_dir,
            Arc::new(AtomicBool::new(false)),
            |p| phases.push(p),
        )
        .await
        .unwrap_err();

        assert!(err.starts_with("integrity:"), "got: {err}");
        assert_eq!(
            attempts.load(Ordering::Relaxed),
            2,
            "D-08 allows exactly one automatic retry — not zero, not two"
        );
        let ls = labels(&phases);
        assert!(!ls.contains(&"installing"), "unverified bytes never install");
        assert!(!ls.contains(&"done"));
        assert!(!models_dir.join(m.dir_name).exists());
    }

    #[tokio::test]
    async fn download_and_install_cancelled_makes_one_attempt_and_keeps_the_part() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().join("models").join("supertonic");
        let (archive, _) = fixture_bytes(&tmp, required());
        let (url, attempts) = spawn_double_seq(vec![(ok_200(), archive.clone())]).await;
        let m = double_manifest(&url, &sha256_hex(&archive), archive.len() as u64);

        let err = download_and_install(
            &client(),
            &m,
            &models_dir,
            Arc::new(AtomicBool::new(true)), // pre-cancelled
            |_| {},
        )
        .await
        .unwrap_err();

        assert_eq!(err, "cancelled");
        assert_eq!(
            attempts.load(Ordering::Relaxed),
            1,
            "a cancel must not consume the integrity retry"
        );
        assert!(
            models_dir.join(m.part_file_name()).exists(),
            "D-07: the partial survives so the next click resumes"
        );
    }

    #[tokio::test]
    async fn download_and_install_network_error_does_not_consume_the_integrity_retry() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().join("models").join("supertonic");
        let (archive, _) = fixture_bytes(&tmp, required());
        let (url, attempts) = spawn_double_seq(vec![
            ("HTTP/1.1 503 Service Unavailable", vec![]),
            (ok_200(), archive.clone()),
        ])
        .await;
        let m = double_manifest(&url, &sha256_hex(&archive), archive.len() as u64);

        let err = download_and_install(
            &client(),
            &m,
            &models_dir,
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .await
        .unwrap_err();

        assert!(err.starts_with("network:"), "got: {err}");
        assert!(err.contains("503"), "got: {err}");
        assert_eq!(
            attempts.load(Ordering::Relaxed),
            1,
            "only an integrity failure earns the silent retry"
        );
    }

    #[tokio::test]
    async fn download_and_install_insufficient_space_errs_before_any_connection() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().join("models").join("supertonic");
        let (archive, _) = fixture_bytes(&tmp, required());
        let (url, attempts) = spawn_double_seq(vec![(ok_200(), archive.clone())]).await;
        let m = double_manifest(&url, &sha256_hex(&archive), archive.len() as u64);

        let err = download_and_install_with_space(
            Err(50 * 1024 * 1024), // 50 MB free
            &client(),
            &m,
            &models_dir,
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .await
        .unwrap_err();

        assert!(err.starts_with("disk:"), "got: {err}");
        assert!(err.contains("50"), "names what is available: {err}");
        assert!(
            err.contains(&crate::models::manifest::format_mb(
                crate::models::manifest::REQUIRED_FREE_BYTES
            )
            .to_string()),
            "names what is required: {err}"
        );
        assert_eq!(
            attempts.load(Ordering::Relaxed),
            0,
            "D-06: warn up front rather than failing partway through"
        );
        assert!(!models_dir.join(m.part_file_name()).exists());
    }

    #[test]
    fn install_from_archive_reuses_store_dir_size_for_its_return_value() {
        let tmp = TempDir::new().unwrap();
        let models_dir = tmp.path().to_path_buf();
        let m = &crate::models::manifest::SUPERTONIC_3;
        let archive = models_dir.join("fixture.tar.bz2");
        build_fixture_archive(&archive, m.dir_name, required());

        let bytes = install_from_archive(&archive, &models_dir, m).unwrap();
        assert_eq!(
            bytes,
            crate::models::store::dir_size(&models_dir.join(m.dir_name)).unwrap(),
            "one size walker, not two"
        );
    }
}
