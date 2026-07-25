---
phase: 02-engine-management-model-manager
plan: 04
subsystem: supertonic-voice-catalogue
tags: [supertonic, voices, D-17, D-18, UI-02, listen-check]
status: in-progress
---

# Phase 2 Plan 04: Supertonic Voice Identity (D-17 Listen Check) Summary

## D-17 listen-verified sid mapping

**The upstream ordering is INVERTED.** sid 0–4 are **Female**; sid 5–9 are **Male**.

Human listen check run 2026-07-25 against the real Supertonic 3 model via
`cargo test --test supertonic_voices listen_all_ten_sids -- --ignored --nocapture`.
Reported verbatim:

```
sid 0 = Female
sid 1 = Female
sid 2 = Female
sid 3 = Female
sid 4 = Female
sid 5 = Male
sid 6 = Male
sid 7 = Male
sid 8 = Male
sid 9 = Male
```

Verbatim user report (Vietnamese): *"5 giọng đầu là nữ, 5 giọng sau là nam"* — the first five
voices are female, the last five are male.

**Observed split: 5 female / 5 male.** A clean 5/5, so the `Male 1`–`Male 5` / `Female 1`–`Female 5`
naming in UI-SPEC §5 holds without padding or renumbering.

### Ambiguous sids

None. No sid was reported as ambiguous, so no entry carries an `// AMBIGUOUS (D-17)` note.

### Why this is the material finding of the plan

This mapping is the **exact inverse** of the `M1–M5 / F1–F5` ordering Supertone's naming implies.
Phase 1 flagged `sid 0–4 = male` as the tempting default and `02-CONTEXT.md` D-17 explicitly
forbade assuming it. Had the catalogue been derived from that assumption, **all ten gender labels
would have shipped wrong** in a pronunciation-learning app — every voice mislabelled, not a subset.

Recorded here, and in a warning comment above the catalogue in `src/lib/supertonicVoices.ts`, so no
later plan or refactor re-derives the naive order. The `pins the inversion` test in
`src/lib/supertonicVoices.test.ts` fails loudly if the blocks are ever flipped back.

### Resulting catalogue

| Display name | sid | Gender |
| ------------ | --- | ------ |
| Male 1       | 5   | Male   |
| Male 2       | 6   | Male   |
| Male 3       | 7   | Male   |
| Male 4       | 8   | Male   |
| Male 5       | 9   | Male   |
| Female 1     | 0   | Female |
| Female 2     | 1   | Female |
| Female 3     | 2   | Female |
| Female 4     | 3   | Female |
| Female 5     | 4   | Female |

Array order is the male block then the female block (UI-SPEC §5's fixed option order), with `id`
ascending inside each block — numbering follows sid order within a gender.
