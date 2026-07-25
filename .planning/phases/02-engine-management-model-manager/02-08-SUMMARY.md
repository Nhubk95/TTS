---
phase: 02-engine-management-model-manager
plan: 08
subsystem: rust-tauri-commands
tags: [dl-01, dl-02, dl-03, dl-04, dl-05, dl-06, d-06, d-07, d-08, d-13, d-26, d-29, channel, ipc, throttle]
requires:
  - phase: 02-engine-management-model-manager
    provides: "models::download::{download_and_install, InstallPhase} + the network:/disk:/integrity:/extract:/cancelled error-prefix contract (02-05)"
  - phase: 02-engine-management-model-manager
    provides: "models::store::{models_dir_from_app_data, model_status_at, remove_model_at, ensure_free_space, ModelStatusInfo} and manifest::{SUPERTONIC_3, REQUIRED_FREE_BYTES} (02-03)"
  - phase: 02-engine-management-model-manager
    provides: "lib.rs with zero eager init and one managed Arc<OfflineEngineSlot>; tts::engine::OfflineEngineSlot::release; streaming::PlaybackAbortState (02-06)"
provides:
  - "commands::models::model_status — DL-01/DL-06, one call carrying state + downloadedBytes + both D-29 size figures"
  - "commands::models::check_model_free_space — D-06, FreeSpaceInfo { ok, availableBytes, requiredBytes }"
  - "commands::models::start_model_download — DL-02/03/04, Channel<DownloadEvent> with a 1 MiB / 250 ms throttle"
  - "commands::models::cancel_model_download — D-07, flips the flag and keeps the .part"
  - "commands::models::remove_model — DL-05/D-26, abort-then-release-then-delete, returns bytes reclaimed"
  - "commands::models::DownloadEvent — the tagged camelCase wire format 02-11's TS union is written against"
  - "commands::models::DownloadCancelState { flag, in_progress } — managed in the setup hook"
  - "commands::models::ProgressThrottle + PROGRESS_MIN_BYTES / PROGRESS_MIN_INTERVAL — the named, auditable emit rate"
  - "map_failure_kind — the download.rs prefix contract collapsed into 5 UI kinds"
affects:
  - "02-11 (src/lib/tauri.ts wrappers + the controller singleton: five invoke signatures and the DownloadEvent union are fixed here)"
  - "02-13 (dialog states map 1:1 onto DownloadEvent; the first integrity mismatch emits nothing)"
  - "02-14 (live 123 MB download / interrupt / resume / remove run against these commands)"
tech-stack:
  added: []
  patterns:
    - "Command layer owns exactly three things the pure layers do not: AppHandle path resolution, the IPC Channel and its emit rate, and error-prefix → machine-readable kind translation"
    - "Progress throttling as an extracted, unit-testable struct rather than inline state in a closure"
    - "RAII guard (InProgressGuard) to clear a busy flag on every exit path including a dropped invoke future"
    - "Send the Failed event AND return Err, so a consumer that only awaits the promise still learns it failed"
key-files:
  created:
    - "src-tauri/src/commands/models.rs"
  modified:
    - "src-tauri/src/commands/mod.rs"
    - "src-tauri/src/lib.rs"
    - ".planning/REQUIREMENTS.md"
key-decisions:
  - "Throttle = 1 MiB OR 250 ms, whichever comes first, with the first and the completing sample always emitted — named constants, not magic numbers in a constructor"
  - "`extract:` collapses onto kind `integrity` rather than becoming a sixth kind: an unreadable tarball is indistinguishable from a corrupted download to the user, and D-08's copy is right for both"
  - "Added `in_progress` to DownloadCancelState — D-25 gives the user two download entry points and two interleaved appends to the same `.part` would fail SHA-256 and surface 'corrupted' for a UI race"
  - "start_model_download emits NO Failed event when it refuses a concurrent second download: the live download owns the UI's progress state"
  - "No capabilities/default.json change — verified unnecessary; Tauri 2's ACL governs plugin commands, not generate_handler! commands"
patterns-established:
  - "Pattern: the IPC emit rate is a named constant pair with a test asserting the defaults, so 'why 250 ms' is answerable from the code"
  - "Pattern: serde wire-format snapshots as exact strings — the Rust test IS the contract the TypeScript union is written against"
requirements-completed: []
requirements-partial: [DL-01, DL-02, DL-03, DL-04, DL-05, DL-06]
metrics:
  duration: 9min
  tasks: 2
  files: 4
  completed: 2026-07-25
