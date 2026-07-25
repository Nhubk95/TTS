---
phase: 02-engine-management-model-manager
plan: 02
subsystem: rust-tts-engine
tags: [eng-01, eng-05, engine-slot, memory-policy, kokoro, supertonic, onnx-arena]
requires:
  - "sherpa_onnx::OfflineTts (Send + Sync, Drop -> SherpaOnnxDestroyOfflineTts)"
  - "src-tauri/src/tts/supertonic.rs (init_engine_from_dir, supertonic_model_dir_from_app_data)"
provides:
  - "tts::engine::EngineId — parse/is_offline/as_str + serde, accepts the legacy \"offline\" literal"
  - "tts::engine::LoadedEngine { id, tts, sample_rate }"
  - "tts::engine::OfflineEngineSlot — empty/install/release/resident, poison-tolerant, idempotent"
  - "tts::offline::init_kokoro_from_dir(PathBuf) -> Result<OfflineTts, String>"
  - "tts::offline::KOKORO_REQUIRED_FILES, KOKORO_MODEL_DIRNAME"
  - "tts::offline::get_model_dir now pub(crate)"
  - "Measured answer to 'does releasing an ONNX engine return RSS?' — essentially no"
affects:
  - "02-06 (dispatcher + lazy load: consumes OfflineEngineSlot, replaces TtsEngineState/SupertonicEngineState)"
  - "02-14 (GUI RSS measurement — NOT satisfied by this plan's probe)"
  - ".planning/ROADMAP.md §Phase 2 SC #4 (amended on this plan's evidence)"
tech-stack:
  added: []
  patterns:
    - "One slot, not two states — single-active offline engine by construction (RESEARCH Pattern 1)"
    - "Every Mutex lock site recovers a poisoned guard via unwrap_or_else(|e| e.into_inner())"
    - "std::sync::Mutex, never tokio::sync::Mutex — all locking happens inside spawn_blocking"
    - "Pure AppHandle-free core + thin Tauri wrapper (mirrors supertonic.rs)"
key-files:
  created:
    - "src-tauri/src/tts/engine.rs"
    - ".planning/phases/02-engine-management-model-manager/02-02-rss-probe.json"
  modified:
    - "src-tauri/src/tts/mod.rs"
    - "src-tauri/src/tts/offline.rs"
    - ".planning/ROADMAP.md"
    - ".planning/phases/02-engine-management-model-manager/deferred-items.md"
decisions:
  - "ROADMAP SC #4 amended on measured evidence (user decision): narrowed from an RSS ceiling to a structural single-residency guarantee plus a recorded measurement"
  - "RSS climb across engine switches accepted as a v1.2 known limitation; subprocess hosting is the only real lever and is out of scope for v1.1"
  - "D-28's GUI measurement is NOT closed by this probe — 02-14 still owns it"
  - "engine.rs dead_code warnings deliberately not suppressed; they disappear when 02-06 wires the slot"
metrics:
  duration: 32min
  tasks: 4
  files: 6
  completed: 2026-07-25
---

# Phase 2 Plan 02: Single-Active Offline Engine Slot Summary

One `OfflineEngineSlot` replaces the two structurally identical engine states, Kokoro gains an `AppHandle`-free construction core matching Supertonic's, and a measured probe shows ONNX Runtime's arena gives almost nothing back on release — which cost ROADMAP SC #4 its original wording.

## What Was Built

**`src-tauri/src/tts/engine.rs`** (new) — the single place in the process where an offline engine can be resident:

- `EngineId { Google, Kokoro, Supertonic }` with `parse`, `is_offline`, `as_str` and both serde directions. `parse("offline")` maps to `Kokoro` so a stale webview can never hard-fail against a migrated backend during the STATE-01 rename window.
- `LoadedEngine { id, tts, sample_rate }` — `sample_rate` is read once off `engine.sample_rate()`, never hardcoded (Pitfall #6: Kokoro 24 kHz, Supertonic 44.1 kHz).
- `OfflineEngineSlot { current: Mutex<Option<LoadedEngine>> }` with `empty` / `install` / `release` / `resident`. `install` takes and drops the outgoing engine **before** storing the new one, so two are never live simultaneously. `release` is idempotent.
- All three lock sites use `.lock().unwrap_or_else(|e| e.into_inner())`. Zero `.lock().unwrap()`. A panicking synthesis poisons the mutex; if that made the slot unreleasable it would permanently strand ~280–590 MB.
- 14 unit tests, plus two `#[ignore]`d real-engine probes.

**`src-tauri/src/tts/offline.rs`** — `init_kokoro_from_dir(PathBuf) -> Result<OfflineTts, String>` now holds the entire construction body, with the `OfflineTtsConfig` preserved field-for-field (`num_threads: 2`, `max_num_sentences: 1`, the same lexicon pair and `.fst` filtering). `init_engine(&AppHandle)` is a three-line wrapper over it. This closes the drift risk Phase 1's verification flagged: `tests/supertonic_spike.rs::kokoro_still_works` rebuilds that config by hand precisely because `init_engine` was `AppHandle`-bound, and both can now be collapsed. `KOKORO_REQUIRED_FILES` / `KOKORO_MODEL_DIRNAME` replace the inline literals, and `get_model_dir` is `pub(crate)` for 02-06's lazy loader.

Nothing was deleted. `TtsEngineState`, `uninitialized()`, `generate_offline_audio` and `pcm_to_wav_bytes` all still exist and still work — `lib.rs`, `commands/tts.rs` and the `spike` facade reference them, and 02-06 owns their removal. `src-tauri/src/lib.rs` was not touched (02-03 owns it in this wave); `git diff --quiet -- src-tauri/src/lib.rs` exits 0.

## Memory: the finding that matters for users

**After 02-06 lands, a Cloud-only user carries zero resident offline engines.** Today `lib.rs` eagerly initializes Kokoro *and* Supertonic in the same `setup` block, so on a machine with both models present the app holds both from launch before the user touches anything — and this plan's probe puts that at roughly **590 MB (Kokoro) + 230–260 MB (Supertonic)** of test-process RSS. Lazy loading removes all of it for anyone who never selects an offline engine, and caps a user who does at one engine's worth. That is the certain, structural win, and it is the number worth leading with.

The second guarantee this plan delivers is that **at most one engine is ever resident**, by construction rather than by discipline: one slot, and `Drop` runs before the replacement is stored. `slot_never_holds_two_engines` asserts it against real engines, and the release/install log lines interleave in the correct order.

What does **not** follow from either of those is that RSS comes back. See below.

## D-28 early RSS signal

Probe: `tts::engine::rss_probe::kokoro_supertonic_kokoro_round_trip_rss`, run via
`cd src-tauri && cargo test --lib rss_probe -- --ignored --nocapture --test-threads=1`
on macOS 26.5.2 arm64. Run twice to check the pattern reproduces. Both runs exited 0, both tests passed, no panic.

Seven `[rss]` readings, verbatim:

**Run 1**
```
[rss] baseline = 11.2 MB (delta 0.0)
[rss] after_kokoro_1 = 604.3 MB (delta 593.1)
[rss] after_release_1 = 246.7 MB (delta 235.5)
[rss] after_supertonic = 505.7 MB (delta 494.5)
[rss] after_release_2 = 505.7 MB (delta 494.4)
[rss] after_kokoro_2 = 868.2 MB (delta 856.9)
[rss] final = 868.2 MB (delta 856.9)
```

**Run 2**
```
[rss] baseline = 11.2 MB (delta 0.0)
[rss] after_kokoro_1 = 600.9 MB (delta 589.6)
[rss] after_release_1 = 243.3 MB (delta 232.0)
[rss] after_supertonic = 472.7 MB (delta 461.4)
[rss] after_release_2 = 472.6 MB (delta 461.4)
[rss] after_kokoro_2 = 937.1 MB (delta 925.8)
[rss] final = 937.1 MB (delta 925.8)
```

Contents of `/tmp/engine-lifecycle-rss.json` (run 2, the surviving file):

```json
{
  "after_kokoro_1_mb": 600.859375,
  "after_kokoro_2_mb": 937.078125,
  "after_release_1_mb": 243.28125,
  "after_release_2_mb": 472.59375,
  "after_supertonic_mb": 472.65625,
  "baseline_mb": 11.234375,
  "final_mb": 937.0625
}
```

Both runs are preserved in `02-02-rss-probe.json` in this directory, because Phase 1's verifier (W5) flagged load-bearing numbers that existed only in a console transcript.

### Answers to the three questions

**Did `after_release_1` drop back near `baseline`, or stay near `after_kokoro_1`?** Neither. Releasing Kokoro returned **357.6 MB** — about 60% of its 593 MB load delta, which is more than RESEARCH's Pitfall 1 predicted. But it stopped **235 MB above** the 11.2 MB baseline and went no further. Releasing **Supertonic** returned **0.06 MB** in both runs: effectively nothing.

**Is `after_kokoro_2` roughly equal to `after_kokoro_1`, or roughly the sum of both engines?** The sum, or worse. Run 1: 868 MB against a both-engines load-delta sum of ~852 MB. Run 2: 937 MB against a sum of ~819 MB — it **exceeded** the sum by ~107 MB. RSS climbs monotonically across the round trip in both runs and never drops again after the final load.

**Did the run exit 0 with no panic?** Yes — both runs, both tests, exit 0.

Both of Pitfall 1's warning signs are present: a release returning <20% of the load delta (Supertonic: 0.02%), and monotonic climb across repeated switches.

### Verdict

SC #4 needs re-wording — user decision: "No more than one engine is ever resident, verified structurally, and the measured round-trip RSS is recorded."

Applied to `.planning/ROADMAP.md` §Phase 2 SC #4, with an inline note recording the original wording and the evidence that amended it (the 868–937 MB round trip against Phase 1's ~270–295 MB **Supertonic-only** yardstick, which never covered Kokoro's ~590 MB load delta). The criterion was amended on measurement, not softened silently.

### Still open — this probe does NOT close D-28

**Plan 02-14 must still take the real GUI RSS number.** This probe ran in a cargo test binary with **no WebView, no Tauri runtime and no app lifecycle**, so it establishes the *shape* of the behaviour but not the absolute floor a user experiences. Do not treat D-28 as satisfied by these figures.

The monotonic climb is recorded as a **v1.2 known limitation** in `deferred-items.md` (carry to REQUIREMENTS.md's Deferred section at phase close): ONNX Runtime's arena allocator does not release on session destroy, `sherpa-onnx 1.13.4` exposes no `enable_cpu_mem_arena` knob, and the only real lever is hosting engines in a subprocess — explicitly out of scope for v1.1.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Probe doc comment pointed D-28's GUI measurement at the wrong plan**

- **Found during:** Task 4 (checkpoint follow-up)
- **Issue:** The plan's Task 3 text, and therefore the doc comment I wrote, said "D-28's real measurement is the GUI one in plan 02-12". ROADMAP assigns GUI RSS to **02-14**; 02-12 is the `EngineSelector` / `useEngineSelection` plan. A future reader chasing the GUI number would have gone to the wrong plan.
- **Fix:** Corrected the comment to 02-14 and stated plainly that this probe does not satisfy D-28.
- **Files modified:** `src-tauri/src/tts/engine.rs`
- **Commit:** `1ae6afe`

### Judgement calls worth surfacing

**Two acceptance criteria could not both be met literally, and I chose the behavioural one.**

- `grep -c '"kokoro-multi-lang-v1_0"' src-tauri/src/tts/offline.rs` was specified to return **1**; it returns **2**. Line 17 is the constant definition; line 254 is inside `#[cfg(test)]`, asserting the constant's value — a test the plan's own `<behavior>` block requires. Runtime code contains exactly one occurrence, which is the criterion's intent. Flagging it rather than leaving a grep that a reader would run and see mismatch (the same ambiguity Phase 1's verifier raised as W3).
- `grep -c '\[rss\]'` was specified as **>= 7**. My first implementation factored the print into a `report()` helper, giving a count of 1 while still printing seven stages. I inlined the seven `eprintln!`s instead: the grep is a genuine guard against a future edit silently dropping a stage, and explicitness is a virtue in a probe. Final count is 7.

**Dead-code warnings left in place.** `cargo build` emits 5 `dead_code` warnings for `EngineId`, `LoadedEngine`, `OfflineEngineSlot` and their methods, because the crate's `crate-type` includes `staticlib`/`cdylib` so `pub` items are not automatically reachable, and nothing outside tests references them until 02-06. I did **not** add `#![allow(dead_code)]` — that would be a permanent lint hole in a file about to be fully used, and the warnings are accurate ("not wired up yet"). They disappear when 02-06 lands; if any survive it, that is a real signal. Logged in `deferred-items.md`.

**One evidence file added beyond the plan's declared file set.** `02-02-rss-probe.json` preserves both probe runs. `/tmp/engine-lifecycle-rss.json` is volatile and holds only the last run, and Phase 1's verifier specifically criticised load-bearing numbers surviving only in a transcript (W5). The coordinator subsequently confirmed both runs should be preserved.

### Known follow-up handed to 02-06

`init_kokoro_from_dir` returns `Missing Kokoro model file: <path>` where `init_engine` previously returned `Offline speech model not found at <path>. The app may need to be reinstalled.` `src/hooks/useTts.ts:150-156` matches on `"model not found"` / `"reinstalled"`, so the new message falls through to the generic failure toast. **Not a live bug today** — `init_engine` is only reachable from the `setup` hook, whose error never reaches the webview. It becomes user-visible the moment loading is lazy, which is 02-06's change. Logged in `deferred-items.md`.

## Verification

| Check | Result |
|-------|--------|
| `cargo build` | exits 0 (5 expected `dead_code` warnings) |
| `cargo test --lib` | **43 passed, 0 failed, 2 ignored** |
| `cargo test --lib engine` | 14 passed, 2 ignored |
| `cargo test --test supertonic_spike` | compiles, 6 ignored — Phase 1 harness intact |
| `cargo test --lib rss_probe -- --ignored` | 2 passed (both real-engine probes) |
| `git diff --quiet -- src-tauri/src/lib.rs` | exits 0 — untouched, as the wave requires |
| Source files changed | exactly `tts/engine.rs`, `tts/mod.rs`, `tts/offline.rs` |

Must-have truths from the plan frontmatter, all satisfied: one place an offline engine can be resident; release works through a poisoned lock; Kokoro builds from a plain directory path with no `AppHandle`; and a measured, recorded answer exists to "does RSS actually come back after releasing an ONNX engine?" — the answer being *barely for Kokoro, not at all for Supertonic*.

## Known Stubs

None. Every function has a real body; the two `#[ignore]`d probes are gated on model files being present, not stubbed.

## Commits

| Commit | Description |
|--------|-------------|
| `257ab6a` | test(02-02): failing tests for `EngineId` and `OfflineEngineSlot` |
| `63f8a56` | feat(02-02): implement `EngineId` and the single-active `OfflineEngineSlot` |
| `99e8c9f` | test(02-02): failing tests for the `AppHandle`-free Kokoro core |
| `be57b1c` | feat(02-02): extract `init_kokoro_from_dir` |
| `4dabd03` | test(02-02): the ignored Kokoro→Supertonic→Kokoro RSS probe |
| `b6f8fa5` | chore(02-02): persist the RSS probe measurement and log deferred items |
| `1ae6afe` | fix(02-02): SC #4 re-wording, GUI-plan correction, v1.2 climb limitation |

## Self-Check: PASSED

All 7 claimed files exist on disk. All 7 claimed commit hashes resolve in `git log`.
