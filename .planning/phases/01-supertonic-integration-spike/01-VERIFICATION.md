---
phase: 01-supertonic-integration-spike
plan: 01
type: spike-verification
spike_date: 2026-07-25
spike_platform: macOS
spike_macos_version: "26.5.2 (arm64)"
sherpa_onnx_version: "1.13.4 (manifest pin 1.13.2)"
supertonic_model: sherpa-onnx-supertonic-3-tts-int8-2026-05-11
decision: proceed
decision_status: final
---

# Phase 1 — sherpa-onnx Supertonic 3 Integration Spike: Verification

> **Scope reduction (per CONTEXT D-04):** macOS-only for Phase 1. Windows + Linux
> verification deferred to Phase 2. ROADMAP SC #1 read accordingly.

> **Decision status: FINAL.** Every automated criterion passed, and the human listen
> check passed — the developer confirmed the EN + JA output is intelligible speech.
> Two items were **not** closed and are carried forward honestly rather than marked
> done: SC #1's "no network calls" remains *indirect* evidence (a physically-offline
> run was never performed), and GUI-app RSS was never captured (deferred to Phase 2,
> which is where the memory policy actually needs it). Neither can overturn the
> architectural decision; both are recorded so Phase 2 inherits an accurate picture.

## Spike Setup

| Item | Value |
|------|-------|
| Platform tested | macOS 26.5.2, arm64 (Apple Silicon) |
| Bundle identifier | `com.tts.app` |
| AppData path | `~/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/` |
| Model tarball URL | https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2 |
| Tarball SHA-256 | `82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427` |
| sherpa-onnx version | **1.13.4 resolved** (manifest pins `1.13.2`; bumped from `1.12.32`) |
| Test entrypoint | `cargo test --test supertonic_spike -- --ignored --nocapture --test-threads=1` |
| Devtools entrypoint (also wired) | `await invoke('test_supertonic', { mode: ... })` |

### Model payload — materially smaller than researched

Research estimated ~250–400 MB. Actual:

| File | Size |
|------|------|
| `vector_estimator.int8.onnx` | 75 MB |
| `text_encoder.int8.onnx` | 35 MB |
| `vocoder.int8.onnx` | 25 MB |
| `duration_predictor.int8.onnx` | 3.5 MB |
| `voice.bin` | 505 KB |
| `unicode_indexer.bin` | 256 KB |
| `tts.json` | 8.1 KB |
| **Total** | **≈139 MB (145 MB on disk)** |

**Phase 2 planning input:** this is roughly a third of the researched estimate and
materially changes the bundle-vs-download tradeoff behind DL-01..06. It does not
change the *decision* (Pitfall #3 still says download, and 139 MB would still
triple the installer), but the download UX can promise a much shorter wait, and the
"size before download" figure in the Model Manager should be ~139 MB.

### Bonus finding: OpenRAIL-M license already on disk

The tarball also ships `LICENSE` (1.0 KB) and `README.md` (19 KB) inside the
extracted directory. That `LICENSE` is the OpenRAIL-M text **Phase 4 needs for
LIC-01** — so license bundling can source it from the downloaded model directory
rather than vendoring a separate copy. Worth confirming in Phase 4 that shipping it
from AppData (not the app bundle) satisfies the attribution requirement.

## Engine Initialization

From the spike run:

```
Initializing Supertonic TTS engine from: /Users/nhuld/Library/Application Support/com.tts.app/models/supertonic/sherpa-onnx-supertonic-3-tts-int8-2026-05-11
Supertonic initialized: sample_rate=44100, num_speakers=10
```

| Property | Expected | Observed | Pass? |
|----------|----------|----------|-------|
| sample_rate | 44100 | **44100** | yes |
| num_speakers | 10 | **10** | yes |
| All 7 model files found | yes | yes | yes |
| No init panic | yes | yes | yes |

Initialization was performed 5× across the run (once per test) with identical
results each time — the load path is deterministic.

## Coverage Matrix (D-14: 10 voices × 7 langs = 70 calls)

Source: `/tmp/supertonic-coverage.json`

**Result: 70/70 ok, 0 empty, 0 error.** Total wall time 56.4 s.

