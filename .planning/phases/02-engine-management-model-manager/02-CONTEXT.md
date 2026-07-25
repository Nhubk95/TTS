# Phase 2: Engine Management + Model Manager - Context

**Gathered:** 2026-07-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Users can choose Supertonic in the engine selector and have it download, install, persist, and switch safely — without the installer growing, without memory doubling, and without losing their existing v1.0 settings.

**In scope:** on-demand Model Manager (download / progress / resume / SHA-256 / remove), lazy single-active offline-engine memory policy, three-way engine selector, Supertonic voice picker, speed clamp, ZH/TH language-gap UX, per-engine voice memory, Zustand v1→v2 migration, plus the two measurements Phase 1 owes (offline proof, GUI RSS).

**Not in this phase:** Japanese quality measurement or any "better JA" claim (Phase 3), OpenRAIL-M license bundling / About screen / first-use notice (Phase 4), Kokoro on-demand download, additional Supertonic languages beyond the 7.

</domain>

<decisions>
## Implementation Decisions

### Model download flow (DL-01..DL-04)
- **D-01:** Selecting Supertonic with no model on disk opens a **Model Manager prompt** showing the engine name and **~139 MB** with Download / Cancel. Nothing downloads without an explicit click, and the active engine does **not** change until install succeeds — the selector never lands in a broken state.
- **D-02:** The download runs in the **background**. Progress is dismissible; the user keeps synthesizing with Cloud or Kokoro while it runs, with a small indicator showing it is still going.
- **D-03:** On successful install, **auto-switch to Supertonic** and toast "Supertonic ready". Voice and speed controls update to Supertonic's ranges. (The user asked for Supertonic; finishing the download fulfils that request.)
- **D-04:** Pressing Play while a download is running **plays on the currently active engine**. Not blocked, not queued.
- **D-05:** Progress display = **percent + MB downloaded + bar** (e.g. "55 MB of 123 MB · 45%"). **No ETA** — a wrong estimate erodes trust more than an absent one.
- **D-29:** *(Added 2026-07-25 after research measured the real payload.)* There are **two size figures and they are not interchangeable**: the tarball on the wire is **128,774,318 bytes = 123 MB**; the extracted model on disk is **145,316,356 bytes = 139 MB**. **139 MB is the disk cost** — CTA, prompt body, detail row, Settings size row, removal confirm. **123 MB is the transfer size** — progress denominator and resume label only, so the bar genuinely reaches 100%. Extraction gets its own visible `Extracting…` state so the gap between the two is accounted for on screen rather than reading as a stall. Both derive from a single manifest constant; neither is hardcoded twice.
- **D-06:** **Free-disk precheck before starting** (~300 MB, covering download + extraction headroom). Warn up front rather than failing partway through.
- **D-07:** **Both** explicit Cancel and unexpected quit **keep the partial file**. The next Download click resumes from the last byte via HTTP Range and the button reads "Resume (62 MB of 139 MB)" — the resume is visible, not magic.
- **D-08:** SHA-256 mismatch → **discard, one automatic clean retry from zero**. If it fails twice, show "Download was corrupted — check your connection and try again" with a Retry button. **Never load unverified model files.**

### Engine load & switching (ENG-05)
- **D-09:** Offline engines load **lazily, on first Play**. Nothing offline initializes in the Tauri `setup` hook — the current eager Kokoro **and** Supertonic init in `src-tauri/src/lib.rs` must be removed. Launch stays fast, RSS stays near baseline for Cloud-only users, and the single-active policy falls out structurally.
- **D-10:** The first-Play engine load **reuses the existing Play "loading" state**. No new UI state, no per-engine load copy.
- **D-11:** Switching to any other engine — **including Google Cloud** — releases the resident offline engine **immediately at selection time**. Two engines resident becomes structurally impossible rather than merely unlikely.
- **D-12:** Switching engines while audio is playing or streaming **stops playback and aborts in-flight synthesis first** (the abort flag in `streaming.rs` already exists), then releases. The release path never has to coordinate with a live synthesis loop.
- **D-13:** Selecting Supertonic **verifies the 7 required model files exist before anything else**; missing or incomplete → the same Model Manager prompt a first-time user sees. One download entry point; the user never reaches a failing Play.
- **D-14:** Files present but the engine fails to load → toast "Supertonic failed to load — the model may be corrupted" with a **Re-download** action. Selection **stays on Supertonic** — no silent fallback to another engine, because a different voice than the one chosen is confusing in a pronunciation app.

