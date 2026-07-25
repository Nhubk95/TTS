---
phase: 02-engine-management-model-manager
plan: 06
subsystem: rust-tts-dispatcher
tags: [eng-01, eng-04, eng-05, lazy-load, engine-slot, generation-config, d-09, d-11, d-12]
requires:
  - "tts::engine::{EngineId, LoadedEngine, OfflineEngineSlot} (02-02)"
  - "tts::offline::{get_model_dir, init_kokoro_from_dir} (02-02)"
  - "tts::supertonic::{SUPERTONIC_LANGS, DEFAULT_NUM_STEPS, supertonic_model_dir_from_app_data}"
provides:
  - "Tauri setup hook that initializes ZERO offline engines — one Arc<OfflineEngineSlot> is the only managed engine state"
  - "commands::tts::gen_config_for(EngineId, sid, lang) — per-engine GenerationConfig"
  - "commands::tts::ensure_offline_engine — lazy load, release-previous-first, guard never held across .await"
  - "commands::tts::release_offline_engine — D-11/D-12 abort-then-release, idempotent"
  - "tts::engine::generate_from_slot — one-shot offline synthesis against the slot"
  - "tts::supertonic::init_supertonic_tts_from_dir — bare-OfflineTts core"
  - "tts::streaming::{sentence_text, sentence_silence_ms} accessors + widened spike facade"
  - "MEASURED correction: omitting extra.lang yields silently-wrong-language audio, not silence"
affects:
  - "02-11 (frontend must send `lang` + `engine` to synthesize/synthesize_streaming — signatures changed)"
  - "02-12 (EngineSelector must call release_offline_engine at selection time for D-11/D-12)"
  - "02-13 (D-16 per-engine streaming threshold — num_steps carries no duration signal, see below)"
  - "02-14 (GUI RSS measurement still owns D-28)"
  - ".planning/phases/02-engine-management-model-manager/02-RESEARCH.md §Pattern 3 (premise corrected)"
tech-stack:
  added: []
  patterns:
    - "Caller builds the GenerationConfig; the synthesis path is engine-agnostic (RESEARCH Pattern 3)"
    - "Lazy load inside spawn_blocking; std::sync::MutexGuard taken only inside the closure"
    - "Backend mirrors the frontend language-capability predicate (RESEARCH Pattern 6)"
    - "Total failure reports an error rather than a zero-count success"
key-files:
  created: []
  modified:
    - "src-tauri/src/lib.rs"
    - "src-tauri/src/commands/tts.rs"
    - "src-tauri/src/tts/streaming.rs"
    - "src-tauri/src/tts/offline.rs"
    - "src-tauri/src/tts/supertonic.rs"
    - "src-tauri/src/tts/engine.rs"
    - "src-tauri/tests/supertonic_spike.rs"
    - ".planning/REQUIREMENTS.md"
    - ".planning/phases/02-engine-management-model-manager/deferred-items.md"
decisions:
  - "The plan's central premise was wrong and is corrected on measurement: omitting extra.lang does NOT return None — Supertonic silently phonemizes as English. The fix is unchanged; the characterisation is not"
  - "The regression test was renamed from the plan's supertonic_missing_lang_produces_no_audio because that name asserts a falsehood; a third test pins the path that genuinely returns None"
  - "num_steps 5 vs 8 changes the waveform but not its length — it carries no latency/duration signal for D-16"
  - "The spike facade is deliberately KEPT while the test_supertonic command is retired"
metrics:
  duration: 17min
  tasks: 3
  files: 9
  completed: 2026-07-25
---

# Phase 2 Plan 06: Lazy Single-Slot Engine Dispatch Summary

Launching the app now loads zero offline engines, both engines reach one `EngineId` dispatcher through one slot, and the bug this plan was written to fix turned out to be a *silently-wrong-language* bug rather than a silent-no-audio one — measured, corrected, and pinned by three real-model tests.

## The user-facing win

**A Cloud-only user now carries zero offline engines.** The Tauri `setup` hook used to eagerly build Kokoro **and** Supertonic in the same block, so on a machine with both models present the app held both from launch before the user touched anything — 02-02 measured that at roughly 590 MB + 230–260 MB. That block is gone (D-09). Offline engines load on first Play, one at a time, and `release_offline_engine` drops the resident one at selection time.

