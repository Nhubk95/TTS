---
gsd_state_version: 1.0
milestone: v1.1
milestone_name: Supertonic Engine
status: "Roadmap created, awaiting `/gsd:plan-phase 1`"
stopped_at: Phase 1 context gathered
last_updated: "2026-05-17T00:40:36.956Z"
last_activity: 2026-05-17 — v1.1 roadmap created (4 phases, 23 requirements mapped)
progress:
  total_phases: 4
  completed_phases: 0
  total_plans: 0
  completed_plans: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-05-16)

**Core value:** Người học ngoại ngữ có thể nghe chính xác cách phát âm của bất kỳ từ, câu hay đoạn văn bản nào — nhanh và đáng tin cậy.
**Current focus:** v1.1 Supertonic Engine — adding a third on-device TTS engine (via sherpa-onnx) alongside Google Cloud and Kokoro, with on-demand download UX and dedicated Japanese-quality validation.

## Current Position

Milestone: v1.1 Supertonic Engine
Phase: Not started (roadmap ready)
Plan: —
Status: Roadmap created, awaiting `/gsd:plan-phase 1`
Last activity: 2026-05-17 — v1.1 roadmap created (4 phases, 23 requirements mapped)

## Completed Milestones

| Milestone | Phases | Plans | Shipped |
|-----------|--------|-------|---------|
| v1.0 MVP | 4 | 11 | 2026-03-23 |

## v1.1 Phase Map

| Phase | Name | Requirements | Gate |
|-------|------|--------------|------|
| 1 | sherpa-onnx Supertonic Integration Spike | ENG-03, ENG-01 (backend half) | Go/no-go on sherpa-onnx path; if no-go, re-scope around `ort`-crate contingency |
| 2 | Engine Management + Model Manager | ENG-01 (UI), ENG-02, ENG-04, ENG-05, DL-01..06, UI-01..05, STATE-01..02 | Must ship before Supertonic appears in user-facing selector (Pitfalls #3, #5) |
| 3 | Japanese Quality Validation | QUAL-01, QUAL-02 | Gates v1.2 JA-default decision; v1.1 ships with no JA "upgrade" claim |
| 4 | Release Preparation | LIC-01, LIC-02, LIC-03 | OpenRAIL-M compliance + notarization regression check |

## Performance Metrics

**Velocity:**

- Total plans completed: 11 (v1.0)
- Phases completed: 4 (v1.0)

**By Phase (v1.0):**

| Phase | Plans | Duration |
|-------|-------|----------|
| Phase 01 P01 | 7min | 20 files |
| Phase 01 P02 | 1min | 8 files |
| Phase 03 P01 | 5min | 6 files |
| Phase 03 P02 | 3min | 10 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.

Key v1.0 decisions:

- Tauri 2 over Electron (10x smaller bundles, 5-8x less RAM)
- Google Cloud TTS for cloud (best multi-language quality)
- sherpa-onnx Kokoro v1.0 for offline (53 voices, 9 languages)
- Progress callback for streaming (avoids custom sentence splitting)
- Audio caching deferred to v1.1

User-confirmed v1.1 decisions (from research/SUMMARY.md "Decisions Required"):

1. **Integration path:** sherpa-onnx hosts Supertonic (NOT a parallel `ort` crate). `ort` is Phase-1-failure contingency only.
2. **Language scope:** All 7 Supertonic-supported languages exposed (EN, JA, KO, FR, DE, ES, VI). ZH and TH stay on Kokoro.
3. **Bundle strategy:** On-demand download (NOT bundled in installer). Hard requirement per Pitfall #3.
4. **Speed slider:** Clamp to 0.7–2.0 with tooltip when Supertonic is active.
5. **State migration:** Rename `engine: "offline"` → `"kokoro"` + add `"supertonic"`. One-shot Zustand v1 → v2 migrator.
6. **JA quality claim:** Ship un-claimed in v1.1. Phase 3 validation gates v1.2 JA-default + warning-removal decisions.
7. **Memory policy:** Single-active offline engine; switching releases the previous one.

### Blockers/Concerns

- Phase 1 is load-bearing: if sherpa-onnx Supertonic does not work in this project on all three platforms, the entire downstream architecture re-scopes around an `ort`-crate contingency.
- Pitfall #2 (sherpa-onnx `OfflineTts` instance-reuse crash) is a known risk for VITS-family models; Supertonic uses flow-matching so reproduction is uncertain — Phase 1 50-call loop test closes this.
- Pitfall #4 (JA quality undefined): no published Kokoro-vs-Supertonic benchmark exists; Phase 3 is dedicated to characterizing this, and v1.1 ships no JA "upgrade" claim until Phase 3 evidence supports it.
- Carried from v1.0: Epitran sidecar size 50–100 MB may be unacceptable for IPA (v2 concern, not v1.1).

### Roadmap Evolution

- v1.1 roadmap created 2026-05-17: 4 phases, 23 requirements mapped, restarted phase numbering at 1 (v1.0 phases archived to `milestones/v1.0-phases/`).

## Session Continuity

Last session: 2026-05-17T00:40:36.953Z
Stopped at: Phase 1 context gathered
Resume: run `/gsd:plan-phase 1` to break down the sherpa-onnx Supertonic Integration Spike
