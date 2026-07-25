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
verified: 2026-07-25T04:52:16Z
verifier: gsd-verifier (independent, post-execution)
status: gaps_found
score: 6/7 must-have truths fully verified (1 partial)
gaps:
  - truth: "Supertonic synthesizes audible audio on macOS with no network calls during synthesis"
    status: partial
    reason: "Audibility is human-confirmed and the on-device path is confirmed by code inspection, but the 'no network calls' clause was never observed under a physically-disconnected run. REQUIREMENTS.md nonetheless marks ENG-03 [x] Complete, which reads stronger than the evidence behind it."
    artifacts:
      - path: ".planning/REQUIREMENTS.md"
        issue: "ENG-03 checkbox is [x] Complete while its own inline annotation admits the defining clause is satisfied-by-construction only"
    missing:
      - "Run `cargo test --test supertonic_spike listen_check -- --ignored` (or the coverage matrix) with the network physically disabled / in a firewalled CI job, and record the result"
      - "Until then, either downgrade ENG-03 to Partial in the traceability table or make the checkbox's caveat unmissable"
  - truth: "Phase 1's recorded findings are accurate enough for Phases 2-4 to build on"
    status: failed
    reason: "The LICENSE shipped inside the model tarball is the MIT license for Supertone's sample code (20 lines, 'Copyright (c) 2025 Supertone Inc.'), NOT the OpenRAIL-M model license. The model's own README explicitly separates the two. The report, SUMMARY and STATE all record it as OpenRAIL-M and instruct Phase 4 to source LIC-01 from the AppData model directory, which would ship the wrong license text for a legal-compliance requirement."
    artifacts:
      - path: ".planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md"
        issue: "'Bonus finding: OpenRAIL-M license already on disk' - corrected in place by this verification"
      - path: ".planning/phases/01-supertonic-integration-spike/01-01-SUMMARY.md"
        issue: "Lines ~81 and ~187 still claim the OpenRAIL-M LICENSE ships inside the tarball"
      - path: ".planning/STATE.md"
        issue: "Accumulated Context carries '[Phase 01]: OpenRAIL-M LICENSE ships inside the model tarball - Phase 4 LIC-01 can source it from AppData'"
    missing:
      - "Correct the claim in 01-01-SUMMARY.md and STATE.md to: the tarball ships MIT (sample-code) LICENSE; the OpenRAIL-M model license must be fetched from https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE"
      - "Carry the corrected fact into Phase 4 LIC-01 so the bundled `resources/licenses/supertonic-MODEL-LICENSE` is the OpenRAIL-M text, not MIT"
human_verification:
  - test: "Run the spike (or listen_check) with Wi-Fi off / in a network-isolated container"
    expected: "Synthesis still succeeds - closes ENG-03's 'no network calls' clause empirically"
    why_human: "Requires controlling the machine's network state; cannot be asserted from the codebase"
  - test: "Launch the GUI app with the Supertonic model present and record RSS with both engines resident"
    expected: "A real GUI-app memory figure for ENG-05 sizing (test-process RSS is 271-294 MB per engine)"
    why_human: "Requires running the Tauri app and observing process memory"
    deferred_to: "Phase 2 (accepted deferral)"
  - test: "Play Kokoro audio through the existing app UI after the sherpa-onnx 1.13.4 bump"
    expected: "Playback unchanged - closes the regression gate above the engine boundary"
    why_human: "UI playback path cannot be exercised headlessly"
    deferred_to: "Phase 2 (accepted deferral)"
---

# Phase 1 — sherpa-onnx Supertonic 3 Integration Spike: Verification

> **Scope reduction (per CONTEXT D-04):** macOS-only for Phase 1. Windows + Linux
> verification deferred to Phase 2. ROADMAP SC #1 read accordingly.

