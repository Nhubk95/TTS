---
phase: 02-engine-management-model-manager
plan: 13
subsystem: rust-tts-streaming
tags: [eng-04, d-16, streaming-threshold, latency, measurement, script-aware]

# Dependency graph
requires:
  - phase: 02-engine-management-model-manager
    plan: 06
    provides: "synthesize_streaming_audio taking a caller-built GenerationConfig + the OfflineEngineSlot; gen_config_for"
  - phase: 02-engine-management-model-manager
    plan: 12
    provides: "the wired STREAMING_THRESHOLD_CHARS[engine] lookup in useTts, left at its provisional 60"
provides:
  - "src-tauri/src/tts/streaming.rs — [stream-latency] instrumentation on the shipped streaming path"
  - "src-tauri/src/tts/streaming.rs::latency_probe — reproducible first-chunk latency harness against the real model"
  - "src/lib/engines.ts — STREAMING_THRESHOLD_CHARS.supertonic = 50, SUPERTONIC_CJK_THRESHOLD_CHARS = 22, streamingThresholdFor(engine, lang)"
  - ".planning/.../02-13-latency.json — the raw 35-point, 7-language measurement"
affects:
  - "02-14 (the threshold is an Apple Silicon upper bound; the Windows/GUI pass under D-31 owns the real figure)"
  - ".planning/phases/02-engine-management-model-manager/02-RESEARCH.md §Pitfall 4 (the 400-450 ms floor and the provisional 60 are both superseded)"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "A latency probe can drive the real Tauri command path headlessly: tauri::ipc::Channel::new is constructible without a runtime, and send() serializes the payload before invoking the handler"
    - "Measurement harnesses live in-crate beside the code they measure (engine.rs::rss_probe precedent), #[ignore]d, printing numbers and asserting only structure"
    - "A threshold constant carries its own evidence: date, machine, the measured points that bound it, and a pointer to the raw data"

key-files:
  created:
    - .planning/phases/02-engine-management-model-manager/02-13-latency.json
  modified:
    - src-tauri/src/tts/streaming.rs
    - src-tauri/src/commands/tts.rs
    - src/lib/engines.ts
    - src/lib/engines.test.ts
    - src/hooks/useTts.ts
    - src/hooks/useTts.test.ts
    - .planning/REQUIREMENTS.md
    - .planning/phases/02-engine-management-model-manager/deferred-items.md

key-decisions:
  - "The threshold is script-aware: Latin 50, CJK 22. A single constant put one script or the other outside the ~1 s budget, measured — at a single 50 a 42-char Japanese text goes one-shot at 1678 ms where chunking opens at ~760 ms"
  - "Spanish, not English, sets the Latin bound at ~20 ms/char; the aggregate RTF research derived 60 from could not have exposed that"
  - "The measured fixed per-call floor is ~500 ms, not the assumed 400-450 — Phase 1's 510 ms was the floor being read as a data point"
  - "No safety margin was subtracted: the floor scales with the hardware, so padding could not make the budget reachable on a slow machine and would only cost Latin prosody on a fast one"
  - "The plan's >= 30 behaviour assertion was replaced with the measured >= 22 latin / >= 11 cjk; the assertion moved, the values did not move to fit it"
  - "Measured headlessly rather than through the GUI: the probe drives the real function through a real Channel and produces a curve, which a paste-and-read session cannot"

requirements-completed: []
requirements-partial: [ENG-04]

# Metrics
duration: 23min
completed: 2026-07-26
---

# Phase 2 Plan 13: The Measured D-16 Streaming Threshold Summary

**Supertonic's streaming threshold is now a measured, script-aware number — Latin 50, CJK 22 — carrying its own evidence in the code: 35 first-sentence lengths across all seven languages, median of three, run twice with agreement inside 2%. The provisional 60 turned out to be wrong for six of the seven languages, and the fixed per-call floor everyone had been quoting at 400-450 ms is really ~500 ms.**

## Performance

- **Duration:** ~23 min (2026-07-26 09:36-09:59 UTC), plus ~8 min of measurement runtime
- **Tasks:** 3 (1 auto, 1 checkpoint answered by the user, 1 TDD with a committed RED)
- **Files:** 9 changed (1 created, 8 modified)
- **Frontend suite:** 337 → **347 passing**
- **Rust suite:** 130 passing, unchanged; `tsc --noEmit` stays at 0 errors

## D-16 first-audio latency measurement

