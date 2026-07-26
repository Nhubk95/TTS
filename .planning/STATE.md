---
gsd_state_version: 1.0
milestone: v1.1
milestone_name: Supertonic Engine
status: unknown
stopped_at: Completed 02-13-PLAN.md
last_updated: "2026-07-26T01:04:35.542Z"
progress:
  total_phases: 4
  completed_phases: 1
  total_plans: 15
  completed_plans: 14
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-05-16)

**Core value:** Người học ngoại ngữ có thể nghe chính xác cách phát âm của bất kỳ từ, câu hay đoạn văn bản nào — nhanh và đáng tin cậy.
**Current focus:** Phase 02 — engine-management-model-manager

## Current Position

Phase: 02 (engine-management-model-manager) — EXECUTING
Plan: 14 of 14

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
| Phase 01 P01 | 95min | 8 tasks | 8 files |
| Phase 02 P01 | 6min | 3 tasks | 6 files |
| Phase 02 P02 | 32min | 4 tasks | 6 files |
| Phase 02 P03 | 13min | 3 tasks | 7 files |
| Phase 02 P04 | 20min | 3 tasks | 4 files |
| Phase 02 P05 | 12min | 3 tasks | 3 files |
| Phase 02 P06 | 17min | 3 tasks | 9 files |
| Phase 02 P07 | 13min | 2 tasks | 3 files |
| Phase 02 P08 | 9min | 2 tasks | 4 files |
| Phase 02 P09 | 14min | 2 tasks | 4 files |
| Phase 02 P10 | 52min | 2 tasks | 7 files |
| Phase 02 P11 | 17min | 3 tasks | 11 files |
| Phase 02 P12 | 13min | 2 tasks | 14 files |
| Phase 02 P13 | 23min | 3 tasks | 9 files |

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
- [Phase 01]: sherpa-onnx 1.13.4 proven to host Supertonic 3 on macOS; ort-crate contingency dropped, Phases 2-4 proceed as roadmapped
- [Phase 01]: Spike exercised headlessly via cargo test (tests/supertonic_spike.rs) instead of the devtools console; test_supertonic command retained and both paths share identical cores
- [Phase 01]: Supertonic model is ~139 MB (not the ~400 MB researched) - Phase 2 Model Manager sizing must use the real figure
- [Phase 01]: Engine advertises 31 languages; v1.1 exposing 7 is a product choice, not an engine limit - open question for v1.2
- [Phase 01]: ⚠ CORRECTION — the LICENSE inside the model tarball is **MIT (sample code)**, NOT OpenRAIL-M (model weights). Phase 4 LIC-01 must fetch OpenRAIL-M from https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE; sourcing it from AppData would ship the wrong license text.
- [Phase 02]: clampSpeedForEngine is a single-value function, so D-30 (rewrite only the language in view, never sweep all nine) holds by construction
- [Phase 02]: Zustand migrator gates on version >= 2, not version === 1 — the v1.0 store never set version so the stored literal is 0
- [Phase 02]: migrateAppState never throws and never returns DEFAULT_PERSISTED_V2 by reference; the v2 path re-derives every field, making it idempotent and dropping unknown slices
- [Phase 02]: src/lib/engines.ts is the single source of per-engine truth (languages, speed range, streaming threshold, labels); components must not inline these literals
- [Phase 02]: ROADMAP SC #4 amended on measured evidence (user decision): narrowed from an RSS ceiling to 'no more than one engine is ever resident, verified structurally, and the measured round-trip RSS is recorded'
- [Phase 02]: OfflineEngineSlot is the ONLY place an offline engine can be resident; every lock site recovers a poisoned guard via into_inner() so a panicking synthesis can never strand an engine
- [Phase 02]: Releasing an ONNX engine does NOT return RSS to the OS (Supertonic: 0.06 MB returned; round trip ends at 868-937 MB). ONNX arena allocator, no enable_cpu_mem_arena knob in sherpa-onnx 1.13.4. Subprocess hosting is the only lever - deferred to v1.2
- [Phase 02]: D-28's GUI RSS measurement is NOT closed by 02-02's headless probe (test binary, no WebView/Tauri runtime) - plan 02-14 still owns it
- [Phase 02]: models/manifest.rs SUPERTONIC_3 is the single source of truth for D-29's two figures: archive_bytes 128,774,318 (123 MB transfer) and extracted_bytes 145,316,356 (139 MB disk); format_mb is the only byte-to-MB conversion in Rust and neither number may be restated anywhere else
- [Phase 02]: manifest.rs references crate::tts::supertonic::* for URL/dir_name/required_files rather than consolidating them - supertonic.rs owns upstream release identity, manifest.rs owns the numbers and derived filenames
- [Phase 02]: Model status is a flat ModelStatusInfo struct, not a tagged enum, so every state carries both D-29 figures; Installed requires all 7 required_files (never dir.exists()) and a .part at or over archive_bytes reports Missing so no unsatisfiable Range is sent
- [Phase 02]: bzip2 pinned to 0.6 (pure-Rust libbz2-rs-sys 0.2.5) despite Cargo.lock now carrying two bzip2 majors - 0.4 is only a sherpa-onnx-sys build-dep, and 0.6 keeps the shipped binary free of a C toolchain requirement on Windows
- [Phase 02]: Supertonic sid -> gender is INVERTED vs upstream M1-M5/F1-F5 naming: sid 0-4 are FEMALE, sid 5-9 are MALE (human listen check 2026-07-25, 02-04). Assuming the naive sid 0-4 = male order would have mislabelled all ten voices
- [Phase 02]: SUPERTONIC_VOICES is ordered by DISPLAY (Male 1..5 then Female 1..5 per UI-SPEC 5) with sid ascending inside each gender block, so array index is never a speaker id - callers must read voice.id
- [Phase 02]: Supertonic voices render via formatSupertonicVoiceName (bare name); routing them through Kokoro's formatOfflineVoiceName would produce 'Male 1 (Male)' - 02-09 must branch
- [Phase 02]: 02-05: download.rs tests live in-module (cargo test --lib models::download), not tests/model_download.rs — models is private in the lib.rs 02-06 owns; supersedes 02-VALIDATION.md's command
- [Phase 02]: 02-05: a local tokio TcpListener HTTP double (no mock-server dep) is how all four DL-03 status branches get tested — only an owned socket can answer a Range request with 200 + full body
- [Phase 02]: 02-05: error message prefixes network:/disk:/integrity:/extract:/cancelled are a contract 02-08 maps onto DownloadEvent::Failed { kind }
- [Phase 02]: 02-05: bzip2 0.6's pure-Rust backend round-trips (BzEncoder fixture -> BzDecoder install), closing 02-RESEARCH's LOW-confidence item; the 0.4 fallback was not needed
- [Phase 02]: 02-06: the plan's silent-no-audio premise was wrong — omitting Supertonic's extra.lang silently renders as English rather than returning None (measured); the fix is unchanged, the regression test was renamed to assert the truth
- [Phase 02]: 02-06: num_steps 5 vs 8 carries no duration/latency signal — D-16's streaming threshold (02-13) still needs an in-app measurement
- [Phase 02]: 02-06: the spike facade is deliberately kept while the test_supertonic command is retired — it is the regression-harness surface for this refactor
- [Phase 02]: 02-07: appStore persist is wired to version 2 + migrateAppState with an onRehydrateStorage error logger; a v1.0 payload (version 0, engine offline) now provably rehydrates to engine kokoro with the flat voice map in BOTH the google and kokoro buckets
- [Phase 02]: 02-07: the download slice lives in appStore but is excluded from partialize on purpose — a live download must not survive a restart as a phantom; Model Manager re-derives truth from disk via model_status
- [Phase 02]: 02-07: getVoiceFor(engine, lang) returns undefined for 'nothing remembered' so the first-in-list fallback and every voice catalogue stay in the components; the store imports no catalogue
- [Phase 02]: 02-07: only setEngine and setSelectedLanguage clamp speed, each for the one language in view (D-30); setSpeedForLanguage stays unclamped write-through so a legitimate Kokoro 0.5 is never rewritten — do not add a third clamp site in 02-10
- [Phase 02]: 02-07: tsc --noEmit is now deliberately RED (10 errors in EngineSelector, QualityIndicator, VoiceSelector x5, useTts x3) — all are retired 'offline' literals or flat-map indexing; the verbatim punch list is in 02-07-SUMMARY.md and is owned by 02-09/02-10/02-11/02-12. SpeedSelector does NOT error despite the plan predicting it
- [Phase 02]: 02-07: zustand writes the migrated payload back to storage during rehydration itself, so a v1.0 user's localStorage is v2 before they click anything — 02-14's manual upgrade test gets one shot per installed payload and must reinstall the fixture via devtools to re-run
- [Phase 02]: 02-08: download progress throttled to 1 MiB OR 250 ms (named constants), with the first and completing samples always emitted — ~15,000 chunk callbacks become ~123 IPC events
- [Phase 02]: 02-08: download.rs's extract: prefix maps to UI kind 'integrity', not a sixth kind — an unreadable tarball is indistinguishable from a corrupted download to the user
- [Phase 02]: 02-08: DownloadCancelState gained in_progress (RAII-cleared) — D-25's two download entry points would otherwise interleave appends on the same .part and fail SHA-256
- [Phase 02]: 02-08: dead_code warnings 21 -> 1; the survivor is ModelManifest::{id, display_name}, deliberately un-allowed (no Rust consumer until a second model or manifest-driven label exists)
- [Phase 02]: 02-09: getVoicesFor(engine, lang) is the single accessor over both offline catalogues — Kokoro per-language, Supertonic language-independent (D-18), Google [] (cachedVoicesList owns it); formatVoiceName branches at the dispatcher so formatOfflineVoiceName stays the unconditional Kokoro formatter
- [Phase 02]: 02-09: VoiceSelector subscribes to selectedVoices + lastSupertonicVoice purely for reactivity while reading through getVoiceFor — the action's identity is stable, so subscribing to it alone would freeze the control after a voice change
- [Phase 02]: 02-09: D-20's carry-over seed is READ-ONLY in the component — a language seeded from lastSupertonicVoice gets no selectedVoices.supertonic[lang] entry until the user picks explicitly; do not 'fix' this into a write-through in 02-12 without re-reading D-20
- [Phase 02]: 02-09: @base-ui/react Select does NOT open on click under jsdom (aria-expanded stays false) — it opens on fireEvent.keyDown(trigger, {key:'ArrowDown'}); a disabled Select never opens, so assert its title attribute (TooltipContent renders nothing until opened). 02-10/02-11 can lift the helpers from VoiceSelector.test.tsx
- [Phase 02]: 02-09: display assertions on voice labels use exact equality, never toHaveTextContent — a substring match would let 'Male 1 (Male)' satisfy an assertion for 'Male 1', i.e. pass against the exact defect D-17/UI-SPEC 5 exist to prevent
- [Phase 02]: 02-09: tsc --noEmit 10 -> 5 errors; VoiceSelector's 5 punch-list entries are cleared, the survivors are EngineSelector (02-11), QualityIndicator (02-10) and useTts x3 (02-12)
- [Phase 02]: 02-10: the speed clamp is applied on READ in SpeedSelector, never on write — the store's setEngine/setSelectedLanguage remain the only clamp write sites (D-30); a third site would have needed an effect, and an effect is how a nine-language sweep gets reintroduced
- [Phase 02]: 02-10: TooltipTrigger render={control} MERGES the tooltip into an enabled control (SpeedSelector's Select), while a disabled control gets a render={<span/>} wrapper (PlayButton) — wrapping an enabled button in TooltipTrigger's default button is invalid markup
- [Phase 02]: 02-10: base-ui TooltipContent IS reachable under jsdom by firing focus on [data-slot=tooltip-trigger] — 02-09's title-attribute substitution is only needed for a disabled base-ui Select, which never opens
- [Phase 02]: 02-10: speed labels go through formatSpeed because (1.0).toString() is '1' — mapping SPEED_OPTIONS naively would have relabelled 1.0x to 1x, a visible regression tsc cannot see (SpeedSelector and SettingsDialog are both type-checker-silent)
- [Phase 02]: 02-10: tsc --noEmit 5 -> 4 errors; QualityIndicator's punch-list entry is cleared, survivors are EngineSelector (02-11) and useTts x3 (02-12)
- [Phase 02]: 02-11: the model download Channel is owned by a module-level singleton, not a component — dismissing the Model Manager keeps the download running (D-02)
- [Phase 02]: 02-11: formatMb is binary MB and is the single size formatter — 139 MB (extractedBytes) is the disk cost, 123 MB (archiveBytes) the transfer denominator, neither hardcoded (D-29)
- [Phase 02]: 02-11: the synthesize/synthesizeStreaming wrapper signatures stay with 02-12, which lists src/lib/tauri.ts in its own files_modified — 02-11 extended that file additively only
- [Phase 02]: 02-12: the engine selector commits Supertonic only after model_status verifies the install (D-01/D-13); a failed or rejected check opens the Model Manager and leaves the selection untouched
- [Phase 02]: 02-12: engine-switch orchestration is a module function (selectEngineTo), not hook-only, so QualityIndicator's Switch to Kokoro reuses the D-11/D-12 release path without a second onInstalled subscriber
- [Phase 02]: 02-13: D-16's Supertonic streaming threshold is MEASURED and script-aware — latin=50 (bounded by Spanish, 48 chars -> 964 ms), cjk=22 (bounded by Japanese, 21 chars -> 961 ms), read through streamingThresholdFor(engine, lang). Apple M2 Ultra / macOS 26.5.2 upper bound; 02-14's Windows pass owns the real figure
- [Phase 02]: 02-13: CORRECTION — the fixed per-call floor is ~500 ms, not the assumed 400-450. Phase 1's '510 ms for an 11-char JA sentence' was the floor itself read as a data point. 266 timed calls, none under 497 ms. The plan's >= 30 threshold assertion was replaced by the measured >= 22 latin / >= 11 cjk
- [Phase 02]: 02-13: CORRECTION — the provisional 60 was wrong for six of seven languages (only en 972 ms and ko 975 ms were inside the ~1 s budget). An aggregate RTF averages Latin's ~16-20 ms/char with CJK's ~36-50 into a number correct for neither, and hid that Spanish not English sets the Latin bound
- [Phase 02]: 02-13: tauri::ipc::Channel::new is constructible with no Tauri runtime, so a real Tauri command path can be measured headlessly in-crate — latency_probe in streaming.rs drives the shipped synthesize_streaming_audio end to end

### Blockers/Concerns

- ~~Phase 1 is load-bearing: if sherpa-onnx Supertonic does not work, the downstream architecture re-scopes around an `ort`-crate contingency.~~ **RESOLVED (Phase 1):** sherpa-onnx 1.13.4 hosts Supertonic 3 successfully on macOS. Contingency dropped. Windows + Linux remain unverified (D-04 → Phase 2).
- ~~Pitfall #2 (sherpa-onnx `OfflineTts` instance-reuse crash).~~ **RESOLVED (Phase 1):** did not reproduce — 50 consecutive calls, latency flat 737 → 738 ms, byte-identical output each iteration.
- Pitfall #4 (JA quality undefined): no published Kokoro-vs-Supertonic benchmark exists; Phase 3 is dedicated to characterizing this, and v1.1 ships no JA "upgrade" claim until Phase 3 evidence supports it.
- Carried from v1.0: Epitran sidecar size 50–100 MB may be unacceptable for IPA (v2 concern, not v1.1).
- ENG-03 'no network calls' is satisfied-by-construction only - no physically-offline run was performed. Phase 2 should close with a firewalled CI job before the claim ships.
- GUI-app RSS and Kokoro UI playback never measured (GUI session aborted). Phase 2 ENG-05 must measure the real app; Phase 1 has test-process RSS only (~271 MB/engine).
- ~~sid -> M1-M5/F1-F5 Supertonic voice-name mapping still unresolved; Phase 2 UI-02 must spot-listen to assign names.~~ **RESOLVED (02-04):** human listen check found the mapping is the **INVERSE** of upstream's implied order — **sid 0-4 = Female, sid 5-9 = Male** (clean 5/5 split, no ambiguous sid). Verified labels live in `src/lib/supertonicVoices.ts`; re-runnable via `cargo test --test supertonic_voices listen_all_ten_sids -- --ignored --nocapture`.
- ⚠ **NEW (found by verifier, not disclosed during execution):** the `lib.rs` setup hook now initializes Kokoro **and** Supertonic in the same block, so on any machine with both models present the GUI holds two engines resident from launch (~+280 MB). Plan-conformant and harmless to end users today (missing model falls back to `uninitialized()`), but in direct tension with ENG-05's single-active policy — and it makes the un-measured GUI RSS a worst case rather than a typical one. **Phase 2 must make offline-engine init lazy.**

### Roadmap Evolution

- v1.1 roadmap created 2026-05-17: 4 phases, 23 requirements mapped, restarted phase numbering at 1 (v1.0 phases archived to `milestones/v1.0-phases/`).

## Session Continuity

Last session: 2026-07-26T01:04:20.956Z
Stopped at: Completed 02-13-PLAN.md
Resume: run `/gsd:plan-phase 1` to break down the sherpa-onnx Supertonic Integration Spike