> **Independent verification (gsd-verifier, 2026-07-25):** this report was checked
> against the codebase and the raw evidence rather than accepted as written. Every
> quantitative claim below reproduces (three spike tests were re-run from scratch);
> the executor's disclosures are accurate and not overstated. Two corrections were
> found and are recorded in **"Independent Verification"** at the end of this
> document - one of them (the model tarball's LICENSE is **MIT**, not OpenRAIL-M)
> is corrected in place below because Phase 4 would otherwise inherit it.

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

### Bonus finding (CORRECTED): the on-disk LICENSE is MIT, not OpenRAIL-M

> **Corrected by independent verification, 2026-07-25.** The original text of this
> section claimed the extracted `LICENSE` was "the OpenRAIL-M text Phase 4 needs for
> LIC-01" and recommended sourcing the bundled license from the AppData model
> directory. **That is wrong and is corrected here so Phase 4 does not inherit it.**

The tarball does ship `LICENSE` (1.0 KB) and `README.md` (19 KB) inside the extracted
directory. But the `LICENSE` file is the **MIT license for Supertone's sample code**
(20 lines, `Copyright (c) 2025 Supertone Inc.`, standard MIT text). The model's own
`README.md` separates the two explicitly:

```
This project's sample code is released under the MIT License.
The accompanying model is released under the OpenRAIL-M License.
  - https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE
```

**Phase 4 / LIC-01 impact:** the OpenRAIL-M model license is **not** on disk and must
be obtained separately from the Hugging Face URL above. Bundling the tarball's
`LICENSE` as `resources/licenses/supertonic-MODEL-LICENSE` would ship the wrong
license text for a legal-compliance requirement. The MIT file is still worth shipping
as the *sample-code* attribution, but it does not satisfy LIC-01, and Attachment A's
use restrictions (LIC-03) live only in the OpenRAIL-M text.

This correction has not yet been propagated to `01-01-SUMMARY.md` or `STATE.md`,
both of which still carry the OpenRAIL-M claim - see the `gaps` block in this
document's frontmatter.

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

---

# Independent Verification (gsd-verifier)

**Verified:** 2026-07-25T04:52:16Z **Branch:** `gsd/phase-1-supertonic`
**Method:** goal-backward - start from what Phase 1 must deliver, check it against
the codebase and the raw evidence, not against the SUMMARY's description of them.
Three spike tests were re-run from scratch rather than trusting the captured output.

**Phase goal:** prove `sherpa-onnx` can host the Supertonic model in this project on
macOS, and that the integration is safe to build the UI on top of.
**Scope judged:** macOS only, per CONTEXT D-04 (ROADMAP SC #1/#2's "Windows and
Linux" text is superseded).

## Must-Have Truths (from `01-01-PLAN.md` frontmatter)

| # | Truth | Status | Independent evidence |
|---|-------|--------|----------------------|
| 1 | Audible audio on macOS, no network calls during synthesis | **PARTIAL** | Audibility: human-confirmed by the developer (cannot be re-observed by a verifier; accepted). On-device: `supertonic.rs` and the harness contain no HTTP client, no `reqwest`, no socket use - `grep -nE "reqwest\|http\|Client::new\|socket"` over both files returns only the constant `SUPERTONIC_DOWNLOAD_URL` (documentation-only, never called) and its unit test. Model resolves from local AppData; inference is in-process `provider: "cpu"`. **No physically-offline run was performed** - clause stands as satisfied-by-construction. |
| 2 | 50 consecutive calls on one `OfflineTts` instance, no crash/hang/silent | **VERIFIED** | Re-ran `cargo test --test supertonic_spike stress_loop_fifty_calls -- --ignored`: 50/50 ok, `samples=141906` on **every** iteration (independently confirms the identical-output claim, which is not stored in any JSON file), first 737 ms / last 727 ms / mean 725.7 ms / max 755 ms, `final_error: None`. |
| 3 | 10 voices x 7 langs = 70 calls, all non-empty | **VERIFIED** | Recomputed every cell of the coverage table directly from `/tmp/supertonic-coverage.json`: 70 entries, `Counter({'ok': 70})`, sids 0-9 all present, `set(sample_rate) == {44100}`. Per-language mean/min/max/mean-samples and all seven RTFs reproduce **exactly** as printed above; aggregate RTF recomputes to 0.242. |
| 4 | ZH/TH failure mode documented, no panic | **VERIFIED** | Re-ran `unsupported_langs_zh_th`: both return `None` in 0 ms; the `Invalid language: ... Available: en, ko, ja, ar, ...` LOGE reproduces verbatim including the 31-language list; the process survived and completed all assertions. |
| 5 | 44.1 kHz read from each result, not hardcoded | **VERIFIED** | All 70 coverage entries + 50 stress calls report 44100; `sample_rate_read_not_hardcoded` asserts per-call rate == engine-reported rate per language; `synth_once` reads `audio.sample_rate()` at `supertonic.rs:313`. (Grep nuance below.) |
| 6 | Kokoro still works after the sherpa-onnx bump | **VERIFIED (engine level)** | Re-ran `kokoro_still_works`: `sample_rate=24000 num_speakers=53`, 69 160 samples, valid RIFF - matches the report exactly. `cargo test --lib`: **25 passed, 0 failed**. UI playback remains unexercised (disclosed, deferred). |
| 7 | Go/no-go decision written and committed | **VERIFIED** | This document, committed in `a4787a5` + `ef63fb3`; ROADMAP and STATE both record the GO. |

**Score: 6/7 fully verified, 1 partial.**

## Artifacts

| Artifact | Exists | Substantive | Wired | Status |
|----------|--------|-------------|-------|--------|
| `src-tauri/src/tts/supertonic.rs` | yes (703 lines) | yes - real config, real generation, 9 unit tests, no TODO/`todo!()`/`unimplemented!()` | `pub mod supertonic;` in `tts/mod.rs`; used by `commands/tts.rs`, `lib.rs`, `tests/` | **VERIFIED** |
| `src-tauri/tests/supertonic_spike.rs` | yes (449 lines) | yes - 6 `#[ignore]`d tests with real assertions, not smoke prints | drives the same cores the GUI uses via the `spike` facade | **VERIFIED** |
| `src-tauri/src/commands/tts.rs::test_supertonic` | yes | yes - 3-mode match, error branch for unknown mode | registered in `generate_handler!` (`lib.rs:62`) | **VERIFIED** |
| `src-tauri/src/lib.rs` setup wiring | yes | `init_engine` + `.manage(supertonic_state)` with `uninitialized()` fallback | yes | **VERIFIED** (see warning W2) |
| `src-tauri/Cargo.toml` | yes | `sherpa-onnx = "1.13.2"`, resolves **1.13.4** in `Cargo.lock` | build green | **VERIFIED** |
| `01-VERIFICATION.md` | yes | full findings + decision | referenced by ROADMAP/STATE | **VERIFIED** |
| Model payload on disk | yes | all 7 required files present; 145 295 768 bytes = **138.6 MiB / 145.3 MB** - the "~139 MB (145 MB on disk)" figure is accurate | loaded successfully in 3 fresh runs | **VERIFIED** |

## Invariants (checked with `git diff 9e03fa3..HEAD`, not from the report)

| Invariant | Result |
|-----------|--------|
| `offline.rs`, `streaming.rs`, `google.rs`, `normalize.rs`, `types.rs`, `tauri.conf.json` unchanged | **HELD** - 0 diff entries for each of the six files across the entire plan |
| No `ort` / `onnxruntime*` / `ndarray` / `rustfft` dependency | **HELD** - absent from `Cargo.toml` and from `Cargo.lock`'s package list |
| Supertonic never enters `bundle.resources` | **HELD** - `tauri.conf.json` untouched; model loads from AppData |
| Whole-plan file set | Only `Cargo.toml`, `Cargo.lock`, `tts/mod.rs`, `commands/tts.rs`, `lib.rs` modified; `supertonic.rs`, `supertonic_spike.rs`, `01-VERIFICATION.md` created - matches the SUMMARY's declared set exactly, no undeclared source changes |

## Requirements Coverage

| Requirement | Declared status | Verifier assessment |
|-------------|-----------------|---------------------|
| **ENG-03** (on-device, no network calls during synthesis) | `[x]` Complete, annotated "satisfied-by-construction" | **PARTIAL.** On-device half is solid and independently confirmed. The "no network calls" half rests on code inspection only. The correction the executor describes did land for ENG-01, but ENG-03's checkbox reads Complete while its own annotation concedes the key clause is unproven. See gap #1. |
| **ENG-01** (backend half - Supertonic reachable in the Rust dispatcher) | `[ ]` unchecked; traceability table says "Partial - backend reachable via `test_supertonic`; user-facing selector is Phase 2" | **CORRECTION CONFIRMED LANDED.** `git diff` on `.planning/REQUIREMENTS.md` shows `Pending` -> `Partial` with the backend/UI split spelled out, and the checkbox is still `[ ]`. No engine selector exists in the codebase, and none is claimed. Accurate. |
| ENG-02 | `[ ]` with a Phase 1 note ("all 7 synthesize; remains open until exposed in the UI") | Accurate and appropriately conservative - the 70/70 matrix genuinely proves synthesis, and the requirement is about user-facing behavior. |

No orphaned requirements: REQUIREMENTS.md maps only ENG-03 (+ the ENG-01 backend half) to Phase 1, and both are addressed.

## Deviations - recorded, not normalized

| Deviation | Verifier check |
|-----------|----------------|
| (a) Spike exercised headlessly via `cargo test` instead of the D-09 devtools console | **Documented as a deviation** in SUMMARY §Deviations #1, in this report's "Deviation: how the spike was actually exercised (D-09)" section, and in the ROADMAP plan line. Verified the traded-away artifact still exists: `test_supertonic` is implemented in `commands/tts.rs` and registered in `generate_handler!` at `lib.rs:62`, and both paths call the same `run_*_with_engine` cores (`run_coverage_matrix` is a 1-line delegation). The trade-off (lost human ear on all 70 calls) is stated, not buried. |
| (b) `listen_check` writes/plays/deletes a temp WAV despite D-08 | **Documented as a user-approved deviation** in both SUMMARY #3 and this report's "Approved Deviation: D-08 and the listen check". Code matches the description: `std::fs::write` -> `afplay` -> `std::fs::remove_file`, no retained corpus. Minor caveat below (W6). |

## Corrections and Additions

**C1 - MAJOR (documentation, Phase 4 impact): the on-disk LICENSE is MIT, not
OpenRAIL-M.** Verified by reading the file: 20 lines of standard MIT text,
`Copyright (c) 2025 Supertone Inc.`. The model's `README.md` states the model weights
are OpenRAIL-M and links to Hugging Face. Corrected in place above; **still
uncorrected in `01-01-SUMMARY.md` and `STATE.md`** - see gap #2. This is the only
finding in the report that is factually wrong, and it happens to feed a
legal-compliance requirement, so it is worth the fix even though it changes nothing
about the go/no-go.

**W2 - NEW (not disclosed anywhere): the setup hook now loads Supertonic eagerly on
every app launch.** `lib.rs` initializes Kokoro *and* Supertonic in the same `setup`
block, so on any machine where the model is present the GUI holds **two** engines
resident from startup - roughly +280 MB before the user does anything. This is
plan-conformant (the `.manage(supertonic_state)` wiring was an explicit must-have
key-link) and harmless for end users today, because without the model `init_engine`
fails and falls back to `uninitialized()` with a warning. But it is in direct tension
with ENG-05's single-active-engine policy, and it is *also* the reason the missing
GUI-RSS number matters more than the report implies: the app as currently wired would
show the worst case. Phase 2 must make both engines lazy/single-active before this
ships. Recording it here because neither the SUMMARY nor the report mentions it.

**W3 - imprecise claim:** the report states `grep -n '44100' src-tauri/src/tts/supertonic.rs`
"returns exactly one hit in runtime code". The grep actually returns **three** lines -
`248` (the runtime diagnostic warn) plus `683` and `693`, which are literal fixtures
inside `#[cfg(test)] mod tests`. The substantive claim (no hardcoded rate on any real
code path) is correct; the phrasing invites a reader to run the grep and see a
mismatch.

**W4 - the memory figure is a range, not a point.** Three separate loads observed:
271.3 MB (executor's run), 281.7 MB and 293.6 MB (this verification's two re-runs),
all from ~11.8-11.9 MB baselines. Phase 2 should budget **~270-295 MB per resident
Supertonic engine**, not 271 MB.

**W5 - evidence durability.** Several load-bearing numbers in this report exist only
in a console transcript, not in the three persisted JSON files: per-iteration
`samples_len` (the "byte-identical 141 906" claim - `StressResult` has no such
field), the RSS measurements, the init-count, and the sherpa-onnx LOGE text. The
harness also asserts a latency ceiling but **not** sample-count identity. All four
were independently reproduced during this verification, so they now rest on a
repeatable run rather than a transcript - but if Phase 2 wants them as regression
gates, the harness must persist and assert them. ("Byte-identical" is also loose:
what was observed is an identical *sample count*, not a byte comparison.)

**W6 - `listen_check` cleanup is happy-path only.** `remove_file` runs after
`afplay` returns; a panic in `pcm_to_wav_bytes` or a missing `afplay` leaves the WAV
in the temp dir. D-08's intent still holds in practice (nothing committed, nothing
accrues), but the "deleted in the same test" guarantee is conditional.

**I7 - the executor's own disclosures check out.** Each of the five items flagged in
the task brief was verified to be recorded honestly and *not* quietly closed:
SC #1's no-network gap appears in the frontmatter-adjacent banner, the SC table, the
"Human Verification - Outcome" section, the go/no-go caveats, the SUMMARY's Issues
section, REQUIREMENTS.md's ENG-03 annotation and STATE.md's Blockers - seven places,
none of them softened. GUI-app RSS is labelled "DEFERRED TO PHASE 2" with the reason
(shell in the wrong directory) stated plainly rather than glossed. SC #4's substituted
method is called out in a dedicated note *and* in the ROADMAP outcome block. The
sid -> voice-name mapping and the unverified Kokoro UI path are both carried forward
explicitly. That is a materially more honest self-report than the norm.

## Verdict

**The phase goal is achieved and the go/no-go decision is sound.** sherpa-onnx 1.13.4
demonstrably hosts Supertonic 3 in this codebase on macOS; the load-bearing risk
(Pitfall #2 instance reuse) was independently reproduced as a clean pass; every
invariant held; no forbidden dependency entered the tree; and the code that Phase 2
inherits is real, wired and test-covered rather than stubbed.

**Status is `gaps_found` rather than `passed` for two reasons, neither
architectural:** (1) the OpenRAIL-M/MIT license misidentification is still live in
`01-01-SUMMARY.md` and `STATE.md` and points Phase 4's LIC-01 at the wrong file, and
(2) ENG-03 is ticked Complete in `REQUIREMENTS.md` on the strength of an argument
rather than an observation. Both are documentation-level fixes measured in minutes;
neither blocks starting Phase 2, and the `proceed` decision stands.

*Independently verified: 2026-07-25 - Claude (gsd-verifier)*