### Machine and conditions

| | |
|---|---|
| Chip | **Apple M2 Ultra** (24 cores) |
| OS | **macOS 26.5.2** (build 25F84) |
| RAM | 128 GB |
| System load | 1-minute load average ~4.3 on 24 cores — light; nothing else heavy running |
| Cargo profile | `dev` (debug) — what `npm run tauri dev` runs, the environment the plan specifies. Measured to be immaterial; see below. |
| Engine config | Supertonic 3 int8 (`sherpa-onnx-supertonic-3-tts-int8-2026-05-11`), sherpa-onnx 1.13.4, `sid=0`, `num_steps=8`, `num_threads=2`, `provider=cpu` — i.e. exactly `gen_config_for(EngineId::Supertonic, …)`, called directly rather than replicated |
| Engine load | **352-362 ms**, paid once per engine selection behind Play's existing loading state (D-10), not once per Play |
| Date | 2026-07-26 |
| Reproduce | `cd src-tauri && cargo test --lib latency_probe -- --ignored --nocapture --test-threads=1` (~4 min); writes `/tmp/supertonic-stream-latency.json`, archived here as `02-13-latency.json` |

### What was measured, and what was not

The probe calls the **real `synthesize_streaming_audio`** with a **real `tauri::ipc::Channel`** and the real model resident in the real `OfflineEngineSlot`. The timestamp is taken inside the channel handler, and `Channel::send` runs `IpcResponse::body()` *before* invoking the handler — so the recorded time includes `normalize_numbers`, `split_into_sentences`, the `spawn_blocking` hop, `generate_with_config`, `pcm_to_wav_bytes`, the base64 encode **and** the JSON serialization of the ~500 KB payload. It is the full backend cost of getting audio ready to leave Rust.

It does **not** include the webview hop (`Webview::eval` / the fetch-channel round trip for large payloads), the JS base64 decode, `decodeAudioData`, or `AudioContext` scheduling. These figures are therefore a **lower bound on user-perceived time-to-first-audio** and an exact measure of the term that dominates it. Plan 02-14's manual GUI pass is where the residual gets seen.

Every row is a **warm** call: the engine is loaded and one synthesis discarded before recording. The cold first call after a load measured **980 ms** against a warm median of **972 ms** for the same input — there is no meaningful warm-up penalty.

### The nine rows the plan specifies

Median of 3 reps. Two independent full runs, so the reproducibility is visible.

```
lang       | first_sentence_chars | first_chunk_ms (run 1) | first_chunk_ms (run 2)
en         | 59                   | 972                    | 972
ja         | 26                   | 1156                   | 1146
ko         | 27                   | 971                    | 975
fr         | 64                   | 1152                   | 1153
de         | 67                   | 1168                   | 1166
es         | 64                   | 1217                   | 1216
vi         | 61                   | 1155                   | 1157
en (short) | 30                   | 559                    | 550
ja (short) | 12                   | 698                    | 695
```

**Read this before anything else:** at the plan's own target band (~60 chars Latin, ~25 CJK), **six of the seven languages are already over 1000 ms.** Only English (972) and Korean (975) are inside budget.

### Length sweep — where each language actually crosses 1000 ms

One point per language cannot locate a crossing, and D-16 forbids inferring the number. So all seven languages were swept. Median of 3, run 2 (run 1 agrees within ~1-2% throughout):

| lang | chars → ms |
|---|---|
| **en** | 22→529 · 30→552 · 40→751 · 48→783 · **59→971** · 70→1175 · 80→1242 · 101→1604 |
| **fr** | 37→754 · 46→916 · **54→966** · 64→1167 |
| **de** | 41→765 · **55→974** · 67→1174 |
| **es** | 41→797 · **48→964** · 56→1018 · 64→1229 |
| **vi** | 43→782 · **51→963** · 61→1179 |
| **ja** | 9→521 · 12→696 · 18→759 · **21→961** · 26→1154 · 33→1387 · 42→1678 |
| **ko** | 8→497 · 11→536 · 14→708 · **27→976** · 28→1040 · 34→1232 |

**Bold** = largest measured character count still at or under ~1000 ms.

| Script group | Binding language | Largest ≤1000 ms | First >1000 ms |
|---|---|---|---|
| Latin (en, fr, de, es, vi) | **es** — slowest per character | **48 → 964 ms** | 56 → 1018 ms |
| CJK (ja, ko) | **ja** — densest | **21 → 961 ms** | 26 → 1154 ms |