---

# Phase 2 Plan 08: Model Manager Command Surface Summary

**Five Tauri commands now sit between the tested download primitives and the webview, with a 1 MiB / 250 ms throttle that turns ~15,000 chunk callbacks over a 123 MB transfer into roughly 123 IPC messages, and `remove_model` releasing the resident engine before a single file is deleted.**

## Performance

- **Duration:** 9 min
- **Started:** 2026-07-25T14:32:58Z
- **Completed:** 2026-07-25T14:42:17Z
- **Tasks:** 2 (both TDD)
- **Files modified:** 4

## What Was Built

`src-tauri/src/commands/models.rs` (517 lines — ~200 implementation, the rest tests), wired into `generate_handler!`:

| Command | Requirement | Shape |
|---------|-------------|-------|
| `model_status` | DL-01 / DL-06 | `Result<ModelStatusInfo, String>` — state + `downloadedBytes` + `archiveBytes` + `extractedBytes` + `bytesOnDisk` |
| `check_model_free_space` | D-06 | `Result<FreeSpaceInfo, String>` — `{ ok, availableBytes, requiredBytes }` |
| `start_model_download` | DL-02 / 03 / 04 | `async Result<u64, String>` + `Channel<DownloadEvent>` |
| `cancel_model_download` | D-07 | `()` — flips the flag, keeps the `.part` |
| `remove_model` | DL-05 / D-26 | `Result<u64, String>` — bytes reclaimed |

**The throttle, and why these two numbers.** `download.rs`'s `on_progress` fires once per `Response::chunk()`, i.e. once per TCP read of 8–64 KB. Over 128,774,318 bytes that is on the order of 2,000–15,000 callbacks. `ProgressThrottle` emits when *any* of four conditions hold: it has not emitted yet, `downloaded >= total`, at least `PROGRESS_MIN_BYTES` (1 MiB) since the last send, or at least `PROGRESS_MIN_INTERVAL` (250 ms) since the last send.

- **1 MiB** is chosen because the UI shows integer MB and integer percent (D-05: `55 MB of 123 MB · 45%`). Sub-MB precision changes nothing on screen. 1 MiB over 123 MB is ~123 progress events for the whole download — three orders of magnitude below the raw callback rate, and still finer than the 100 distinct percent values the bar can show.
- **250 ms** covers the opposite case: on a slow connection 1 MiB may take many seconds, and a bar that does not move reads as a hang. 250 ms is at the edge of perceptible latency and caps the event rate at 4/s, which is nothing.
- **The first sample always emits** so the bar leaves 0% the moment bytes arrive rather than after the first megabyte.
- **The completing sample always emits** so a final 40-byte chunk arriving 10 ms after the previous send still drives the bar to 100%. Without this the UI parks at 99% and the `Verifying` state looks like a stall.

Both are named constants with a test asserting the defaults, so the emit rate is auditable rather than buried in a constructor.

**`remove_model`'s ordering is load-bearing.** It sets the same abort flag `stop_synthesis` uses, then `slot.release()`, then resolves the path, then deletes. Aborting first means the release path never coordinates with a live generation loop (D-12); releasing before deleting means no engine holds open handles to files being unlinked — undefined on Windows, and a live session pointing at nothing on macOS.

**D-08's silent retry was wrapped, not re-implemented.** `download_and_install` swallows the first SHA-256 mismatch and restarts from zero without emitting a phase. Nothing in the command layer knows the retry happened, so the only thing the channel can show is `Progress` counting up from 0 again — which is exactly what the dialog contract requires. The second mismatch arrives as an `integrity:` message and becomes `Failed { kind: "integrity" }`.

