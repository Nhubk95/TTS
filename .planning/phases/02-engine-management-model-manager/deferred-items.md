# Deferred Items — Phase 2

Out-of-scope discoveries logged during execution. Not fixed, by design.

## Found during 02-01

### `.claude/worktrees/` is untracked agent runtime output

- **Observed:** `git status --short` reports `.claude/worktrees/great-bhaskara/`,
  `.claude/worktrees/silly-blackburn/`, `.claude/worktrees/vigorous-turing-99f68a/` as
  untracked, plus a modified `.claude/worktrees/cranky-mclean`. These predate this plan.
- **Why deferred:** agent tooling scratch state, unrelated to any phase 2 requirement.
  Adding `.claude/worktrees/` to `.gitignore` is a shared-config change that no plan owns.
- **Suggested owner:** a `/gsd:quick` task, or whoever next touches `.gitignore`.

### `ENGINE_LABELS` is duplicated

- **Observed:** `src/lib/engines.ts` now exports `ENGINE_LABELS`, but
  `src/components/EngineSelector.tsx` still declares its own two-entry copy with the
  legacy `offline` key.
- **Why deferred:** plan 02-01 explicitly forbids touching `EngineSelector.tsx`; plans
  02-09 / 02-11 own that file and will collapse the duplicate.
- **Not a bug today:** the component copy is still internally consistent with the
  un-migrated store. It becomes wrong the moment 02-07 renames `offline` to `kokoro`,
  so 02-09/02-11 must land in the same wave or later.

### `SpeedSelector` `disabled={!hasApiKey}` bug still present

- **Observed:** the speed control is disabled for offline engines because it gates on the
  Google API key.
- **Why deferred:** UI-SPEC §6 assigns the fix (`disabled = engine === "google" && !hasApiKey`)
  to the speed-selector plan (02-10). `SPEED_OPTIONS` and `clampSpeedForEngine` are ready for it.

## Found during 02-02

### `useTts.ts` error-copy matching no longer covers the Kokoro load failure

- **Observed:** `init_kokoro_from_dir` returns `Missing Kokoro model file: <path>`, where
  `init_engine` previously returned `Offline speech model not found at <path>. The app may
  need to be reinstalled.` `src/hooks/useTts.ts:150-156` branches on
  `message.includes("model not found") || message.includes("reinstalled")`, so the new
  message falls through to the generic "Offline speech generation failed" toast.
- **Not a bug today:** `init_engine` is only reachable from the `setup` hook, whose error
  never reaches the webview. It becomes user-visible only once loading is lazy.
- **Suggested owner:** plan 02-06 — it makes this path lazy and owns `commands/tts.rs`, so it
  is the first plan where the message actually surfaces. RESEARCH already flags substring
  error matching as brittle; this is one more instance, not a new class of problem.

### Known limitation (v1.2 backlog): RSS climbs across engine switches and never returns

**Status:** accepted known limitation for v1.1. **Carry to REQUIREMENTS.md's Deferred section at
phase close.** User decision, 02-02 checkpoint.

- **Observed** (`02-02-rss-probe.json`, two runs on macOS arm64, test binary):
  releasing Kokoro returns ~357 MB of its ~590 MB load delta but stops ~232–235 MB above
  baseline; releasing **Supertonic returns 0.06 MB** — effectively nothing. A
  Kokoro → Supertonic → Kokoro round trip ends at **868 MB / 937 MB** versus an 11 MB baseline,
  and RSS never drops again after the final load. Both of RESEARCH §Pitfall 1's warning signs
  are present: a release returning <20% of the load delta, and monotonic climb across switches.
- **Cause:** ONNX Runtime gives each `InferenceSession` an arena-based CPU allocator that,
  per the official memory docs, never returns its memory to the system once allocated.
  The session **is** destroyed correctly (`Drop` → `SherpaOnnxDestroyOfflineTts`, and the
  release/install log lines interleave in the right order) — the pages just are not given back.
  `sherpa-onnx 1.13.4` exposes no `enable_cpu_mem_arena` knob: `OfflineTtsModelConfig` carries
  only `{vits, matcha, kokoro, kitten, zipvoice, pocket, supertonic, num_threads, debug,
  provider}`.
- **Only real lever:** host each engine in a **subprocess** so the OS reclaims everything on
  exit. That is an architectural change (IPC for audio buffers, process lifecycle, crash
  handling) and is **explicitly out of scope for v1.1**.