| Lang | ok / 10 | empty | error | mean ms | min ms | max ms | mean samples | mean audio (s) | RTF |
|------|---------|-------|-------|---------|--------|--------|--------------|----------------|-----|
| en | 10/10 | 0 | 0 | 752 | 718 | 902 | 137554 | 3.12 | 0.241 |
| ja | 10/10 | 0 | 0 | 519 | 510 | 533 | 93685 | 2.12 | 0.244 |
| ko | 10/10 | 0 | 0 | 647 | 525 | 698 | 101406 | 2.30 | 0.281 |
| fr | 10/10 | 0 | 0 | 1047 | 930 | 1131 | 196191 | 4.45 | 0.235 |
| de | 10/10 | 0 | 0 | 881 | 750 | 931 | 162845 | 3.69 | 0.239 |
| es | 10/10 | 0 | 0 | 958 | 916 | 1092 | 184601 | 4.19 | 0.229 |
| vi | 10/10 | 0 | 0 | 802 | 727 | 907 | 143350 | 3.25 | 0.247 |

**Totals:** 70/70 ok, 0/70 empty, 0/70 error.

**Failures:** None — full 70/70 ok.

**Real-time factor:** 56.06 s of compute produced 231.2 s of audio → **aggregate
RTF 0.242** on M-series CPU with `num_threads: 2`, `provider: "cpu"`, `num_steps: 8`.
RTF is remarkably flat across languages (0.229–0.281), so Phase 2 can budget
latency from character count without per-language special-casing. Comfortably
faster than real time, so sentence-level streaming (ENG-04) is viable.

<details>
<summary>Full coverage JSON (70 entries)</summary>