What this does **not** claim: that RSS comes back. 02-02 measured that releasing Supertonic returns ~0 MB (ONNX Runtime's arena allocator does not release on session destroy) and this plan's re-run of the probe reproduces it exactly — 396.1 MB before release, 396.0 MB after. ROADMAP SC #4's amendment stands untouched. This plan's contribution to ENG-05 is the **structural guarantee** (one slot, lazily filled, released on selection) and the **zero-at-launch** win. Neither SC #4 nor ENG-05 is fully satisfied; 02-12 must call `release_offline_engine` and 02-14 still owns D-28's GUI measurement.

## The correction that matters more than the plan expected

The plan, and `02-RESEARCH.md` §Pattern 3, both stated that a missing `extra.lang` makes Supertonic's `generate_with_config` return `None` for every sentence, so the streaming loop's `None => continue` emitted `Finished { total_chunks: 0 }` — a silent no-audio success. I wrote the regression test the plan specified, ran it against the real model, and it **failed**: sentence 0 produced 451,012 bytes.

Measured properly (sherpa-onnx 1.13.4, real Supertonic 3 model, macOS arm64):

| input | no `extra.lang` | `lang="en"` | `lang="ja"` |
|-------|-----------------|-------------|-------------|
| `"今日は良い天気ですね。"` | 318,504 B | 318,504 B | 383,248 B |
| `"안녕하세요, 반갑습니다."` | 407,880 B | — | 417,476 B (`lang="ko"`) |
| `"The sun rose over the quiet harbour."` | 451,012 B | 451,012 B | — |

Omitting `extra.lang` does not fail. The engine falls back to **English** phonemization: Japanese text with no lang is byte-length-identical to the same text rendered with `lang="en"`, and diverges from `lang="ja"`. (Lengths, not bytes — diffusion output is not bit-reproducible, but the phoneme sequence and therefore the duration is deterministic.)

**For a pronunciation app this is worse than the bug as described.** Silence gets reported as a bug. Confidently wrong phonemes get trusted. The fix — `gen_config_for` setting `extra.lang` — is unchanged and still exactly right; only the consequence of skipping it changes, from "no audio" to "wrong audio, undetectably".

**What does return `None`** is an unsupported or unknown lang *value*: verified for `"zh"`, `"th"`, `"xx"` and `""`. That is the ZH/TH path UI-04 covers, and it is what keeps the new total-failure `ChunkEvent::Error` guard justified — the guard is reachable, just via a different door than the plan thought.

**One more measurement, relevant to a later plan:** `num_steps` 5 vs 8 on identical input produces 260,788 bytes either way, with differing content. It is a quality knob with no duration or latency signal, so **D-16's per-engine streaming threshold (02-13) cannot be inferred from it** — that still needs the real in-app measurement the decision calls for.

All of this is logged in `deferred-items.md` under "Found during 02-06" so RESEARCH's Pattern 3 gets corrected before a later plan quotes it.

## What Was Built

**`src-tauri/src/lib.rs`** — the `setup` hook now manages exactly two things: one `Arc<OfflineEngineSlot>` and `PlaybackAbortState`. No `init_engine` call survives (`grep -c 'init_engine' src/lib.rs` → 0). `generate_handler!` gained `release_offline_engine` and lost `test_supertonic`. The `spike` facade is **kept and widened** (`EngineId`, `LoadedEngine`, `OfflineEngineSlot`, `generate_from_slot`, `split_into_sentences`, the two sentence accessors) with its doc comment corrected: the command is retired, the facade is deliberately not, because it is the surface the regression harness for this very refactor depends on.

**`src-tauri/src/commands/tts.rs`** — `gen_config_for(EngineId, sid, lang)` (Supertonic: `extra.lang` + `num_steps: 8`; Kokoro: neither; Google: `unreachable!`), `validate_language` mirroring the frontend capability predicate in Rust, `ensure_offline_engine` doing the lazy load with the `MutexGuard` taken only inside `spawn_blocking`, and `release_offline_engine` which sets the abort flag **before** releasing so the release path never coordinates with a live generation loop (D-12). `synthesize` is a real `match` on `EngineId` — the last `engine == "offline"` string comparison in the tree is gone. Both commands take a bare `lang` alongside Google's `language_code`, because `cmn-CN` does not split to `zh`.

**`src-tauri/src/tts/streaming.rs`** — `synthesize_streaming_audio` takes a caller-built `GenerationConfig` and the slot. Nothing in the file constructs a config any more. The loop counts failures (both `None` and empty-samples) and, if `chunk_index == 0 && failed > 0`, emits `ChunkEvent::Error` and returns instead of `Finished { total_chunks: 0 }`. `#[allow(dead_code)]` came off the `Error` variant. `split_into_sentences`, the 300/250/300 ms punctuation gaps and all 7 existing tests are untouched; `SentenceChunk` is now `pub` with **still-private fields** plus `sentence_text` / `sentence_silence_ms` accessors, so field visibility was never widened.

**`src-tauri/src/tts/engine.rs`** — `generate_from_slot(text, gen_config, slot)`, the former `generate_offline_audio` with the state type swapped. All four error strings preserved verbatim (`useTts.ts` substring-matches them), sample rate read off the result, poisoned lock recovered.

**`src-tauri/src/tts/supertonic.rs`** — `init_supertonic_tts_from_dir` is the new bare-`OfflineTts` core holding the whole construction body; `init_engine_from_dir` is a wrapper over it. Deleted: `init_engine(&AppHandle)`, `get_supertonic_model_dir`, and the three `tauri::State` command wrappers. Kept: `SupertonicEngineState`, `synth_once`, all constants, all three `*_with_engine` cores, `TestSupertonicResult` — both spike harnesses depend on every one.

**`src-tauri/src/tts/offline.rs`** — `TtsEngineState`, its `impl`, `init_engine(&AppHandle)` and `generate_offline_audio` deleted, along with the imports they held alive (`Arc`, `Mutex`, `GenerationConfig`, `spawn_blocking`, `normalize_numbers`). 89 lines out, 5 in.

## Verification

| Check | Result |
|-------|--------|
| `cargo build` | exits 0 |
| `cargo test` (all 5 binaries) | **111 passed, 0 failed, 2 ignored** in lib; all integration binaries compile |
| `cargo test --lib gen_config_for` | 4 passed |
| `cargo test --test supertonic_spike -- --ignored --skip listen_check` | **8 passed, 0 failed** against the real model |
| ↳ `coverage_matrix_all_langs` | 70 entries: **70 ok / 0 empty / 0 error** — Phase 1 baseline intact through the refactor |
| ↳ `stress_loop_fifty_calls` | **50/50 ok**, first 814 ms, mean 806.7 ms, max 817 ms |
| ↳ `kokoro_still_works` | sample_rate 24000, 53 speakers, RIFF out |
| ↳ `supertonic_streaming_parity` | 4/4 sentences: 451k / 511k / 465k / 499k bytes, all RIFF |
| ↳ `supertonic_missing_lang_silently_renders_as_english` | fallback confirmed English-shaped |
| ↳ `supertonic_unsupported_lang_value_errors` | `"zh"`/`"th"`/`"xx"`/`""` all error with the frontend-matched copy |
| `cargo test --test supertonic_voices` | compiles, 1 ignored |
| `cargo test --lib rss_probe -- --ignored` | 2 passed; Kokoro loads through the slot path |
| `grep -rc 'engine == "offline"' src/` | 0 matches |
| `grep -c 'init_engine' src/lib.rs` | 0 |
| `git diff -- capabilities/default.json` | empty |
| `git diff -- tauri.conf.json` | empty (Pitfall #3 invariant held) |
| `cargo build` warnings | **26 → 21** |

All 5 `dead_code` warnings 02-02 left in `engine.rs` are gone, exactly as it predicted. The remaining 21 are all `models/*` (02-03's manifest/store + 02-05's downloader), consumed by 02-08.

Must-have truths from the plan frontmatter, all satisfied: zero offline engines at launch; first Play loads and switching releases; Supertonic streaming produces audible per-sentence chunks (4/4, verified); a total-failure synthesis reports an error; and both engines reach the same dispatcher through `EngineId` with no string comparison left.

## Deviations from Plan

### Corrections

**1. [Rule 1 - Bug] The plan's stated failure mode was wrong; the test that pinned it was renamed**

- **Found during:** Task 3, running the plan-specified `supertonic_missing_lang_produces_no_audio`
- **Issue:** The plan (and RESEARCH §Pattern 3) asserted a missing `extra.lang` returns `None`. Measured against the real model, it returns audio — phonemized as English. A test named `..._produces_no_audio` asserting a fallback-to-English would be actively misleading, and this phase already carries one incident of a wrong claim propagating between documents (the OpenRAIL-M license).
- **Fix:** Renamed to `supertonic_missing_lang_silently_renders_as_english` and re-aimed at the verified behaviour (no-lang length == `lang="en"` length, != `lang="ja"` length). Added a third test, `supertonic_unsupported_lang_value_errors`, pinning the path that genuinely returns `None` — which is what keeps the streaming `ChunkEvent::Error` guard justified. Corrected the now-false comments in `streaming.rs` and on `gen_config_for`. Logged in `deferred-items.md` for whoever updates RESEARCH.
- **Files modified:** `tests/supertonic_spike.rs`, `src/tts/streaming.rs`, `src/commands/tts.rs`, `deferred-items.md`
- **Commit:** `36860ca`

### Judgement calls worth surfacing

**Two acceptance criteria could not be met literally.**

- `grep -q 'fn supertonic_missing_lang_produces_no_audio'` fails — the test exists under a truthful name (`supertonic_missing_lang_silently_renders_as_english`). Keeping the specified name would have shipped a test whose name contradicts its own assertions.
- `grep -c 'test_supertonic' src/lib.rs` was specified to return 0; it returns **1**. The single occurrence is inside the `spike` facade doc comment, which Task 2E *explicitly instructed* me to rewrite so it says the command is retired but the facade is kept — that sentence cannot name the retired command without matching the grep. The criterion's intent (no registration, no call site) holds: `grep -rn 'test_supertonic' src/` finds only that comment plus two pre-existing Phase 1 test-function names in `supertonic.rs`. Same class of grep/behaviour conflict 02-02 flagged.

**Task 1 and Task 2 were re-partitioned.** The plan put the `streaming.rs` signature change in Task 1 and the slot plumbing in Task 2, but Rust's type system couples them: changing the signature without `init_supertonic_tts_from_dir`, `ensure_offline_engine` and a managed slot yields a commit that either does not compile or compiles into a broken streaming path. I moved those three pieces forward into Task 1 so **every commit both compiles and works**, and left Task 2 with the `synthesize` dispatch, all deletions, `release_offline_engine`, the `test_supertonic` retirement and the eager-init removal. The headline D-09 win still lands in Task 2. All acceptance criteria from both tasks were verified after Task 2.

**`SupertonicEngineState::uninitialized()` was kept**, though the plan permitted deleting it. It is re-exported through the `spike` facade, so it produces no `dead_code` warning, and deleting it would have meant deleting a passing Phase 1 unit test for no gain.

**Scope held.** No frontend file was touched — 02-07 owns `src/stores/*` and 02-11 owns `src/lib/tauri.ts` + `useTts.ts`. As the plan's scope guard anticipated, the frontend is now calling `synthesize`/`synthesize_streaming` with the old argument sets and will be broken until 02-11 lands; that is expected and is why 02-11 depends on this plan.

### Handed forward

- **02-11 must update both call sites** — `synthesize` gained `app`/`lang`/`slot` and dropped `offline_state`; `synthesize_streaming` gained `app`/`lang`/`engine`/`slot`. It also inherits a now-live error-copy drift: `init_kokoro_from_dir` returns `Missing Kokoro model file: <path>` where `useTts.ts:150-156` matches `"model not found"` / `"reinstalled"`. 02-02 flagged this as theoretical because `init_engine` only ran in the `setup` hook; loading is lazy now, so the error reaches the webview. Logged in `deferred-items.md`.
- **02-12 must call `release_offline_engine`** at selection time for *every* engine including Google, or D-11's structural guarantee is only half-wired.
- **02-13 must measure D-16's threshold in the running app.** `num_steps` gives no duration signal, so there is nothing here to infer it from.

## Known Stubs

None. Every function has a real body. The 10 `#[ignore]`d tests in `supertonic_spike.rs` are gated on model files being present, not stubbed — 8 of them were run against the real model for this plan and all passed.

## Commits

| Commit | Description |
|--------|-------------|
| `93402c9` | test(02-06): failing tests for the per-engine `gen_config_for` |
| `4a300fb` | feat(02-06): per-engine `GenerationConfig` and honest failure reporting |
| `6f7457f` | refactor(02-06): zero engines at launch, single-slot `EngineId` dispatch, release command |
| `36860ca` | test(02-06): ENG-04 streaming parity, and correct the missing-lang premise |

## Self-Check: PASSED

All 10 claimed files exist on disk. All 4 claimed commit hashes resolve in `git log`.
