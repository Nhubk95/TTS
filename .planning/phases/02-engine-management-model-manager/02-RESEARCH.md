# Phase 2: Engine Management + Model Manager - Research

**Researched:** 2026-07-25
**Domain:** Rust resumable HTTP download + archive extraction + integrity verification; ONNX engine lifecycle/memory; Zustand persist migration; Tauri 2 command/permission surface
**Confidence:** HIGH on the download/extraction/verification machinery and the state-migration mechanics (all verified against the installed dependency tree, the live GitHub endpoint, and the real model on disk). MEDIUM on whether releasing an engine actually returns RSS to the OS — this is the one item that resists desk research and needs D-28's manual measurement.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Model download flow (DL-01..DL-04)**
- **D-01:** Selecting Supertonic with no model on disk opens a **Model Manager prompt** showing the engine name and **~139 MB** with Download / Cancel. Nothing downloads without an explicit click, and the active engine does **not** change until install succeeds — the selector never lands in a broken state.
- **D-02:** The download runs in the **background**. Progress is dismissible; the user keeps synthesizing with Cloud or Kokoro while it runs, with a small indicator showing it is still going.
- **D-03:** On successful install, **auto-switch to Supertonic** and toast "Supertonic ready". Voice and speed controls update to Supertonic's ranges.
- **D-04:** Pressing Play while a download is running **plays on the currently active engine**. Not blocked, not queued.
- **D-05:** Progress display = **percent + MB downloaded + bar** (e.g. "62 MB of 139 MB · 45%"). **No ETA**.
- **D-06:** **Free-disk precheck before starting** (~300 MB, covering download + extraction headroom).
- **D-07:** **Both** explicit Cancel and unexpected quit **keep the partial file**. The next Download click resumes from the last byte via HTTP Range and the button reads "Resume (62 MB of 139 MB)".
- **D-08:** SHA-256 mismatch → **discard, one automatic clean retry from zero**. If it fails twice, show "Download was corrupted — check your connection and try again" with a Retry button. **Never load unverified model files.**

**Engine load & switching (ENG-05)**
- **D-09:** Offline engines load **lazily, on first Play**. Nothing offline initializes in the Tauri `setup` hook — the current eager Kokoro **and** Supertonic init in `src-tauri/src/lib.rs` must be removed.
- **D-10:** The first-Play engine load **reuses the existing Play "loading" state**. No new UI state, no per-engine load copy.
- **D-11:** Switching to any other engine — **including Google Cloud** — releases the resident offline engine **immediately at selection time**.
- **D-12:** Switching engines while audio is playing or streaming **stops playback and aborts in-flight synthesis first** (the abort flag in `streaming.rs` already exists), then releases.
- **D-13:** Selecting Supertonic **verifies the 7 required model files exist before anything else**; missing or incomplete → the same Model Manager prompt a first-time user sees.
- **D-14:** Files present but the engine fails to load → toast "Supertonic failed to load — the model may be corrupted" with a **Re-download** action. Selection **stays on Supertonic** — no silent fallback.

**Streaming (ENG-04)**
- **D-15:** Supertonic uses the **same sentence-chunking + progress-callback pattern as Kokoro**; the emitted progress events are identical in shape.
- **D-16:** The streaming threshold becomes **per-engine**, not the shared 100-char constant. **Measure** Supertonic's real per-sentence latency in the running app and pick the threshold so first audio starts within roughly **1 second**; record it as a named constant beside Kokoro's 100.

**Voices (UI-02, UI-05)**
- **D-17:** **Spot-listen all 10 sids** to confirm male/female, then label them **"Male 1"–"Male 5" / "Female 1"–"Female 5"** in that verified order. **Do not assume sid 0–4 = male.**
- **D-18:** **All 10 voices are offered for all 7 supported languages.**
- **D-19:** Voice memory becomes **per-engine per-language**: `selectedVoices[engine][lang]`. On migration the v1 flat map is **copied into both the `google` and `kokoro` buckets**.
- **D-20:** When a language has **no stored Supertonic voice yet**, seed it with the **most recently used Supertonic voice**, then it behaves per-language from that point. With no Supertonic history at all, fall back to the **first voice in the list**.

**Language gaps (UI-04)**
- **D-21:** ZH and TH **stay selectable** while Supertonic is active. Inline warning in the `QualityIndicator` strip: "Supertonic doesn't support Chinese" with a one-click **Switch to Kokoro** button. Play is disabled until resolved.
- **D-22:** **Same treatment in reverse** — selecting Supertonic while already on ZH/TH still switches the engine and shows the same warning.

**Speed (UI-03)**
- **D-23:** The slider clamps to **0.7–2.0 with a tooltip** while Supertonic is active. A stored value below 0.7 is **rewritten to 0.7** when Supertonic becomes active — the previous value is **not** preserved.

**Labels & model management (UI-01, DL-05)**
- **D-24:** The third option reads **"Supertonic 3 (Offline)"**. The existing two labels are unchanged. **No comparative or quality copy anywhere in v1.1.**
- **D-25:** A new **"Offline models" section in `SettingsDialog`**, below the API key: Supertonic with its size on disk, a Remove button, and a Download button when absent.
- **D-26:** Remove asks to confirm — "Remove Supertonic? Frees ~139 MB — you'll need to download it again" — then unloads the engine, deletes the files, and **moves the selector to Kokoro**.

**Verification owed from Phase 1**
- **D-27:** ENG-03's "no network calls during synthesis" is closed by a **manual airplane-mode run** in the real app, documented in the phase verification doc. No firewalled CI job.
- **D-28:** ENG-05's memory criterion is closed by a **manual GUI RSS measurement** across a Kokoro → Supertonic → Kokoro round-trip, compared against Phase 1's **~270–295 MB per-engine** budget. No automated memory-ceiling test.

### Claude's Discretion
- STATE-01 migration mechanics: Zustand `persist` version/`migrate` shape and its failure path.
- The `EngineId` enum + dispatcher refactor shape in `src-tauri/src/commands/tts.rs`.
- Rust download implementation: `reqwest` is already a dependency (may need its `stream` feature for chunked reads), Range-header resume, tarball extraction, SHA-256 crate choice, whether progress rides a Tauri `Channel` like `synthesize_streaming` does or uses events.
- Whether the Model Manager is a distinct reusable dialog component or lives inside `SettingsDialog`, and where the dismissed-download indicator sits.
- Error copy wording beyond the strings specified above.
- Whether the devtools-only `test_supertonic` command is retired or feature-flagged out.

### Undecided — surface at planning
- **Windows + Linux verification.** Phase 1 D-04 reduced the spike to macOS and deferred both platforms to this phase; it was **not discussed** in the discuss session, so no decision exists. The planner should either scope it explicitly or raise it for a call.