### Streaming (ENG-04)
- **D-15:** Supertonic uses the **same sentence-chunking + progress-callback pattern as Kokoro**; the emitted progress events are identical in shape.
- **D-16:** The streaming threshold becomes **per-engine**, not the shared 100-char constant. **Measure** Supertonic's real per-sentence latency in the running app and pick the threshold so first audio starts within roughly **1 second**; record it as a named constant beside Kokoro's 100 so the number is auditable.

### Voices (UI-02, UI-05)
- **D-17:** **Spot-listen all 10 sids** to confirm which are male and which are female, then label them **"Male 1"–"Male 5" / "Female 1"–"Female 5"** in that verified order, matching Kokoro's existing "Name (Gender)" display shape. **Do not assume sid 0–4 = male** — Phase 1 flagged the sid → M1–M5/F1–F5 mapping as undocumented upstream.
- **D-18:** **All 10 voices are offered for all 7 supported languages.** Supertonic's speakers are language-independent, so the voice list stays stable when the user changes language.
- **D-19:** Voice memory becomes **per-engine per-language**: `selectedVoices[engine][lang]`. On migration the v1 flat map is **copied into both the `google` and `kokoro` buckets**; the existing auto-select-a-valid-voice logic in `VoiceSelector.tsx` corrects stale entries. No user notices the migration.
- **D-20:** When a language has **no stored Supertonic voice yet**, seed it with the **most recently used Supertonic voice** (carry-over across languages, since voices are language-independent), then it behaves per-language from that point. With no Supertonic history at all, fall back to the **first voice in the list**.

### Language gaps (UI-04)
- **D-21:** ZH and TH **stay selectable** while Supertonic is active. An inline warning appears **in the strip where the existing `QualityIndicator` lives**: "Supertonic doesn't support Chinese" with a one-click **Switch to Kokoro** button. Play is disabled until resolved. Never block a click the user meant to make.
- **D-22:** **Same treatment in reverse** — selecting Supertonic while already on ZH/TH still switches the engine and shows the same warning. One code path, one message; the app never has to decide which of the user's two choices to honor.