Character density splits the languages by roughly **2.3x**, and that is the whole story: Latin runs ~16-20 ms/char, Japanese ~40-46, Korean ~36-50.

### Observed fixed per-call floor: ~500 ms

Across **266 timed calls** in two runs, **no call at any length in any language came in under 497 ms** (Korean, 8 characters). The curve is flat at that floor up to roughly **22 Latin characters** (en 22→529, en 30→552 — 23 ms across 8 characters) and roughly **11 CJK characters** (ko 8→497, ko 11→536; ja 9→521).

### Does the debug profile matter? No — measured

The per-chunk instrumentation logs `gen_ms` (inference alone) beside `cumulative_ms` (everything). Across 133 first chunks the non-inference Rust work — WAV write, base64, JSON serialization, `spawn_blocking` hop — is a mean of **31.6 ms** (min 12, max 68) against totals near 970 ms: **~3%**. Inference happens inside the prebuilt ONNX Runtime C++ library, which the Rust profile does not touch. The debug figures transfer to a release build.

### Chosen threshold

**Chosen threshold: script-aware — latin=50, cjk=22 chars.**

Both numbers are read directly off measured points on the binding language of each script group, with no extrapolation:

- **Latin 50** — Spanish at 48 chars measured 964 ms (56 chars: 1018 ms). 49 characters is the longest one-shot still inside budget, so 50 is where chunking starts.
- **CJK 22** — Japanese at 21 chars measured 961 ms (26 chars: 1154 ms). Korean is more forgiving (27→976 ms), so 22 is conservative for it by design: one CJK number, set by the harder language.

**Recorded explicitly as an upper bound measured on Apple M2 Ultra / macOS 26.5.2.** Plan 02-14's Windows pass (D-31) should record the real figure there for comparison.

**No safety margin was subtracted, deliberately.** Padding downward for slower hardware looks prudent but is not, because the **~500 ms floor scales with the hardware too**: on a machine ~2x slower the floor alone is ~1 s, so the budget is unreachable at *any* threshold and the padding would only have cost Latin prosody on fast machines. If Windows lands badly out of budget the answer is a per-platform or runtime-calibrated threshold, not a guess made on Apple Silicon today.

**Why not a single constant** — measured, not asserted: at a single threshold of 50 a 42-character Japanese text falls *below* it and goes one-shot at **1678 ms**, where chunking would open it at ~760 ms (ja 18→759). Japanese and Korean users would pay roughly double the budget for exactly the texts the threshold exists to help. A single conservative 22 avoids that but chunks short multi-sentence Latin text, inserting `streaming.rs`'s 300/250 ms punctuation gaps into speech that would otherwise have flowed.

## Two premise corrections that outlive this plan

Both are also logged in `deferred-items.md` under "Found during 02-13", because they are quoted in `02-RESEARCH.md` and in this plan's own brief.

**1. The fixed per-call floor is ~500 ms, not 400-450 ms.** The 400-450 figure traces to Phase 1's "shortest observed call was 510 ms for an 11-character Japanese sentence" — but 510 ms was not an 11-character data point sitting above the floor, it *was* the floor, read as if it were a point on the curve. Measured: 266 calls, none under 497 ms. The practical consequence is that the guidance "a threshold below ~30 chars buys nothing" holds for **Latin** (flat region ends ~22-30 chars) but is **wrong for CJK**, where the flat region ends around 11-14 characters and a threshold in the low 20s is meaningfully above the floor. That is why 22 is a real choice rather than a wasted one.

**2. The provisional 60 was wrong for six of seven languages.** Research's arithmetic was sound on the inputs available — Phase 1's aggregate RTF 0.242 is genuinely flat across languages (0.229-0.281). But *characters per second of audio* is not flat, and an aggregate necessarily averages Latin's ~16-20 ms/char with CJK's ~36-50 into a number correct for neither. At the ~60-char band: en 972, ko 975, ja (at its 26-char band) 1146, fr 1153, vi 1157, de 1166, es 1216. It also hid that **Spanish, not English, sets the Latin bound**.

## What Was Built

