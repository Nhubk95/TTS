---
phase: 02-engine-management-model-manager
plan: 05
subsystem: rust-model-download
tags: [dl-03, dl-04, dl-06, d-06, d-07, d-08, reqwest, range, sha256, tar, bzip2, tcp-double]
requires:
  - phase: 02-engine-management-model-manager
    provides: "models::manifest::SUPERTONIC_3 (url / archive_sha256 / archive_bytes / dir_name / required_files / part_file_name), REQUIRED_FREE_BYTES, format_mb (02-03)"
  - phase: 02-engine-management-model-manager
    provides: "models::store::ensure_free_space / dir_size / STAGING_PREFIX / model_status_at (02-03)"
  - phase: 02-engine-management-model-manager
    provides: "02-RESEARCH verified HTTP facts — GitHub release assets honour Range (live 206 + content-range), reqwest 0.11 does not strip Range on the cross-host redirect, chunk() needs no `stream` feature"
provides:
  - "models::download::download_with_range — DL-03 resumable chunked download with all four status branches handled (206 append / 200 truncate / 416 discard / other → network:)"
  - "models::download::verify_sha256 — DL-04 streaming digest, case-insensitive hex compare"
  - "models::download::install_from_archive — DL-06 staged extraction + atomic rename, deletes the archive, returns the installed size"
  - "models::download::download_and_install — D-06 + D-07 + D-08 orchestrator, exactly two attempts, one silent integrity retry"
  - "models::download::download_and_install_with_space — testable free-space seam mirroring store::ensure_free_space_with"
  - "models::download::InstallPhase (Downloading / Verifying / Installing / Done) — the Tauri-free phase vocabulary 02-08 maps onto DownloadEvent"
  - "models::download::DownloadOutcome"
  - "Error prefix contract: every Err starts with network: / disk: / integrity: / extract:, or is exactly `cancelled`"
  - "A reusable in-test HTTP double (tokio TcpListener, one-shot + sequential variants) and a ~1 KB .tar.bz2 fixture builder"
affects:
  - "02-08 (commands/models.rs: wraps download_and_install, throttles on_phase into a Channel, maps the error prefixes onto DownloadEvent::Failed { kind })"
  - "02-11 / 02-13 (dialog states derive from InstallPhase; the first integrity mismatch must stay invisible)"
  - "02-14 (live 123 MB interrupt/resume + real-digest verification run)"
tech-stack:
  added: []
  patterns:
    - "Pure, Tauri-free download primitives with a plain FnMut progress callback — the caller owns throttling and IPC"
    - "Error message prefixes as a machine-readable contract (network:/disk:/integrity:/extract:/cancelled) rather than an error enum crossing the module boundary"
    - "A local tokio TcpListener HTTP double instead of a mock-server dependency, so status lines and Content-Range headers are byte-controlled"
    - "A ~1 KB in-test .tar.bz2 fixture stands in for the 123 MB tarball, exercising the same extraction path"
    - "`*_with_space` seam pattern (from store::ensure_free_space_with) applied to the orchestrator so environment-dependent verdicts are injectable"
key-files:
  created:
    - "src-tauri/src/models/download.rs"
  modified:
    - "src-tauri/src/models/mod.rs"
    - ".planning/REQUIREMENTS.md"
key-decisions:
  - "Tests live in `#[cfg(test)] mod tests` inside download.rs, not tests/model_download.rs — `models` is a private `mod models;` in the lib.rs that 02-06 owns this wave, so an integration-test binary would require widening the public surface. Supersedes 02-VALIDATION.md's `cargo test --test model_download`."
  - "A local ~60-line tokio TcpListener double, not httpmock/wiremock — a real server will never return 200 to a Range request on demand, which is the single most dangerous DL-03 branch"
  - "Added `download_and_install_with_space(space: Result<u64,u64>, ..)` as a public seam so the D-06 refusal is provable without a nearly-full disk; the wrapper still calls store::ensure_free_space"
  - "On a second consecutive integrity failure the `.part` is deliberately left on disk — at full length it reads as Missing to store::model_status_at, so the next attempt discards rather than resumes it"
  - "A 206 arrives with offset == 0 falls through to the catch-all `network: HTTP 206` arm, exactly as the plan specifies — a Partial Content answer to a request that carried no Range is a server we should not trust"
  - "InstallPhase derives Debug/Clone/Copy/PartialEq/Eq so the phase-sequence assertions read as plain equality"