### Speed (UI-03)
- **D-23:** The slider clamps to **0.7–2.0 with a tooltip** while Supertonic is active. A stored value below 0.7 is **rewritten to 0.7** when Supertonic becomes active — the previous value is **not** preserved. *(Accepted trade, chosen over display-only clamping: simpler state, at the cost of losing a sub-0.7 preference the first time a user tries Supertonic.)*
- **D-30:** *(Added 2026-07-25 — scope of D-23's rewrite.)* `speeds` is keyed by language, so the rewrite touches **only the language currently in view** at the moment Supertonic becomes active, and again when the user switches to a different language while Supertonic is still active. It does **not** sweep all nine languages. A language the user never visits under Supertonic keeps its sub-0.7 value.

### Labels & model management (UI-01, DL-05)
- **D-24:** The third option reads **"Supertonic 3 (Offline)"**. The existing two labels are unchanged. **No comparative or quality copy anywhere in v1.1** — Phase 3 gates that.
- **D-25:** A new **"Offline models" section in `SettingsDialog`**, below the API key: Supertonic with its size on disk, a Remove button, and a Download button when absent. The first-run prompt links here.
- **D-26:** Remove asks to confirm — "Remove Supertonic? Frees ~139 MB — you'll need to download it again" — then unloads the engine, deletes the files, and **moves the selector to Kokoro** so the app is left in a working state.

### Verification owed from Phase 1
- **D-27:** ENG-03's "no network calls during synthesis" is closed by a **manual airplane-mode run** in the real app, documented in the phase verification doc. No firewalled CI job — the setup cost isn't warranted for a risk the code shape already makes unlikely.
- **D-28:** ENG-05's memory criterion is closed by a **manual GUI RSS measurement** across a Kokoro → Supertonic → Kokoro round-trip, recorded with the method stated and compared against Phase 1's **~270–295 MB per-engine** budget. No automated memory-ceiling test — RSS assertions are too machine-dependent to be a reliable gate.

### Claude's Discretion
- STATE-01 migration mechanics: Zustand `persist` version/`migrate` shape and its failure path.
- The `EngineId` enum + dispatcher refactor shape in `src-tauri/src/commands/tts.rs` (Phase 1 deliberately left `if engine == "offline"` alone).
- Rust download implementation: `reqwest` is already a dependency (may need its `stream` feature for chunked reads), Range-header resume, tarball extraction, SHA-256 crate choice, whether progress rides a Tauri `Channel` like `synthesize_streaming` does or uses events.
- Whether the Model Manager is a distinct reusable dialog component or lives inside `SettingsDialog`, and where the dismissed-download indicator sits.
- Error copy wording beyond the strings specified above.
- Whether the devtools-only `test_supertonic` command is retired or feature-flagged out (Phase 1 D-09 explicitly left this to Phase 2).

### Platform scope (resolved 2026-07-25)
- **D-31:** **macOS + Windows, both verified manually.** This closes Phase 1's D-04 deferral. Windows gets a manual pass over the download path, AppData path resolution, engine switching, and playback — it is the platform most likely to break on path handling. **Linux is deferred to Phase 4** (release preparation), which already owns the installer and packaging checks. *Research finding that informed this: there is no test CI at all today — both GitHub workflows are tag-triggered release builds and no Linux workflow exists. Building test CI was considered and judged its own phase.*

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone-level
- `.planning/PROJECT.md` — Project context, v1.0 stack, Key Decisions table
- `.planning/REQUIREMENTS.md` — the 18 v1.1 requirements mapped to this phase (ENG-01/02/04/05, DL-01..06, UI-01..05, STATE-01..02) plus the v1.1 Out of Scope table
- `.planning/ROADMAP.md` §Phase 2 — goal, the 6 success criteria, dependencies
- `.planning/STATE.md` — 7 user-confirmed v1.1 decisions + Accumulated Context, including the Phase 1 carry-forwards and the eager-init warning

### Research
- `.planning/research/SUMMARY.md` — reconciled architecture: sherpa-onnx hosts Supertonic, **not** a parallel `ort` crate
- `.planning/research/PITFALLS.md` §3 (bundling doubles the installer), §5 (memory doubles with both engines loaded), §7 (voice/speaker IDs are engine-specific), §8 (language coverage mismatch), §11 (`auto_download` leaks models to `~/.cache`), §12 (OpenRAIL-M compliance — Phase 4, context only)
- **Note:** Phase 1's CONTEXT cites `.planning/research/STACK.md`, `ARCHITECTURE.md` and `FEATURES.md` — **these files do not exist**. Only `SUMMARY.md` and `PITFALLS.md` are present. Don't chase them.

### Phase 1 output (read before touching Supertonic code)
- `.planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md` — the authoritative spike results: 70/70 coverage matrix, 50/50 reuse, RTF 0.242, per-language latency, the ~139 MB real model size, ZH/TH failure mode + verbatim sherpa-onnx error, the ~270–295 MB per-engine RSS range, and the independent verification section (W2 eager-init, W4 memory range, W5 evidence durability)
- `.planning/phases/01-supertonic-integration-spike/01-CONTEXT.md` — D-04 (macOS-only scope reduction → Windows/Linux deferred here), D-09 (`test_supertonic` fate deferred here), D-17/D-18 (production-quality `supertonic.rs`, sibling of `offline.rs`)
- `.planning/phases/01-supertonic-integration-spike/01-01-SUMMARY.md` — execution record. **Carries a known error**: it still claims the model tarball ships the OpenRAIL-M license. It ships **MIT** (sample code); the OpenRAIL-M model license must be fetched from `https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE`. Phase 4 / LIC-01 impact, not this phase's, but do not propagate the wrong claim.

### Code to extend (Rust)
- `src-tauri/src/tts/supertonic.rs` — carries forward as-is; already has `SUPERTONIC_SUBDIR`, `SUPERTONIC_MODEL_DIRNAME`, `SUPERTONIC_REQUIRED_FILES` (7), `SUPERTONIC_DOWNLOAD_URL`, `SUPERTONIC_LANGS` (7), `SUPERTONIC_UNSUPPORTED_LANGS`, `init_engine_from_dir`, `synth_once`, and a pure-core/wrapper split
- `src-tauri/src/tts/offline.rs` — Kokoro engine: `Arc<Mutex<Option<OfflineTts>>>`, `uninitialized()`, `pcm_to_wav_bytes`, `generate_offline_audio`, `spawn_blocking`
- `src-tauri/src/tts/streaming.rs` — `split_into_sentences`, `ChunkEvent`, `PlaybackAbortState`, punctuation silence gaps
- `src-tauri/src/commands/tts.rs` — the `if engine == "offline"` dispatch that becomes the `EngineId` match; `test_supertonic`
- `src-tauri/src/lib.rs` — the `setup` hook with the eager double init that D-09 removes; `generate_handler!` registration; the `pub mod spike` facade (retires with `test_supertonic`)
- `src-tauri/tests/supertonic_spike.rs` — known-good regression baseline to check against
- `src-tauri/Cargo.toml` — `sherpa-onnx = "1.13.2"` (resolves 1.13.4), `reqwest 0.11` (json + rustls-tls; no `stream` feature yet), `hound`, `tokio` full
- `src-tauri/tauri.conf.json` — **Pitfall #3 invariant: Supertonic must never enter `bundle.resources`.** Only Kokoro is bundled there.
- `src-tauri/capabilities/default.json` — current permissions: `core:default`, `opener:default`, `secure-storage:default`

### Code to extend (frontend)
- `src/stores/appStore.ts` — `engine: "google" | "offline"`, flat `selectedVoices`/`speeds` maps, `persist` under `tts-app-storage` with `partialize` and **no version/migrate yet** (STATE-01 lands here)
- `src/components/EngineSelector.tsx` — two hardcoded labels in `ENGINE_LABELS`
- `src/components/VoiceSelector.tsx` — the offline/Google split, auto-select-valid-voice effects, disabled-with-tooltip pattern
- `src/components/SpeedSelector.tsx` — the 0.5–2.0 `SPEEDS` array (note: it's a Select, not a slider, and it's disabled on `!hasApiKey` — which is wrong for offline engines)
- `src/components/QualityIndicator.tsx` — the warning strip UI-04 reuses
- `src/components/SettingsDialog.tsx` — currently API-key only; gains the "Offline models" section
- `src/hooks/useTts.ts` — engine branching, the 100-char streaming threshold, `cacheKey` (already engine-namespaced), per-engine error copy
- `src/lib/tauri.ts` — `invoke` wrappers; `synthesizeStreaming` shows the `Channel<ChunkEvent>` pattern a download-progress channel can mirror
- `src/lib/offlineVoices.ts` + `src/lib/offline-voices.json` — the `Record<lang, OfflineVoice[]>` config shape and `formatOfflineVoiceName`
- `src/lib/languages.ts` — the 9-language `LANGUAGES` list

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`supertonic.rs` pure-core/wrapper split**: every Tauri-bound function is a thin `State` wrapper over a pure core, so the new `EngineId` dispatcher can call the cores directly with no restructuring.
- **`Channel<ChunkEvent>` streaming pattern** (`streaming.rs` + `lib/tauri.ts`): the established Rust→JS progress mechanism. Download progress can mirror it exactly rather than inventing an event scheme.
- **`QualityIndicator.tsx`**: an existing full-width warning strip below the selector row, currently used only for the Kokoro-JA warning. UI-04's language-gap message slots straight in.
- **`VoiceSelector.tsx` auto-select effects**: already reconcile a stored voice against the active engine's valid list — this is what makes D-19's "copy the map into both buckets" migration safe.
- **`SettingsDialog.tsx` two-step destructive confirm** (`removeState: "idle" | "confirming"` with a 3 s timeout): the pattern to reuse for D-26's model removal.
- **`pcm_to_wav_bytes` + `spawn_blocking`**: shared WAV emission and blocking-call wrapping for both engines.
- **`cacheKey` in `useTts.ts`** is already `${engine}|${text}|${lang}|${voice}` — adding a third engine needs no cache-key change.

### Established Patterns
- **`Arc<Mutex<Option<OfflineTts>>>` + `uninitialized()`** per engine, managed in Tauri state. The single-active policy means this shape stays but the *population* moves out of `setup` into a lazy path.
- **Tauri commands return `Result<T, String>`** with human-readable messages; the frontend pattern-matches on message substrings in `useTts.ts` — brittle, and worth improving as the error surface grows with download failures.
- **`eprintln!` for runtime diagnostics** throughout the Rust engine modules.
- **Zustand `persist` with `partialize`** and no version — STATE-01 adds the first `version`/`migrate` pair, so there's no precedent in this codebase to copy.
- **shadcn/ui + Tailwind 4**, `sonner` for toasts, `lucide-react` icons. No progress-bar component exists yet.

### Integration Points
- **`src-tauri/src/lib.rs` `setup`** — remove the eager Kokoro + Supertonic init (D-09); keep `PlaybackAbortState`.
- **`src-tauri/src/commands/tts.rs`** — `synthesize` and `synthesize_streaming` both hardcode `offline_state`; both need engine-aware dispatch.
- **New Tauri commands** for download start/cancel/progress, model presence check, size-on-disk, and remove.
- **`src-tauri/capabilities/default.json`** — may need additional permissions depending on how the download and filesystem work is implemented.
- **`appStore.ts`** — `engine` union widens to `"google" | "kokoro" | "supertonic"`, `selectedVoices` nests by engine, and `persist` gains `version: 2` + `migrate`.
- **`SpeedSelector`'s `disabled={!hasApiKey}`** — a pre-existing bug for offline engines that the UI-03 clamp work will touch anyway.

</code_context>

<specifics>
## Specific Ideas

- **"Never load unverified model weights."** The SHA-256 gate is absolute — a mismatch discards and retries, it never falls through to loading the files.
- **"Never block a click the user meant to make."** ZH/TH stays selectable and Supertonic stays selectable; the app explains and offers a one-click fix instead of greying things out.
- **"Don't invent identity the engine doesn't claim."** Voice labels are Male/Female + number, verified by listening — not invented persona names like Kokoro's "Alpha".
- **"The selector never lands in a broken state."** The engine only switches once the model is genuinely installed and loadable.
- **No comparative quality copy anywhere in v1.1** — no "better for Japanese", no "recommended", no per-engine subtitles that imply ranking. Phase 3 owns that evidence.
- **Structurally impossible, not merely unlikely** — the memory policy is enforced by lazy load + release-on-selection, so ENG-05 holds by construction rather than by discipline.

</specifics>

<deferred>
## Deferred Ideas

- **Kokoro on-demand download** (remove its 350 MB from the base installer) — SUPER-FUTURE-04, v1.2. D-25's "Offline models" section is a natural home for it later.
- **The other 24 Supertonic languages** — the engine advertises 31, v1.1 exposes 7 by product choice. SUPER-FUTURE-05, open question for v1.2.
- **`total_steps` quality/speed knob** in advanced settings — SUPER-FUTURE-03.
- **Defaulting Japanese to Supertonic** and **removing the Kokoro C/C- JA warning** — v1.2, gated on Phase 3's QUAL-02 evidence. `QualityIndicator.tsx` is untouched in this phase except for the new language-gap message.
- **Download ETA display** — considered and rejected for v1.1 (D-05); revisit if users ask.
- **Automated RSS regression gate** — considered and rejected for v1.1 (D-28) as too machine-dependent; a documented manual measurement closes the criterion.
- **Firewalled CI job for offline proof** — considered and rejected for v1.1 (D-27) in favor of a manual airplane-mode run.
- **Per-engine speed memory** — considered and rejected (D-23); the clamp rewrites the stored value instead.
- **Fixing the substring-matching error handling in `useTts.ts`** — noted as brittle, not in scope unless the download work forces it.
- **Phase 4 / LIC-01 correction**: the OpenRAIL-M license must come from Hugging Face, not the model tarball (which ships MIT). Carried here so it isn't lost between phases.

</deferred>

---

*Phase: 02-engine-management-model-manager*
*Context gathered: 2026-07-25*