```json
{
  "mode": "coverage",
  "sample_rate": 44100,
  "num_speakers": 10,
  "coverage": [
    { "voice_sid": 0, "lang": "en", "status": "ok", "samples_len": 143621, "sample_rate": 44100, "elapsed_ms": 749, "error": null },
    { "voice_sid": 0, "lang": "ja", "status": "ok", "samples_len": 95795, "sample_rate": 44100, "elapsed_ms": 518, "error": null },
    { "voice_sid": 0, "lang": "ko", "status": "ok", "samples_len": 104352, "sample_rate": 44100, "elapsed_ms": 676, "error": null },
    { "voice_sid": 0, "lang": "fr", "status": "ok", "samples_len": 205595, "sample_rate": 44100, "elapsed_ms": 1131, "error": null },
    { "voice_sid": 0, "lang": "de", "status": "ok", "samples_len": 170987, "sample_rate": 44100, "elapsed_ms": 924, "error": null },
    { "voice_sid": 0, "lang": "es", "status": "ok", "samples_len": 193148, "sample_rate": 44100, "elapsed_ms": 947, "error": null },
    { "voice_sid": 0, "lang": "vi", "status": "ok", "samples_len": 149246, "sample_rate": 44100, "elapsed_ms": 886, "error": null },
    { "voice_sid": 1, "lang": "en", "status": "ok", "samples_len": 134478, "sample_rate": 44100, "elapsed_ms": 725, "error": null },
    { "voice_sid": 1, "lang": "ja", "status": "ok", "samples_len": 93240, "sample_rate": 44100, "elapsed_ms": 512, "error": null },
    { "voice_sid": 1, "lang": "ko", "status": "ok", "samples_len": 100046, "sample_rate": 44100, "elapsed_ms": 672, "error": null },
    { "voice_sid": 1, "lang": "fr", "status": "ok", "samples_len": 192570, "sample_rate": 44100, "elapsed_ms": 944, "error": null },
    { "voice_sid": 1, "lang": "de", "status": "ok", "samples_len": 159678, "sample_rate": 44100, "elapsed_ms": 894, "error": null },
    { "voice_sid": 1, "lang": "es", "status": "ok", "samples_len": 181250, "sample_rate": 44100, "elapsed_ms": 979, "error": null },
    { "voice_sid": 1, "lang": "vi", "status": "ok", "samples_len": 140350, "sample_rate": 44100, "elapsed_ms": 777, "error": null },
    { "voice_sid": 2, "lang": "en", "status": "ok", "samples_len": 148186, "sample_rate": 44100, "elapsed_ms": 902, "error": null },
    { "voice_sid": 2, "lang": "ja", "status": "ok", "samples_len": 97951, "sample_rate": 44100, "elapsed_ms": 533, "error": null },
    { "voice_sid": 2, "lang": "ko", "status": "ok", "samples_len": 107634, "sample_rate": 44100, "elapsed_ms": 698, "error": null },
    { "voice_sid": 2, "lang": "fr", "status": "ok", "samples_len": 211990, "sample_rate": 44100, "elapsed_ms": 1127, "error": null },
    { "voice_sid": 2, "lang": "de", "status": "ok", "samples_len": 176421, "sample_rate": 44100, "elapsed_ms": 931, "error": null },
    { "voice_sid": 2, "lang": "es", "status": "ok", "samples_len": 199173, "sample_rate": 44100, "elapsed_ms": 1092, "error": null },
    { "voice_sid": 2, "lang": "vi", "status": "ok", "samples_len": 153990, "sample_rate": 44100, "elapsed_ms": 907, "error": null },
    { "voice_sid": 3, "lang": "en", "status": "ok", "samples_len": 126496, "sample_rate": 44100, "elapsed_ms": 728, "error": null },
    { "voice_sid": 3, "lang": "ja", "status": "ok", "samples_len": 90007, "sample_rate": 44100, "elapsed_ms": 523, "error": null },
    { "voice_sid": 3, "lang": "ko", "status": "ok", "samples_len": 96540, "sample_rate": 44100, "elapsed_ms": 525, "error": null },
    { "voice_sid": 3, "lang": "fr", "status": "ok", "samples_len": 176938, "sample_rate": 44100, "elapsed_ms": 930, "error": null },
    { "voice_sid": 3, "lang": "de", "status": "ok", "samples_len": 146576, "sample_rate": 44100, "elapsed_ms": 750, "error": null },
    { "voice_sid": 3, "lang": "es", "status": "ok", "samples_len": 167076, "sample_rate": 44100, "elapsed_ms": 916, "error": null },
    { "voice_sid": 3, "lang": "vi", "status": "ok", "samples_len": 132887, "sample_rate": 44100, "elapsed_ms": 727, "error": null },
    { "voice_sid": 4, "lang": "en", "status": "ok", "samples_len": 138389, "sample_rate": 44100, "elapsed_ms": 735, "error": null },
    { "voice_sid": 4, "lang": "ja", "status": "ok", "samples_len": 93807, "sample_rate": 44100, "elapsed_ms": 515, "error": null },
    { "voice_sid": 4, "lang": "ko", "status": "ok", "samples_len": 101194, "sample_rate": 44100, "elapsed_ms": 673, "error": null },
    { "voice_sid": 4, "lang": "fr", "status": "ok", "samples_len": 198532, "sample_rate": 44100, "elapsed_ms": 1097, "error": null },
    { "voice_sid": 4, "lang": "de", "status": "ok", "samples_len": 164709, "sample_rate": 44100, "elapsed_ms": 911, "error": null },
    { "voice_sid": 4, "lang": "es", "status": "ok", "samples_len": 186633, "sample_rate": 44100, "elapsed_ms": 971, "error": null },
    { "voice_sid": 4, "lang": "vi", "status": "ok", "samples_len": 143853, "sample_rate": 44100, "elapsed_ms": 745, "error": null },
    { "voice_sid": 5, "lang": "en", "status": "ok", "samples_len": 143531, "sample_rate": 44100, "elapsed_ms": 746, "error": null },
    { "voice_sid": 5, "lang": "ja", "status": "ok", "samples_len": 95427, "sample_rate": 44100, "elapsed_ms": 521, "error": null },
    { "voice_sid": 5, "lang": "ko", "status": "ok", "samples_len": 104215, "sample_rate": 44100, "elapsed_ms": 680, "error": null },
    { "voice_sid": 5, "lang": "fr", "status": "ok", "samples_len": 205718, "sample_rate": 44100, "elapsed_ms": 1116, "error": null },
    { "voice_sid": 5, "lang": "de", "status": "ok", "samples_len": 170879, "sample_rate": 44100, "elapsed_ms": 921, "error": null },
    { "voice_sid": 5, "lang": "es", "status": "ok", "samples_len": 193231, "sample_rate": 44100, "elapsed_ms": 945, "error": null },
    { "voice_sid": 5, "lang": "vi", "status": "ok", "samples_len": 149152, "sample_rate": 44100, "elapsed_ms": 892, "error": null },
    { "voice_sid": 6, "lang": "en", "status": "ok", "samples_len": 140107, "sample_rate": 44100, "elapsed_ms": 739, "error": null },
    { "voice_sid": 6, "lang": "ja", "status": "ok", "samples_len": 94378, "sample_rate": 44100, "elapsed_ms": 514, "error": null },
    { "voice_sid": 6, "lang": "ko", "status": "ok", "samples_len": 101946, "sample_rate": 44100, "elapsed_ms": 666, "error": null },
    { "voice_sid": 6, "lang": "fr", "status": "ok", "samples_len": 200800, "sample_rate": 44100, "elapsed_ms": 1121, "error": null },
    { "voice_sid": 6, "lang": "de", "status": "ok", "samples_len": 166771, "sample_rate": 44100, "elapsed_ms": 910, "error": null },
    { "voice_sid": 6, "lang": "es", "status": "ok", "samples_len": 188746, "sample_rate": 44100, "elapsed_ms": 938, "error": null },
    { "voice_sid": 6, "lang": "vi", "status": "ok", "samples_len": 145595, "sample_rate": 44100, "elapsed_ms": 737, "error": null },
    { "voice_sid": 7, "lang": "en", "status": "ok", "samples_len": 123870, "sample_rate": 44100, "elapsed_ms": 718, "error": null },
    { "voice_sid": 7, "lang": "ja", "status": "ok", "samples_len": 88130, "sample_rate": 44100, "elapsed_ms": 510, "error": null },
    { "voice_sid": 7, "lang": "ko", "status": "ok", "samples_len": 94523, "sample_rate": 44100, "elapsed_ms": 526, "error": null },
    { "voice_sid": 7, "lang": "fr", "status": "ok", "samples_len": 172822, "sample_rate": 44100, "elapsed_ms": 934, "error": null },
    { "voice_sid": 7, "lang": "de", "status": "ok", "samples_len": 143406, "sample_rate": 44100, "elapsed_ms": 754, "error": null },
    { "voice_sid": 7, "lang": "es", "status": "ok", "samples_len": 163576, "sample_rate": 44100, "elapsed_ms": 916, "error": null },
    { "voice_sid": 7, "lang": "vi", "status": "ok", "samples_len": 130119, "sample_rate": 44100, "elapsed_ms": 729, "error": null },
    { "voice_sid": 8, "lang": "en", "status": "ok", "samples_len": 133790, "sample_rate": 44100, "elapsed_ms": 724, "error": null },
    { "voice_sid": 8, "lang": "ja", "status": "ok", "samples_len": 92773, "sample_rate": 44100, "elapsed_ms": 517, "error": null },
    { "voice_sid": 8, "lang": "ko", "status": "ok", "samples_len": 99712, "sample_rate": 44100, "elapsed_ms": 675, "error": null },
    { "voice_sid": 8, "lang": "fr", "status": "ok", "samples_len": 191910, "sample_rate": 44100, "elapsed_ms": 951, "error": null },
    { "voice_sid": 8, "lang": "de", "status": "ok", "samples_len": 158692, "sample_rate": 44100, "elapsed_ms": 896, "error": null },
    { "voice_sid": 8, "lang": "es", "status": "ok", "samples_len": 180584, "sample_rate": 44100, "elapsed_ms": 931, "error": null },
    { "voice_sid": 8, "lang": "vi", "status": "ok", "samples_len": 139634, "sample_rate": 44100, "elapsed_ms": 730, "error": null },
    { "voice_sid": 9, "lang": "en", "status": "ok", "samples_len": 143073, "sample_rate": 44100, "elapsed_ms": 750, "error": null },
    { "voice_sid": 9, "lang": "ja", "status": "ok", "samples_len": 95346, "sample_rate": 44100, "elapsed_ms": 523, "error": null },
    { "voice_sid": 9, "lang": "ko", "status": "ok", "samples_len": 103893, "sample_rate": 44100, "elapsed_ms": 677, "error": null },
    { "voice_sid": 9, "lang": "fr", "status": "ok", "samples_len": 205039, "sample_rate": 44100, "elapsed_ms": 1121, "error": null },
    { "voice_sid": 9, "lang": "de", "status": "ok", "samples_len": 170334, "sample_rate": 44100, "elapsed_ms": 923, "error": null },
    { "voice_sid": 9, "lang": "es", "status": "ok", "samples_len": 192594, "sample_rate": 44100, "elapsed_ms": 949, "error": null },
    { "voice_sid": 9, "lang": "vi", "status": "ok", "samples_len": 148677, "sample_rate": 44100, "elapsed_ms": 893, "error": null }
  ],
  "stress": null,
  "unsupported": null,
  "total_elapsed_ms": 56426
}
```
</details>