patterns-established:
  - "Pattern: every HTTP status branch that can corrupt a resumed file is a named unit test, not a manual 123 MB retry"
  - "Pattern: staging-then-atomic-rename for anything the model loader will later probe with a required-files check"
requirements-completed: []
requirements-partial: [DL-03, DL-04, DL-06]
duration: 12min
completed: 2026-07-25
---

# Phase 2 Plan 05: Resumable Download, SHA-256 Verification and Staged Install Summary

**`download.rs` lands the four Tauri-free download primitives with 27 unit tests driven by a local `TcpListener` HTTP double — including the branch that matters most, a server answering a `Range` request with `200` and the full body, which now truncates the `.part` instead of appending 1,536 bytes of garbage.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-07-25T13:26:56Z
- **Completed:** 2026-07-25T13:38:43Z
- **Tasks:** 3 (all TDD)
- **Files modified:** 3

## Accomplishments

- **All four DL-03 status branches are genuinely tested, not just the happy path.** A `206` appends to the existing `.part` and the result is byte-for-byte equal to the original file. A `200` in answer to a `Range` request — a proxy, captive portal or CDN failover dropping the header — truncates first and lands at exactly 1,024 bytes, never 1,536; the test asserts the `Range` *was* sent, so it is genuinely exercising the "server ignored it" path rather than a request that forgot to ask. A `416` deletes the `.part` and errors. Anything else becomes `network: HTTP <status>`. Two further corruption traps are covered: an oversized `.part` (2,000 bytes against a 1,024 total) is discarded and restarted from zero **with no `Range` header at all** (asserted `None` at the double), and a `Content-Range` whose total disagrees with the manifest errors while **leaving the `.part` untouched** — a disagreeing server is not a reason to throw away bytes that may be good.
- **D-08 is structural.** `verify_sha256` runs before `install_from_archive` is ever called, and the second-mismatch test asserts no `Installing` or `Done` phase was emitted and that the final directory does not exist. The retry is exactly one: the double-mismatch test asserts the connection counter reads **2** — not 1, not 3.
- **The first mismatch is provably silent.** The retry test locates the first `Verifying` in the recorded phase list and asserts the very next phase is `Downloading`. Nothing — no error, no new state — can slip between the discarded attempt and the restart, which is what UI-SPEC requires of the dialog.
- **D-07 holds on both cancel paths.** A pre-set cancel flag returns exactly `"cancelled"` with the `.part` still on disk, at both the primitive and the orchestrator level, and the orchestrator test also asserts the cancel did **not** consume the integrity retry (one attempt, not two).
- **No failure path can leave a half-installed model.** `install_from_archive` extracts into `.staging-<pid>`, checks all 7 `required_files`, then `fs::rename`s into place. The missing-file test and the corrupt-archive test both assert the staging dir is gone *and* `models_dir/<dir_name>` does not exist. Installing over an existing directory replaces rather than merges — a test writes a `stale-leftover.bin` into the old install and asserts it is gone afterwards.
- **Zero new dependencies and zero new literals.** The HTTP double is ~60 lines of `tokio::net::TcpListener`; the archive fixture is ~20 lines of `tar::Builder` + `bzip2::write::BzEncoder`. `grep -c 'github\.com' download.rs` returns **0** — the URL only ever comes from the manifest. Every digest in the tests is computed at runtime from the fixture bytes; not one hash is hand-copied.
- **`bzip2 0.6`'s pure-Rust backend round-trips.** The fixture is written with `bzip2::write::BzEncoder` and read back by `bzip2::read::BzDecoder` inside the real code path. The plan's `bzip2 = "0.4"` fallback was **not needed**, closing 02-RESEARCH's LOW-confidence item.
- **`reqwest` features untouched.** `["json", "rustls-tls"]`, no `stream`. `Response::chunk()` in a `while let` loop is all that was required, as verified.

## Task Commits

| Task | RED | GREEN |
|------|-----|-------|
| 1: `download_with_range` + `verify_sha256` | `9d9e914` | `2cdbbb9` |
| 2: `install_from_archive` | `ae492be` | `9b2751f` |
| 3: `download_and_install` | `8341a7a` | `65252ef` |

No REFACTOR commits — each implementation went green on the first attempt and needed no cleanup.

## Files Created/Modified

