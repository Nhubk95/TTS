---
phase: 02-engine-management-model-manager
plan: 03
subsystem: rust-model-storage
tags: [dl-01, dl-05, dl-06, d-06, d-29, manifest, sha2, tar, bzip2, fs4, tempfile]
requires:
  - phase: 01-supertonic-integration-spike
    provides: "supertonic.rs constants (SUPERTONIC_SUBDIR / SUPERTONIC_MODEL_DIRNAME / SUPERTONIC_REQUIRED_FILES / SUPERTONIC_DOWNLOAD_URL) and the tarball SHA-256"
  - phase: 02-engine-management-model-manager
    provides: "02-RESEARCH measured byte counts (tarball 128,774,318; extracted 145,316,356; install peak 274,090,674)"
provides:
  - "models::manifest::ModelManifest + SUPERTONIC_3 — the single source of truth for both D-29 size figures, the URL, the SHA-256, the dir name and the 7 required files"
  - "models::manifest::format_mb — the only byte-to-MB conversion on the Rust side (binary MB, round-to-nearest)"
  - "models::manifest::REQUIRED_FREE_BYTES (300 MiB) for D-06"
  - "models::manifest::ModelManifest::archive_file_name / part_file_name"
  - "models::store::ModelStatusInfo — flat camelCase serde struct carrying state + all four byte figures"
  - "models::store::models_dir_from_app_data / model_status_at / dir_size / remove_model_at / ensure_free_space / ensure_free_space_with"
  - "models::store::STAGING_PREFIX"
  - "Cargo deps: sha2 0.10.9, tar 0.4.45, bzip2 0.6.1 (pure-Rust libbz2-rs-sys 0.2.5), fs4 1.1.0, tempfile 3.27.0 (dev)"
  - "mod models; registered in lib.rs"
affects:
  - "02-05 (download.rs: consumes SUPERTONIC_3, ensure_free_space, part_file_name, sha2/tar/bzip2)"
  - "02-08 (commands/models.rs: wraps model_status_at / remove_model_at / format_mb)"
  - "02-06 (owns the de-eagering of the setup hook in the lib.rs this plan touched)"
  - "02-09 / 02-13 (frontend size copy must consume the manifest figures, never restate 123 or 139)"
tech-stack:
  added:
    - "sha2 0.10 (pinned to reuse the 0.10.9 tree tauri-codegen already compiles)"
    - "tar 0.4"
    - "bzip2 0.6 (pure-Rust libbz2-rs-sys backend, no C toolchain on the runtime path)"
    - "fs4 1.1 (crate-root available_space)"
    - "tempfile 3 (dev — first [dev-dependencies] entry in this crate)"
  patterns:
    - "One manifest const is the single source of truth; the two D-29 size figures are separate named fields that always travel together (RESEARCH Pattern 2)"
    - "format_mb is the only byte-to-MB conversion in Rust — binary MB, round-to-nearest"
    - "Manifest references crate::tts::supertonic::* constants rather than copying their literals"
    - "Status is a flat serde struct, not a tagged enum, so one call returns every figure the UI needs"
    - "Installed means all required_files present, never dir.exists()"
    - "Free-space precheck creates the path before querying it, and treats an unreadable filesystem as unlimited"
key-files:
  created:
    - "src-tauri/src/models/mod.rs"
    - "src-tauri/src/models/manifest.rs"
    - "src-tauri/src/models/store.rs"
  modified:
    - "src-tauri/Cargo.toml"
    - "src-tauri/Cargo.lock"
    - "src-tauri/src/lib.rs"
    - ".planning/phases/02-engine-management-model-manager/deferred-items.md"
key-decisions:
  - "The manifest references crate::tts::supertonic::SUPERTONIC_DOWNLOAD_URL / _MODEL_DIRNAME / _REQUIRED_FILES instead of consolidating them — supertonic.rs stays the owner of the upstream release identity, manifest.rs owns the numbers"
  - "ModelStatusInfo is a flat struct with state: String rather than a tagged enum, so a single command call always carries both D-29 figures plus the .part length"
  - "A .part at or over archive_bytes reports Missing, not Partial — no unsatisfiable Range is ever sent"
  - "bzip2 0.6 kept despite Cargo.lock now carrying two bzip2 majors: 0.4 is a sherpa-onnx-sys build-dep, 0.6 keeps the shipped binary free of a C toolchain requirement"
  - "models/* dead_code warnings deliberately not suppressed, matching 02-02's call — they resolve as 02-05 and 02-08 wire the functions up"
patterns-established:
  - "Pattern: single-source-of-truth manifest — no size, URL, digest or filename literal appears twice in the Rust tree"
  - "Pattern: pure path-in/result-out model storage layer, unit-tested with tempfile, no Tauri or network in the module"
requirements-completed: [DL-01, DL-05, DL-06]
duration: 13min
completed: 2026-07-25
---