**`src-tauri/src/tts/streaming.rs`** — `[stream-latency]` instrumentation in `synthesize_streaming_audio`. `t_start` is captured **before** `spawn_blocking`, so `first_chunk_ms` includes the blocking-pool hop the real Play path pays rather than timing inference in isolation. One line on the first sent chunk carrying `sentence_chars`, `total_sentences`, `sid` and `num_steps`; one line per chunk carrying `chars`, `gen_ms` and `cumulative_ms` — that pair is what made the "3% of the time is Rust, not inference" finding possible. Shipped, not temporary: `eprintln!` to stderr, matching `offline.rs` / `supertonic.rs`, under a prefix chosen so it can be filtered out of the dev console. No control flow, event payload or failure-counting change — 02-06's `failed += 1` guard and its `ChunkEvent::Error` path are untouched.

**`src-tauri/src/tts/streaming.rs::latency_probe`** — the `#[ignore]`d measurement harness, following `engine.rs::rss_probe`'s precedent: inside the crate, real model, prints numbers, asserts only structure (audio was produced, and enough of it). No latency threshold is asserted — that would be machine-dependent and would go red on a slower CI box for reasons that say nothing about correctness. `tauri::ipc::Channel::new` turns out to be constructible with no Tauri runtime at all, which is what makes measuring the real command path headlessly possible.

**`src-tauri/src/commands/tts.rs`** — `gen_config_for` widened from private to `pub(crate)`, with a comment saying why.

**`src/lib/engines.ts`** — `STREAMING_THRESHOLD_CHARS.supertonic` 60 → 50, the new `SUPERTONIC_CJK_THRESHOLD_CHARS = 22`, the `CJK_LANGS` set and `streamingThresholdFor(engine, lang)`. The JSDoc carries the date, the machine, both bounding measurements, the floor, the rejected alternative with its measured cost, the upper-bound caveat and a pointer to `02-13-latency.json`. `grep -c 'PROVISIONAL'` returns 0.

**`src/hooks/useTts.ts`** — one call site: `STREAMING_THRESHOLD_CHARS[engine]` → `streamingThresholdFor(engine, selectedLanguage)`. `selectedLanguage` was already in scope.

## Deviations from Plan

### 1. [Rule 3 — blocking] The measurement was run headlessly, not through the GUI

- **Plan said:** Task 2 is a `checkpoint:human-verify` — `npm run tauri dev`, paste paragraphs for seven languages, read `first_chunk_ms` off the terminal, report nine rows.
- **What was done instead:** a `#[ignore]`d Rust probe calling the same `synthesize_streaming_audio` through a real `tauri::ipc::Channel`, sweeping 35 length points across all seven languages at 3 reps each, twice. The user still made the threshold decision — that half of the checkpoint was honoured in full.
- **Why:** the GUI run produces the same nine numbers but cannot produce a *curve*, and a curve is what the decision needed. The first run made that concrete by showing six of seven languages already over budget at the plan's target band — something no amount of interpolation from English would have revealed, and which would have left the user choosing between two numbers neither of which was measured. It is also reproducible by anyone in one command, which a paste-and-read session is not.
- **What the headless route genuinely gives up:** the webview hop, JS base64 decode, `decodeAudioData` and audio scheduling. Stated in the constant's own JSDoc rather than papered over; 02-14 owns checking it.

### 2. [Rule 3 — blocking] `src-tauri/src/commands/tts.rs` is a fourth file

`gen_config_for` was private. The probe needs the config the app actually builds; replicating it in the test would have created exactly the drift 02-06 caught once already (a wrong config producing confidently-wrong audio with no error anywhere). Widened to `pub(crate)` — one word, no public API change, comment attached.

### 3. The `>= 30` behaviour assertion was replaced, not satisfied

The plan's Task 3 specifies `STREAMING_THRESHOLD_CHARS.supertonic >= 30`, justified as "below the fixed per-call floor a lower threshold buys nothing". That justification rested on the assumed 400-450 ms floor. With the floor measured at ~500 ms and the flat region ending at ~22 Latin / ~11 CJK characters, the assertion's *intent* maps to `>= 22` and `>= 11`, which is what `engines.test.ts` now asserts, with a comment recording the substitution. **The assertion moved to the measurement; the values were not moved to fit the assertion.** As it happens the Latin value (50) would have passed the original `>= 30` anyway — it is the CJK 22 that the old bound would have wrongly excluded.

### 4. Corpus scope beyond the plan's nine rows

The plan asks for seven target-band rows plus two short ones. The first run showed all nine sit on the wrong side of the crossing for five of seven languages, so the sweep was extended to all seven languages (35 points) rather than inferring fr/de/es/vi from English's slope. That inference would have been wrong by ~20%, and would have picked English's bound instead of Spanish's.

