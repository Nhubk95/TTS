# Phase 2: Engine Management + Model Manager - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in `02-CONTEXT.md` — this log preserves the alternatives considered.

**Date:** 2026-07-25
**Phase:** 02-engine-management-model-manager
**Areas discussed:** First-run download flow, Engine switch & load timing, Voices & language gaps, Labels & model management

---

## Area selection

| Option | Description | Selected |
|--------|-------------|----------|
| First-run download flow | Model Manager location, trigger, usability during download, cancel/resume/error (DL-01..04) | ✓ |
| Engine switch & load timing | When engines load, load-state UI, unload ordering (ENG-05, eager-init fix) | ✓ |
| Voices & language gaps | Voice naming, per-language voice lists, ZH/TH handling (UI-02, UI-04) | ✓ |
| Labels & model management | Selector copy, removal + disk usage home (UI-01, DL-05) | ✓ |

**User's choice:** All four.

---

## First-run download flow

### Q1 — User picks Supertonic with no model on disk. What happens?

| Option | Description | Selected |
|--------|-------------|----------|
| Prompt, then download | Model Manager dialog with size + Download/Cancel; engine unchanged until install succeeds | ✓ |
| Switch + download immediately | Selector flips, download starts unprompted, Play disabled until ready | |
| Disabled until set up in Settings | Greyed selector entry linking to Settings | |

**Notes:** Nothing downloads without an explicit click — safest for metered connections.

### Q2 — What can the user do during the ~139 MB download?

| Option | Description | Selected |
|--------|-------------|----------|
| Keep working, background download | Dismissible progress; Cloud/Kokoro remain usable; indicator shows it's running | ✓ |
| Modal blocks until done or cancelled | Simpler state, freezes the app for minutes | |
| Background, no indicator | Silent until a completion toast | |

### Q3 — Does the app auto-switch when the download finishes?

| Option | Description | Selected |
|--------|-------------|----------|
| Auto-switch + toast | Engine flips to Supertonic, "Supertonic ready" | ✓ |
| Toast only, user re-selects | Never surprises mid-sentence; two clicks | |
| Auto-switch only if selector untouched | Conditional, hard to predict | |

### Q4 — Cancel or quit mid-download: what happens to the partial file?

| Option | Description | Selected |
|--------|-------------|----------|
| Keep partial, auto-resume | HTTP Range resume; button reads "Resume (X of 139 MB)" | ✓ |
| Cancel deletes, crash keeps | Cleaner disk hygiene, re-download on change of mind | |
| Always delete, always restart | Simplest, discards up to 139 MB of transfer | |

### Q5 — SHA-256 mismatch after download completes

| Option | Description | Selected |
|--------|-------------|----------|
| Discard, auto-retry once, then report | One silent clean retry; error + Retry button on second failure | ✓ |
| Discard and report immediately | Predictable bandwidth, more clicks on flaky links | |
| Keep files, warn, let user retry | Risks loading unverified weights | |

**Continue?** → Next area.

---

## Engine switch & load timing

### Q1 — When should an offline engine load into memory?

| Option | Description | Selected |
|--------|-------------|----------|
| Lazy, on first Play | Nothing offline at launch; single-active falls out naturally | ✓ |
| Load on engine selection | Play always instant; browsing the selector costs ~270 MB | |
| Eager at launch for the saved engine | Instant Play, but every launch pays the load | |

### Q2 — What does the user see during that first-Play load?

| Option | Description | Selected |
|--------|-------------|----------|
| Existing loading state, no new UI | Play's loading state just extends | ✓ |
| Named progress "Loading Supertonic…" | More informative, new state + copy | |
| Preload silently after selection | Best-feeling, reintroduces selection cost + concurrency | |

### Q3 — When is a loaded engine released?

| Option | Description | Selected |
|--------|-------------|----------|
| Immediately on selection | Includes switching to Google Cloud; RSS returns to baseline | ✓ |
| Release only when another engine loads | Cloud leaves ~270 MB resident for the session | |
| Release after an idle timeout | Time-dependent, hard to test against ENG-05 | |

### Q4 — Switching engine mid-playback

| Option | Description | Selected |
|--------|-------------|----------|
| Stop playback, then switch | Aborts in-flight streaming via the existing flag, then releases | ✓ |
| Finish current chunk, then switch | Gentler, risks teardown timing bugs | |
| Block the switch until playback ends | No races, but ignores the user's click | |

**Continue?** → More questions.

### Q5 — Model files gone or incomplete (AppData cleaned)