# Phase 2 Plan 03: Model Storage Layer Summary

**One `SUPERTONIC_3` manifest const now owns both D-29 byte counts and every model path, and `store.rs` classifies Missing/Partial/Installed against all eight coexisting-artifact layouts — 37 new unit tests, zero duplicated literals.**

## Performance

- **Duration:** 13 min
- **Started:** 2026-07-25T12:39:32Z
- **Completed:** 2026-07-25T12:52:40Z
- **Tasks:** 3
- **Files modified:** 7

## Accomplishments

- **D-29 is now enforced structurally, not by discipline.** `archive_bytes: 128_774_318` (123 MB, transfer) and `extracted_bytes: 145_316_356` (139 MB, disk) are two separately-named fields on one const, each with its job documented at the field. `format_mb` is the only byte→MB conversion in the Rust tree, and `grep -c 'sherpa-onnx-supertonic-3-tts-int8-2026-05-11"' manifest.rs` returns **0** — the dir name, URL and required-files list are *references* to `crate::tts::supertonic::*`, not copies. A test asserts `archive_bytes < extracted_bytes` so the two can never be swapped silently.
- **The Phase 1 SHA-256 is what the manifest carries.** Verified: `82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427`, asserted to be 64 lowercase hex chars *and* to equal that exact literal.
- **`model_status_at` handles every Pitfall-8 layout.** Installed requires all 7 `required_files` to be present as files — a 6-of-7 directory reports `missing`, so DL-01's prompt fires instead of D-14's "failed to load" toast. The final dir wins over a leftover `.part`. An oversized `.part` reports `missing` rather than offering a corrupt resume. A stray completed `.tar.bz2` is not an install.
- **`remove_model_at` reclaims all four artifact kinds** — final dir, `.part`, the stray Phase-1 `.tar.bz2`, and every `.staging-*` entry — and a test asserts `read_dir` yields **zero** entries afterwards. It returns `Err` if the final dir exists and won't delete, so the user is never told the removal succeeded while the model is still installed.
- **`ensure_free_space` works on a path that does not exist yet** (Pitfall #6) and never panics on an unreadable filesystem.
- **Four runtime deps added at near-zero cost**, with a pure-Rust bzip2 backend for Windows.

## Task Commits

1. **Task 1: Cargo dependencies + models module skeleton** — `1b17508` (chore)
2. **Task 2: `models/manifest.rs` (TDD)** — `8e89fbc` (test, RED) → `6707a2e` (feat, GREEN)
3. **Task 3: `models/store.rs` (TDD)** — `8b7106a` (test, RED) → `975eff1` (feat, GREEN)
4. **Deferred-items log** — `203e078` (chore)

No REFACTOR commits: neither implementation needed cleanup after going green.

## Resolved dependency versions

Recorded as Task 1 required. `bzip2 = "0.6"` built **without any fallback** — no need for the plan's `0.4` contingency.

| Crate | Pin | Resolved | Note |
|-------|-----|----------|------|
| `sha2` | `0.10` | **0.10.9** | Exactly the tree `tauri-codegen` already compiles — zero added build time |
| `tar` | `0.4` | **0.4.45** | Same version already present as a `sherpa-onnx-sys` build-dep |
| `bzip2` | `0.6` | **0.6.1** | Backend `libbz2-rs-sys` **0.2.5** — pure Rust, no `cc`/MSVC on the runtime path |
| `fs4` | `1.1` | **1.1.0** | `fs4::available_space` confirmed at the crate root, no feature flag |
| `tempfile` | `3` (dev) | **3.27.0** | First `[dev-dependencies]` entry in this crate |

`reqwest` features were left untouched at `["json", "rustls-tls"]` — `Response::chunk()` is not gated behind `stream` in 0.11, so adding the feature would buy a trait bound and nothing else.

## Files Created/Modified

- `src-tauri/src/models/manifest.rs` (new, 202 lines) — `ModelManifest`, `SUPERTONIC_3`, `REQUIRED_FREE_BYTES`, `format_mb`, plus 16 tests.
- `src-tauri/src/models/store.rs` (new, 454 lines) — `ModelStatusInfo`, `models_dir_from_app_data`, `model_status_at`, `dir_size`, `remove_model_at`, `ensure_free_space`, `ensure_free_space_with`, `STAGING_PREFIX`, plus 21 tests.
- `src-tauri/src/models/mod.rs` (new) — module index.
- `src-tauri/Cargo.toml` — four runtime deps with the pin rationale inline; new `[dev-dependencies]`.
- `src-tauri/Cargo.lock` — dependency resolution (unavoidable for a dep addition; not in the plan's `files_modified` list but required by it).
- `src-tauri/src/lib.rs` — **exactly one added line**: `mod models;`. `git diff` against the plan's start commit shows nothing else, as the wave contract requires. 02-06 still owns de-eagering the `setup` hook.
- `.planning/phases/.../deferred-items.md` — two new out-of-scope entries.

## Decisions Made

**The `supertonic.rs` constants were referenced, not consolidated.** The plan's `key_links` and its explicit rule ("Reference `crate::tts::supertonic::*` … Do not copy those literals") both point at referencing, and that is what shipped: `manifest.rs` has zero copies of the URL, the dir name, or the file list. The division of ownership is now:

- `tts/supertonic.rs` owns **upstream release identity** — which tarball, which top-level dir, which 7 files, and the AppData subdir. It is the module the engine loads from, so it should keep them.
- `models/manifest.rs` owns **the numbers and the derived filenames** — byte counts, digest, `archive_file_name()`, `part_file_name()`, `format_mb`, `REQUIRED_FREE_BYTES`.

`SUPERTONIC_SUBDIR` is likewise referenced by `models_dir_from_app_data`, and a test asserts that `models_dir_from_app_data(root).join(dir_name)` equals `supertonic::supertonic_model_dir_from_app_data(root)` — so the two path helpers cannot drift apart. Nothing was moved out of `supertonic.rs`, so Phase 1's `tests/supertonic_spike.rs` regression baseline still compiles unchanged (verified: 6 tests, all `ignored` as designed).

**`ModelStatusInfo` is flat, not a tagged enum.** RESEARCH Pattern 2 sketched a tagged `ModelStatus` enum; the plan specified the flat struct and that is the better shape for D-29: an enum's `Partial { downloaded_bytes, total_bytes }` variant would carry only *one* size figure, so the Settings row would need a second call (or a hardcoded 139) to render the disk cost. The flat struct means every status, in every state, carries both figures.

**A `.part` at exactly `archive_bytes` reports Missing.** The guard is `len > 0 && len < archive_bytes`, so an exactly-complete file named `.part` is treated as corrupt. A finished download is renamed off `.part`, so a `.part` of exactly the full length means something went wrong; discarding is cheaper than reasoning about it.

**`dir_size` returns the length of a plain file** rather than erroring. It keeps `remove_model_at`'s staging cleanup honest — a `.staging-*` entry that is a file, not a directory, still gets its bytes counted toward the reclaimed total.

## Deviations from Plan

None requiring a deviation rule. No bugs, missing functionality, or blockers were found; nothing architectural came up.

Two things worth surfacing as judgement calls:

**1. `Cargo.lock` was committed alongside `Cargo.toml`, though it is not in `files_modified`.** Adding four dependencies necessarily changes the lock, and the plan's own Task 1 instructs recording the resolved versions from it. Leaving it uncommitted would have left the tree dirty and the exact resolutions unrecorded. The plan's verification line `git diff --name-only` lists only the five declared files **plus** `Cargo.lock` — flagging it rather than letting a reader run that command and see a mismatch.

**2. Two placeholder module files existed for one commit.** `mod.rs` must declare `pub mod manifest;` and `pub mod store;` (a Task 1 acceptance criterion) while Task 1 must also end with `cargo build` exiting 0. Those two are only simultaneously satisfiable if both files exist at Task 1, so they were created carrying just a doc comment and a "populated in task N" note. Tasks 2 and 3 replaced the note with the real body in the same plan — there is no placeholder left anywhere in the tree, and the RED phase of each TDD task is exactly what proved the placeholder was empty (32 unresolved-symbol errors for `store.rs`).

**3. DL-01 / DL-05 / DL-06 were recorded as Partial, not Complete.** The plan's frontmatter declares `requirements: [DL-01, DL-05, DL-06]`, and `requirements mark-complete` duly checked all three off. That overstated delivery: DL-01 is "app **prompts** to download" and DL-05 is "user can remove **from settings**", and neither UI exists yet — 02-08 owns the commands, 02-11/02-13 own the dialog and the Settings row. It was also inconsistent with this phase's siblings: 02-01 and 02-02 left ENG-01/02/05, UI-03/04 and STATE-01 unchecked with `Partial (02-0N)` annotations for exactly this reason, and 02-08/02-11/02-14 all re-declare these same DL ids. I reverted the three checkboxes and replaced the traceability rows with `Partial (02-03)` entries naming what landed and which plan finishes each. Recording it here because it is a deliberate departure from the mark-complete step.

**One test of mine was wrong and was corrected, not the code.** My RED test for `manifest.rs` asserted `dir_name.len() == 43`; the real length is 44. The implementation was right and the assertion was a number I had invented rather than measured. Replaced with assertions that carry meaning (`starts_with` the model prefix, no trailing separator, no `.tar` in a directory name). Worth recording because it is the exact failure mode this plan exists to prevent — an unverified literal written down a second time.

---

**Total deviations:** 0 auto-fixed (no deviation rule fired); 3 judgement calls recorded above.
**Impact on plan:** none on scope. Every acceptance criterion in all three tasks passes as written.

## Issues Encountered

**The oversized-`.part` case needed a test fixture, not a 123 MB file.** Behaviour required a `.part` whose length is `>= archive_bytes` to report `missing`, and writing 128,774,318 bytes in a unit test is unacceptable. Solved with a `tiny_manifest()` helper in the test module — same `dir_name` and `required_files`, but `archive_bytes: 1_000` — so the boundary is exercised with 1,000 and 1,500 bytes. The threshold logic is manifest-driven, so the small manifest tests the same code path the real one takes.

Nothing else. Both TDD cycles went RED → GREEN on the first implementation attempt.

## Verification

| Check | Result |
|-------|--------|
| `cargo build` | exits 0 (19 `dead_code` warnings: 5 pre-existing from 02-02, 13 new, all logged) |
| `cargo test --lib` | **80 passed, 0 failed, 2 ignored** (was 43 before this plan) |
| `cargo test --lib manifest` | 16 passed (criterion: ≥ 12) |
| `cargo test --lib models::store` | 21 passed (criterion: ≥ 14) |
| `cargo test --test supertonic_spike` | compiles, 6 ignored — Phase 1 baseline intact |
| `grep -q 'supertonic' src-tauri/tauri.conf.json` | **no match** — Pitfall #3 invariant holds, Supertonic never enters `bundle.resources` |
| `git diff <plan-start> -- src-tauri/src/lib.rs` | exactly one added line, `mod models;` |
| Task 1 acceptance greps (9) | all OK, including reqwest features unchanged and no `stream` anywhere in Cargo.toml |
| Task 2 acceptance greps (9) | all OK, including the duplicated-dir-name count returning **0** |
| Task 3 acceptance greps (10) | all OK |

Must-have truths from the plan frontmatter, all satisfied:

- *Every size figure derives from one constant* — `format_mb(SUPERTONIC_3.archive_bytes) == 123` and `format_mb(SUPERTONIC_3.extracted_bytes) == 139`, both asserted; no other byte→MB conversion exists in Rust.
- *A directory missing even one of the 7 files reports Missing* — `six_of_seven_files_report_missing`.
- *A half-downloaded `.part` reports Partial with its byte count* — `part_file_reports_partial_with_its_length` (5,000).
- *Removing deletes the extracted dir, the `.part`, any stray tarball, and any staging dir* — `remove_model_at_reclaims_all_four_artifact_kinds` (exact total 4,673 bytes) and `remove_model_at_leaves_the_models_dir_empty` (`read_dir` count 0).
- *The free-disk precheck reports below-threshold without blocking on an unreadable filesystem* — `ensure_free_space_with(u64::MAX) == Ok`, and `ensure_free_space` creates the directory it queries.

## Known Stubs

None. Every declared function has a real body and direct test coverage. The two placeholder module files created during Task 1 were replaced by Tasks 2 and 3 within this plan; nothing carrying a "populated in task N" note remains.

## User Setup Required

None — no external service configuration. Note for whoever manually tests 02-05's download path: this machine's AppData already holds a Phase-1 manual install, so `model_status_at` will report `installed`. Reset with `rm -rf ~/Library/Application\ Support/com.tts.app/models/supertonic` before exercising the download.

## Next Phase Readiness

**Ready for 02-05 (`download.rs`):** `SUPERTONIC_3.url`, `archive_sha256`, `archive_bytes`, `part_file_name()`, `ensure_free_space` and the `sha2`/`tar`/`bzip2` crates are all in place. `model_status_at`'s `partial` state gives the resume offset, and its `missing`-on-oversized-`.part` contract tells the downloader when to discard rather than send a Range.

**Ready for 02-08 (`commands/models.rs`):** `ModelStatusInfo` already serializes as camelCase, and `model_status_at` / `remove_model_at` / `format_mb` need only a thin `AppHandle` wrapper resolving `app_data_dir()` into `models_dir_from_app_data`.

**Handoff to 02-06:** `lib.rs` now declares `mod models;` and nothing else changed. The eager Kokoro + Supertonic init in `setup` is untouched and still yours to remove (D-09).

**Contract for the frontend plans (02-09, 02-13):** the two MB figures must come from the backend via `ModelStatusInfo`. Do not restate `123` or `139` in TypeScript — that would recreate exactly the drift D-29 exists to prevent. `format_mb` currently has no TS counterpart; whichever frontend plan first needs to format a live byte count should either receive pre-formatted integers from Rust or port `format_mb` once, in one place.

## Self-Check: PASSED

All 8 claimed files exist on disk. All 6 claimed commit hashes resolve in `git log`. Two line-count figures in "Files Created/Modified" were estimates and were corrected against `wc -l` (manifest 202, store 454).

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-25*
