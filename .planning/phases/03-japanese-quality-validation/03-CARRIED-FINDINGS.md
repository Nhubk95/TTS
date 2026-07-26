# Phase 3 — Findings carried forward from Phase 2

**Recorded:** 2026-07-26
**Source:** Phase 2 manual verification pass (plan 02-14), user-reported, investigated during execution
**Status:** Input for Phase 3 planning — read before `/gsd:discuss-phase 3`

> Phase 3 owns QUAL-01 (debug-mode A/B harness) and QUAL-02 (documented findings gating the v1.2
> JA-default decision). These findings arrived early, during Phase 2's manual pass, and are recorded
> here so they are not lost in the gap between phases. **They are not Phase 2 defects** — Phase 2
> delivers engine management, not pronunciation quality.

---

## F-01: Supertonic misreads context-dependent kanji — 「ご覧ください」

**Observed by the developer** during the Phase 2 manual pass, comparing three engines on the same input:

| Engine | Result |
|--------|--------|
| Google Cloud | reads 「ご覧ください」 correctly — the baseline |
| Supertonic (this app, sherpa-onnx, int8) | **misreads the kanji** |
| Supertonic (Supertone's official web demo) | **reads it correctly** |
| Kokoro (this app) | cannot read Japanese acceptably at all — see F-02 |

The failure reproduces inside a long paragraph containing the phrase, not only in isolation, so it is
a reading error rather than a short-input edge case.

**Why this matters for QUAL-02:** the milestone's stated driver is "Japanese quality observably better
than Kokoro". This is a concrete case where Supertonic is *worse than a cloud baseline* and worse than
its own vendor demo. It must be in the corpus, and a v1.2 decision to default JA to Supertonic cannot
be made without accounting for it.

### Investigated root cause (Phase 2, evidence-based)

Read from the shipped model's own `tts.json`:

```
text_encoder/n_langs        = 0        text_encoder/lang_emb_dim = 0
vector_field/n_langs        = 0        vector_field/lang_emb_dim = 0
text_embedder/char_emb_dim  = 256
split                       = "opensource-multilingual"
```

1. **The text encoder is character-level with no G2P and no phoneme stage.** `unicode_indexer.bin`
   (262,144 B = 2^18) is a codepoint→index table. The model must have learned kanji readings
   implicitly; 「ご覧」 requires recognising the compound, and character-wise composition gets it wrong.
2. **`n_langs = 0` means this build carries no language embedding.** The `lang` parameter therefore has
   nothing to condition — consistent with the developer's observation that **Supertonic reads Japanese
   text as Japanese regardless of which language is selected in the UI**.
3. **`split = "opensource-multilingual"`** — the open-source release is plausibly *not* the model behind
   Supertone's web demo. This is the leading hypothesis for the demo-vs-app gap and is **unconfirmed**.

**Ruled out with reasoning, not assumed:**
- *int8 quantization* — sherpa-onnx publishes int8 only (no fp32 exists to A/B). But quantization is
  applied to MatMul ops and degrades acoustic fidelity; it does not change which reading a discrete
  codepoint lookup selects. Weak explanation for a wrong reading.
- *Our integration passing a wrong `lang`* — verified in code: `useTts.ts` passes `selectedLanguage`
  (`"ja"`), `gen_config_for` sets `extra.lang`, and `validate_language` would reject an unknown code
  with a clear error rather than producing audio.

### Open question for Phase 3

sherpa-onnx's own published Japanese samples for Supertonic 3 use only high-frequency vocabulary
(世界, 今日, 機械学習, 図書館, 天気予報). **None exercises a context-dependent reading.** So the
upstream samples do not establish kanji accuracy on hard cases, and Phase 3 should not treat them as
evidence of it.

---

## F-02: Kokoro's Japanese goes through espeak-ng, not the reference G2P

The developer reports Kokoro **cannot read Japanese acceptably**. Investigation shows this is
**pre-existing v1.0 behaviour, not a Phase 2 regression** — the voice-resolution path is structurally
identical to v1.0 (`git show dedaa98`), and PROJECT.md already documented "Offline Japanese quality is
C/C- grade" with an amber warning shipped in the UI.

The mechanism:

| | Reference Kokoro stack | This app (sherpa-onnx) |
|---|---|---|
| Japanese G2P | **Misaki** (pyopenjtalk — real dictionary) | **espeak-ng** (`ja_dict`) |
| Lexicons loaded in `offline.rs` | — | `lexicon-us-en.txt` + `lexicon-zh.txt` only |

**The Kokoro model package ships no Japanese lexicon at all** — `find` over
`src-tauri/models/kokoro-multi-lang-v1_0/` returns only `lexicon-zh.txt`, `lexicon-gb-en.txt` and
`lexicon-us-en.txt`. So the accurate statement is not "no Japanese lexicon is loaded" but "none is
available to load": the espeak-ng fallback is **structural, not a configuration oversight**. That
changes the shape of the v1.2 lever below — it is a question of *sourcing* a Japanese lexicon or G2P,
not of wiring up one already on disk.
The five Japanese voices are correct and correctly wired (sid 37–41 = `jf_alpha`, `jf_gongitsune`,
`jf_nezumi`, `jf_tebukuro`, `jm_kumo`); the voice dropdown populates properly. The defect is
phonemization, not voice selection.

> **Latent hazard, ruled out in practice but not structurally — unchanged since v1.0, so not a Phase 2
> defect.** `useTts.ts` resolves `getVoiceFor(engine, lang) ?? lang.defaultVoice`, and `ja.defaultVoice`
> is the *Google* name `"ja-JP-Neural2-B"`. Reaching Rust, `parse().unwrap_or(0)` turns that into
> **sid 0** — an English voice reading Japanese. What prevents it is `VoiceSelector`'s auto-select
> effect writing a valid 37–41 into the store before synthesis is reachable. The populated dropdown is
> therefore genuine evidence against the hypothesis, but the guarantee comes from effect ordering, not
> from the type system. Worth a backlog item: make the offline fallback engine-appropriate rather than
> borrowing a Google voice name.

**Possible v1.2 lever, explicitly out of scope for v1.1:** investigate whether sherpa-onnx can load a
Japanese lexicon or an alternative G2P for Kokoro. This would change the Kokoro side of the A/B
comparison, so Phase 3 should record the espeak-ng dependency alongside its ratings rather than
presenting Kokoro's JA quality as a fixed property of the model.

---

## F-03: Phase 2's `extra.lang` characterization is contradicted and should be re-tested

Plan 02-06 measured that Japanese text with **no** `extra.lang` is byte-length-identical to the same
text with `lang="en"`, and differs from `lang="ja"`. From that it concluded the engine "phonemizes the
text as English", and that wording now appears in `src-tauri/src/commands/tts.rs`, `02-RESEARCH.md`
§Pattern 3, and `02-06-SUMMARY.md`.

**That conclusion goes beyond what was measured.** Identical output length proves the two configurations
produce the same result; it does not establish that the result sounds like English. With `n_langs = 0`
in the shipped model, `lang` has no embedding to condition on, and the developer's observation — that
Supertonic reads Japanese as Japanese under any UI language — contradicts the "renders as English"
reading directly.

The code is unaffected: setting `extra.lang` remains correct against sherpa-onnx's documented API, and
`validate_language` still legitimately guards unsupported language *values* (`zh`, `th`, which genuinely
return `None`). Only the **description** is suspect.

**Decision (user, 2026-07-26):** record the contradiction; do **not** edit the code comments or the
research doc during Phase 2. Phase 3 should settle it with a listen test — same Japanese sentence,
`lang="ja"` vs `lang="en"`, heard side by side — since both sides currently rest on indirect evidence
(byte lengths on one side, one listener's impression on the other).

---

## Suggested additions to Phase 3's test corpus

ROADMAP §Phase 3 already specifies pitch-accent minimal pairs (橋/箸/端) and the Kokoro JA failure cases
(中国人, つまり, ちょっと). Add:

- **「ご覧ください。」** — Supertonic kanji misreading, with Google Cloud and the Supertone web demo as
  the two references that read it correctly
- The same phrase **embedded in a long paragraph**, since the developer confirmed it fails there too
- At least one further context-dependent reading beyond 「ご覧」, to establish whether F-01 is a single
  vocabulary gap or a systematic weakness of character-level modelling
- A `lang="ja"` vs `lang="en"` pair on identical Japanese input, to close F-03

---

*Carried from Phase 2 manual verification, 2026-07-26*
