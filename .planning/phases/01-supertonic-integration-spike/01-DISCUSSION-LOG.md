# Phase 1: sherpa-onnx Supertonic Integration Spike - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-17
**Phase:** 01-supertonic-integration-spike
**Areas discussed:** Supertonic version, Platform coverage, Audio sample collection, Test entry point, Model file storage, Test coverage matrix, ZH/TH verification, Code polish level

---

## Supertonic Version

| Option | Description | Selected |
|--------|-------------|----------|
| Supertonic 3 | Latest (May 2026), claimed JA improvements, 31 langs. Requires sherpa-onnx 1.13.x. | ✓ |
| Supertonic 2 | sherpa-onnx official example uses this. Less integration risk. | |
| Spike both, decide after | Try both, pick winner based on JA + integration stability. | |

**User's choice:** Supertonic 3

### Sub-question: sherpa-onnx pin bump

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — bump if needed | Update Cargo.toml pin. Kokoro should keep working. | ✓ |
| Stay on 1.12.32 | Use whatever Supertonic version 1.12.32 supports. | |

**User's choice:** Yes — bump if needed

### Sub-question: Fallback on spike failure

| Option | Description | Selected |
|--------|-------------|----------|
| Try Supertonic 2 next | Fall back to v2 within sherpa-onnx before ort. | |
| Escalate to ort crate immediately | Jump to ort contingency. | |
| Stop and decide together | Pause spike, surface findings to user, choose path together. | ✓ |

**User's choice:** Stop and decide together
**Notes:** Phase 1 is treated as a user-gated decision point if integration fails.

---

## Platform Coverage Strategy

### Sub-question: Local OS access

| Option | Description | Selected |
|--------|-------------|----------|
| macOS | User is on macOS now. | ✓ |
| Windows | Have Windows for local testing. | ✓ |
| Linux | Have Linux for local testing. | |

**User's choice:** macOS + Windows

### Sub-question: Windows/Linux test strategy

| Option | Description | Selected |
|--------|-------------|----------|
| CI runs the integration test | GitHub Actions runs 50-call loop + language matrix. | |
| Manual when accessible | Defer non-local platforms until user can run by hand. | |
| macOS-only for Phase 1, others in Phase 2 | Treat Phase 1 as 'works on macOS'. | ✓ |

**User's choice:** macOS-only for Phase 1, others in Phase 2

### Sub-question: Pass bar

| Option | Description | Selected |
|--------|-------------|----------|
| All 3 platforms pass | mac + win + linux all required for Phase 1 done. | |
| macOS + green CI for others | macOS manual + CI green elsewhere. | |
| Just macOS, fix others later | macOS only; fix in Phase 2 if they break. | ✓ |

**User's choice:** Just macOS, fix others if/when they break in Phase 2
**Notes:** This is a scope reduction from ROADMAP Phase 1 SC #1 (which says mac + win + linux). Captured in CONTEXT.md `<deferred>` as deferred-to-Phase-2.

---

## Audio Sample Collection

### Sub-question: Collect samples during spike?

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — save per-language samples | Generate ~5-10 sentences per lang, save to disk for Phase 3 reuse. | |
| Yes — save JA only | JA-only since it's the milestone driver. | |
| No — just spot-check synthesis works | Skip persistence; Phase 3 generates own corpus. | ✓ |

**User's choice:** No — just spot-check synthesis works

### Sub-question: Save Kokoro side-by-side?

**User's choice (free text):** "no saving sample"
**Resolved:** N/A — no sample collection at all.

### Sub-question: Where do samples live?

**User's choice (free text):** "no saving samples"
**Resolved:** N/A.

---

## Test Entry Point Shape

### Sub-question: Primary test entry

| Option | Description | Selected |
|--------|-------------|----------|
| Devtools Tauri command | Hidden command callable from devtools console. Removed/feature-flagged by Phase 2. | ✓ |
| Rust integration test | Pure cargo test, no Tauri layer. | |
| Temporary UI button | Hack a button into the app. | |