### Deferred Ideas (OUT OF SCOPE)
- **Kokoro on-demand download** (SUPER-FUTURE-04, v1.2).
- **The other 24 Supertonic languages** (SUPER-FUTURE-05).
- **`total_steps` quality/speed knob** in advanced settings (SUPER-FUTURE-03).
- **Defaulting Japanese to Supertonic** and **removing the Kokoro C/C- JA warning** — v1.2, gated on Phase 3's QUAL-02.
- **Download ETA display** — rejected for v1.1 (D-05).
- **Automated RSS regression gate** — rejected for v1.1 (D-28).
- **Firewalled CI job for offline proof** — rejected for v1.1 (D-27).
- **Per-engine speed memory** — rejected (D-23).
- **Fixing the substring-matching error handling in `useTts.ts`** — not in scope unless the download work forces it.
- **Phase 4 / LIC-01 correction**: the OpenRAIL-M license must come from Hugging Face, not the model tarball (which ships MIT).
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| **ENG-01** | Engine selector exposes Supertonic (UI completion) | §Architecture Pattern 1 (`EngineId` + unified engine slot). Existing `EngineSelector.tsx` has only a 2-entry `ENGINE_LABELS`; store union widens (§Pattern 5). |
| **ENG-02** | 7 supported languages exposed | `SUPERTONIC_LANGS` already carries the 7 codes; §Pattern 6 covers the per-engine language table and the ZH/TH gate. Engine actually advertises 31 — the 7 is a product choice (Phase 1). |
| **ENG-04** | Streaming parity with Kokoro pattern | §Pattern 3. `streaming.rs::synthesize_streaming_audio` already takes `Arc<Mutex<Option<OfflineTts>>>` and is engine-agnostic **except** it hardcodes `GenerationConfig { sid, speed: 1.0, ..Default::default() }` — no `extra.lang`, `num_steps: 5`. Both must become per-engine. §Pitfall 4 gives the threshold derivation for D-16. |
| **ENG-05** | Single-active memory policy | §Pattern 1 (one slot ⇒ structurally impossible to hold two) + §Pitfall 1 (ONNX arena may not return RSS to the OS — the honest risk to SC #4). |
| **DL-01** | First-selection download prompt | §Pattern 2 (`model_status` command → `Missing`/`Partial`/`Installed`) drives D-01/D-13's single entry point. |
| **DL-02** | Progress: percent + MB, cancel, clear errors | §Pattern 4 (Channel + module-level controller + Zustand slice). **§Finding A: the download is 122.8 MiB, not 139 MB — the UI-SPEC progress denominator is wrong and must be reconciled.** |
| **DL-03** | Resume from last byte (HTTP Range) | §Verified Fact 1 — the GitHub release asset returns `206` + `accept-ranges: bytes` + `content-range`; reqwest 0.11 does **not** strip `Range` on the cross-host redirect. §Code Example 1. |
| **DL-04** | SHA-256 integrity check | §Verified Fact 2 — `82fa96f9…` is the **tarball** checksum (reproduced byte-for-byte locally). Verify before extraction. §Code Example 2. |
| **DL-05** | Remove model from settings | §Pattern 2 remove path; §Runtime State Inventory flags the stray `.tar.bz2` already sitting in AppData that Remove must also delete. |
| **DL-06** | Files in OS AppData, not the bundle | Already correct in `supertonic.rs` (`app_data_dir()/models/supertonic/…`). Invariant: `tauri.conf.json` `bundle.resources` must stay Kokoro-only. §Don't Hand-Roll. |
| **UI-01** | Three-option selector | §Pattern 5 store shape; UI-SPEC locks labels. |
| **UI-02** | Supertonic voices (M1–M5, F1–F5) | §Pattern 7 — extend `offline-voices.json` shape (today it holds **only `en` and `ja`** for Kokoro) into a per-engine map. D-17's listen check is a manual task; §Code Example 6 gives the harness. |
| **UI-03** | Speed clamp 0.7–2.0 | §Finding B — speed **never reaches the Rust engine**; it is applied client-side via `AudioBufferSourceNode.playbackRate` with `preservesPitch`. The clamp is a pure frontend change. |
| **UI-04** | ZH/TH language-gap UX | §Pattern 6. Phase 1 proved the failure is fast (`0 ms`) and total (`None`) — pre-validate client-side, never surface the engine's ambiguous error. |
| **UI-05** | Per-engine per-language voice memory | §Pattern 5 nested `selectedVoices[engine][lang]` + §Code Example 4 migration. |
| **STATE-01** | v1.0 → v1.1 migration, no data loss | §Pattern 5 + §Pitfall 2 — **the stored version literal is `0`, not `1`**; `migrate` is called with `version === 0`. §Code Example 4. |
| **STATE-02** | Persistence across restarts | `partialize` already persists `engine`/`selectedVoices`; the nested shape must be added to `partialize` or it silently won't persist. |
</phase_requirements>

---

## Summary

Almost every "unknown" in this phase turns out to be already-solved or already-present in the tree, and the research value is concentrated in three places where the plan would otherwise be wrong.

**The machinery is cheap.** The GitHub release asset for the Supertonic tarball honours HTTP Range (verified live: `206`, `accept-ranges: bytes`, `content-range: bytes 0-1023/128774318`), and reqwest 0.11 forwards `Range` across the cross-host redirect to `release-assets.githubusercontent.com` because it only strips `Authorization`/`Cookie`/`cookie2`/`Proxy-Authorization`/`WWW-Authenticate`. Chunked reads need **no** Cargo feature change at all: `Response::chunk()` is not feature-gated in reqwest 0.11 (only `bytes_stream()` is). `sha2 0.10.9` and `tar 0.4.45` are **already compiled in this project's dependency graph** (via `tauri-codegen` and `sherpa-onnx-sys` respectively), so adding them as runtime deps costs approximately nothing. `bzip2` is likewise already in the lockfile at 0.4.4 as a `sherpa-onnx-sys` build-dep; the runtime choice should be `bzip2 = "0.6"` whose default backend is the pure-Rust `libbz2-rs-sys` — no C toolchain requirement on Windows. Free-space querying needs one 30 KB crate (`fs4 1.1`, `available_space(path) -> io::Result<u64>`, crate root, no feature flag). **No `capabilities/default.json` change is required** — Tauri 2's ACL governs plugin commands; app commands registered through `generate_handler!` are allowed to all windows by default.

**Three findings would break the plan if missed.** (A) **The download is not 139 MB.** The tarball is 128,774,318 bytes = **122.8 MiB**; the *extracted* payload is 145,316,356 bytes = **138.6 MiB**, which is where "~139 MB" comes from. The UI-SPEC's `Download (139 MB)` button and `62 MB of 139 MB · 45%` progress line therefore have a denominator that the byte stream will never reach. (B) **Speed never reaches the Rust engine** — `useTts.ts` passes it to `playAudio()`, which sets `AudioBufferSourceNode.playbackRate` with `preservesPitch = true`; the Rust side hardcodes `speed: 1.0`. UI-03 is a frontend-only change and no engine plumbing is needed. (C) **Zustand's stored version literal is `0`, not `1`** — the v1.0 store never set `version`, so `persist` defaulted it to `0` and wrote `{"state":…,"version":0}`. A `migrate` written to expect `version === 1` will never fire correctly; and if `migrate` *throws*, zustand swallows it in a `.catch`, leaves the store at defaults, and then overwrites storage with version-2 defaults on the next `set` — silent total data loss. The migrator must be total.

**One thing genuinely can't be settled from the desk.** ONNX Runtime's per-session arena allocator is documented to not return memory to the OS on session destroy ([issue #26831](https://github.com/microsoft/onnxruntime/issues/26831), [official memory docs](https://onnxruntime.ai/docs/performance/tune-performance/memory.html)), and `sherpa-onnx 1.13.4` exposes **no** knob for `enable_cpu_mem_arena` — `OfflineTtsModelConfig` carries only `num_threads`, `debug`, `provider`. So `*slot.lock() = None` will reliably destroy the session (`impl Drop for OfflineTts` → `SherpaOnnxDestroyOfflineTts`, verified in the vendored source) but may **not** reliably shrink RSS. The single-active policy still delivers its main win — lazy init means a Cloud-only user carries **zero** engines instead of today's two (~+630 MB) — but ROADMAP SC #4's literal wording ("RSS after Kokoro → Supertonic → Kokoro round-trips does not exceed the single-engine peak") may be unachievable and should be measured before it is promised. D-28's choice of a documented manual measurement over an automated gate looks correct in light of this.

**Primary recommendation:** Replace the two parallel `Arc<Mutex<Option<OfflineTts>>>` states with **one** `OfflineEngineSlot { current: Mutex<Option<LoadedEngine>> }` holding `{ id: EngineId, tts: OfflineTts, sample_rate: u32 }`, populated lazily on first Play and cleared on engine selection. Build the downloader as four pure, separately-testable functions (`resume_offset`, `download_with_range`, `verify_sha256`, `extract_tar_bz2`) behind three thin Tauri commands, mirroring the existing `Channel<ChunkEvent>` + `Arc<AtomicBool>` abort pattern verbatim. Put the Zustand migration in a pure exported `migrateAppState(persisted, version)` function and unit-test it directly rather than through localStorage.

---

## Verified Facts (measured, not assumed)

| # | Fact | How verified |
|---|------|--------------|
| 1 | GitHub release assets honour `Range`. `curl -r 0-1023 -L` on `SUPERTONIC_DOWNLOAD_URL` → `302` to `release-assets.githubusercontent.com`, then `HTTP/2 206`, `accept-ranges: bytes`, `content-range: bytes 0-1023/128774318`, `etag: "0x8DEB09035C849F9"`, `last-modified: Wed, 13 May 2026`. | Live request, 2026-07-25 |
| 2 | The Phase 1 SHA-256 `82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427` is the **tarball** digest. | `shasum -a 256` on the local `sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2` — exact match |
| 3 | Tarball = **128,774,318 bytes** (122.81 MiB / 128.77 MB). Extracted = **145,316,356 bytes** (138.58 MiB / 145.32 MB) across **9** files (7 required + `LICENSE` 1,070 B + `README.md` 19,518 B), **flat, no subdirectories**, under a single top-level dir `sherpa-onnx-supertonic-3-tts-int8-2026-05-11/`. | `stat`/`find` on the extracted model in `~/Library/Application Support/com.tts.app/models/supertonic/` |
| 4 | Peak disk during install (tarball + extracted both present) = **274,090,674 bytes = 261.4 MiB**. D-06's 300 MB precheck is correctly sized. | Arithmetic on #3 |
| 5 | `reqwest::Response::chunk()` is **not** gated behind the `stream` feature in 0.11.27; `bytes_stream()` **is**. | docs.rs/reqwest/0.11.27 |
| 6 | reqwest 0.11.27's `remove_sensitive_headers` strips only `AUTHORIZATION`, `COOKIE`, `"cookie2"`, `PROXY_AUTHORIZATION`, `WWW_AUTHENTICATE` on cross-host redirect. `Range` survives. | reqwest `v0.11.27/src/redirect.rs` source |
| 7 | `sha2 0.10.9`, `tar 0.4.45`, `bzip2 0.4.4`, `futures-util 0.3.32` are already in `Cargo.lock`. `sha2` ← `tauri-codegen`; `tar`+`bzip2`+`ureq` ← `sherpa-onnx-sys` build-deps. | `cargo tree -i` |
| 8 | `tauri 2.10.3` itself depends on `reqwest 0.13.2` — the project already compiles **two** reqwest majors and **two** hyper majors (0.14.32 + 1.8.1). | `Cargo.lock` package graph |
| 9 | `OfflineTts` is `Send + Sync` and `impl Drop` calls `sys::SherpaOnnxDestroyOfflineTts(self.ptr)`. | `~/.cargo/registry/.../sherpa-onnx-1.13.4/src/tts.rs:520-526, 630-636` |
| 10 | `sherpa-onnx 1.13.4` exposes no arena/memory options. `OfflineTtsModelConfig` = `{vits, matcha, kokoro, kitten, zipvoice, pocket, supertonic, num_threads, debug, provider}`. `grep -i "arena\|cpu_mem\|enable_mem"` over both crates → zero hits. | Vendored source |
| 11 | `GenerationConfig::default()` is `{silence_scale: 0.2, speed: 1.0, sid: 0, num_steps: 5, extra: None, …}`. `streaming.rs` uses this default ⇒ **`num_steps: 5` and no `lang`**, which is wrong for Supertonic (`supertonic.rs` uses `DEFAULT_NUM_STEPS = 8` and sets `extra.lang`). | Vendored source + `streaming.rs:124-128` |
| 12 | App-defined commands need no capability entry: *"By default, all commands that you registered in your app (using the `tauri::Builder::invoke_handler` function) are allowed to be used by all the windows and webviews of the app."* | v2.tauri.app/security/capabilities |
| 13 | Zustand 5.0.12 `persist`: default `version: 0`; migrate fires when `typeof stored.version === "number" && stored.version !== options.version`, called as `migrate(stored.state, stored.version)`; a throw is caught and results in **no** `set()`. Default `merge` is a shallow spread. | `node_modules/zustand/esm/middleware.mjs:328-435` |
| 14 | `@base-ui/react@1.3.0` exports `./progress`. No new npm dependency for the progress bar. | `node_modules/@base-ui/react/package.json` |
| 15 | `src/lib/offline-voices.json` contains voices for **only `en` (12) and `ja` (5)** — not all 9 app languages. | Direct read |
| 16 | CI has **no test workflow**. `.github/workflows/{build-macos,build-windows}.yml` are tag/`workflow_dispatch` release builds only. There is no Linux workflow. | Direct read |

---

## Standard Stack

### Core (new Rust dependencies)

| Crate | Version | Purpose | Why standard |
|-------|---------|---------|--------------|
| `sha2` | `0.10` | SHA-256 of the downloaded tarball (DL-04) | RustCrypto reference implementation. **Already compiled at 0.10.9 in this tree** via `tauri-codegen` — pinning `"0.10"` reuses it and adds zero build time. (`0.11.0` exists but moves to `digest 0.11`, which would introduce a *second* digest tree for no benefit.) |
| `tar` | `0.4` | Untar the decompressed stream | The only real option in Rust. **Already at 0.4.45** in the lock via `sherpa-onnx-sys` build-deps. |
| `bzip2` | `0.6` | bzip2 decompression, feeds `tar` | `0.6`'s **default** backend is `libbz2-rs-sys` (pure Rust, Trifecta Tech Foundation — same org as `zlib-rs`, 27.6M downloads). No `cc`/MSVC dependency for the runtime path, which is the Windows-friendly choice. `bzip2 0.4` (already in the tree) would work too but drags `bzip2-sys` + C compilation into the *runtime* dependency set. |
| `fs4` | `1.1` | `available_space(path)` for D-06 | Crate-root free function `pub fn available_space<P: AsRef<Path>>(path: P) -> io::Result<u64>`, cross-platform (Unix + Windows), no feature flag needed (`default = ["sync"]`). Descendant of the widely-used-but-unmaintained `fs2`. |

**Existing deps that need no change:**
- `reqwest 0.11` — **no feature addition required.** Use `Response::chunk()`, not `bytes_stream()`.
- `tokio` (`full`) — `spawn`, `spawn_blocking`, `AtomicBool` cancellation all available.
- `tauri 2` — `ipc::Channel`, `path().app_data_dir()`.

### Supporting (dev-dependencies)

| Crate | Version | Purpose | When to use |
|-------|---------|---------|-------------|
| `tempfile` | `3.27` | Isolated temp dirs for downloader/extractor unit tests | Every filesystem-touching test. Avoids the existing spike harness's `/tmp/...json` hardcoding. |
| `httpmock` | `0.8` | HTTP double that can return `206` + a hand-set `Content-Range` | Only if the planner prefers a library over ~40 lines of `tokio::net::TcpListener`. `wiremock 0.6` is more popular but has no first-class Range support, so you'd be hand-writing the response either way. |

### Alternatives Considered

| Instead of | Could use | Tradeoff |
|------------|-----------|----------|
| `reqwest 0.11` + `chunk()` | Add `features = ["stream"]` + `bytes_stream()` + `futures_util::StreamExt` | `stream` pulls in nothing new (`futures-util 0.3.32` is already present via reqwest 0.11 itself), but it adds an import and a trait bound for zero gain. `chunk()` is a plain `async fn` returning `Option<Bytes>` — simpler loop, simpler cancellation. **Use `chunk()`.** |
| `reqwest 0.11` | Migrate to `reqwest 0.13` | Tempting: `tauri 2.10.3` already compiles 0.13.2, so unifying would *remove* hyper 0.14 + h2 0.3 from the build. But it touches `google.rs` and `AppState`, which are outside this phase's blast radius. **Note it as tech debt; do not do it here.** |
| `fs4` | `sysinfo 0.39` | `sysinfo`'s `Disks` API requires enumerating mounts and matching the longest mount-point prefix against the target path — fiddly and error-prone on Windows. `fs4` calls `statvfs`/`GetDiskFreeSpaceExW` on the path directly. |
| `fs4` | A Tauri plugin | None exists. `tauri-plugin-fs` has no free-space API. |
| `bzip2 = "0.6"` (pure Rust) | `bzip2 = "0.4"` (C, already in the lock) | 0.4 reuses an already-compiled crate but makes the *runtime* binary depend on `cc` + vendored libbz2. Since Tauri's Windows build already has MSVC, both work. Prefer 0.6 for the cleaner cross-platform story; fall back to 0.4 only if 0.6's pure-Rust decoder shows a problem. |
| Streaming decompress (`tar::Archive` over `BzDecoder` over the network stream) | Download-to-file, then verify, then extract | **Must download to file first.** D-07 requires resume from a partial file and D-08 requires SHA-256 *before* touching the model. Streaming straight to `tar` makes both impossible. |
| `Channel<T>` for progress | `app.emit("supertonic-download-progress", …)` global events | Events have many listeners and survive component unmount for free, which suits D-02's dialog + background pill. But CONTEXT explicitly points at the `Channel` precedent, and one module-level TS controller pushing into Zustand gives the same many-consumer property. **Use Channel + controller singleton.** |

**Installation:**
```bash
cd src-tauri
cargo add sha2@0.10 tar@0.4 bzip2@0.6 fs4@1.1
cargo add --dev tempfile@3
```
```bash
# Frontend — no new npm dependency
npx shadcn add progress   # resolves to @base-ui/react/progress, already in node_modules
```

**Version verification:** all four crate versions were confirmed against `crates.io` on 2026-07-25 (`sha2` max stable 0.11.0 — pinned to 0.10 deliberately, see table; `tar` 0.4.46; `bzip2` 0.6.1, updated 2025-10-16; `fs4` 1.1.0, updated 2026-04-28; `tempfile` 3.27.0). `libbz2-rs-sys` 0.2.5, 27.6M downloads.

---

## Architecture Patterns

### Recommended Structure

```
src-tauri/src/
├── tts/
│   ├── engine.rs        # NEW — EngineId enum, OfflineEngineSlot, load/release
│   ├── offline.rs       # Kokoro: init_engine_from_dir() extracted (mirror supertonic.rs)
│   ├── supertonic.rs    # unchanged; init_engine_from_dir() already exists
│   ├── streaming.rs     # gains per-engine GenerationConfig (lang, num_steps)
│   └── ...
├── models/
│   ├── mod.rs           # NEW
│   ├── manifest.rs      # NEW — url, sha256, byte sizes, required files (single source of truth)
│   ├── download.rs      # NEW — resume_offset / download_with_range / verify_sha256 / extract_tar_bz2
│   └── store.rs         # NEW — paths, status, size_on_disk, remove
└── commands/
    ├── tts.rs           # EngineId dispatch replaces `if engine == "offline"`
    └── models.rs        # NEW — model_status, start_model_download, cancel_model_download, remove_model

src/
├── lib/
│   ├── modelManager.ts  # NEW — module-level download controller (owns the Channel)
│   ├── engines.ts       # NEW — EngineId type, per-engine capabilities table
│   └── supertonicVoices.ts  # NEW or fold into offlineVoices.ts
├── stores/
│   ├── appStore.ts      # version:2 + migrate; nested selectedVoices; download slice
│   └── migrations.ts    # NEW — pure migrateAppState(), unit-tested
└── components/
    └── ModelManagerDialog.tsx  # NEW (per UI-SPEC)
```

---

### Pattern 1: One slot, not two states — single-active by construction (ENG-05, D-09/D-11)

**What:** `TtsEngineState` and `SupertonicEngineState` are *structurally identical* today — both are `pub struct X { pub engine: Arc<Mutex<Option<OfflineTts>>> }`. Two managed states means two slots means two possible residents. Collapse them into one.

**When to use:** This is the load-bearing refactor of the phase. Everything else in ENG-05 falls out of it.

```rust
// src-tauri/src/tts/engine.rs
use std::sync::Mutex;
use sherpa_onnx::OfflineTts;

#[derive(Copy, Clone, PartialEq, Eq, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EngineId { Google, Kokoro, Supertonic }

impl EngineId {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s {
            "google" => Ok(Self::Google),
            // Accept the legacy value so a stale frontend can never hard-fail.
            "kokoro" | "offline" => Ok(Self::Kokoro),
            "supertonic" => Ok(Self::Supertonic),
            other => Err(format!("Unknown engine: {other}")),
        }
    }
    pub fn is_offline(self) -> bool { !matches!(self, Self::Google) }
}

pub struct LoadedEngine {
    pub id: EngineId,
    pub tts: OfflineTts,     // Send + Sync; Drop calls SherpaOnnxDestroyOfflineTts
    pub sample_rate: u32,    // read once from engine.sample_rate(), never hardcoded
}

/// The ONLY place an offline engine can live. One slot ⇒ one resident engine.
pub struct OfflineEngineSlot {
    pub current: Mutex<Option<LoadedEngine>>,
}

impl OfflineEngineSlot {
    pub fn empty() -> Self { Self { current: Mutex::new(None) } }

    /// D-11: release whatever is resident. Idempotent.
    pub fn release(&self) {
        let mut g = self.current.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(e) = g.take() {
            eprintln!("Releasing offline engine: {:?}", e.id);
            drop(e); // Drop -> SherpaOnnxDestroyOfflineTts
        }
    }

    pub fn resident(&self) -> Option<EngineId> {
        self.current.lock().ok().and_then(|g| g.as_ref().map(|e| e.id))
    }
}
```

**Key link:** `.manage(OfflineEngineSlot::empty())` replaces **both** `.manage(engine_state)` and `.manage(supertonic_state)` in `lib.rs`, and the two `init_engine(...)` calls in `setup` are deleted (D-09). `PlaybackAbortState` stays.

**Lazy load on first Play** happens inside `synthesize`/`synthesize_streaming`: if `slot.resident() != Some(requested)`, release then load. Because model loading is blocking and slow (~0.5–2 s), it must run under `spawn_blocking`, and the `Mutex` guard must **not** be held across an `.await` — take the guard inside the blocking closure only.

**`release()` uses `unwrap_or_else(|e| e.into_inner())` deliberately:** a poisoned mutex must still be releasable, otherwise one panicking synthesis permanently strands ~280 MB.

---

### Pattern 2: Model manifest as the single source of truth (DL-01..DL-06)

**What:** every number the UI shows and every path the Rust touches comes from one const struct. This is what prevents the 139/123 MB drift from re-appearing.

```rust
// src-tauri/src/models/manifest.rs
pub struct ModelManifest {
    pub id: &'static str,
    pub display_name: &'static str,
    pub url: &'static str,
    pub archive_sha256: &'static str,
    pub archive_bytes: u64,     // download denominator
    pub extracted_bytes: u64,   // "on disk" / "frees" figure
    pub dir_name: &'static str, // top-level dir inside the tarball
    pub required_files: &'static [&'static str],
}

pub const SUPERTONIC_3: ModelManifest = ModelManifest {
    id: "supertonic",
    display_name: "Supertonic 3",
    url: crate::tts::supertonic::SUPERTONIC_DOWNLOAD_URL,
    archive_sha256: "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427",
    archive_bytes: 128_774_318,     // VERIFIED 2026-07-25
    extracted_bytes: 145_316_356,   // VERIFIED 2026-07-25 (9 files)
    dir_name: crate::tts::supertonic::SUPERTONIC_MODEL_DIRNAME,
    required_files: crate::tts::supertonic::SUPERTONIC_REQUIRED_FILES,
};

/// D-06 precheck: archive + extracted + headroom.
pub const REQUIRED_FREE_BYTES: u64 = 300 * 1024 * 1024; // 314.6 MB vs 274.1 MB actual need
```

**Status model** — one enum drives D-01, D-13, D-14 and the Settings row:

```rust
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase", tag = "status")]
pub enum ModelStatus {
    Missing,
    Partial { downloaded_bytes: u64, total_bytes: u64 }, // D-07 "Resume (X of Y)"
    Installed { bytes_on_disk: u64 },
    Downloading { downloaded_bytes: u64, total_bytes: u64 },
}
```

`Partial` is derived from the on-disk `.part` file length. `Installed` requires **all** `required_files` to be present — a half-extracted dir must read as `Missing`, not `Installed`, or D-14's "failed to load" path fires when D-01's prompt should have.

**Directory layout (unchanged from Phase 1, per DL-06):**
```
<app_data_dir>/models/supertonic/
├── sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2.part   # resume target
├── .staging-<uuid>/                                            # extraction scratch
└── sherpa-onnx-supertonic-3-tts-int8-2026-05-11/               # final, atomically renamed in
```

**Atomic install:** extract to `.staging-*`, confirm all 7 required files, then `fs::rename` the inner dir into place (same parent ⇒ same volume ⇒ atomic), then delete the `.part` and the staging dir. Never extract directly over the final path.

---

### Pattern 3: Per-engine `GenerationConfig` in the streaming path (ENG-04, D-15/D-16)

**What:** `streaming.rs::synthesize_streaming_audio` is already engine-agnostic in its signature (it takes `Arc<Mutex<Option<OfflineTts>>>`), but its body hardcodes `GenerationConfig { sid, speed: 1.0, ..Default::default() }`. For Supertonic that silently means `num_steps: 5` and **no `extra.lang`**.

> ### ⚠ CORRECTED 2026-07-25 by measurement during plan 02-06 — read this before quoting the paragraph below
>
> This section originally claimed that a **missing** `extra.lang` makes `generate_with_config` return `None`, producing a silent zero-chunk "success". **That is wrong.** Plan 02-06 wrote the specified regression test, ran it against the real model on sherpa-onnx 1.13.4, and it failed — the call returned 451,012 bytes of audio.
>
> **What actually happens:** omitting `extra.lang` falls back to **English phonemization**. Japanese text with no lang is byte-length-identical to the same text with `lang="en"` (318,504 B) and diverges from `lang="ja"` (383,248 B). Korean shows the same split. So the bug is **silently-wrong-audio**, not silent-no-audio — which is the worse failure for a pronunciation app, because silence gets reported by the user while wrong phonemes get trusted.
>
> **What genuinely returns `None`** is an unsupported lang *value* — `"zh"`, `"th"`, `"xx"` and `""` all verified. That is what justifies the `ChunkEvent::Error` guard, not a missing key.
>
> **The fix below is unchanged and still correct** — only the characterisation of the symptom changes. The regression test is named `supertonic_missing_lang_silently_renders_as_english`, not `..._produces_no_audio`.
>
> Also measured in 02-06: **`num_steps` 5 vs 8 changes the waveform but not its length** (260,788 B either way), so it carries no latency signal. D-16's per-engine streaming threshold (plan 02-13) cannot be inferred from `num_steps` and must be measured directly.
>
> Evidence: `02-06-SUMMARY.md`. Original claim traced to Phase 1's ZH/TH probe, which tested unsupported lang *values* and was over-generalised here to a missing key.

**Fix:** pass the config in, don't build it inside.

```rust
// streaming.rs — signature change
pub async fn synthesize_streaming_audio(
    text: String,
    gen_config: GenerationConfig,   // built by the caller per EngineId
    channel: Channel<ChunkEvent>,
    slot: Arc<OfflineEngineSlot>,
    abort_flag: Arc<AtomicBool>,
) -> Result<(), String>
```

```rust
// commands/tts.rs — per-engine config construction
fn gen_config_for(engine: EngineId, sid: i32, lang: &str) -> GenerationConfig {
    match engine {
        EngineId::Supertonic => {
            let mut extra = HashMap::new();
            extra.insert("lang".into(), serde_json::Value::String(lang.into()));
            GenerationConfig {
                sid, speed: 1.0,
                num_steps: crate::tts::supertonic::DEFAULT_NUM_STEPS, // 8, not the crate default 5
                extra: Some(extra),
                ..Default::default()
            }
        }
        EngineId::Kokoro => GenerationConfig { sid, speed: 1.0, ..Default::default() },
        EngineId::Google => unreachable!("google never reaches the offline path"),
    }
}
```

Also change `None => continue` to record the failure and emit `ChunkEvent::Error` if **every** sentence failed — otherwise a total failure looks like a successful empty synthesis. The `Error` variant already exists and is `#[allow(dead_code)]`; this is where it earns its keep.

**Per-engine threshold constants (D-16):**
```ts
// src/lib/engines.ts
export const STREAMING_THRESHOLD_CHARS: Record<OfflineEngineId, number> = {
  kokoro: 100,      // v1.0 value, unchanged
  supertonic: 60,   // provisional — see Pitfall 4; D-16 requires measuring in the running app
};
```

---

### Pattern 4: Background download — Channel + controller singleton + Zustand slice (D-02, D-04)

**What:** D-02 requires the download to survive the dialog closing, and both the dialog and the App-header pill need progress. A `Channel<T>` has exactly one `onmessage` consumer and would die with the component that created it.

**Structure:**
1. **Rust** spawns a `tokio::task` and sends `DownloadEvent`s down the `Channel` the invoke carried. `cancel_download` flips an `Arc<AtomicBool>` — exact mirror of `stop_synthesis`/`PlaybackAbortState`.
2. **TS** — `src/lib/modelManager.ts` is a module-level singleton (not a hook, not a component). It owns the `Channel`, holds the in-flight promise, and writes each event into the Zustand store.
3. **Zustand** gains a **non-persisted** download slice (`downloadStatus`, `downloadedBytes`, `totalBytes`, `downloadError`). It must be excluded from `partialize` — persisting a download-in-progress across restarts would resurrect a phantom.
4. Both `ModelManagerDialog` and the header pill subscribe to that slice. Unmounting either changes nothing.

```rust
// src-tauri/src/commands/models.rs
pub struct DownloadCancelState { pub flag: Arc<AtomicBool> }

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase", tag = "event", content = "data")]
pub enum DownloadEvent {
    #[serde(rename_all = "camelCase")]
    Progress { downloaded_bytes: u64, total_bytes: u64 },
    Verifying,
    Installing,
    Done { bytes_on_disk: u64 },
    #[serde(rename_all = "camelCase")]
    Failed { kind: String, message: String },  // kind: "network"|"integrity"|"disk"|"cancelled"
}
```

**Emit-rate discipline:** `chunk()` yields per TCP read (often 8–64 KB). At ~123 MiB that is thousands of events. **Throttle to ≥250 ms or ≥1 MiB between `Progress` sends** — otherwise the IPC channel floods the webview and the UI janks. The `62 MB of 139 MB · 45%` line only changes at integer-MB granularity anyway.

**Note:** the invoke promise for `start_model_download` stays pending for the whole download. The controller singleton must own it and `.catch()` it, or a dismissed dialog leaves an unhandled rejection.

---

### Pattern 5: Zustand v0 → v2 migration (STATE-01, STATE-02, UI-05)

**What:** widen `engine`, nest `selectedVoices`, add `version: 2` + `migrate`. **The stored version is `0`** (see Pitfall 2).

**Target shape:**
```ts
export type EngineId = "google" | "kokoro" | "supertonic";

interface PersistedV2 {
  selectedLanguage: string;
  speeds: Record<string, number>;                          // unchanged, per-language
  selectedVoices: Record<EngineId, Record<string, string>>; // NEW: nested by engine
  lastSupertonicVoice?: string;                            // D-20 carry-over seed
  cachedVoicesList: Voice[];
  engine: EngineId;
}
```

**Rule:** put the migration in a **pure exported function**, not an inline lambda. It is then unit-testable without touching `localStorage` or `persist.rehydrate()`.

See §Code Example 4 for the implementation.

**`partialize` must be updated** to include `lastSupertonicVoice` and to exclude the new download slice, or STATE-02 silently regresses.

---

### Pattern 6: Per-engine language capability table (ENG-02, UI-04, D-21/D-22)

**What:** Phase 1 measured that an unsupported language returns `None` in **0 ms** with an ambiguous error string that also covers "sid out of range". Never let the user reach it.

```ts
// src/lib/engines.ts
export const ENGINE_LANGUAGES: Record<EngineId, readonly string[] | "all"> = {
  google: "all",
  kokoro: "all",                                    // ZH/TH covered by Kokoro
  supertonic: ["en", "ja", "ko", "fr", "de", "es", "vi"] as const,
};

// Short names for the warning strip — LANGUAGES[].displayName says "Chinese (Mandarin)",
// which does not match D-21's mandated copy.
export const SHORT_LANGUAGE_NAME: Record<string, string> = { zh: "Chinese", th: "Thai" };

export const engineSupportsLanguage = (e: EngineId, lang: string) =>
  ENGINE_LANGUAGES[e] === "all" || (ENGINE_LANGUAGES[e] as readonly string[]).includes(lang);
```

This single predicate drives all four of: the `QualityIndicator` gap variant, the disabled `PlayButton`, the disabled-Play tooltip, and the Rust-side pre-validation. Mirror it in Rust (`SUPERTONIC_LANGS` already holds the list) so the backend rejects with a clear message even if the frontend is bypassed.

**Note the language-code seam:** `useTts.ts` currently sends `lang.googleLanguageCode` ("en-US", "ja-JP") to `synthesize`, while Supertonic needs the bare ISO code ("en", "ja"). The dispatcher must receive **both** the app language code and the Google code, or derive the bare code — do not `split('-')` the Google code and hope (`cmn-CN` → `cmn`, not `zh`).

---

### Pattern 7: Supertonic voice catalogue (UI-02, D-17/D-18/D-20)

**What:** `offline-voices.json` today is `{ model, sampleRate, voices: Record<lang, OfflineVoice[]> }` and holds only `en` and `ja` (Kokoro). Supertonic needs 10 voices that are **identical for all 7 languages** (D-18) — a per-language map would duplicate the same 10 entries seven times.

**Recommendation:** keep `offline-voices.json` as the Kokoro file, add a separate flat list for Supertonic, and unify behind `getVoicesFor(engine, lang)`.

```ts
// src/lib/supertonicVoices.ts
// Order and gender assignment are the OUTPUT of D-17's listen check.
// Do NOT ship a guessed mapping — sid 0-4 = male is explicitly NOT assumed.
export const SUPERTONIC_VOICES: OfflineVoice[] = [
  /* { id: <sid>, name: "Male 1",   gender: "Male" }, ... 10 entries, listen-verified */
];
```

`formatOfflineVoiceName` gains one branch so `Male 1` renders as `Male 1` rather than `Male 1 (Male)` — per UI-SPEC §5.

**D-20 seeding** belongs in the store, not the component: on read, `selectedVoices.supertonic[lang] ?? lastSupertonicVoice ?? SUPERTONIC_VOICES[0].id`. On write, update both `selectedVoices.supertonic[lang]` and `lastSupertonicVoice`.

---

### Anti-Patterns to Avoid

- **Extracting straight from the network stream.** Kills resume (D-07) and makes SHA-256-before-load (D-08) impossible. Download to `.part`, verify, then extract.
- **Extracting over the final directory.** A crash mid-extract leaves a dir that passes an `exists()` check but fails `required_files`. Stage + rename.
- **Holding the engine `Mutex` across `.await`.** `std::sync::MutexGuard` is `!Send`; the compiler will reject it, but the tempting workaround (`tokio::sync::Mutex`) makes the blocking `generate_with_config` call block the async runtime. Keep `std::sync::Mutex` and do all locking inside `spawn_blocking` — which is exactly what `offline.rs`/`supertonic.rs` already do.
- **Sending a progress event per `chunk()`.** Thousands of IPC messages. Throttle.
- **Writing the Zustand migration as an inline lambda.** Untestable without localStorage gymnastics. Extract it.
- **Letting `migrate` throw.** Zustand catches it and silently falls back to defaults, then overwrites storage — total data loss with no error (see Pitfall 2).
- **Deriving Supertonic's `lang` from `googleLanguageCode`.** `cmn-CN` ≠ `zh`.
- **Adding Supertonic to `tauri.conf.json` `bundle.resources`.** Pitfall #3 invariant; would triple the installer and is a hard gate on SC #1.
- **Trusting `dir.exists()` as "installed".** Use the 7-file check that `init_engine_from_dir` already performs.

---

## Don't Hand-Roll

| Problem | Don't build | Use instead | Why |
|---------|-------------|-------------|-----|
| Resumable chunked HTTP read | A `bytes_stream` + manual poll loop, or a raw `hyper` client | `reqwest::Response::chunk()` in a `while let` loop | No feature flag, no trait imports, natural `?` and cancellation points. |
| Range-resume header handling | Manual byte accounting across redirects | `RequestBuilder::header(RANGE, format!("bytes={offset}-"))` + reqwest's default redirect policy | Verified: `Range` is not in reqwest's sensitive-header strip list, and the endpoint returns a correct `Content-Range`. |
| bzip2 decompression | A bzip2 decoder, or shelling out to `tar`/`bunzip2` | `bzip2::read::BzDecoder` | Shelling out is not portable to Windows and is a code-execution surface. |
| tar extraction | Manual header parsing | `tar::Archive::unpack()` | Handles long names, symlink safety, permissions. |
| SHA-256 | Anything | `sha2::Sha256` + `io::copy` | Streaming digest over a 123 MiB file with 64 KB of RAM. |
| Free disk space | `statvfs`/`GetDiskFreeSpaceExW` FFI, or parsing `df` | `fs4::available_space(path)` | Two OS APIs, two error models, zero upside to owning it. |
| Persisted-state migration | Reading `localStorage` by hand at boot | zustand `persist` `version` + `migrate` | Already handles ordering vs hydration, re-writes storage post-migration, and the `merge` semantics. |
| Rust→JS progress transport | A polling `get_progress` command on a `setInterval` | `tauri::ipc::Channel<T>` (the `synthesize_streaming` precedent) | Push, typed, and already proven in this codebase. |
| Progress bar | A hand-rolled div with `aria-*` | `npx shadcn add progress` (`@base-ui/react/progress`, already installed) | Accessibility attributes and indeterminate state for free. |
| Two-step destructive confirm | An `AlertDialog` | The existing `removeState: "idle"\|"confirming"` + 3 s timeout in `SettingsDialog` | UI-SPEC mandates reuse; consistency beats a new modal. |

**Key insight:** the download path looks like plumbing but is dense with edge cases — servers that ignore `Range` and return `200` (must reset the file, not append), servers that return a `Content-Range` whose total disagrees with the manifest, `Content-Length` absent under `Transfer-Encoding: chunked`, and a `.part` file longer than the expected total (corrupt — must discard). Every one of these has been solved by the crates above except the *policy* for each, which is the thing worth writing carefully.

---

## Runtime State Inventory

This phase renames a persisted enum value (`engine: "offline"` → `"kokoro"`) and reshapes a persisted map, so the inventory applies.

| Category | Items found | Action required |
|----------|-------------|-----------------|
| **Stored data** | `localStorage["tts-app-storage"]` = `{"state":{selectedLanguage, speeds, selectedVoices, cachedVoicesList, engine},"version":0}`. `engine` may hold the literal `"offline"`; `selectedVoices` is a flat `Record<lang, voiceId>`. | **Both a data migration and a code edit.** `migrate()` rewrites existing records (`"offline"`→`"kokoro"`, flat map → nested); the store type/actions change how new records are written. `EngineId::parse` in Rust must also *accept* `"offline"` defensively for the window where a stale webview talks to a new backend. |
| **Live service config** | None. The app calls Google Cloud TTS with a user-supplied key and downloads from GitHub Releases. No dashboards, no workflow store, no ACLs, no service names registered anywhere. | None — verified by reading `google.rs`, `settings.rs`, and `AppState` (a single `reqwest::Client`). |
| **OS-registered state** | No scheduled tasks, launch agents, or daemons. **But:** the developer's AppData directory `~/Library/Application Support/com.tts.app/models/supertonic/` already contains a Phase-1 manual install — the extracted model **and a leftover 128,774,318-byte `.tar.bz2`** the Model Manager did not create. | (a) `remove_model` (D-26) must delete the extracted dir, any `*.tar.bz2`, any `*.part`, and any `.staging-*` — not just the dir, or the user "frees 139 MB" and 123 MiB of stale archive remains. (b) `model_status` must not be confused by the stray archive. (c) Dev machines start this phase in an "already installed" state — the download path needs a documented reset step for manual testing (`rm -rf` that directory). |
| **Secrets / env vars** | `tauri-plugin-secure-storage` key `"google_tts_api_key"` (`src/hooks/useSettings.ts:4`). No `.env` file exists in the repo. `dotenvy` is a declared Cargo dependency but is **never called** from `src-tauri/src/` (grep: zero hits). | **None** — the key name is untouched by this phase. Flag `dotenvy` as removable dead weight (optional cleanup, not required). |
| **Build artifacts** | `src-tauri/target/sherpa-onnx-prebuilt/` holds **two** prebuilt trees: `sherpa-onnx-v1.12.32-osx-arm64-static-lib/` (stale, pre-Phase-1) and `sherpa-onnx-v1.13.4-osx-arm64-static-lib/`. `Cargo.lock` carries two `reqwest` majors (0.11.27 + 0.13.2) and two `hyper` majors (0.14.32 + 1.8.1). | Neither blocks this phase. The stale 1.12.32 tree is harmless disk use (safe to delete). The double-reqwest is pre-existing tech debt worth recording in STATE.md, **not** worth fixing here. |

---

## Common Pitfalls

### Pitfall 1: Releasing the engine may not shrink RSS — ENG-05's headline number is at risk

**What goes wrong:** the plan asserts "switching engines releases the previous one, so RSS returns to single-engine levels", the code does exactly that, and the measured RSS after a Kokoro → Supertonic → Kokoro round-trip is still roughly the sum of both.

**Why it happens:** ONNX Runtime gives each `InferenceSession` an arena-based CPU allocator. Per the [official memory docs](https://onnxruntime.ai/docs/performance/tune-performance/memory.html), *"the memory allocated by the arena is never returned to the system; once allocated it always remains allocated"*, and [issue #26831](https://github.com/microsoft/onnxruntime/issues/26831) reports RSS growth across create/destroy cycles despite `ReleaseSession` and `ReleaseEnv`. `sherpa-onnx 1.13.4` exposes **no** `enable_cpu_mem_arena` knob (verified: `OfflineTtsModelConfig` has only `num_threads`, `debug`, `provider`), so the standard mitigation is unreachable. Even when the arena *is* freed to `malloc`, whether the process returns pages to the OS is allocator-dependent.

**How to avoid:** you largely can't — so frame the requirement correctly instead.
- The single-active policy's **real, certain** win is the lazy-init change: today `lib.rs` eagerly loads Kokoro **and** Supertonic in `setup`, so a Cloud-only user pays ~630 MB before touching anything. After D-09 they pay zero. That is the number worth leading with.
- Also certain: **peak concurrent** residency is capped at one engine. Two arenas are never live at once.
- **Uncertain:** whether the RSS *high-water mark* returns after a switch. D-28's manual measurement decides this, and D-28's rejection of an automated gate is vindicated.
- **Raise with the user:** ROADMAP SC #4 reads *"process RSS after Kokoro → Supertonic → Kokoro round-trips does not exceed the single-engine peak measured in Phase 1"*. If the arena behaviour holds, this is literally unachievable. Recommend re-wording toward "no more than one engine is ever resident, verified structurally, and the measured round-trip RSS is recorded" — but that is a scope call for the user, not for the planner to make silently.

**Warning signs:** RSS after release drops by <20 % of the load delta; RSS climbs monotonically across repeated switches.

**Confidence:** HIGH that the arena behaviour is documented and that sherpa-onnx exposes no control. MEDIUM on the magnitude in this specific app — Phase 1's own data hints at it (later loads in the same process showed 44–73 MB deltas instead of 271 MB, which the verifier correctly attributed to allocator reuse).

---

### Pitfall 2: The persisted version is `0`, and a throwing `migrate` destroys the user's settings silently

**What goes wrong:** the migrator is written as `if (version === 1) { … }`, never fires, and STATE-01 fails for every real v1.0 user. Or the migrator does fire, hits an unexpected shape, throws, and the user loses everything with no error anywhere.

**Why it happens:** two mechanics in `zustand/esm/middleware.mjs`:
1. The v1.0 store never passed `version`, so `persist` used its default `version: 0` and every `setItem` wrote `{"state":…,"version":0}`. When the new store declares `version: 2`, the guard `typeof stored.version === "number" && stored.version !== options.version` fires with `stored.version === 0` and calls `migrate(state, 0)`.
2. `hydrate()` is a promise chain ending in `.catch(e => postRehydrationCallback?.(undefined, e))`. A throw inside `migrate` means `set(stateFromStorage, true)` is **never reached** — the store keeps its defaults, no console error, no user-visible signal. The next `set()` calls `setItem()`, which writes the *default* state with `version: 2`. The original data is gone.

**How to avoid:**
- Handle `version <= 1` (both `0` and a hypothetical `1`), not `=== 1`.
- Make the migrator **total**: every field read defensively, every branch returning a valid `PersistedV2`, `try/catch` around the whole body returning `DEFAULT_PERSISTED_V2` on any surprise. Never `throw`.
- Add `onRehydrateStorage: () => (_s, err) => { if (err) console.error(...) }` so the silent path becomes at least a logged one.
- Unit-test the pure migrator with: a real v1.0 payload, `engine: "offline"`, `engine: "google"`, an unknown engine string, `selectedVoices: undefined`, `null`, an already-nested v2 map (idempotence), and `{}`.

**Warning signs:** manual test — write a v1.0-shaped payload into `localStorage`, reload, and confirm `engine === "kokoro"` **and** that `selectedVoices.kokoro` and `selectedVoices.google` both carry the old entries.

**Confidence:** HIGH — read directly from the installed zustand 5.0.12 source.

---

### Pitfall 3: The "139 MB" in the download UI is the wrong number

**What goes wrong:** the progress bar tops out at 88 % and the meta line reads `123 MB of 139 MB` forever, or the developer "fixes" it by scaling the percentage and the MB figure becomes fiction.

**Why it happens:** "~139 MB" is 138.58 **MiB** — the *extracted* payload. The *download* is 128,774,318 bytes = 122.81 MiB. UI-SPEC uses 139 in both the disk-usage copy (correct) and the download CTA + progress denominator (incorrect).

**How to avoid:** keep the two figures distinct and derive both from the manifest.

| Surface | Figure | Value |
|---------|--------|-------|
| `Download (…)` CTA, progress denominator, `Resume (… of …)` | `archive_bytes` | **123 MB** (122.81 MiB) |
| `… MB on disk` in Settings, `Frees ~… MB` in the remove confirm, "the model is about … MB" prose | `extracted_bytes` | **139 MB** (138.58 MiB) |

Format with `bytes / 1024 / 1024` rounded to an integer and labelled `MB`, matching the existing 139 convention. Using decimal `10^6` would render 129 and 145 and break parity with every number already written down.

**This is a UI-SPEC contract change.** UI-SPEC Open Question #2 gestures at it ("whether the CTA shows the manifest's exact byte-derived MB") but does not name the 123/139 split. The planner should either adopt the split above or take it back to the user — it must not be decided silently in a task.

**Confidence:** HIGH — both figures measured from the live endpoint and the extracted model on disk.

---

### Pitfall 4: Picking the streaming threshold from Kokoro's 100 instead of measuring

**What goes wrong:** the 100-char constant is reused for Supertonic, a 95-character sentence takes the non-streaming path, and first audio arrives ~1.6 s after Play — D-16's ~1 s target missed on the most common input length.

**Why it happens:** the two engines have different real-time factors and different fixed per-call costs, and character density varies enormously by script.

**How to derive a starting value** (Phase 1 data, macOS arm64, `num_threads: 2`, `num_steps: 8`, aggregate RTF 0.242):

`synth_ms ≈ 242 × audio_seconds`, so a 1000 ms budget buys ~4.13 s of audio. Using each language's measured seconds-per-character:

| Lang | s/char | Chars in ~4.13 s |
|------|--------|------------------|
| en | 0.0709 | 58 |
| fr | 0.0767 | 54 |
| de | 0.0647 | 64 |
| es | 0.0762 | 54 |
| vi | 0.0722 | 57 |
| **ja** | 0.193 | **21** |
| **ko** | 0.177 | **23** |

So ~55–60 for Latin scripts, ~21–23 for CJK. A single constant of **60** is the pragmatic pick (dense CJK then lands nearer 1.3 s), unless the planner wants a script-aware threshold.

Two caveats worth knowing before tuning: the **shortest** observed call in the entire 70-cell matrix was 510 ms for an 11-character Japanese sentence, implying a fixed per-call floor of roughly 400–450 ms — dropping the threshold below ~30 chars buys nothing. And every measurement above is Apple-Silicon; an Intel Windows laptop will be materially slower, so treat 60 as an upper bound rather than a target.

**How to close it:** D-16 explicitly requires measuring **in the running app**. Instrument `synthesize_streaming`'s first-chunk time with an `eprintln!`, run the 7 languages, and record the chosen constant with its evidence beside Kokoro's 100.

**Confidence:** HIGH on the arithmetic (recomputed from the verified coverage JSON). MEDIUM on 60 being the right final answer — hence the mandated measurement.

---

### Pitfall 5: The server ignores `Range` and the resume silently corrupts the file

**What goes wrong:** the `.part` file is opened in append mode, the server returns `200 OK` with the full body instead of `206`, the bytes are appended to the existing partial, the file ends up oversized, and the SHA-256 fails — twice — surfacing D-08's "corrupted" copy for what is actually a protocol mismatch.

**Why it happens:** a proxy, a captive portal, or a CDN failover can drop the `Range` header. The response is a perfectly valid `200`.

**How to avoid:** branch explicitly on the status.
```rust
match resp.status() {
    StatusCode::PARTIAL_CONTENT if offset > 0 => { /* append */ }
    StatusCode::OK => { offset = 0; file.set_len(0)?; /* restart, truncate */ }
    StatusCode::RANGE_NOT_SATISFIABLE => { /* .part >= total: discard and restart */ }
    s => return Err(format!("Download failed with HTTP {s}")),
}
```
Also guard the inverse: if the existing `.part` is already `>= archive_bytes`, delete it and start from zero rather than sending an unsatisfiable Range.

**Warning signs:** two consecutive SHA-256 failures on a healthy connection; a `.part` larger than `archive_bytes`.

**Confidence:** HIGH — standard HTTP semantics; the branch costs four lines.

---

### Pitfall 6: `app_data_dir()` does not exist yet on a fresh install

**What goes wrong:** the first-ever download fails with a bare `No such file or directory` before a single byte is fetched.

**Why it happens:** Tauri's `path().app_data_dir()` *resolves* a path; it does not create it. On a brand-new v1.1 install nothing has written there yet — Kokoro loads from `resource_dir()`, and the Google key lives in the OS keychain via `secure-storage`, so `~/Library/Application Support/com.tts.app/` may genuinely not exist.

**How to avoid:** `fs::create_dir_all(&models_dir)?` before the free-space check (which also needs an existing path for `statvfs`), and before opening the `.part` file.

**Confidence:** HIGH — Tauri path APIs are resolvers by contract.

---

### Pitfall 7: `SpeedSelector` is disabled for offline engines, and the clamp touches the wrong key

**What goes wrong:** the speed control is greyed out whenever there is no API key, including for Kokoro and Supertonic where the key is irrelevant — a live v1.0 bug the UI-03 work walks straight into.

**Why it happens:** `SpeedSelector.tsx` has `disabled={!hasApiKey}` with no engine condition. UI-SPEC §6 already mandates the fix: `disabled = engine === "google" && !hasApiKey`.

**Second-order issue:** `speeds` is keyed by **language**, not engine. D-23 says "a stored value below 0.7 is rewritten to 0.7 when Supertonic becomes active", which is ambiguous between "the current language's value" and "every language's value". Recommendation: clamp on read for the active language, and write the clamped value back on engine selection for the active language only — a user who never visits Japanese under Supertonic should keep their Japanese 0.5. **Flag this to the user rather than deciding it in a task**, since D-23 explicitly accepted losing the sub-0.7 preference.

**Also worth knowing:** speed never reaches Rust. `useTts.ts` → `playAudio(bytes, key, speed)` → `source.playbackRate.value = speed` with `preservesPitch = true`. Both Rust engines hardcode `speed: 1.0`. UI-03 is therefore a pure frontend change with no engine plumbing — and, strictly, no engine-imposed reason for a 0.7 floor. D-23 is locked; this is recorded so the executor does not go looking for a Rust change that does not exist.

**Confidence:** HIGH — read from `SpeedSelector.tsx`, `useTts.ts`, `audio.ts`, `offline.rs`, `streaming.rs`.

---

### Pitfall 8: The `Partial` state and the stray tarball confuse `model_status`

**What goes wrong:** the Settings row reads "Not downloaded" while 123 MiB of `.part` sits on disk, or Remove reports success while leaving the archive behind.

**Why it happens:** three files can coexist in `models/supertonic/`: the final directory, a `.part`, and (on any machine that did a Phase-1 manual install) a completed `.tar.bz2`. A naive `dir.exists()` check sees only one of them.

**How to avoid:** `model_status` inspects, in order — (1) final dir with all 7 required files → `Installed`; (2) `.part` with length in `1..archive_bytes` → `Partial`; (3) otherwise `Missing`. `remove_model` deletes the final dir, `*.part`, `*.tar.bz2`, and `.staging-*`, then removes `models/supertonic/` if empty.

**Confidence:** HIGH — the stray tarball was observed on the developer's machine during this research.

---

## Code Examples

### Example 1: Resumable chunked download (no `stream` feature)

```rust
// src-tauri/src/models/download.rs
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use reqwest::{Client, StatusCode, header::{RANGE, CONTENT_RANGE}};

pub struct DownloadOutcome { pub bytes: u64 }

/// Resume-capable download. `on_progress` is already throttled by the caller.
pub async fn download_with_range(
    client: &Client,
    url: &str,
    part_path: &Path,
    expected_total: u64,
    cancel: Arc<AtomicBool>,
    mut on_progress: impl FnMut(u64, u64),
) -> Result<DownloadOutcome, String> {
    // Existing partial length. A .part >= expected is corrupt -> restart clean (Pitfall 5).
    let mut offset = match std::fs::metadata(part_path) {
        Ok(m) if m.len() < expected_total => m.len(),
        Ok(_) => { let _ = std::fs::remove_file(part_path); 0 }
        Err(_) => 0,
    };

    let mut req = client.get(url);
    if offset > 0 {
        // reqwest does NOT strip Range on the cross-host redirect to
        // release-assets.githubusercontent.com (verified: only AUTHORIZATION, COOKIE,
        // cookie2, PROXY_AUTHORIZATION, WWW_AUTHENTICATE are stripped).
        req = req.header(RANGE, format!("bytes={offset}-"));
    }

    let mut resp = req.send().await.map_err(|e| format!("network: {e}"))?;

    let mut file: File = match resp.status() {
        StatusCode::PARTIAL_CONTENT if offset > 0 => {
            // Sanity-check the server's view of the total against the manifest.
            if let Some(cr) = resp.headers().get(CONTENT_RANGE).and_then(|v| v.to_str().ok()) {
                if let Some(total) = cr.rsplit('/').next().and_then(|t| t.parse::<u64>().ok()) {
                    if total != expected_total {
                        return Err(format!(
                            "server reports {total} bytes, manifest expects {expected_total}"
                        ));
                    }
                }
            }
            OpenOptions::new().append(true).open(part_path).map_err(|e| e.to_string())?
        }
        StatusCode::OK => {
            // Server ignored Range (proxy/CDN). Restart from zero rather than append.
            offset = 0;
            File::create(part_path).map_err(|e| e.to_string())?
        }
        StatusCode::RANGE_NOT_SATISFIABLE => {
            let _ = std::fs::remove_file(part_path);
            return Err("partial download was invalid; restart".into());
        }
        s => return Err(format!("network: HTTP {s}")),
    };

    let mut downloaded = offset;
    // chunk() is NOT behind the `stream` feature in reqwest 0.11 -- bytes_stream() is.
    while let Some(chunk) = resp.chunk().await.map_err(|e| format!("network: {e}"))? {
        if cancel.load(Ordering::Relaxed) {
            file.flush().map_err(|e| e.to_string())?;
            return Err("cancelled".into()); // D-07: .part is deliberately kept
        }
        file.write_all(&chunk).map_err(|e| format!("disk: {e}"))?;
        downloaded += chunk.len() as u64;
        on_progress(downloaded, expected_total);
    }
    file.flush().map_err(|e| e.to_string())?;
    Ok(DownloadOutcome { bytes: downloaded })
}
```
*Sources: [docs.rs/reqwest/0.11.27 `Response::chunk`](https://docs.rs/reqwest/0.11.27/reqwest/struct.Response.html#method.chunk); reqwest `v0.11.27/src/redirect.rs`; live `curl` Range probe 2026-07-25.*

---

### Example 2: Streaming SHA-256 verification (DL-04, D-08)

```rust
use sha2::{Digest, Sha256};
use std::fs::File;

pub fn verify_sha256(path: &std::path::Path, expected_hex: &str) -> Result<(), String> {
    let mut file = File::open(path).map_err(|e| format!("disk: {e}"))?;
    let mut hasher = Sha256::new();
    // Streams in 8 KB blocks -- constant memory over a 123 MiB file.
    std::io::copy(&mut file, &mut hasher).map_err(|e| format!("disk: {e}"))?;
    let got = hex_lower(&hasher.finalize());
    if got.eq_ignore_ascii_case(expected_hex) {
        Ok(())
    } else {
        Err(format!("integrity: expected {expected_hex}, got {got}"))
    }
}

fn hex_lower(bytes: &[u8]) -> String {
    use std::fmt::Write;
    bytes.iter().fold(String::with_capacity(bytes.len() * 2), |mut s, b| {
        let _ = write!(s, "{b:02x}"); s
    })
}
```

**D-08 control flow** (the "one silent retry" rule):
```rust
for attempt in 0..2 {
    download_with_range(...).await?;
    match verify_sha256(&part, manifest.archive_sha256) {
        Ok(()) => break,
        Err(_) if attempt == 0 => {
            // First mismatch: discard and restart from zero. NO UI (per UI-SPEC).
            let _ = std::fs::remove_file(&part);
            continue;
        }
        Err(e) => return Err(e), // Second mismatch: surfaces the D-08 copy
    }
}
```

---

### Example 3: Verified-then-staged extraction

```rust
use bzip2::read::BzDecoder;
use std::fs;
use std::path::Path;

/// Extract <part>.tar.bz2 into a staging dir, validate, then atomically rename in.
/// Called ONLY after verify_sha256 has passed (D-08: never load unverified files).
pub fn install_from_archive(
    archive: &Path,
    models_dir: &Path,   // <app_data>/models/supertonic
    dir_name: &str,      // "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
    required: &[&str],
) -> Result<u64, String> {
    let staging = models_dir.join(format!(".staging-{}", std::process::id()));
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(|e| format!("disk: {e}"))?;

    let f = fs::File::open(archive).map_err(|e| format!("disk: {e}"))?;
    // The tarball contains exactly one top-level dir, flat, 9 files (verified 2026-07-25).
    tar::Archive::new(BzDecoder::new(f))
        .unpack(&staging)
        .map_err(|e| { let _ = fs::remove_dir_all(&staging); format!("extract: {e}") })?;

    let extracted = staging.join(dir_name);
    for name in required {
        if !extracted.join(name).exists() {
            let _ = fs::remove_dir_all(&staging);
            return Err(format!("extract: archive is missing {name}"));
        }
    }

    let final_dir = models_dir.join(dir_name);
    let _ = fs::remove_dir_all(&final_dir);
    // Same parent -> same volume -> atomic rename.
    fs::rename(&extracted, &final_dir).map_err(|e| format!("disk: {e}"))?;
    let _ = fs::remove_dir_all(&staging);
    let _ = fs::remove_file(archive);   // reclaim the 123 MiB

    dir_size(&final_dir)
}

fn dir_size(dir: &Path) -> Result<u64, String> {
    let mut total = 0u64;
    for e in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let e = e.map_err(|x| x.to_string())?;
        let m = e.metadata().map_err(|x| x.to_string())?;
        total += if m.is_dir() { dir_size(&e.path())? } else { m.len() };
    }
    Ok(total)
}
```

---

### Example 4: The pure, total Zustand migrator (STATE-01, D-19, D-20)

```ts
// src/stores/migrations.ts
import type { Voice } from "@/lib/tauri";

export type EngineId = "google" | "kokoro" | "supertonic";
const ENGINES: EngineId[] = ["google", "kokoro", "supertonic"];

export interface PersistedV2 {
  selectedLanguage: string;
  speeds: Record<string, number>;
  selectedVoices: Record<EngineId, Record<string, string>>;
  lastSupertonicVoice?: string;
  cachedVoicesList: Voice[];
  engine: EngineId;
}

export const DEFAULT_PERSISTED_V2: PersistedV2 = {
  selectedLanguage: "en",
  speeds: {},
  selectedVoices: { google: {}, kokoro: {}, supertonic: {} },
  cachedVoicesList: [],
  engine: "google",
};

const toEngineId = (v: unknown): EngineId => {
  // v1.0 wrote "offline"; STATE-01 renames it to "kokoro".
  if (v === "offline" || v === "kokoro") return "kokoro";
  if (v === "supertonic") return "supertonic";
  return "google";
};

const isFlatVoiceMap = (v: unknown): v is Record<string, string> =>
  !!v && typeof v === "object" && !Array.isArray(v) &&
  Object.values(v as Record<string, unknown>).every((x) => typeof x === "string");

/**
 * Pure and TOTAL. Never throws: zustand's hydrate() swallows a thrown migrate,
 * leaves the store at defaults, and then overwrites storage with those defaults
 * on the next set() -- silent total data loss.
 *
 * NOTE the version literal: the v1.0 store never set `version`, so persist
 * defaulted it to 0 and wrote {"state":...,"version":0}. This is called with 0,
 * NOT 1. `<= 1` is used so a hypothetical intermediate also lands here.
 */
export function migrateAppState(persisted: unknown, version: number): PersistedV2 {
  try {
    const p = (persisted ?? {}) as Record<string, unknown>;

    if (version >= 2) {
      // Already v2 (or newer): normalise the buckets and pass through. Idempotent.
      const sv = (p.selectedVoices ?? {}) as Record<string, unknown>;
      const buckets = { ...DEFAULT_PERSISTED_V2.selectedVoices };
      for (const e of ENGINES) if (isFlatVoiceMap(sv[e])) buckets[e] = { ...(sv[e] as Record<string, string>) };
      return { ...DEFAULT_PERSISTED_V2, ...(p as object), selectedVoices: buckets } as PersistedV2;
    }

    // --- v0/v1 -> v2 ---
    const flat = isFlatVoiceMap(p.selectedVoices) ? p.selectedVoices : {};
    return {
      selectedLanguage: typeof p.selectedLanguage === "string" ? p.selectedLanguage : "en",
      speeds: (p.speeds && typeof p.speeds === "object" && !Array.isArray(p.speeds))
        ? (p.speeds as Record<string, number>) : {},
      // D-19: the v1 flat map is copied into BOTH google and kokoro. Supertonic
      // starts empty; VoiceSelector's auto-select-valid-voice effects correct any
      // entry that is wrong for the engine that ends up active.
      selectedVoices: { google: { ...flat }, kokoro: { ...flat }, supertonic: {} },
      cachedVoicesList: Array.isArray(p.cachedVoicesList) ? (p.cachedVoicesList as Voice[]) : [],
      engine: toEngineId(p.engine),
    };
  } catch {
    return DEFAULT_PERSISTED_V2;
  }
}
```

Wiring:
```ts
// src/stores/appStore.ts
persist(storeCreator, {
  name: "tts-app-storage",
  version: 2,
  migrate: migrateAppState,
  partialize: (s) => ({
    selectedLanguage: s.selectedLanguage,
    speeds: s.speeds,
    selectedVoices: s.selectedVoices,
    lastSupertonicVoice: s.lastSupertonicVoice,  // D-20 seed -- MUST be listed or it won't persist
    cachedVoicesList: s.cachedVoicesList,
    engine: s.engine,
    // download slice deliberately absent: a live download must not survive restart
  }),
  onRehydrateStorage: () => (_state, error) => {
    if (error) console.error("[appStore] rehydration failed", error);
  },
})
```
*Source: `node_modules/zustand/esm/middleware.mjs:328-435` (installed 5.0.12), verified by direct read.*

---

### Example 5: Free-space precheck (D-06)

```rust
use crate::models::manifest::REQUIRED_FREE_BYTES;

/// Returns Ok(available) or Err(available) so the UI can show both figures.
pub fn ensure_free_space(models_dir: &std::path::Path) -> Result<u64, u64> {
    // statvfs/GetDiskFreeSpaceExW need an existing path (Pitfall 6).
    let _ = std::fs::create_dir_all(models_dir);
    let available = fs4::available_space(models_dir).unwrap_or(u64::MAX);
    if available >= REQUIRED_FREE_BYTES { Ok(available) } else { Err(available) }
}
```
`unwrap_or(u64::MAX)` is deliberate: an unreadable filesystem should not block a download that would otherwise succeed. The download itself will fail with a disk error if space genuinely runs out, which is the honest failure.
*Source: [docs.rs/fs4/1.1.0](https://docs.rs/fs4/1.1.0/fs4/fn.available_space.html) — crate-root free function, no feature gate.*

---

### Example 6: The D-17 voice listen harness

D-17 requires spot-listening all 10 sids before naming them. Phase 1 already built the pattern (`listen_check` in `tests/supertonic_spike.rs`: write WAV to temp → `afplay` → delete).

```rust
// src-tauri/tests/supertonic_voices.rs
#[test]
#[ignore] // requires the real model + speakers; run manually
fn listen_all_ten_sids() {
    let state = init_supertonic();
    let guard = state.engine.lock().unwrap();
    let engine = guard.as_ref().unwrap();
    for sid in 0..engine.num_speakers() {
        eprintln!("\n=== sid {sid} — note Male/Female ===");
        let out = spike::synth_once(engine, "Hello, this is a test of my voice.",
                                    sid, "en", spike::DEFAULT_NUM_STEPS, 1.0);
        assert_eq!(out.status, "ok", "sid {sid} failed");
        // write temp WAV -> afplay -> remove (same shape as Phase 1's listen_check)
    }
}
```
The output of this run is the literal content of `SUPERTONIC_VOICES` in `src/lib/supertonicVoices.ts`. It is a **manual task with a written artifact**, not an automated test.

---

## State of the Art

| Old approach | Current approach | When changed | Impact here |
|--------------|------------------|--------------|-------------|
| `reqwest` 0.11 + hyper 0.14 | `reqwest` 0.13 + hyper 1.x | reqwest 0.12 (2024), 0.13 (2026) | The project already compiles both (tauri 2.10.3 → reqwest 0.13.2). Unifying would *shrink* the build, but is out of scope. Record as debt. |
| `bzip2` via C `bzip2-sys` | `bzip2` 0.5+ defaults to pure-Rust `libbz2-rs-sys` | bzip2 0.5, 2025 | Removes a C toolchain requirement from the runtime dependency set — the safer Windows story. |
| `fs2` | `fs4` | fs2 unmaintained since ~2021 | Use `fs4 1.1`. |
| `sha2` 0.10 / `digest` 0.10 | `sha2` 0.11 / `digest` 0.11 | sha2 0.11.0, 2026-03 | **Stay on 0.10** — 0.10.9 is already compiled here via `tauri-codegen`; 0.11 would add a second `digest` tree for no benefit. |
| Tauri v1 allowlist | Tauri v2 capabilities/permissions ACL | Tauri 2.0, 2024 | The ACL covers **plugin** commands. App commands from `generate_handler!` are allowed to all windows by default — **no `capabilities/default.json` change is needed for this phase.** |

**Deprecated / not applicable:**
- `bytes_stream()` + `futures_util::StreamExt` — still valid, but `chunk()` is simpler and needs no feature flag.
- ONNX Runtime `enable_cpu_mem_arena=false` — the documented arena mitigation, **not reachable** through sherpa-onnx 1.13.4's config surface.

---

## Open Questions

1. **Windows + Linux verification (CONTEXT's own "Undecided")**
   - **What we know:** Phase 1 D-04 reduced the spike to macOS and deferred both platforms here. `.github/workflows/` has `build-macos.yml` and `build-windows.yml` (tag/`workflow_dispatch` release builds only, **no test job**) and **no Linux workflow at all**. The developer has local macOS (primary) and Windows access. All Phase 1 latency/RSS numbers are Apple-Silicon.
   - **What's unclear:** whether v1.1 ships claiming Windows support, and whether Linux is in scope at all given no workflow exists.
   - **Recommendation:** scope this explicitly as "Windows smoke: download → verify → extract → load → synthesize EN + JA, plus a `%APPDATA%` path check", drop Linux from v1.1 unless the user asks, and treat the D-16 threshold measured on macOS as an upper bound to re-check on Windows. **Take to the user — this is a scope decision, not a technical one.**

2. **The 123 MB / 139 MB split in the download copy (Pitfall 3)**
   - **What we know:** download = 122.81 MiB, extracted = 138.58 MiB. UI-SPEC uses 139 for both.
   - **What's unclear:** whether the user wants the CTA to read the true download size or to keep a single "139" everywhere for simplicity.
   - **Recommendation:** adopt the split (`archive_bytes` for download surfaces, `extracted_bytes` for disk surfaces). It is the only option where the progress bar reaches 100 %. **Confirm with the user, since UI-SPEC is an approved contract.**

3. **Does releasing an engine actually return RSS? (Pitfall 1)**
   - **What we know:** ONNX arenas are documented not to return memory to the OS; sherpa-onnx exposes no control; `Drop` correctly destroys the session.
   - **What's unclear:** the magnitude in this app on this platform.
   - **Recommendation:** D-28's manual GUI measurement is the right instrument. Do it **early** in the phase, not at verification time — if RSS does not return, ROADMAP SC #4's wording needs a conversation before the phase claims to satisfy it.

4. **D-23's clamp scope: current language or all languages?**
   - **What we know:** `speeds` is keyed by language. D-23 says "a stored value below 0.7 is rewritten to 0.7 when Supertonic becomes active" and explicitly accepts losing the preference.
   - **Recommendation:** clamp-on-read + write-back for the **active language only**. Flag to the user; do not decide silently.

5. **Retire or keep `test_supertonic`? (CONTEXT discretion; Phase 1 D-09 deferred it here)**
   - **What we know:** `test_supertonic` and the `pub mod spike` facade in `lib.rs` exist solely for the spike. `tests/supertonic_spike.rs` (6 `#[ignore]`d tests) is the known-good regression baseline and drives the same cores through the facade — retiring the facade would break the harness.
   - **Recommendation:** **keep** the `spike` facade (the harness is a Phase 2 asset for regression-checking the refactor), **remove** `test_supertonic` from `generate_handler!` once the new engine dispatcher is proven. Removing the command is safe; removing the facade is not.

6. **Should `offline.rs` gain an `init_engine_from_dir` core?**
   - Phase 1's verification notes that `kokoro_still_works` rebuilds Kokoro's config field-for-field because `offline::init_engine` is `AppHandle`-bound, and recommends collapsing the two once `offline.rs` is free to change (which it now is). The lazy-load refactor needs an `AppHandle`-free core anyway. **Recommendation:** do it — it closes a known drift risk at near-zero marginal cost.

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Frontend framework | `vitest 4.1` + `jsdom 29` + `@testing-library/react 16.3` (installed, **not yet used** — every existing test is a lib/store test) |
| Frontend config | `vitest.config.ts` (`globals: true`, `environment: "jsdom"`, `setupFiles: ["./src/test/setup.ts"]`, `include: ["src/**/*.test.{ts,tsx}"]`) |
| Backend framework | `cargo test` — 25 lib unit tests + `src-tauri/tests/supertonic_spike.rs` (6 `#[ignore]`d, need the real model) |
| Frontend quick run | `npx vitest run src/stores src/lib` |
| Backend quick run | `cd src-tauri && cargo test --lib` |
| Full suite | `npm test && (cd src-tauri && cargo test)` |
| CI | **None for tests.** `.github/workflows/*.yml` are tag/manual release builds only. Validation is local. |

### Phase Requirements → Test Map

| Req | Behavior | Type | Automated command | Exists? |
|-----|----------|------|-------------------|---------|
| STATE-01 | `engine: "offline"` → `"kokoro"`; flat `selectedVoices` copied into `google` + `kokoro`; migrator is total (undefined/null/`{}`/unknown engine/already-v2) and never throws | unit | `npx vitest run src/stores/migrations.test.ts` | ❌ Wave 0 |
| STATE-02 | `partialize` emits the v2 shape incl. `lastSupertonicVoice`; hydrate → mutate → rehydrate round-trips | unit | `npx vitest run src/stores/appStore.test.ts` | ⚠️ file exists, **must be updated** — it currently asserts `setEngine("offline")` |
| UI-05 / D-20 | Voice memory nests per engine; Supertonic seeds from `lastSupertonicVoice`, then falls back to the first voice | unit | `npx vitest run src/stores/appStore.test.ts` | ❌ Wave 0 |
| UI-03 / D-23 | Supertonic speed list is `[0.7…2.0]`; a stored `0.5` reads back as `0.7`; `disabled = engine==="google" && !hasApiKey` | unit | `npx vitest run src/lib/engines.test.ts` | ❌ Wave 0 (extract the clamp to a pure `clampSpeedForEngine`) |
| UI-04 / ENG-02 | `engineSupportsLanguage("supertonic","zh") === false`; `"ja") === true`; exactly 7 supported | unit | `npx vitest run src/lib/engines.test.ts` | ❌ Wave 0 |
| UI-04 (render) | Gap strip renders with `role="alert"` for supertonic+zh, and `Switch to Kokoro` sets `engine==="kokoro"` | component | `npx vitest run src/components/QualityIndicator.test.tsx` | ❌ Wave 0 (**first component test in the repo**) |
| DL-03 | Range resume appends from `.part`; `200` response truncates and restarts; `416` discards; oversized `.part` discarded | integration | `cd src-tauri && cargo test --test model_download` | ❌ Wave 0 (needs a local HTTP double) |
| DL-04 / D-08 | `verify_sha256` accepts the true digest, rejects a flipped byte; first mismatch retries silently, second surfaces the error | unit | `cd src-tauri && cargo test verify_sha256` | ❌ Wave 0 |
| DL-01/DL-06 | `model_status` → `Missing` / `Partial{n}` / `Installed`; a dir missing one of the 7 required files reads `Missing`, not `Installed` | unit | `cd src-tauri && cargo test model_status` | ❌ Wave 0 (`tempfile` fixtures) |
| DL-05 | `remove_model` deletes the dir, `*.part`, `*.tar.bz2`, `.staging-*` | unit | `cd src-tauri && cargo test remove_model` | ❌ Wave 0 |
| DL-06 | Extraction produces all 7 required files under `dir_name`; staging dir is gone; final path is under AppData | unit | `cd src-tauri && cargo test install_from_archive` | ❌ Wave 0 (build a ~2 KB fixture `.tar.bz2` in-test with `tar`+`bzip2` writers) |
| D-06 | `ensure_free_space` returns `Err(available)` below the threshold | unit | `cd src-tauri && cargo test ensure_free_space` | ❌ Wave 0 |
| ENG-01/ENG-05 | `EngineId::parse` maps `"offline"`→Kokoro, rejects garbage; `OfflineEngineSlot` holds ≤1; `release()` is idempotent and survives a poisoned lock | unit | `cd src-tauri && cargo test --lib engine` | ❌ Wave 0 |
| ENG-04 | `gen_config_for(Supertonic, …)` sets `extra.lang` and `num_steps == 8`; Kokoro sets neither | unit | `cd src-tauri && cargo test gen_config_for` | ❌ Wave 0 |
| ENG-04 (real) | A 4-sentence paragraph emits ≥4 `Audio` chunks then `Finished` on Supertonic | integration | `cd src-tauri && cargo test --test supertonic_spike -- --ignored` | ⚠️ extend the existing harness |
| ENG-05 (regression) | Phase 1's coverage/stress/unsupported results still reproduce after the refactor | integration | `cd src-tauri && cargo test --test supertonic_spike -- --ignored --test-threads=1` | ✅ exists |
| **ENG-03 / D-27** | Synthesis succeeds with the network physically off | **manual** | Airplane mode → Play on Supertonic → record in `02-VERIFICATION.md` | manual by decision |
| **ENG-05 / D-28** | GUI RSS across Kokoro → Supertonic → Kokoro | **manual** | Activity Monitor / Task Manager, method + numbers recorded | manual by decision (see Pitfall 1) |
| **UI-02 / D-17** | sid → Male/Female mapping | **manual** | `cargo test --test supertonic_voices listen_all_ten_sids -- --ignored --nocapture` | manual by decision |
| **DL-01..05 (e2e)** | Full download → progress → hide → resume → verify → install → auto-switch → remove | **manual** | Delete the AppData model dir first (it is pre-populated on the dev machine) | manual — a 123 MiB fetch is not an automated test |

### Sampling Rate

- **Per task commit:** `npx vitest run src/stores src/lib` **and** `cd src-tauri && cargo test --lib` (both < 30 s; the Rust lib suite has no model dependency).
- **Per wave merge:** `npm test && (cd src-tauri && cargo test)` — full suite, `#[ignore]`d model tests excluded so it stays green on a clean checkout.
- **Phase gate:** full suite green, **plus** `cargo test --test supertonic_spike -- --ignored --test-threads=1` on a machine with the model, **plus** the four manual runs above recorded in `02-VERIFICATION.md`.

### Wave 0 Gaps

- [ ] `src/test/setup.ts` — add `import "@testing-library/jest-dom/vitest";`. The packages are installed but never imported, so `toBeInTheDocument()` etc. do not exist today. **Blocks every component test.**
- [ ] `src/stores/migrations.ts` + `migrations.test.ts` — the pure migrator and its table-driven tests (STATE-01).
- [ ] `src/lib/engines.ts` + `engines.test.ts` — `EngineId`, `ENGINE_LANGUAGES`, `engineSupportsLanguage`, `clampSpeedForEngine`, `STREAMING_THRESHOLD_CHARS` (UI-03, UI-04, ENG-02, D-16).
- [ ] `src/components/QualityIndicator.test.tsx` — first component test in the repo; establishes the render-test pattern.
- [ ] `src-tauri/tests/model_download.rs` — needs an HTTP double that can return `206` + a hand-set `Content-Range`. Either ~40 lines of `tokio::net::TcpListener` (zero new deps) or `httpmock 0.8` as a dev-dep.
- [ ] `src-tauri` dev-dependency: `tempfile = "3"` — filesystem fixtures without the spike harness's hardcoded `/tmp/...` paths.
- [ ] Test fixture: a ~2 KB `.tar.bz2` built in-test via `tar::Builder` + `bzip2::write::BzEncoder`, containing stub files named after `SUPERTONIC_REQUIRED_FILES` — exercises the extractor without a 123 MiB download.
- [ ] `src/stores/appStore.test.ts` — **update**: it asserts `setEngine("offline")` and `selectedVoices` as a flat map. Both break under the v2 shape.
- [ ] `src-tauri/tests/supertonic_voices.rs` — the D-17 listen harness (manual, `#[ignore]`d).

---

## Sources

### Primary (HIGH confidence)
- Local dependency tree — `Cargo.lock`, `cargo tree -i` (reqwest 0.11.27 + 0.13.2, hyper 0.14.32 + 1.8.1, sha2 0.10.9, tar 0.4.45, bzip2 0.4.4, futures-util 0.3.32, tokio 1.50.0)
- Vendored `sherpa-onnx 1.13.4` source (`~/.cargo/registry/src/.../sherpa-onnx-1.13.4/src/tts.rs`) — `OfflineTts` Drop/Send/Sync, `GenerationConfig` defaults, `OfflineTtsModelConfig` fields, absence of arena controls
- Installed `zustand 5.0.12` (`node_modules/zustand/esm/middleware.mjs`, `middleware/persist.d.ts`) — default `version: 0`, migrate trigger condition, throw-swallowing `.catch`
- Live HTTP Range probe against `SUPERTONIC_DOWNLOAD_URL`, 2026-07-25 — `206`, `accept-ranges: bytes`, `content-range: bytes 0-1023/128774318`
- Local model measurement — `shasum -a 256` (digest match), `stat` (128,774,318 / 145,316,356 bytes, 9 flat files)
- [docs.rs/reqwest/0.11.27 `Response`](https://docs.rs/reqwest/0.11.27/reqwest/struct.Response.html) — `chunk()` not feature-gated, `bytes_stream()` is
- [reqwest `v0.11.27/src/redirect.rs`](https://github.com/seanmonstar/reqwest/blob/v0.11.27/src/redirect.rs) — `remove_sensitive_headers` list
- [Tauri 2 — Capabilities](https://v2.tauri.app/security/capabilities/) — app commands allowed by default
- [docs.rs/fs4/1.1.0 `available_space`](https://docs.rs/fs4/1.1.0/fs4/fn.available_space.html)
- [ONNX Runtime — Memory consumption](https://onnxruntime.ai/docs/performance/tune-performance/memory.html) — arena never returns memory to the system
- crates.io API, 2026-07-25 — sha2 0.11.0, tar 0.4.46, bzip2 0.6.1, fs4 1.1.0, tempfile 3.27.0, httpmock 0.8.3, wiremock 0.6.5, libbz2-rs-sys 0.2.5
- Project codebase — `lib.rs`, `commands/tts.rs`, `tts/{offline,streaming,supertonic}.rs`, `Cargo.toml`, `tauri.conf.json`, `capabilities/default.json`, `appStore.ts`, `useTts.ts`, `audio.ts`, `VoiceSelector.tsx`, `SpeedSelector.tsx`, `QualityIndicator.tsx`, `SettingsDialog.tsx`, `offline-voices.json`, `languages.ts`, `vitest.config.ts`, `src/test/setup.ts`, `.github/workflows/`

### Secondary (MEDIUM confidence)
- [crates.io bzip2 0.6.1 metadata](https://crates.io/crates/bzip2) — `default = ["dep:libbz2-rs-sys"]` pure-Rust backend (read from the API, not from a rendered doc page)
- [onnxruntime issue #26831](https://github.com/microsoft/onnxruntime/issues/26831) — RSS not released by `ReleaseSession`/`ReleaseEnv` (a user report, corroborated by the official memory docs above)
- `.planning/phases/01-supertonic-integration-spike/01-VERIFICATION.md` — RTF 0.242, per-language latency and audio duration, ~270–295 MB per-engine RSS, ZH/TH failure mode

### Tertiary (LOW confidence — flagged)
- Derived streaming threshold of ~60 chars (Pitfall 4) — arithmetic on verified Phase 1 data, but D-16 mandates an in-app measurement before it is committed as a constant.
- The claim that `bzip2 0.6`'s pure-Rust backend is production-ready for this workload — inferred from 27.6M downloads and the Trifecta Tech Foundation provenance, **not** from decompressing this specific tarball with it. Cheap to de-risk: the extractor unit test with a fixture tarball settles it in the first wave.

---

## Metadata

**Confidence breakdown:**
- **Standard stack:** HIGH — every crate was checked against the project's actual lockfile and against crates.io on the research date; three of the four are already compiled in this tree.
- **Architecture (single slot, lazy load, dispatcher):** HIGH — the two engine states are already structurally identical, `streaming.rs` already takes the generic `Arc<Mutex<Option<OfflineTts>>>`, and `supertonic.rs`'s pure-core/wrapper split means the refactor is additive.
- **Download / resume / verify / extract:** HIGH — Range support, the SHA-256 target, the byte counts, and the archive layout were all measured, not assumed.
- **State migration:** HIGH — read from the installed zustand source, including the two failure modes (`version === 0`, swallowed throw).
- **Memory release (ENG-05 SC #4):** MEDIUM — the mechanism is documented and sherpa-onnx's lack of a knob is verified, but the magnitude in this app is genuinely unknown and must be measured.
- **Streaming threshold (D-16):** MEDIUM — arithmetic is sound, the constant is provisional by decision.
- **Voice sid → gender mapping (D-17):** LOW by nature — undocumented upstream, resolvable only by listening.

**Research date:** 2026-07-25
**Valid until:** ~2026-08-24 (30 days). Shorter watch items: the GitHub release asset URL and its `etag`/`last-modified` (a re-published asset would invalidate the pinned SHA-256), and `sherpa-onnx` releases (a version bump could change the config surface).