| Option | Description | Selected |
|--------|-------------|----------|
| Check on selection, re-prompt download | Verifies the 7 files first; one download entry point | ✓ |
| Fail at Play with a Re-download action | Fewer FS checks, user hits an avoidable error | |
| Check at launch, mark unavailable | Cost every launch, goes stale mid-session | |

### Q6 — Files present but the engine fails to load

| Option | Description | Selected |
|--------|-------------|----------|
| Error + offer re-download, stay put | Selection stays on Supertonic; no silent move | ✓ |
| Auto-fall back to Kokoro, notify | Play works, but delivers a voice the user didn't choose | |
| Error only, no re-download offer | Makes the user hunt for the fix | |

### Q7 — Streaming threshold for Supertonic (Kokoro uses 100 chars)

| Option | Description | Selected |
|--------|-------------|----------|
| Same 100-char threshold | One constant, one path, easiest parity check | |
| Tune the threshold per engine | Own threshold from measured latency | ✓ |
| Always stream for offline engines | Chunking overhead on single-word lookups | |

**User's choice:** Per-engine — chosen over the recommendation.

### Q7b — How should Supertonic's threshold be set?

| Option | Description | Selected |
|--------|-------------|----------|
| Measure, then pick for ~1s first audio | Named constant beside Kokoro's 100, auditable | ✓ |
| Lower fixed threshold, e.g. 60 chars | No measurement, less confidence | |
| Per-engine config, Claude's discretion | Most flexible, least specified | |

**Continue?** → More questions.

### Q8 — Play pressed while a download is running

| Option | Description | Selected |
|--------|-------------|----------|
| Play on the previous engine | Nothing blocked, nothing queued | ✓ |
| Queue it, play when Supertonic is ready | A silent multi-minute Play reads as broken | |
| Disable Play while downloading | Contradicts the background-download decision | |

### Q9 — How to close ENG-05's GUI RSS measurement

| Option | Description | Selected |
|--------|-------------|----------|
| Manual GUI measurement, documented | Round-trip RSS recorded with method stated | ✓ |
| Automated test asserting a memory ceiling | Permanent gate, but flaky across machines | |
| Both | Most rigorous, most work | |

### Q10 — How to close ENG-03's "no network calls"

| Option | Description | Selected |
|--------|-------------|----------|
| Manual airplane-mode run, documented | Direct observation, no CI infrastructure | ✓ |
| Firewalled CI job | Permanent protection, real setup cost | |
| Leave as satisfied-by-construction | Ships a requirement on inference | |

**Continue?** → Next area.

---

## Voices & language gaps

### Q1 — What does the Supertonic voice dropdown show? (sid → M/F mapping unverified)

| Option | Description | Selected |
|--------|-------------|----------|
| Spot-listen, then "Male 1 / Female 1" | Verified gender order, matches Kokoro's display shape | ✓ |
| Use upstream M1–M5 / F1–F5 verbatim | No listening work, labels could be wrong | |
| Invented friendly names like Kokoro's | Invents identity the engine doesn't claim | |

### Q2 — Same 10 voices for every supported language?

| Option | Description | Selected |
|--------|-------------|----------|
| All 10 for all 7 languages | Matches how the engine works; stable list | ✓ |
| Curate per language after listening | 70 listening checks, drifts into Phase 3 territory | |
| All 10 plus an explanatory note | Extra copy most users won't need | |

### Q3 — ZH/TH selected while Supertonic is active

| Option | Description | Selected |
|--------|-------------|----------|
| Allow it, warn inline with a switch button | Reuses the QualityIndicator strip; Play disabled until resolved | ✓ |
| Disable ZH/TH in the language list | Hides two of nine languages; reads as broken | |
| Auto-switch the engine to Kokoro | Silently undoes the user's engine choice | |

### Q4 — Reverse case: on ZH/TH, user picks Supertonic

| Option | Description | Selected |
|--------|-------------|----------|
| Same warning, engine switch still happens | One code path, one message | ✓ |
| Block the engine switch with a hint | Prevents setting up Supertonic before changing language | |
| Switch engine and auto-change language | Discards the language choice — worse in a language app | |

**Continue?** → More questions.

### Q5 — Where does the existing flat `selectedVoices` map go on migration? (UI-05)

| Option | Description | Selected |
|--------|-------------|----------|
| Nest by engine, copy old map to both | Both google and kokoro buckets seeded; auto-select fixes stale entries | ✓ |
| Nest by engine, assign to saved engine only | Stricter, but loses choices for the other engine | |
| Keep one map, prefix keys with the engine | Orphans all v1 entries | |

