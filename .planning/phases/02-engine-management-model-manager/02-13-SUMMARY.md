---
phase: 02-engine-management-model-manager
plan: 13
status: AWAITING CHECKPOINT — Task 2 of 3 complete, Task 3 blocked on the threshold decision
subsystem: rust-tts-streaming
tags: [eng-04, d-16, streaming-threshold, latency, measurement]
completed: null
---

# Phase 2 Plan 13: D-16 Streaming Threshold — Summary (IN PROGRESS)

> ## ⏸ THIS PLAN IS NOT COMPLETE
>
> Task 1 (instrumentation) and Task 2's **measurement** are done and committed. The
> measurement below is real — two independent full runs, medians of three, agreeing within
> ~1–2% on every row. What is **not** done is Task 2's final line and Task 3: the threshold
> value itself is a product decision the measurement narrows but cannot settle, and the plan
> states it explicitly — *"Do not pick the threshold yourself — it is the user's call."*
>
> `src/lib/engines.ts` still holds the provisional `supertonic: 60`. Nothing in the frontend
> has been touched.

## D-16 first-audio latency measurement

### Machine and conditions

| | |
|---|---|
| Chip | **Apple M2 Ultra** (24 cores) |
| OS | **macOS 26.5.2** (build 25F84) |
| RAM | 128 GB |
| System load | 1-minute load average ~4.3 on 24 cores — light; nothing else heavy running |
| Cargo profile | `dev` (debug). This is what `npm run tauri dev` runs, which is the environment the plan specifies. See "Does the debug profile matter?" below — measured, it does not. |
| Engine config | Supertonic 3 int8 (`sherpa-onnx-supertonic-3-tts-int8-2026-05-11`), sherpa-onnx 1.13.4, `sid=0`, `num_steps=8`, `num_threads=2`, `provider=cpu` — i.e. exactly `gen_config_for(EngineId::Supertonic, …)`, called directly rather than replicated |
| Engine load time | **352–362 ms**, paid once per engine selection behind Play's existing loading state (D-10), not once per Play |
| Date | 2026-07-26 |
| Reproduce | `cd src-tauri && cargo test --lib latency_probe -- --ignored --nocapture --test-threads=1` (~4 min); writes `/tmp/supertonic-stream-latency.json` |

### What was measured, and what was not

The probe calls the **real `synthesize_streaming_audio`** with a **real `tauri::ipc::Channel`**
and the real model resident in the real `OfflineEngineSlot`. The timestamp is taken inside the
channel handler, and `Channel::send` runs `IpcResponse::body()` *before* invoking the handler —
so the recorded time includes `normalize_numbers`, `split_into_sentences`, the `spawn_blocking`
hop, `generate_with_config`, `pcm_to_wav_bytes`, the base64 encode **and** the JSON
serialization of the ~500 KB payload. It is the full backend cost of getting audio ready to
leave Rust.

It does **not** include the webview hop (`Webview::eval` / the fetch-channel round trip for
large payloads), the JS base64 decode, `decodeAudioData`, or `AudioContext` scheduling. So
these figures are a **lower bound on user-perceived time-to-first-audio** and an exact measure
of the term that dominates it. Plan 02-14's manual GUI pass is where the residual gets seen.

Every row is a **warm** call: the engine is loaded and one synthesis is discarded before
recording. The cold first call after a load measured **980 ms** against a warm median of
**972 ms** for the same input — i.e. there is no meaningful warm-up penalty.

### The nine rows the plan specifies

Median of 3 reps. Two independent full runs are shown so the reproducibility is visible.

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

**Read this row before anything else:** at the plan's target band (~60 chars Latin, ~25 CJK),
**six of the seven languages are already over 1000 ms.** Only English (972) and Korean (975)
are inside budget. Research's provisional 60 is too high for every language except English.

### Length sweep — where each language actually crosses 1000 ms

One point per language cannot locate a crossing, and D-16 forbids inferring the number. So all
seven languages were swept. Median of 3, run 2 (run 1 agrees within ~1–2% throughout):

| lang | chars → ms | | | | | | |
|---|---|---|---|---|---|---|---|
| **en** | 22→529 | 30→552 | 40→751 | 48→783 | **59→971** | 70→1175 | 80→1242, 101→1604 |
| **fr** | 37→754 | 46→916 | **54→966** | 64→1167 | | | |
| **de** | 41→765 | **55→974** | 67→1174 | | | | |
| **es** | 41→797 | **48→964** | 56→1018 | 64→1229 | | | |
| **vi** | 43→782 | **51→963** | 61→1179 | | | | |
| **ja** | 9→521 | 12→696 | 18→759 | **21→961** | 26→1154 | 33→1387 | 42→1678 |
| **ko** | 8→497 | 11→536 | 14→708 | **27→976** | 28→1040 | 34→1232 | |

**Bold** = the largest measured character count still at or under ~1000 ms.