- **What v1.1 does guarantee instead:** at most one engine resident at a time, structurally
  (one slot, `Drop` before store), and — the part that actually helps users — zero resident
  offline engines for a Cloud-only user once 02-06 de-eagers the `setup` hook.
- **Not closed by this probe:** the GUI number. See the note in 02-02-SUMMARY.md; 02-14 owns it.

### `engine.rs` emits 5 `dead_code` warnings until the slot is wired

- **Observed:** `cargo build` warns that `EngineId`, `LoadedEngine`, `OfflineEngineSlot` and
  their methods are never used. The crate's `crate-type` includes `staticlib`/`cdylib`, so
  `pub` items are not automatically considered reachable.
- **Deliberately not suppressed:** an `#![allow(dead_code)]` would be a permanent lint hole in
  a file that is about to be fully used. The warnings are accurate — "this is not wired up
  yet" — and they disappear when 02-06 calls the slot from the dispatcher. If any survive
  02-06, that is a real signal worth reading.

## Found during 02-03

### `models/*` adds 13 more `dead_code` warnings until the downloader and commands land

- **Observed:** `cargo build` now emits **19** warnings total — 5 from `engine.rs` (02-02, above)
  plus 13 new ones for `ModelManifest`, `SUPERTONIC_3`, `REQUIRED_FREE_BYTES`, `format_mb`,
  `ModelStatusInfo`, `STAGING_PREFIX`, `models_dir_from_app_data`, `model_status_at`, `dir_size`,
  `remove_model_at`, `ensure_free_space`, `ensure_free_space_with`, and the two
  `ModelManifest` methods. `cargo test --lib` shows only 1 warning, because the test module
  exercises everything.
- **Same call as 02-02, for consistency:** not suppressed. Plan 02-05 consumes `manifest` +
  `ensure_free_space`; plan 02-08 consumes `model_status_at` / `remove_model_at` / `format_mb`
  through `commands/models.rs`. Anything still warning after 02-08 is genuinely unreferenced
  and worth deleting rather than silencing.
- **Expected trajectory:** 19 → ~5 after 02-06, → 0 after 02-08.

### `Cargo.lock` now carries two `bzip2` majors