### Q6 — Stored 0.5x speed meets Supertonic's 0.7 floor (UI-03)

| Option | Description | Selected |
|--------|-------------|----------|
| Clamp the display, keep 0.5 stored | No preference destroyed by a temporary engine choice | |
| Rewrite the stored speed to 0.7 | Simpler state, permanently loses the 0.5 | ✓ |
| Make speed per-engine like voices | Most faithful, expands the migration | |

**User's choice:** Rewrite — chosen over the recommendation, with the loss of the sub-0.7 preference accepted.

### Q7 — Default voice on first Supertonic use for a language

| Option | Description | Selected |
|--------|-------------|----------|
| First voice in the list, same as Kokoro | Reuses existing auto-select | |
| A chosen default per gender balance | Taste judgment in code | |
| Remember the last Supertonic voice across languages | Continuity, since voices are language-independent | ✓ |

**User's choice:** Carry-over — chosen over the recommendation.

### Q7b — Reconciling carry-over with UI-05's per-engine per-language requirement

| Option | Description | Selected |
|--------|-------------|----------|
| Per-language store, seeded by last-used | Satisfies UI-05 and gives the carry-over | ✓ |
| One global Supertonic voice | Simplest, but would require amending UI-05 | |
| Per-language, always seed with first voice | Drops the carry-over just requested | |

### Q7c — No Supertonic history at all

| Option | Description | Selected |
|--------|-------------|----------|
| First voice in the list | Existing auto-select behavior | ✓ |
| A specific sid chosen during spot-listen | Better first impression, taste call in code | |

**Continue?** → Next area.

---

## Labels & model management

### Q1 — Engine selector copy for three options

| Option | Description | Selected |
|--------|-------------|----------|
| Add "Supertonic 3 (Offline)" | Follows the existing label shape; no quality hints | ✓ |
| Rename to role-based labels | Clearer taxonomy, changes labels v1.0 users know | |
| Add a per-engine one-line description | Helpful, but edges toward the gated quality claim | |

### Q2 — Where model management lives

| Option | Description | Selected |
|--------|-------------|----------|
| New "Offline models" section in Settings | Size on disk, Remove, Download-when-absent | ✓ |
| A dedicated Model Manager dialog | Cleaner as models multiply, second surface to build | |
| Inline in the engine selector area | Puts Remove one click from a constant control | |

### Q3 — Removing the model while Supertonic is active

| Option | Description | Selected |
|--------|-------------|----------|
| Confirm, then fall back to Kokoro | Unload, delete, leave a working state | ✓ |
| Confirm, then leave Supertonic selected | Play leads straight to a download prompt | |
| Block removal while active | Makes the user do the app's bookkeeping | |

### Q4 — Download progress detail

| Option | Description | Selected |
|--------|-------------|----------|
| Percent + MB, no ETA | Exactly what DL-02 requires | ✓ |
| Percent + MB + ETA | Useful when right, corrosive when wrong | |
| Percent and bar only | Would need DL-02 changed | |

### Q5 — Free-disk precheck

| Option | Description | Selected |
|--------|-------------|----------|
| Check first, warn if short | ~300 MB check turns a late failure into an up-front message | ✓ |
| No precheck, handle the write failure | Less code, wastes a long download | |

**Continue?** → Ready for context.

---

## Claude's Discretion

- STATE-01 Zustand `version`/`migrate` mechanics and failure path
- `EngineId` enum + dispatcher refactor shape
- Rust download implementation details (reqwest `stream` feature, Range resume, tarball extraction, SHA-256 crate, Channel vs events for progress)
- Model Manager component structure and download-indicator placement
- Error copy beyond the specified strings
- Fate of the devtools-only `test_supertonic` command

## Undecided

- **Windows + Linux verification** — deferred here by Phase 1 D-04, never raised in this session. Needs a call at planning time.

## Deferred Ideas

- Kokoro on-demand download (v1.2 · SUPER-FUTURE-04)
- The other 24 Supertonic languages (v1.2 · SUPER-FUTURE-05)
- `total_steps` quality/speed knob (SUPER-FUTURE-03)
- Defaulting JA to Supertonic / removing the Kokoro JA warning (v1.2, gated on Phase 3)
- Download ETA, automated RSS gate, firewalled CI job, per-engine speed memory — each considered and rejected above
- Rewriting `useTts.ts`'s substring-based error matching
- Phase 4 / LIC-01: OpenRAIL-M license must come from Hugging Face, not the model tarball (which ships MIT)