| Script group | Binding language | Largest measured ≤1000 ms | First measured >1000 ms |
|---|---|---|---|
| Latin (en, fr, de, es, vi) | **es** (slowest per character) | **48 chars → 964 ms** | 56 chars → 1018 ms |
| CJK (ja, ko) | **ja** (densest) | **21 chars → 961 ms** | 26 chars → 1154 ms |

Character density splits the languages by roughly **2.3×**, which is the whole story: Latin runs
~16–20 ms per character, Japanese ~40–46, Korean ~36–50. Spanish is consistently the slowest
Latin language (~19–20 ms/char against English's ~16), so it, not English, sets the Latin bound.

### Observed fixed per-call floor

**~500 ms.** Across 266 timed calls in two runs, **no call at any length in any language came in
under 497 ms** (Korean, 8 characters). The curve is flat at that floor up to roughly **22 Latin
characters** (en 22→529, en 30→552 — 23 ms across 8 characters) and roughly **11 CJK characters**
(ko 8→497, ko 11→536; ja 9→521).

This revises two numbers the plan and research carried:

- The estimated floor was **400–450 ms**; measured it is **~500 ms**. (Phase 1's "shortest
  observed call 510 ms" was in fact already at the floor, not above it — it was read as an
  11-character data point when it was really the floor itself.)
- "A threshold below ~30 chars buys nothing" holds for **Latin** (flat region ends ~22–30
  chars). For **CJK** the flat region ends around 11–14 characters, so a CJK threshold in the
  low 20s is still above the floor and does buy something.

### Does the debug profile matter?

No, and this is measured rather than assumed. The per-chunk instrumentation logs `gen_ms`
(inference alone) beside `cumulative_ms` (everything). Across 133 first chunks the non-inference
Rust work — WAV write, base64, JSON serialization, `spawn_blocking` hop — is a mean of
**31.6 ms** (min 12, max 68) against totals near 970 ms: **~3%**. Inference happens inside the
prebuilt ONNX Runtime C++ library, which the Rust profile does not touch. A release build would
move these numbers by tens of milliseconds at most, so the debug figures transfer to the shipped
app.

### Chosen threshold

**⏸ PENDING — this is the checkpoint. See "The decision" below.** The constant in
`src/lib/engines.ts` is untouched at its provisional `supertonic: 60`.

---

## The decision this measurement puts in front of you

The threshold governs when text takes the sentence-chunked path instead of one-shot synthesis.
Below it, a text is synthesized whole — so the threshold is exactly **the length at which
one-shot synthesis would breach the ~1 s budget**, which is what the sweep measures.

### Option A — script-aware (recommended)

`latin = 50`, `cjk = 22`.

- Every value is read off a measured point, with no extrapolation on the binding cases: at
  49 characters the slowest Latin language (es, 48→964 ms) is inside budget; at 21 characters
  the densest CJK language (ja, 21→961 ms) is inside budget.
- Costs one small function in `engines.ts` and one changed call site in `useTts.ts`
  (`STREAMING_THRESHOLD_CHARS[engine]` → `streamingThresholdFor(engine, selectedLanguage)`).
  `useTts` already has `selectedLanguage` in hand.
- The plan's `>= 30` floor assertion still passes, because
  `STREAMING_THRESHOLD_CHARS.supertonic` holds the Latin value.

### Option B — one conservative constant

`supertonic = 22` (driven by the CJK bound).

- Simplest to reason about, and no `useTts.ts` change.
- Cost: short **multi-sentence** Latin text gets chunked when one-shot would have been fine —
  which inserts `streaming.rs`'s 300/250 ms punctuation gaps into speech that would otherwise
  have flowed naturally. (A short *single*-sentence text is unaffected: one chunk is one call.)
- It also contradicts the plan's `STREAMING_THRESHOLD_CHARS.supertonic >= 30` behaviour
  assertion. That assertion was derived from the assumed 400–450 ms floor; the measurement
  shows the CJK flat region ends around 11–14 characters, so 22 is genuinely above the floor.
  The assertion would need loosening, not the value.

### Option C — one moderate constant

`supertonic = 50` (driven by the Latin bound).

- No `useTts.ts` change, natural prosody for Latin.
- Cost, measured: a 42-character Japanese text sits just under the threshold, so it goes
  one-shot at **1678 ms**. Chunked it would have opened at ~760 ms (ja 18→759). Japanese and
  Korean users pay roughly double the budget for exactly the texts the threshold exists to help.

### On safety margin — I did not add one, deliberately

An M2 Ultra is near the top of the single-core performance range, and D-31 puts Windows in
scope. Padding the threshold downward on this machine looks prudent but mostly is not, because
the **~500 ms floor scales with the hardware too**: on a machine ~2× slower the floor alone is
~1 s, so the ~1 s budget is unreachable at *any* threshold and the padding would only have cost
Latin prosody on fast machines. The honest move is to set the threshold from the measurement,
label it an upper bound, and let 02-14's Windows manual pass (D-31) record the real figure — if
Windows lands badly out of budget the answer is a per-platform or runtime-calibrated threshold,
not a guess made today on Apple Silicon.

---

## What Was Built (Tasks 1 and 2)

**`src-tauri/src/tts/streaming.rs`** — `[stream-latency]` instrumentation in
`synthesize_streaming_audio`. `t_start` is captured **before** `spawn_blocking`, so
`first_chunk_ms` includes the blocking-pool hop the real Play path pays rather than timing
inference in isolation. One line on the first sent chunk carrying `sentence_chars`,
`total_sentences`, `sid` and `num_steps`; one line per chunk carrying `chars`, `gen_ms` and
`cumulative_ms` — that pair is what made the "3% of the time is Rust, not inference" finding
possible. Shipped, not temporary: `eprintln!` to stderr, matching `offline.rs` / `supertonic.rs`,
under a prefix chosen so it can be filtered out of the dev console. No control flow, event
payload or failure-counting change (02-06's `failed += 1` guard is intact).

**`src-tauri/src/tts/streaming.rs::latency_probe`** — the `#[ignore]`d measurement harness,
following `engine.rs::rss_probe`'s precedent (inside the crate, real model, prints numbers,
asserts nothing machine-dependent). It drives the real streaming function through a real
`tauri::ipc::Channel`, sweeps leading-sentence length across all seven languages, and writes
`/tmp/supertonic-stream-latency.json`.

**`src-tauri/src/commands/tts.rs`** — `gen_config_for` widened from private to `pub(crate)`,
with a comment saying why.

## Deviations from Plan

### 1. [Rule 3 — blocking] The measurement was run headlessly, not through the GUI

- **Plan said:** Task 2 is a `checkpoint:human-verify` — `npm run tauri dev`, paste paragraphs
  for seven languages, read `first_chunk_ms` off the terminal, report nine rows.
- **What was done instead:** a `#[ignore]`d Rust probe that calls the same
  `synthesize_streaming_audio` with a real `tauri::ipc::Channel`, and sweeps 35 length points
  across all seven languages at 3 reps each, twice.
- **Why:** the GUI run produces the same nine numbers but cannot produce a *curve*, and a curve
  is what the decision needs — the first run made that concrete by showing six of seven
  languages already over budget at the plan's target band, which no amount of interpolation
  from English would have revealed. It is also reproducible by anyone, on any machine, in one
  command, which a paste-and-read session is not.
- **What the headless route genuinely gives up:** the webview hop, JS base64 decode,
  `decodeAudioData` and audio scheduling. Stated above rather than papered over, and 02-14's
  manual pass is where it gets checked.

### 2. [Rule 3 — blocking] `src-tauri/src/commands/tts.rs` is a fourth file

`gen_config_for` was private. The probe needs the config the app actually builds; replicating it
in the test would have created exactly the drift 02-06 already caught once (a wrong config
producing confidently-wrong audio with no error anywhere). Widened to `pub(crate)` — one word,
no public API change, comment attached.

### 3. Corpus scope beyond the plan's nine rows

The plan asks for seven target-band rows plus two short ones. The first run made clear that all
nine are on the wrong side of the crossing for five of seven languages, so the sweep was
extended to all seven languages (35 points) rather than inferring fr/de/es/vi from English's
slope. That inference would have been wrong: Spanish is ~20% slower per character than English,
and Spanish — not English — sets the Latin bound.

## Verification Evidence

| Check | Result |
|---|---|
| `grep -c '\[stream-latency\]' src-tauri/src/tts/streaming.rs` | 3 (≥ 2 required) |
| `grep -q 'first_chunk_ms' / 'sentence_chars' / 'Instant::now()'` | all present |
| `grep -q 'failed += 1'` (02-06's failure counting) | present |
| `cd src-tauri && cargo test --lib` | **130 passed**, 0 failed, 3 ignored |
| `cd src-tauri && cargo test` (all 5 binaries) | 130 passed, 0 failed, 13 ignored |
| `cd src-tauri && cargo build` | exits 0, warnings unchanged at 1 |
| `npx tsc --noEmit` | exits 0 |
| `cargo test --lib latency_probe -- --ignored` | 1 passed, ~248 s, twice |

## Commits

| Commit | Description |
|---|---|
| `e21f71c` | feat(02-13): instrument first-chunk latency in the streaming path |
| `9f26418` | test(02-13): D-16 first-chunk latency probe against the real streaming path |

## Known Stubs

`STREAMING_THRESHOLD_CHARS.supertonic` is still the provisional **60**, and its JSDoc still says
`PROVISIONAL`. That is the checkpoint above, not a stub left by accident — and per the
measurement, 60 is the wrong number for every language except English.

---
*Phase: 02-engine-management-model-manager*
*Status: awaiting the D-16 threshold decision*