- **Observed:** `cargo tree -i bzip2` reports the spec is ambiguous — `bzip2@0.4.4` (a
  `sherpa-onnx-sys` **build**-dependency, C-backed via `bzip2-sys`) and `bzip2@0.6.1` (this
  plan's runtime dependency, pure-Rust via `libbz2-rs-sys 0.2.5`).
- **Why accepted:** the duplication is confined to build time versus run time, and 0.6 is the
  deliberate choice precisely so the *runtime* path needs no C toolchain on Windows (RESEARCH
  §Standard Stack). Downgrading to 0.4 to deduplicate would reintroduce `cc`/vendored libbz2
  into the shipped binary's dependency set.
- **Related pre-existing debt, unchanged by this plan:** the tree already compiles two `reqwest`
  majors (0.11.27 + 0.13.2) and two `hyper` majors. RESEARCH recommends noting, not fixing.

## Found during 02-06

### CORRECTION: the "silent no-audio bug" is a silent WRONG-audio bug

- **What the plan and `02-RESEARCH.md` §Pattern 3 claimed:** a missing `extra.lang` makes
  Supertonic's `generate_with_config` return `None` for every sentence, so the streaming loop's
  `None => continue` emitted `Finished { total_chunks: 0 }` — a successful-looking synthesis with
  no audio.
- **What is actually true (MEASURED 2026-07-25, sherpa-onnx 1.13.4, real model):** omitting
  `extra.lang` does **not** fail. The engine falls back to **English** phonemization and returns
  perfectly good audio. Japanese input with no lang produces 318,504 bytes — length-identical to
  the same input with `lang="en"` — versus 383,248 bytes with `lang="ja"`. Korean shows the same
  divergence (407,880 vs 417,476).
- **Why this matters more, not less:** for a pronunciation app, confidently wrong phonemes with
  nothing reported anywhere is worse than silence. Silence gets reported as a bug; wrong
  pronunciation gets trusted. The fix (`gen_config_for` setting `extra.lang`) is unchanged and
  still exactly right — only the characterisation of the consequence changes.
- **What DOES return `None`:** an unsupported or unknown lang **value**. Verified for `"zh"`,
  `"th"`, `"xx"` and `""`. That is the path (ZH/TH, UI-04) which makes `streaming.rs`'s
  total-failure `ChunkEvent::Error` guard reachable, so the guard keeps its justification.
- **Also measured:** `num_steps` 5 vs 8 changes the waveform but **not** its length (260,788 bytes
  either way on identical input). It is a quality knob only — no duration or latency signal, so
  D-16's streaming-threshold measurement cannot be inferred from it.
- **Action for whoever touches RESEARCH:** Pattern 3's paragraph and Pitfall-adjacent wording
  need this correction before any later plan quotes them. Pinned in code by
  `tests/supertonic_spike.rs::supertonic_missing_lang_silently_renders_as_english` and
  `::supertonic_unsupported_lang_value_errors`.

### `useTts.ts` error-copy drift now IS user-visible (handed over from 02-02)

- 02-02 flagged that `init_kokoro_from_dir` returns `Missing Kokoro model file: <path>` where the
  old `init_engine` returned `Offline speech model not found at <path>. The app may need to be
  reinstalled.`, and that `src/hooks/useTts.ts:150-156` matches on `"model not found"` /
  `"reinstalled"`.
- **Status after this plan: now live.** Loading is lazy, so `ensure_offline_engine`'s error reaches
  the webview. A missing Kokoro file falls through to the generic failure toast instead of the
  reinstall-specific one. Kokoro is bundled, so this is a corrupted-install case rather than a
  routine one, but it is no longer merely theoretical. **Plan 02-11 owns `useTts.ts`** and should
  either match the new strings or move to structured error kinds.

### Warning trajectory

- `cargo build` warnings: **26 → 21**. All 5 `engine.rs` `dead_code` warnings from 02-02 are gone,
  exactly as predicted. The remaining 21 are all `models/*` (02-05's downloader plus 02-03's
  manifest/store), consumed by 02-08's `commands/models.rs`. Expected trajectory now 21 → 0
  after 02-08.

## From plan 02-09 (VoiceSelector wiring)

### Google branch: the `API Key Required` empty state is unreachable

`VoiceSelector.tsx`'s Google branch renders a `API Key Required` fallback `<div>` inside
`SelectContent`, but `isDisabled = !hasApiKey || googleVoices.length === 0` is true in **exactly**
the cases that would render it, and a disabled `@base-ui/react` `Select` cannot be opened. The user
therefore sees a trigger reading `Default Voice` and no explanation of why the control is dead.

- **Pre-existing v1.0 behaviour**, not introduced by 02-09 — the plan required keeping the Google
  branch's disable rule and empty state "exactly as they are", so it was left alone.
- **Out of scope here.** Whoever owns the Google branch next (02-11 touches `SettingsDialog`'s API
  key surface) may want to surface the guidance as the trigger text, or as a `title`, the way the
  offline branch already does for its two disabled cases.
- No test asserts the unreachable `<div>`; `VoiceSelector.test.tsx` asserts the reachable truth
  (disabled + `Default Voice`) and separately covers the populated Google list.

## From plan 02-12 (engine selection + engine-aware play path)

### `VoiceSelector`'s `modelInstalled` prop is still defaulting to `true`

02-09 added the prop and 02-11 named `modelManager.refreshStatus()` as the way to supply the real
value. 02-12 did not wire it: `App.tsx` and `VoiceSelector.tsx` are outside this plan's
`files_modified`, and the state the prop guards is only reachable while Supertonic is already the
active engine — which, after 02-12's deferred commit (D-01/D-13), only happens once the model is
verified installed. `true` is therefore the honest value today rather than a stub. If a future plan
makes Supertonic reachable without a verified install, the prop must be fed for real.

### `useTts` still substring-matches Rust error strings

02-12 corrected the live drift (`Missing Kokoro model file` now routes to the reinstall copy instead
of falling through to the generic one, and the Supertonic missing-file / missing-directory strings
route to D-14's toast), but the mechanism is unchanged: eight `message.includes(...)` fragments
against strings Rust formats. 02-CONTEXT lists the structured-error refactor as explicitly deferred
and 02-12's plan repeats the instruction, so it was not done. Every fragment now carries a comment
naming the Rust file that emits it, which is the cheapest thing that keeps the two ends honest until
`ChunkEvent`-style typed error kinds (02-08's `DownloadEvent.kind` is the model) reach the synthesis
commands.