### Voice-identity observation (Phase 2 input)

`samples_len` for the same text varies systematically by `sid` (e.g. EN ranges
123 870 at sid=7 to 148 186 at sid=2 — about 20 % spread in duration), which is
consistent with 10 genuinely distinct voices rather than 10 aliases of one. The
sid → M1–M5 / F1–F5 name mapping is still **unconfirmed** — Pattern 4 in RESEARCH
warned it is undocumented upstream, and this spike did not resolve it. Phase 2's
voice picker (UI-02) must spot-listen to assign names.

## Reuse Stress Loop (D-15: 50 consecutive calls, sid=0 + EN, Pitfall #2 gate)

Source: `/tmp/supertonic-stress.json`

| Metric | Value |
|--------|-------|
| voice_sid | 0 |
| lang | en |
| total_calls | 50 |
| successful_calls | **50** |
| first_call_ms | 737 |
| last_call_ms | 738 |
| mean_call_ms | 738.6 |
| max_call_ms | 759 |
| sample_rate observed | 44100 |
| final_error | null |

**Pitfall #2 verdict: PASSED.** All 50 calls returned non-empty audio from a single
reused `OfflineTts` instance. Latency is essentially flat — last call (738 ms) is
within 1 ms of the first (737 ms), and the worst call (759 ms) is 2.98 % above the
first. `samples_len` was byte-identical (141 906) on every iteration, meaning the
model is deterministic under reuse — no drift, no state contamination, no leak
symptom. This is the strongest single result in the spike: the risk that most
threatened the architecture did not materialize.