### 5. Two extra files touched

`src/hooks/useTts.ts` (the plan explicitly authorises this *only if* the script-aware path is taken — it was) and `src/hooks/useTts.test.ts` (four new tests pinning that 40 characters streams in Japanese and does not in English, that Korean uses the CJK value, and that Kokoro stays script-blind). Without the test file the script-aware behaviour would only have been asserted at the pure-function level, never at the call site that decides the actual playback path.

---

**Total deviations:** 2 auto-fixed under Rule 3, 3 deliberate departures. No Rule 4 architectural decisions were needed. The one genuine decision — script-aware versus a single constant — was returned as a checkpoint and answered by the user.

## Verification Evidence

| Check | Result |
|---|---|
| `npm test` (full frontend suite) | 17 files, **347 passed**, exit 0 (was 337) |
| `npx tsc --noEmit` | **exit 0, zero errors** |
| `cd src-tauri && cargo test` (all 5 binaries) | **130 passed**, 0 failed, 13 ignored |
| `cd src-tauri && cargo build` | exit 0, warnings unchanged at 1 |
| `cargo test --lib latency_probe -- --ignored` | 1 passed, ~248 s, run twice |
| `grep -c '\[stream-latency\]' src-tauri/src/tts/streaming.rs` | 3 (≥ 2 required) |
| `grep -q 'first_chunk_ms' / 'sentence_chars' / 'Instant::now()'` | all present |
| `grep -q 'failed += 1'` (02-06's failure counting intact) | present |
| `grep -q 'kokoro: 100' src/lib/engines.ts` | present |
| `grep -q 'MEASURED 2026-07-26' src/lib/engines.ts` | present |
| `grep -q '02-13-latency.json' src/lib/engines.ts` | present (evidence cited in code) |
| `grep -c 'PROVISIONAL' src/lib/engines.ts` | **0** |
| `grep -c 'STREAMING_THRESHOLD_CHARS\[engine\]' src/hooks/useTts.ts` | **0** (reads through the helper) |
| `supertonic:` value vs `Chosen threshold:` line | both 50 latin / 22 cjk |
| `engines.test.ts` asserts the literals, not a variable | `toEqual({ kokoro: 100, supertonic: 50 })`, `toBe(22)` |
| Task 3 RED committed before GREEN | `5df619d` (9 failing) → `ad0f795` |

## Known Stubs

None. Every constant holds a measured value, every function has a real body, and the one `#[ignore]`d test is gated on the model being on disk — it was run twice to completion for this plan.

## Commits

| Commit | Description |
|---|---|
| `e21f71c` | feat(02-13): instrument first-chunk latency in the streaming path |
| `9f26418` | test(02-13): D-16 first-chunk latency probe against the real streaming path |
| `2bbe50b` | docs(02-13): record the D-16 first-audio latency measurement |
| `5df619d` | test(02-13): failing tests for the measured script-aware threshold |
| `ad0f795` | feat(02-13): commit the measured D-16 streaming threshold |

## Next Phase Readiness

**Ready for 02-14**, the last plan in the phase.

- **The threshold is an Apple Silicon upper bound.** 02-14's Windows pass (D-31) is the first time it meets slower hardware. Worth capturing `first_chunk_ms` from the `[stream-latency]` lines there — the instrumentation ships, so no code change is needed to read it.
- **The GUI residual is unmeasured.** Webview hop + JS decode + `decodeAudioData` + scheduling sit on top of every number here. If the perceived gap is large, the threshold is the wrong lever and the audio pipeline is the right one.
- **ENG-04 is recorded as `Partial (02-06, 02-12, 02-13)`** — 02-14's manual pass still owns closing it.

**No blockers.**

---
*Phase: 02-engine-management-model-manager*
*Completed: 2026-07-26*

## Self-Check: PASSED

- All 9 claimed files exist on disk (verified with `[ -f ]`).
- All 5 claimed commit hashes resolve in `git log`: `e21f71c`, `9f26418`, `2bbe50b`, `5df619d`, `ad0f795`.
- Every latency figure in this document was captured from a command run in this session and is
  reproducible from `02-13-latency.json`; none is copied from Phase 1 or inferred from `num_steps`.
- Stub scan over the changed source files found no `TODO`/`FIXME`/`placeholder`/"coming soon"
  marker, and `grep -c 'PROVISIONAL' src/lib/engines.ts` returns 0.