**User's choice:** Devtools Tauri command

### Sub-question: 50-call loop location

| Option | Description | Selected |
|--------|-------------|----------|
| Same devtools command (--stress-test mode) | Add a stress-test mode to the same command. | ✓ |
| Separate Rust test | Dedicated tests/supertonic_stress.rs. | |
| Manual — dev clicks 50 times | No automation. | |

**User's choice:** Same devtools command

### Sub-question: Findings location

| Option | Description | Selected |
|--------|-------------|----------|
| Phase dir: 01-VERIFICATION.md | Structured markdown alongside CONTEXT.md / PLAN.md. | ✓ |
| Commit message on spike PR | PR description. | |
| Inline code comments + logs | Code + run logs only. | |

**User's choice:** Phase dir: 01-VERIFICATION.md

---

## Model File Storage (Spike-time)

| Option | Description | Selected |
|--------|-------------|----------|
| Future AppData path now | Place at ~/Library/Application Support/com.tts.dev/models/supertonic. Matches Phase 2. | ✓ |
| Custom dev path via env var | SUPERTONIC_MODEL_DIR env var. Most flexible. | |
| Tauri resource (temp) | Bundle in resources/models/supertonic/. Inflates bundle. | |

**User's choice:** Future AppData path now
**Notes:** Path-resolution code carries forward to Phase 2 unchanged.

---

## Test Coverage Matrix

| Option | Description | Selected |
|--------|-------------|----------|
| 2 voices × 7 langs = 14 calls | 1 male + 1 female per language. | |
| All 10 voices × 7 langs = 70 calls | Thorough; validates every preset voice for every supported lang. | ✓ |
| 10 voices × EN + 1 voice × 7 langs = 17 | Voice coverage on one lang + lang coverage on one voice. | |

**User's choice:** All 10 voices × 7 langs = 70 calls
**Notes:** 50-call stress loop is separate from the 70-call coverage matrix and uses one voice + one language.

---

## ZH / TH Unsupported Verification

| Option | Description | Selected |
|--------|-------------|----------|
| Attempt synthesis, document failure | Try Supertonic with zh + th, capture error/output. | ✓ |
| Check supported language list programmatically | Query sherpa-onnx / model metadata. | |
| Don't try — just document expectation | Note expectation from model card; skip synthesis attempt. | |

**User's choice:** Attempt synthesis, document failure
**Notes:** Phase 2 uses observed failure mode to design UI-04 fallback hint.

---

## Code Polish Level

| Option | Description | Selected |
|--------|-------------|----------|
| Middle: rough + refactor TODOs | Works, with clear refactor markers. | |
| Spike quality — redo in Phase 2 | Whatever works; Phase 2 rewrites. | |
| Production quality — carry forward as-is | Structured per existing offline.rs patterns. | ✓ |

**User's choice:** Production quality — carry forward as-is
**Notes:** `supertonic.rs` is a sibling of `offline.rs` and Phase 2 reuses it as-is.

---

## Claude's Discretion

- Exact module/file naming beyond `test_supertonic` for the devtools command
- HuggingFace download mechanism (curl/wget/manual) — must be reproducible
- Stress-loop pacing (back-to-back vs brief sleep)
- Log verbosity in `01-VERIFICATION.md`
- Sample-rate parity verification mechanism (assert vs eprintln; bytes-per-frame sanity check)

## Deferred Ideas

- Windows + Linux platform verification → Phase 2
- `EngineId` enum + dispatcher refactor → Phase 2
- Removing/feature-flagging `test_supertonic` command → Phase 2
- AppData on-demand download UX → Phase 2 (DL-01..06)
- JA quality measurement / A/B harness → Phase 3
- OpenRAIL-M license bundling → Phase 4
- `ort` crate contingency → only if Phase 1 fails AND user directs
- Supertonic 2 fallback → only if Phase 1 fails AND user directs