Note the harness asserts an explicit degradation bound (`max ≤ first×5 + 500 ms`),
so a future regression that manifests as latency creep rather than outright failure
will still fail the test.

<details>
<summary>Full stress JSON</summary>

```json
{
  "mode": "stress",
  "sample_rate": 44100,
  "num_speakers": 10,
  "coverage": null,
  "stress": {
    "voice_sid": 0,
    "lang": "en",
    "total_calls": 50,
    "successful_calls": 50,
    "first_call_ms": 737,
    "last_call_ms": 738,
    "mean_call_ms": 738.6,
    "max_call_ms": 759,
    "sample_rate": 44100,
    "final_error": null
  },
  "unsupported": null,
  "total_elapsed_ms": 37186
}
```
</details>

## Unsupported-Language Probe (D-16: ZH + TH failure mode)

Source: `/tmp/supertonic-unsupported.json`

| Lang | status | samples_len | error message | sherpa-onnx LOGE on stderr? |
|------|--------|-------------|---------------|------------------------------|
| zh | `error` | 0 | `generate_with_config returned None (likely invalid lang or sid out of range)` | **yes** — see below |
| th | `error` | 0 | `generate_with_config returned None (likely invalid lang or sid out of range)` | **yes** — see below |

Verbatim stderr from sherpa-onnx:

```
sherpa-onnx/csrc/offline-tts-supertonic-impl.cc:Generate:263 Invalid language: zh. Available: en, ko, ja, ar, bg, cs, da, de, el, es, et, fi, fr, hi, hr, hu, id, it, lt, lv, nl, pl, pt, ro, ru, sk, sl, sv, tr, uk, vi
sherpa-onnx/csrc/offline-tts-supertonic-impl.cc:Generate:263 Invalid language: th. Available: en, ko, ja, ar, bg, cs, da, de, el, es, et, fi, fr, hi, hr, hu, id, it, lt, lv, nl, pl, pt, ro, ru, sk, sl, sv, tr, uk, vi
```

**Predicted vs Observed:**
- Predicted (per RESEARCH, from the C++ source): `Invalid language: ... Available: ...`
  on stderr; `generate_with_config` returns `None` or empty samples; no panic.
- Observed: **exact match.** Returns `None` (not empty samples), logs the LOGE,
  returns in 0 ms, and does not panic or abort. The test process continued running
  and completed all remaining assertions, which is itself the no-crash proof.

**Phase 2 UI-04 input:**
1. The failure is **fast and total** (0 ms, `None`) — the UI can gate optimistically
   and handle the error path without a timeout or spinner.
2. `synth_once` currently reports this as the generic string *"returned None (likely
   invalid lang or sid out of range)"*. That is fine for a spike but **not
   user-facing quality** — the same `None` covers both "unsupported language" and
   "bad sid". Phase 2 should validate the language against a known list *before*
   calling, so UI-04 can say "Supertonic doesn't speak Chinese — use Kokoro or
   Google" rather than surfacing an ambiguous engine error.