- `src-tauri/src/models/download.rs` (new, 1,183 lines — ~250 implementation, the rest tests and the doubles). `DownloadOutcome`, `download_with_range`, `verify_sha256`, `install_from_archive`, `InstallPhase`, `download_and_install`, `download_and_install_with_space`, `hex_lower`, plus 27 tests.
- `src-tauri/src/models/mod.rs` — one added line, `pub mod download;`.
- `.planning/REQUIREMENTS.md` — DL-03 / DL-04 / DL-06 traceability rows updated to `Partial (02-05)`.

`src-tauri/src/lib.rs`, `src-tauri/Cargo.toml` and `Cargo.lock` are **byte-identical** to their state at the start of this plan (verified with `git diff --name-only <plan-start>^ -- …`, empty output). Nothing owned by 02-06 or 02-07 was touched.

## Decisions Made

**Tests live inside `download.rs`, superseding 02-VALIDATION.md's `cargo test --test model_download`.** This was pre-authorised by the plan and is recorded here as required. `models` is declared `mod models;` (private) in `lib.rs`, and `lib.rs` belongs to 02-06 this wave, so an integration-test binary in `tests/` would need the module made `pub` — a public-surface change in a file this plan must not touch, to run tests for functions that have no Tauri dependency and no reason to be integration-tested. **The verification command for this module is `cargo test --lib models::download`.** Whoever updates 02-VALIDATION.md should substitute it there.

**The HTTP double is hand-rolled, and that is the point.** The whole value of these tests is controlling the status line and `Content-Range` header byte for byte. A recorded-fixture mock library would let me *replay* a `206`; only a socket I own lets me answer a `Range` request with a `200` and the full body, which is Pitfall 5 — the single failure mode most likely to produce two consecutive SHA-256 mismatches on a perfectly healthy connection and show the user "download was corrupted" for a protocol problem. Cost: ~60 lines, one existing dependency (`tokio`, already `full`). The double comes in two shapes — one-shot, returning the captured `Range` header so a test can assert what was sent, and sequential, counting accepted connections so the retry tests can assert "exactly two attempts".