**No ACL change was made or needed.** `git diff -- capabilities/default.json tauri.conf.json` is empty. Research Verified Fact 12 (Tauri's own docs) says app commands registered through `invoke_handler` are allowed to all windows by default; the ACL governs *plugin* commands. Adding a speculative permission entry would have been cargo-culting.

## Task Commits

| Task | RED | GREEN |
|------|-----|-------|
| 1: status, free-space and remove | `3e88972` | `2515573` |
| 2: DownloadEvent, throttle, download commands, registration | `650cee3` | `c3f1fcd` |

No REFACTOR commits — both implementations went green on the first attempt.

## Files Created/Modified

- `src-tauri/src/commands/models.rs` (new, 517 lines) — the five commands, `DownloadEvent`, `DownloadCancelState`, `InProgressGuard`, `ProgressThrottle` + its two constants, `map_failure_kind`, `supertonic_models_dir`, and 19 tests.
- `src-tauri/src/commands/mod.rs` — one added line, `pub mod models;`.
- `src-tauri/src/lib.rs` — five `generate_handler!` entries and one `app.manage(DownloadCancelState { … })` in the setup hook. **No engine init reintroduced** (`grep -c 'init_engine' src/lib.rs` → 0).
- `.planning/REQUIREMENTS.md` — DL-01..DL-06 traceability rows updated to name 02-08's contribution.

No frontend file was touched. `src/lib/tauri.ts` (02-11), `src/lib/offlineVoices.ts` + `VoiceSelector.*` (02-09) and `SpeedSelector.*` / `QualityIndicator.*` / `PlayButton.tsx` / `src/lib/engines.ts` (02-10) are untouched, as is `capabilities/default.json` and `tauri.conf.json`.

## dead_code warnings: 21 → 1

Wiring the commands cleared 20 of the 21 warnings that 02-02, 02-03 and 02-05 left behind. The whole of `models/manifest.rs`, `models/store.rs` and `models/download.rs` is now reachable from a registered command.

**The one that remains:** `warning: fields 'id' and 'display_name' are never read` on `ModelManifest`. Neither field has a Rust consumer:

- `display_name` ("Supertonic 3") is a *label*, and D-24 fixes the user-visible string as "Supertonic 3 (Offline)" in the frontend selector — so the label the user sees is not this one, and wiring the command layer to return it would create a second source of truth for a string that already lives in the UI spec.
- `id` ("supertonic") exists for a future second downloadable model (Kokoro on-demand is SUPER-FUTURE-04). With one manifest there is nothing to dispatch on.

Both are deliberately left un-`allow`ed rather than silenced: the warning is honest, and the day a second model or a manifest-driven label arrives it disappears on its own. Nothing in this phase's remaining plans should need to touch them.

## Decisions Made

**`extract:` maps to kind `"integrity"`, not a sixth kind.** 02-05 returns five error prefixes, one more than this plan's mapper listed. An `extract:` failure means the tarball passed SHA-256 but would not unpack, or unpacked without one of the 7 required files. From the user's side that is indistinguishable from a corrupted download, and D-08's copy — "Download was corrupted — check your connection and try again" — is the right thing to show. Collapsing it keeps the kind set at five (`network` | `disk` | `integrity` | `cancelled` | `unknown`), so 02-11's TypeScript union needs no arm for a case no user can tell apart. The alternative — a sixth kind with its own copy — would ask the UI to explain a distinction it cannot act on.

**Progress is reported in bytes, never formatted.** `DownloadEvent::Progress` carries `downloadedBytes` and `totalBytes`; `FreeSpaceInfo` carries `availableBytes` and `requiredBytes`; `remove_model` returns a byte count. `manifest::format_mb` is deliberately *not* called anywhere in this module. D-29's two figures reach the UI as the manifest's own numbers and the interpolation happens in one place on the frontend, so 123 and 139 cannot drift apart across an IPC boundary.

**`total_bytes` is `archive_bytes`, structurally.** It comes from `InstallPhase::Downloading { total }`, which `download_with_range` sets from `manifest.archive_bytes`. There is no code path in this module that could put 139 MB in the progress denominator.

**The busy guard is a flag on the managed state, not a mutex.** A `Mutex` held across the whole download would make `cancel_model_download` — a `State` extractor on the same struct — a deadlock risk, and would block rather than reject a second caller. A `compare_exchange` on an `AtomicBool` rejects immediately with a clear message and the RAII guard clears it even if the invoke future is dropped by a webview reload.

## Deviations from Plan

### Auto-fixed

**1. [Rule 2 — Missing critical functionality] `extract:` had no mapping**

- **Found during:** Task 1
- **Issue:** The plan's `map_failure_kind` handles four prefixes plus an unknown fallback, but 02-05 documents and returns a fifth, `extract:`. It would have fallen through to `"unknown"` — so a tarball missing `model.onnx` would show the generic error instead of D-08's corrupted-download copy with its Retry action.
- **Fix:** `extract:` maps to `"integrity"`, documented at the mapper with the reasoning, and pinned by `map_failure_kind_treats_extract_as_integrity`.
- **Files modified:** `src-tauri/src/commands/models.rs`
- **Verification:** `cargo test --lib commands::models` — 19 passing.
- **Committed in:** `2515573`

**2. [Rule 2 — Missing critical functionality] Concurrent downloads could corrupt the `.part`**

- **Found during:** Task 2
- **Issue:** `start_model_download` had no re-entrancy guard. D-25 gives the user two entry points (the first-run prompt and the Settings "Offline models" section), and the frontend controller singleton (02-10/02-11) cannot cover a race between them or a double click before its own flag is set. Two invocations both open `<archive>.part` in append mode and interleave writes — a guaranteed SHA-256 failure, consuming D-08's one retry and then showing "Download was corrupted" for what is really a UI race. The user would then be told to check a connection that is fine.
- **Fix:** `DownloadCancelState` gained `in_progress: Arc<AtomicBool>`. `start_model_download` does a `compare_exchange(false, true)` and returns `Err("A model download is already in progress")` if it loses, holding an `InProgressGuard` whose `Drop` clears the flag on every exit path — including a dropped future, which is how a webview reload cancels a pending invoke. The refusal deliberately emits **no** `Failed` event: the live download owns the UI's progress state and a second caller must not paint an error over it.
- **Files modified:** `src-tauri/src/commands/models.rs`, `src-tauri/src/lib.rs`
- **Verification:** `cargo build` clean; the two-field `DownloadCancelState` is constructed in the setup hook and both fields are read.
- **Committed in:** `c3f1fcd`

### Judgement calls

**3. One acceptance criterion is arithmetically unmeetable as written.** `grep -c 'commands::models::' src-tauri/src/lib.rs` is specified to return **5**; it returns **6**. The sixth occurrence is `app.manage(commands::models::DownloadCancelState { … })` — a line the plan's own step E instructs me to add. There is no way to both manage that type and never spell its path. The criterion's intent holds exactly: five entries inside `generate_handler!`, verified by reading the macro body. I tried the alternative (a `use crate::commands::models::DownloadCancelState;` import, matching how `PlaybackAbortState` is imported) and it still counts 6, because the `use` line spells the same path — so I kept the plan's literal text. Same class of grep/instruction conflict 02-02 and 02-06 both flagged.

**4. `.planning/REQUIREMENTS.md` rows say `Partial`, and no requirement was marked complete.** The plan declares `requirements: [DL-01..DL-06]`, but 02-11 owns the `tauri.ts` wrappers and the dialog for DL-01/02/05/06, and 02-14 owns the live 123 MB interrupt/resume run (DL-03), the real-digest end-to-end verification (DL-04) and the manual remove pass. Following the convention 02-01 through 02-07 established, `requirements mark-complete` was not run; the rows were updated by hand to name what landed here and what remains. DL-02 moved from `Pending` to `Partial (02-08)`.

**5. `deferred-items.md` untouched.** This plan produced no out-of-scope discovery. The one remaining `dead_code` warning is documented above rather than deferred, because it is a deliberate state with a named reason, not a to-do.

---

**Total deviations:** 2 auto-fixed (both Rule 2); 3 judgement calls recorded.
**Impact on plan:** none on scope. Every task acceptance criterion passes except #3 above, which is unmeetable as written; every `<behavior>` bullet has a named test.

## Issues Encountered

**Two rustfmt/grep collisions, both cosmetic.** The criterion `grep -q 'abort_flag.store(true'` initially missed because rustfmt splits `playback_state.abort_flag.store(true, std::sync::atomic::Ordering::Relaxed)` across three lines once the chain exceeds `chain_width` (60). Importing `Ordering` directly shortens the chain to 54 characters, so it stays on one line and the grep — and the plan's intent, that the abort is visible at the call site — both hold. `commands/models.rs` is `cargo fmt` clean; `commands/tts.rs` has pre-existing fmt drift that is out of scope and was not touched.

**Nothing else.** Both TDD cycles went RED → GREEN on the first implementation. `tauri::ipc::Channel<T>` is `Clone`, so the phase closure can hold one clone while the `Err` arm keeps the original for the `Failed` send.

## Verification

| Check | Result |
|-------|--------|
| `cargo build` | exits 0, **1 warning** (down from 21) |
| `cargo test` (all 5 binaries) | **130 passed, 0 failed, 2 ignored** in lib (was 111); all integration binaries compile |
| `cargo test --lib commands::models` | **19 passed** (Task 1 criterion ≥ 6, Task 2 criterion ≥ 14) |
| `cargo fmt --check src/commands/models.rs` | clean |
| Task 1 acceptance greps (10) | all OK |
| Task 2 acceptance greps (9) | 8 OK, 1 unmeetable as written (see Deviation 3) |
| `generate_handler!` entries for `commands::models::` | **5** |
| `grep -c 'init_engine' src/lib.rs` | **0** — no eager init reintroduced |
| `grep -c 'reqwest::Client::new()' src/commands/models.rs` | **0** — reuses `AppState.http_client` |
| `git diff -- capabilities/default.json tauri.conf.json` | **empty** (Pitfall #3 invariant intact, no ACL change) |
| Files changed by this plan | `commands/models.rs`, `commands/mod.rs`, `lib.rs`, `REQUIREMENTS.md` only |

Must-have truths from the plan frontmatter, all satisfied:

- *One call answers missing/partial/installed and carries both size figures* — `model_status_info_from_a_missing_fixture_carries_both_size_figures` asserts `archiveBytes != extractedBytes` at the JSON boundary.
- *Progress streams without flooding the IPC channel* — `throttle_coalesces_a_chunk_storm_into_a_handful_of_samples` drives 1,000 callbacks and asserts exactly 9 emissions, each ≥ 1 MiB apart.
- *Cancelling leaves the partial file* — `cancel_model_download` only flips the flag; `download_with_range` flushes and returns `"cancelled"` with the `.part` intact (proven by 02-05's `download_cancelled_keeps_the_part_on_disk`).
- *Removing unloads the engine first* — `remove_model` calls `abort_flag.store(true)` then `slot.release()` before `store::remove_model_at`, in that order in the function body.
- *Failures arrive with a machine-readable kind* — six `map_failure_kind` tests plus `download_event_failed_carries_kind_and_message`.

## Known Stubs

None. Every declared function has a real body. The `unimplemented!("task N")` bodies existed only inside the two RED commits and were replaced by their paired GREEN commit within this plan.

## User Setup Required

None.

## Next Phase Readiness

**Ready for 02-11 (`src/lib/tauri.ts` + the controller singleton).** The five invoke names and the `DownloadEvent` union are fixed. Four things to honour:

1. **`start_model_download`'s promise stays pending for the whole download.** The module-level singleton must own it and `.catch()` it, or a dismissed dialog leaves an unhandled rejection. A failure arrives twice — once as `DownloadEvent::Failed` on the channel and once as a rejected promise — deliberately, so a consumer that only awaits still learns it failed. Do not render both.
2. **Switch on `kind`, never on `message`.** `"network"` → connection copy, `"disk"` → the free-space copy (call `check_model_free_space` to fill in the numbers), `"integrity"` → D-08's "Download was corrupted" with Retry, `"cancelled"` → not an error at all (the `.part` is intact; the button becomes "Resume"), `"unknown"` → generic. This is the fix for the substring-matching pattern `useTts.ts` uses today.
3. **Format bytes on the frontend.** Everything crossing IPC is a raw byte count. `totalBytes` in a `Progress` event is always the 123 MB transfer figure; `extractedBytes` from `model_status` is always the 139 MB disk figure. Never substitute one for the other.
4. **A second `start_model_download` while one is running rejects with `"A model download is already in progress"` and sends no event.** The singleton should make this unreachable, but the backend will not corrupt the `.part` if it is not.

**Contract for 02-13.** Dialog states map 1:1 onto `DownloadEvent`. The first integrity mismatch emits **nothing** — the dialog must stay in Downloading with progress restarting from 0, not flash an error and recover. `Installing` covers the real gap between the 123 MB transferred and the 139 MB written, and should read as `Extracting…`.

**Open for 02-14.** Everything here is proven against unit tests and a local socket. Still unproven: a real 123 MB download through the GUI, the throttle's behaviour at real network speeds, `remove_model` against a genuinely resident engine, and the Windows path pass (D-31). Note that on this machine the Phase-1 manual install is still present, so `model_status` reports `installed` and the download path will not trigger until `~/Library/Application Support/com.tts.app/models/supertonic` is cleared.

## Self-Check: PASSED

- Created/modified files all present: `src-tauri/src/commands/models.rs`, `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs`, `.planning/REQUIREMENTS.md`.
- All four commit hashes resolve in `git log`: `3e88972`, `2515573`, `650cee3`, `c3f1fcd`.
- Claimed test counts re-run and confirmed: `cargo test --lib` 130, `cargo test --lib commands::models` 19, `cargo build` 1 warning.

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-25*