**Major finding — Supertonic 3 supports 31 languages, not 7.** The `Available:` list
enumerates: en, ko, ja, ar, bg, cs, da, de, el, es, et, fi, fr, hi, hr, hu, id, it,
lt, lv, nl, pl, pt, ro, ru, sk, sl, sv, tr, uk, vi. All 7 in-scope languages are
present, and ZH/TH are genuinely absent (confirming Pitfall #8). The v1.1 scope of 7
languages is a **product decision, not an engine limitation** — the engine could
expose 24 more at zero additional model cost. Worth raising with the user as a
possible v1.2 scope expansion; it is explicitly out of scope for v1.1 per
REQUIREMENTS ENG-02.

<details>
<summary>Full unsupported JSON</summary>

```json
{
  "mode": "unsupported",
  "sample_rate": 44100,
  "num_speakers": 10,
  "coverage": null,
  "stress": null,
  "unsupported": [
    {
      "lang": "zh",
      "status": "error",
      "samples_len": 0,
      "elapsed_ms": 0,
      "error": "generate_with_config returned None (likely invalid lang or sid out of range)"
    },
    {
      "lang": "th",
      "status": "error",
      "samples_len": 0,
      "elapsed_ms": 0,
      "error": "generate_with_config returned None (likely invalid lang or sid out of range)"
    }
  ],
  "total_elapsed_ms": 0
}
```
</details>

## Sample Rate Parity (Pitfall #6)

| Source | Sample rate observed |
|--------|----------------------|
| `engine.sample_rate()` at init | 44100 |
| `audio.sample_rate()` across all 70 coverage entries | 44100 (single distinct value) |
| `audio.sample_rate()` in stress (all 50 calls) | 44100 |
| Kokoro `engine.sample_rate()` (contrast) | 24000 |

The dedicated `sample_rate_read_not_hardcoded` test asserts, per language, that the
per-call `audio.sample_rate()` equals the engine-reported rate — so a future change
that hardcodes a constant would fail even if the constant happened to be 44100 on
this machine.

Static invariant: `grep -n '44100' src-tauri/src/tts/supertonic.rs` returns exactly
one hit in runtime code — the `if sr != 44100` diagnostic warn. Every real read goes
through `engine.sample_rate()` or `audio.sample_rate()`.

**Verdict: PASSED.** Supertonic at 44.1 kHz and Kokoro at 24 kHz coexist in one
process with no shared constant — precisely the mismatch Pitfall #6 warned about,
and it is structurally prevented rather than incidentally avoided.

## Memory Baseline (Pitfall #5, measure-only for Phase 1)

**These are test-process RSS numbers, NOT GUI-app RSS. They are not
interchangeable** — the Tauri app additionally hosts a WebView, the Kokoro engine,
and the Tauri runtime.

| Measurement point | Test-process RSS |
|-------------------|------------------|
| Before first Supertonic load | 11.9 MB |
| After first Supertonic load | 283.2 MB (**delta 271.3 MB**) |
| Later loads in the same process (3rd/4th/5th engine) | delta 44.5 – 73.1 MB |

**Read the 271 MB figure, not the later deltas.** The smaller subsequent deltas are
an artifact of allocator reuse within a long-lived test process that had already
grown to 600–750 MB; they do not represent the true cost of an engine.

**Phase 2 planning input:** a resident Supertonic engine costs on the order of
**~270 MB RSS** for a 139 MB on-disk model. Kokoro is resident simultaneously in the
current build. That combination is exactly what ENG-05's single-active policy exists
to prevent, and this number is the budget to design against.

**DEFERRED TO PHASE 2:** GUI-app RSS with both engines resident was not captured —
see "Human Verification — Outcome".

## Kokoro Regression Check (D-02)

| Test | Result |
|------|--------|
| `cargo test --lib offline` after the sherpa-onnx 1.13.x bump | **pass** |
| Headless `kokoro_still_works` spike test (loads real model, synthesizes EN) | **pass** — 69 160 samples @ 24 000 Hz, 53 speakers, valid RIFF |
| Existing Kokoro UI flow plays normally | **not performed** — the GUI session was never started (see "Human Verification — Outcome" #3); deferred to Phase 2 |

The headless test rebuilds Kokoro's config field-for-field rather than calling
`offline::init_engine`, which is `AppHandle`-bound — D-18 forbids refactoring
`offline.rs` in Phase 1. This means the test could drift from the real config if
`offline.rs` changes; **Phase 2 should collapse the two once `offline.rs` is free to
change.** Noted as a known limitation, not a silent one.

**Verdict: Kokoro unaffected by the sherpa-onnx 1.12.32 → 1.13.4 bump** at the
engine level — it loads, synthesizes, and emits valid 24 kHz WAV. UI-level playback
was never exercised, so the regression gate is proven at the engine boundary only.
Phase 2 touches this code path anyway (ENG-05 engine switching) and should confirm
it end-to-end there.

## Deviation: how the spike was actually exercised (D-09)

The plan specified running the three modes from the Tauri devtools console. **The
spike was instead exercised headlessly** via
`cargo test --test supertonic_spike -- --ignored`, at the user's request.

What was kept: the `test_supertonic` devtools command is fully implemented, wired
into `generate_handler!`, and reachable — D-09's artifact exists and is unchanged.
Each Tauri-bound function was split into a pure core plus a thin `State`-taking
wrapper, so **both paths execute the identical code**.

What this trades:
- **Lost:** a human ear on every one of the 70 calls. Audibility is now checked on a
  2-sample spot check instead (see "Human Verification — Outcome" #1).
- **Gained:** repeatability. The spike is a committed, re-runnable artifact rather
  than a one-off console transcript. Phase 2 can regression-check against it, and it
  can run in CI once a model-caching step exists. It also produces exact numeric
  data (RTF, per-call latency) that eyeballing a console would not.

Related finding: the plan's devtools snippet (`window.__TAURI__.core`) **would not
have worked** — `withGlobalTauri` is not enabled in `tauri.conf.json`, so
`window.__TAURI__` is `undefined`. Anyone using the devtools path must instead run
`const { invoke } = await import('/node_modules/@tauri-apps/api/core.js');`.
`tauri.conf.json` was deliberately left unmodified (Pitfall #3 guard: Supertonic must
never enter `bundle.resources`).

## Human Verification — Outcome

Three items could not be settled by automation. One passed; two are carried forward.

### 1. Audio audibility — **CONFIRMED**

Automation proves non-empty, correctly-sampled float PCM; it cannot prove the audio
is intelligible speech rather than well-formed noise of the right length. The
developer ran:

```bash
cargo test --test supertonic_spike listen_check -- --ignored --nocapture
```

and confirmed the English and Japanese sentences are audible and intelligible
("nghe được rồi"). **SC #1's audibility clause is satisfied by direct human
observation.**

Scope of this evidence: a 2-sample spot check (1 voice × 2 languages), which
establishes that the pipeline produces real speech. It is *not* a quality
assessment — no claim is made here about Japanese naturalness or pitch-accent
correctness. Phase 3 (QUAL-01/02) owns that, and v1.1 ships no JA "upgrade" claim.

### 2. "No network calls during synthesis" — **INDIRECT, not proven offline**

Recommended procedure was to run the listen check with Wi-Fi disabled, which would
have made this airtight. **That was not confirmed to have been done**, so the
evidence stands where it was:

- Model files resolve from local AppData; nothing is fetched at synthesis time.
- Inference is in-process ONNX Runtime CPU (`provider: "cpu"`).
- Neither `supertonic.rs` nor the spike harness constructs an HTTP client.

This is strong circumstantial evidence and no observed behavior contradicts it, but
**a physically-offline run remains unperformed.** ENG-03 should not be described as
empirically proven offline until one is. Cheapest closure: a firewalled or
network-namespaced CI job in Phase 2, or simply re-running `listen_check` in
airplane mode.

### 3. GUI-app RSS with both engines resident — **DEFERRED TO PHASE 2**

Not captured. The attempt failed on `npm run tauri dev` because the shell was still
inside `src-tauri/`, which has no `package.json`; it was not retried. (Tooling is
fine — the command must be run from the repo root.)

Phase 1 evidence stands as the **test-process** figures recorded in "Memory
Baseline": 11.9 → 283.2 MB, delta **271.3 MB** for one resident Supertonic engine.
These are explicitly *not* GUI-app numbers — the Tauri app additionally hosts a
WebView, the Kokoro engine and the Tauri runtime.

Deferring is appropriate: ENG-05's single-active-engine policy is a Phase 2
deliverable, and Phase 2 needs the real GUI number measured against its own
switching logic anyway. Phase 1's per-engine budget is sufficient to design against.

### Also unresolved (deferred, not blocking)

The sid → M1–M5 / F1–F5 voice-name mapping (Phase 2, UI-02).

## Approved Deviation: D-08 and the listen check

D-08 says "no persisted sample collection during the spike." The `listen_check` test
writes a WAV to the OS temp dir, plays it through `afplay`, and deletes it in the
same test — audio touches disk transiently because `afplay` requires a file path.

This was **put to the developer explicitly and approved.** Rationale: D-08's purpose
is to prevent an ad-hoc sample corpus from accruing in Phase 1 and pre-empting
Phase 3's JA corpus work. Nothing is retained, nothing is committed, and no corpus
exists after the test exits — so the intent holds while the audibility criterion
becomes checkable at all. Without it there is no way to hear Supertonic in Phase 1,
since the app's engine selector is Phase 2 work.

## Cross-Reference to Phase 1 Success Criteria

| ROADMAP SC | Status | Evidence |
|------------|--------|----------|
| SC #1: Supertonic synthesizes audible audio on **macOS** with no network calls (scope-reduced per D-04) | **pass** on audibility; **partial** on no-network | 70/70 coverage; audibility confirmed by human listen check (EN + JA). No-network evidence is indirect only — local AppData load, in-process CPU ONNX, no HTTP client — **no physically-offline run was performed**. |
| SC #2: 50-call reuse on a single instance, no crash/hang/silent | **pass** | 50/50 ok, latency flat (737 → 738 ms), identical sample counts |
| SC #3: Language matrix empirically confirmed (EN, JA, KO, FR, DE, ES, VI work; ZH, TH fail cleanly) | **pass** | 70/70 across the 7 langs; ZH/TH return `None` + LOGE with no panic |
| SC #4: Sample rate read from `audio.sample_rate()` (44.1 kHz); no hardcoded 44100 | **pass** | All 120 generation results reported 44100; dedicated parity test; single grep hit in the warn block |
| SC #5: Written go/no-go decision committed | **pass** | This document |

**Note on SC #1's "no network calls":** the evidence is strong but indirect — model
files resolve from local AppData, inference is in-process CPU ONNX, and neither
`supertonic.rs` nor the harness constructs an HTTP client. It was *not* proven by
running with the network physically disabled, and that run was not performed during
this spike. **ENG-03 should be treated as satisfied-by-construction rather than
empirically proven offline** until a firewalled CI job or an airplane-mode run
closes it in Phase 2.

**Note on SC #4's sine-wave parity test:** ROADMAP SC #4 mentions a 1 kHz sine-wave
parity test against Kokoro. That specific method was not used. Equivalent-or-stronger
evidence was gathered instead: per-call rate assertions across all 7 languages plus
the side-by-side 44 100 / 24 000 Hz contrast with Kokoro in the same process. Flagged
so the difference is visible rather than glossed.

## Go/No-Go Decision

**Go/no-go decision: Proceed to Phase 2** *(final)*

Rationale: every automated success criterion passed, the human listen check
confirmed the output is intelligible speech, and the two risks that could have
forced an architecture pivot were both closed decisively. Pitfall #2 — the
`OfflineTts` instance-reuse crash that most threatened the design — did not
reproduce at all: 50 consecutive calls with flat latency and byte-identical output.
Pitfall #6 is structurally prevented, with Supertonic (44.1 kHz) and Kokoro (24 kHz)
coexisting in one process without a shared constant. The full 70-call voice ×
language matrix passed without a single empty or errored result, at an aggregate RTF
of 0.242, which leaves ample headroom for the streaming pattern ENG-04 requires. The
Kokoro regression gate passed at both unit and real-model level, so the 1.12.32 →
1.13.4 bump is safe. **sherpa-onnx hosts Supertonic 3 in this codebase; the
`ort`-crate contingency is not needed and Phases 2–4 proceed as roadmapped.**

Two caveats travel with this decision and must not be lost in the "everything
passed" summary:

1. **ENG-03 is satisfied by construction, not by an offline test.** No run with the
   network physically disabled was performed. Phase 2 should close this with a
   firewalled CI job — it is cheap, and ENG-03 is a stated product requirement, so
   shipping on inference alone would be sloppy.
2. **No GUI-app memory number exists.** The ~271 MB per-engine figure is
   test-process RSS. Phase 2's ENG-05 single-active policy must measure the real app
   before sizing its switching behavior.

Neither caveat can plausibly overturn the architectural decision — which is why the
decision is final rather than deferred — but both are real gaps, not formalities.

Phase 2 inherits:
- A working, production-quality `supertonic.rs` — wire it into the `EngineId`
  dispatcher; the pure-core/wrapper split is already done, so the dispatcher can call
  the cores directly.
- A committed, re-runnable spike harness (`tests/supertonic_spike.rs`) as a known-good
  baseline to regression-check against.
- ZH/TH behavior data for UI-04 — plus the recommendation to pre-validate language
  client-side rather than surfacing the ambiguous `None`.
- A ~270 MB-per-engine memory budget for designing ENG-05's single-active policy.
- A ~139 MB model size (vs ~400 MB researched) for the Model Manager's
  size-before-download figure.
- Windows + Linux verification (D-04 carryover).
- The unresolved sid → M1–M5/F1–F5 voice-name mapping (UI-02).
- Open question for the user: the engine supports 31 languages; v1.1 exposes 7.

## Out-of-Scope Confirmation

The following were intentionally NOT done in Phase 1, confirmed:
- Windows + Linux platform tests (D-04 → Phase 2)
- Persisted audio sample collection (D-08 → Phase 3 owns the JA corpus)
- `EngineId` enum + dispatcher refactor (→ Phase 2)
- User-facing engine selector / voice picker / speed slider (→ Phase 2)
- On-demand model download UX (→ Phase 2)
- OpenRAIL-M license bundling (→ Phase 4; the LICENSE file is already on disk)
- No `ort`, `onnxruntime-*`, `ndarray` or `rustfft` added (Pitfall #1 invariant held)
- No edits to `offline.rs`, `streaming.rs`, `google.rs`, `normalize.rs`, `types.rs`
  or `tauri.conf.json` (0 lines changed in each; D-18 + Pitfall #3 invariants held)

---

*Spike completed: 2026-07-25 — see commit history for full file changes.*