**`download_and_install_with_space` was added as a public seam** (a small addition beyond the plan's literal signature list, see Deviations). It mirrors `store::ensure_free_space_with`, already established by 02-03 for exactly this reason: the real free-space check consults the actual filesystem, so the only way to prove D-06 refuses *before opening a connection* is to inject the verdict. The test injects `Err(50 MB)` and asserts the double's connection counter reads **0**. The public `download_and_install` still calls `store::ensure_free_space` — the seam adds a test entry point, not a second policy.

**On a second consecutive integrity failure the `.part` is kept.** It is a complete-length file, so `store::model_status_at` classifies it as Missing (its guard is `len > 0 && len < archive_bytes`) and `download_with_range`'s first branch deletes it before restarting. The failure is therefore self-healing without a special-case cleanup, and the user's Retry button starts genuinely clean. Documented at the call site so nobody "fixes" it later.

**A `206` with `offset == 0` is refused.** The match arm is `StatusCode::PARTIAL_CONTENT if offset > 0`, exactly as specified, so a `206` in answer to a request that carried no `Range` falls to the catch-all and becomes `network: HTTP 206 Partial Content`. It looks harsh, but a server volunteering partial content nobody asked for cannot be assumed to have sent the whole body, and treating it as complete is how a truncated file reaches the digest check.

**The error-prefix contract is documented at module level, not just at the call sites.** `network:` / `disk:` / `integrity:` / `extract:` / `cancelled` — five, one more than the plan's four, because Task 2's extraction errors need their own kind (an unreadable tarball is neither a network nor a disk problem, and the D-08 copy would be wrong for it). 02-08 maps these onto `DownloadEvent::Failed { kind }`. Every returned `Err` in the module carries one of them; `install_from_archive`'s `fs::rename` failure is deliberately `disk:` rather than `extract:`.

## Deviations from Plan

### Auto-fixed / additive

**1. [Rule 2 — missing critical functionality] Added `download_and_install_with_space` and a fifth error prefix**

- **Found during:** Task 3
- **Issue:** The plan's `<behavior>` requires a test proving that insufficient disk space returns `disk:` and **never opens a connection**, but the only specified entry point calls `store::ensure_free_space`, which reads the real filesystem. On any dev machine with free space the branch is unreachable from a test. Separately, the plan's module-comment instruction lists four error prefixes while Task 2's own error strings use a fifth (`extract:`).
- **Fix:** Extracted the orchestrator body into `download_and_install_with_space(space: Result<u64,u64>, ..)`, following the `ensure_free_space_with` precedent 02-03 set for the identical problem; the public wrapper is three lines. Documented `extract:` alongside the other four as part of the contract.
- **Files modified:** `src-tauri/src/models/download.rs`
- **Commit:** `65252ef`

**2. [Rule 3 — blocking issue] `DownloadOutcome` needed `#[derive(Debug)]`**

- **Found during:** Task 1 RED
- **Issue:** `Result<DownloadOutcome, String>::unwrap_err()` requires `T: Debug`; the plan's struct definition has no derives, so the RED phase failed to *compile* rather than failing to *pass*.
- **Fix:** `#[derive(Debug, Clone, Copy, PartialEq, Eq)]`. Same reasoning applied pre-emptively to `InstallPhase`, whose phase-sequence assertions want equality.
- **Commit:** `9d9e914`

### Judgement calls

**3. `.planning/REQUIREMENTS.md` rows say `Partial (02-05)`, and no requirement was marked complete.** The plan frontmatter declares `requirements: [DL-03, DL-04, DL-06]`, but 02-08 (the command + progress channel), 02-11/02-13 (the dialog) and 02-14 (the live 123 MB interrupt/resume and real-digest run) all re-declare them. Following the convention 02-01 through 02-04 established, `requirements mark-complete` was **not** run; the traceability rows were updated by hand to name what landed and which plan finishes each. DL-03 in particular cannot honestly be checked off until a real interrupted transfer has resumed — a unit test against a local socket proves the *policy*, not the endpoint.

**4. `deferred-items.md` was not touched.** My new code adds 8 `dead_code` warnings (18 → 26) because nothing calls it until 02-08. That is the same expected condition 02-02 and 02-03 already logged there, and the plan's critical notes state it explicitly. Appending a near-duplicate entry to a file two concurrent sibling plans may also be editing was not worth the conflict risk. The count is recorded in Verification below instead.

---

**Total deviations:** 2 auto-fixed (Rules 2 and 3); 2 judgement calls recorded above.
**Impact on plan:** none on scope. Every acceptance criterion in all three tasks passes as written, and every `<behavior>` bullet has a named test.

## Issues Encountered

**`bytes_stream` appeared in a comment and tripped an acceptance grep.** Task 1's criteria require `grep -q 'bytes_stream'` to find nothing, and my explanatory comment ("`chunk()` is not behind the `stream` feature — only `bytes_stream()` is") mentioned it. The criterion is really "do not use the streaming API", but a grep cannot tell code from prose, so the comment was reworded to say the same thing without the literal. Worth recording because it is a real tension: the grep is a good invariant and the comment was good documentation.

**Nothing else.** All three TDD cycles went RED → GREEN on the first implementation attempt. `bzip2 0.6` round-tripped without complaint, `Range` behaved exactly as the research predicted, and reqwest opened a fresh connection per attempt once the double sent `Connection: close` (added pre-emptively so pooling could not collapse two attempts into one socket and break the connection counter).

## Verification

| Check | Result |
|-------|--------|
| `cargo build` | exits 0 (26 `dead_code` warnings: 18 pre-existing from 02-02/02-03, 8 new from this module, all resolving when 02-08 wires it up) |
| `cargo test --lib` | **107 passed, 0 failed, 2 ignored** (was 80 before this plan) |
| `cargo test --lib models::download` | **27 passed** (criterion: ≥ 20) |
| `cargo test --lib download` (Task 1 gate) | 14 passed (13 mine + 1 name collision) — criterion ≥ 12, and one test named for each of resume / range_ignored_200 / 416 / oversized_part / content_range_mismatch / cancelled |
| `cargo test --lib install_from_archive` (Task 2 gate) | **7 passed** (criterion: ≥ 7) |
| Exactly-two-attempts assertion | `download_and_install_second_mismatch_errs_after_exactly_two_attempts` asserts the connection counter == 2 |
| Zero-phases-between-mismatch-and-restart assertion | `download_and_install_retries_once_silently_on_a_first_mismatch` asserts the phase after the first `Verifying` is `Downloading` |
| `grep -c 'github\.com' download.rs` | **0** — no test touches the network or the real release |
| `grep -c 'bytes_stream' download.rs` | **0** |
| `grep 'features = ["json", "rustls-tls"]' Cargo.toml` | match — reqwest features unchanged, no `stream` |
| Task 1 acceptance greps (11) | all OK |
| Task 2 acceptance greps (7) | all OK |
| Task 3 acceptance greps (6) | all OK |
| `git diff --name-only <plan-start>^ -- src/lib.rs Cargo.toml Cargo.lock` | **empty** — 02-06's files untouched, no dependency change |
| Files changed by this plan | `models/download.rs`, `models/mod.rs`, `.planning/REQUIREMENTS.md` only |

Success criteria from the plan, all satisfied:

- *Resume from a `.part` works, and all four HTTP status branches are covered* — `download_resume_appends_from_the_existing_part_offset` (asserts `bytes=512-` was sent and the file equals the original), `download_range_ignored_200_truncates_the_part_instead_of_appending`, `download_416_deletes_the_part_and_errs`, `download_http_500_is_a_network_error_naming_the_status`.
- *A `.part` at or above `archive_bytes` is discarded rather than resumed* — `download_oversized_part_is_discarded_and_restarts_from_zero_without_a_range` (asserts the captured `Range` is `None`).
- *SHA-256 runs before extraction, and only a second mismatch surfaces an error* — `download_and_install_retries_once_silently_on_a_first_mismatch` (Ok, 2 attempts) and `download_and_install_second_mismatch_errs_after_exactly_two_attempts` (`integrity:`, no `Installing`, no final dir).
- *Extraction stages then renames* — `install_from_archive_with_a_missing_required_file_errs_and_installs_nothing` and `…with_a_corrupt_archive_errs_and_leaves_no_staging_dir` both assert no staging dir and no final dir.
- *Cancellation preserves the `.part`* — `download_cancelled_keeps_the_part_on_disk` and `download_and_install_cancelled_makes_one_attempt_and_keeps_the_part`.

## Known Stubs

None. Every declared function has a real body with direct test coverage. The `unimplemented!("task N")` bodies existed only inside the three RED commits and were replaced by their paired GREEN commit within this plan.

## User Setup Required

None.

**Note for whoever manually exercises the download in 02-14:** this machine's AppData still holds the Phase-1 manual install, so `model_status_at` reports `installed` and the download path will not trigger. Reset with:

```
rm -rf ~/Library/Application\ Support/com.tts.app/models/supertonic
```

To exercise the resume branch against the real endpoint, kill the app partway through and confirm the `.part` length is what the next attempt's `Range` header asks for.

## Next Phase Readiness

**Ready for 02-08 (`commands/models.rs`).** Call `download_and_install(&client, &SUPERTONIC_3, &models_dir, cancel, on_phase)`. Three things to honour:

1. **Throttle `on_phase`.** `Downloading` fires once per received chunk — thousands of events over 123 MB. Coalesce on a percentage or time delta before it reaches the `Channel`; the primitive deliberately does not decide the interval.
2. **Map the error prefixes, do not re-parse the messages.** `network:` → connection copy, `disk:` → space copy, `integrity:` → D-08's "Download was corrupted", `extract:` → the same corrupted copy, and `cancelled` is not an error at all (D-07: the `.part` is intact and the button becomes "Resume").
3. **`Installing` covers a real, visible gap.** It sits between the 123 MB transfer and the 139 MB on disk (D-29), which is exactly the interval UI-SPEC wants shown as `Extracting…` rather than read as a stall.

**Contract for 02-11 / 02-13.** The dialog states map 1:1 onto `InstallPhase`. The first integrity mismatch emits **nothing** — the dialog must stay in Downloading with progress restarting from 0, not flash an error and recover.

**Open for 02-14.** Everything here is proven against a local socket and a 1 KB archive. Still unproven: a real interrupted 123 MB transfer resuming from the live endpoint, and the real `82fa96f9…` digest passing end-to-end. Both are 02-14's manual gates.

## Self-Check: PASSED

- Created/modified files: `src-tauri/src/models/download.rs` FOUND, `src-tauri/src/models/mod.rs` FOUND, `.planning/REQUIREMENTS.md` FOUND.
- Commits: `9d9e914` FOUND, `2cdbbb9` FOUND, `ae492be` FOUND, `9b2751f` FOUND, `8341a7a` FOUND, `65252ef` FOUND.
- Claimed test counts re-run and confirmed: `--lib` 107, `--lib models::download` 27, `--lib install_from_archive` 7.

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-25*
