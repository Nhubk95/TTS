---
phase: 1
slug: supertonic-integration-spike
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-05-17
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | cargo test (Rust) + Tauri devtools command output |
| **Config file** | none (cargo test is built-in) |
| **Quick run command** | `cd src-tauri && cargo test --lib supertonic` |
| **Full suite command** | `cd src-tauri && cargo test && cargo build --release` |
| **Estimated runtime** | ~60s (cargo test) + ~120s (release build) |

Note: The 50-call stress loop and 70-call coverage matrix run **inside the running Tauri app** via the `test_supertonic` devtools command — not via `cargo test`. Findings get logged to `01-VERIFICATION.md` after manual invocation. This is by design (D-09/D-10/D-11) since the spike must exercise the real Tauri runtime path, not an isolated test harness.

---

## Sampling Rate

- **After every task commit:** Run `cargo test --lib supertonic` (catches compilation regressions and unit-level invariants)
- **After every plan wave:** Run `cargo test && cargo build --release` on macOS (full compile-and-link with sherpa-onnx 1.13.2)
- **Before `/gsd:verify-work`:** Full suite green + `test_supertonic` devtools command run in all 3 modes (coverage / stress / unsupported) + findings appended to `01-VERIFICATION.md`
- **Max feedback latency:** ~60s for unit tests, ~120s for full build

---

## Per-Task Verification Map

> Filled in by the planner. Tasks reference this map; this map references the plan files.

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 1-01-01 | 01 | 0 | wave 0 — infra | wave 0 | `cd src-tauri && cargo build` (verify 1.13.2 compiles) | ⬜ W0 | ⬜ pending |
| 1-01-02 | 01 | 1 | ENG-03 backend | unit | `cargo test --lib supertonic::init` | ⬜ W0 | ⬜ pending |
| 1-01-03 | 01 | 1 | ENG-01 backend | unit | `cargo test --lib supertonic::synth` | ⬜ W0 | ⬜ pending |
| 1-01-04 | 01 | 2 | ENG-01 dispatch | integration | `cargo test --test commands_test test_supertonic_command` | ⬜ W0 | ⬜ pending |
| 1-01-05 | 01 | 3 | spike findings | manual | devtools console `invoke('test_supertonic', { mode: 'coverage' })` → `01-VERIFICATION.md` | n/a | ⬜ pending |
| 1-01-06 | 01 | 3 | spike findings | manual | devtools console `invoke('test_supertonic', { mode: 'stress' })` → `01-VERIFICATION.md` | n/a | ⬜ pending |
| 1-01-07 | 01 | 3 | spike findings | manual | devtools console `invoke('test_supertonic', { mode: 'unsupported' })` → `01-VERIFICATION.md` | n/a | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

> Planner: replace the above placeholder rows with the actual task IDs from PLAN.md after writing.

---

## Wave 0 Requirements

- [ ] `src-tauri/Cargo.toml` — bump `sherpa-onnx = "1.13.2"` (compiles + Kokoro still works → asserted by `cargo test --lib offline`)
- [ ] `src-tauri/src/tts/mod.rs` — `pub mod supertonic;` declaration
- [ ] `src-tauri/src/tts/supertonic.rs` — empty module skeleton with unit-test scaffold (no behavior yet — Wave 1 adds it)
- [ ] `src-tauri/tests/supertonic_stub_test.rs` (or inline `#[cfg(test)] mod tests`) — at least 1 placeholder test that compiles, so subsequent task commits can run `cargo test --lib supertonic` and get green
- [ ] Manual: Supertonic 3 tarball downloaded and extracted to `~/Library/Application Support/com.tts.app/models/supertonic/` (one-time dev setup — task records the URL + sha256)

*Required so Tasks 1-01-02..04 have a place to land code + a test framework to invoke.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Audio actually plays correctly per language (spot-check) | ENG-01 / ENG-03 | Subjective audio QC; can't grep for "sounds right" | Open devtools → `await invoke('test_supertonic', { mode: 'coverage' })` → for each language returned, hit Play on the WAV bytes in console → confirm intelligible audio |
| 50-call reuse doesn't degrade audibly | Pitfall #2 | Subjective degradation check beyond exit-code pass | After stress mode runs, play first + middle + last WAV outputs back-to-back → confirm no audible regression |
| ZH/TH failure mode is "empty audio + warn" (not crash) | D-16 | Verifying a negative behavior cleanly in a test is awkward; observation is fine | `await invoke('test_supertonic', { mode: 'unsupported' })` → log result + check no app crash, no panic in devtools console |
| Kokoro still works after sherpa-onnx 1.13.2 bump | D-02 regression | Existing Kokoro integration tests cover this; manual just confirms playback | After Wave 0 lands, run the existing Kokoro flow in the UI → confirm normal Kokoro synthesis still works |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify (cargo test) or are in Wave 0 / Manual-Only table
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify (devtools-manual tasks are the spike's deliverable, not its implementation tasks)
- [ ] Wave 0 covers all MISSING references (Cargo.toml bump, module skeleton, test scaffold, model download)
- [ ] No watch-mode flags (cargo test does not auto-watch)
- [ ] Feedback latency < 120s for full build, < 60s for unit tests
- [ ] `nyquist_compliant: true` set in frontmatter after planner approval

**Approval:** pending
