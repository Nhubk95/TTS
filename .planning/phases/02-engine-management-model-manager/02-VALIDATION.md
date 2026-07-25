---
phase: 2
slug: engine-management-model-manager
status: approved
nyquist_compliant: true
wave_0_complete: false
created: 2026-07-25
approved: 2026-07-25
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Derived from `02-RESEARCH.md` § Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.1 + jsdom 29 + @testing-library/react 16.3 (frontend) · `cargo test` (backend) |
| **Config file** | `vitest.config.ts` (`globals: true`, `environment: "jsdom"`, `setupFiles: ["./src/test/setup.ts"]`) |
| **Quick run command** | `npx vitest run src/stores src/lib && (cd src-tauri && cargo test --lib)` |
| **Full suite command** | `npm test && (cd src-tauri && cargo test)` |
| **Estimated runtime** | ~30 seconds (quick) · ~90 seconds (full, excluding `#[ignore]`d model tests) |

**CI note:** there is **no test CI**. Both `.github/workflows/*.yml` are tag-triggered release builds. All validation is local.

---

## Sampling Rate

- **After every task commit:** `npx vitest run src/stores src/lib && (cd src-tauri && cargo test --lib)` — both under 30s, neither depends on the 139 MB model
- **After every plan wave:** `npm test && (cd src-tauri && cargo test)` — `#[ignore]`d model tests excluded so it stays green on a clean checkout
- **Before `/gsd:verify-work`:** full suite green, **plus** `cd src-tauri && cargo test --test supertonic_spike -- --ignored --test-threads=1` on a machine with the model, **plus** the manual runs below recorded in `02-VERIFICATION.md`
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| STATE-01 | `engine: "offline"` → `"kokoro"`; flat `selectedVoices` copied into `google` + `kokoro`; migrator is total (undefined/null/`{}`/unknown engine/already-v2) and never throws | unit | `npx vitest run src/stores/migrations.test.ts` | ❌ W0 | ⬜ pending |
| STATE-02 | `partialize` emits the v2 shape incl. `lastSupertonicVoice`; hydrate → mutate → rehydrate round-trips | unit | `npx vitest run src/stores/appStore.test.ts` | ⚠️ exists, must be updated (asserts `setEngine("offline")`) | ⬜ pending |
| UI-05 / D-20 | Voice memory nests per engine; Supertonic seeds from `lastSupertonicVoice`, then falls back to the first voice | unit | `npx vitest run src/stores/appStore.test.ts` | ❌ W0 | ⬜ pending |
| UI-03 / D-23 / D-30 | Supertonic speed list is `[0.7…2.0]`; a stored `0.5` reads back as `0.7`; **only the current language is rewritten**, siblings untouched; `disabled = engine==="google" && !hasApiKey` | unit | `npx vitest run src/lib/engines.test.ts` | ❌ W0 (extract a pure `clampSpeedForEngine`) | ⬜ pending |
| UI-04 / ENG-02 | `engineSupportsLanguage("supertonic","zh") === false`; `"ja") === true`; exactly 7 supported | unit | `npx vitest run src/lib/engines.test.ts` | ❌ W0 | ⬜ pending |
| UI-04 (render) | Gap strip renders with `role="alert"` for supertonic+zh; `Switch to Kokoro` sets `engine === "kokoro"` | component | `npx vitest run src/components/QualityIndicator.test.tsx` | ❌ W0 (**first component test in the repo**) | ⬜ pending |
| UI-01 / ENG-01 | Selector renders three options; `EngineId::parse` maps `"offline"`→Kokoro and rejects garbage | unit | `npx vitest run src/components` · `cd src-tauri && cargo test --lib engine` | ❌ W0 | ⬜ pending |
| DL-01 / DL-06 | `model_status` → `Missing` / `Partial{n}` / `Installed`; a dir missing one of the 7 required files reads `Missing`, not `Installed` | unit | `cd src-tauri && cargo test model_status` | ❌ W0 (`tempfile` fixtures) | ⬜ pending |
| DL-02 / D-29 | Progress emits percent + bytes against the **123 MB transfer** denominator; disk-size string uses 139 MB | unit | `cd src-tauri && cargo test progress` | ❌ W0 | ⬜ pending |
| DL-03 | Range resume appends from `.part`; `200` response truncates and restarts; `416` discards; oversized `.part` discarded | unit | `cd src-tauri && cargo test --lib download` | ❌ W0 (local `TcpListener` HTTP double) | ⬜ pending |
| DL-04 / D-08 | `verify_sha256` accepts the true digest, rejects a flipped byte; first mismatch retries silently, second surfaces the error | unit | `cd src-tauri && cargo test verify_sha256` | ❌ W0 | ⬜ pending |
| DL-05 | `remove_model` deletes the dir, `*.part`, `*.tar.bz2`, `.staging-*` | unit | `cd src-tauri && cargo test remove_model` | ❌ W0 | ⬜ pending |
| DL-06 | Extraction produces all 7 required files under `dir_name`; staging dir is gone; final path is under AppData | unit | `cd src-tauri && cargo test install_from_archive` | ❌ W0 (~2 KB in-test `.tar.bz2` fixture) | ⬜ pending |
| D-06 | `ensure_free_space` returns `Err(available)` below the threshold | unit | `cd src-tauri && cargo test ensure_free_space` | ❌ W0 | ⬜ pending |
| ENG-05 | `OfflineEngineSlot` holds ≤1 engine; `release()` is idempotent and survives a poisoned lock; no engine loads at `setup` | unit | `cd src-tauri && cargo test --lib engine` | ❌ W0 | ⬜ pending |
| ENG-04 | `gen_config_for(Supertonic, …)` sets `extra.lang` and `num_steps == 8`; Kokoro sets neither | unit | `cd src-tauri && cargo test gen_config_for` | ❌ W0 | ⬜ pending |
| ENG-04 (real) | A 4-sentence paragraph emits ≥4 `Audio` chunks then `Finished` on Supertonic | integration | `cd src-tauri && cargo test --test supertonic_spike -- --ignored` | ⚠️ extend existing harness | ⬜ pending |
| ENG-05 (regression) | Phase 1's coverage/stress/unsupported results still reproduce after the refactor | integration | `cd src-tauri && cargo test --test supertonic_spike -- --ignored --test-threads=1` | ✅ exists | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `src/test/setup.ts` — add `import "@testing-library/jest-dom/vitest";`. **BLOCKER:** the packages are installed but never imported, so `toBeInTheDocument()` does not exist today. No component test can pass until this lands.
- [ ] `src/stores/migrations.ts` + `migrations.test.ts` — the pure migrator and its table-driven tests (STATE-01)
- [ ] `src/lib/engines.ts` + `engines.test.ts` — `EngineId`, `ENGINE_LANGUAGES`, `engineSupportsLanguage`, `clampSpeedForEngine`, `STREAMING_THRESHOLD_CHARS` (UI-03, UI-04, ENG-02, D-16)
- [ ] `src/components/QualityIndicator.test.tsx` — first component test in the repo; establishes the render-test pattern
- [ ] `src-tauri/tests/model_download.rs` — HTTP double returning `206` + hand-set `Content-Range`. Either ~40 lines of `tokio::net::TcpListener` (zero new deps) or `httpmock 0.8` as a dev-dep
- [ ] `src-tauri` dev-dependency: `tempfile = "3"` — filesystem fixtures without the spike harness's hardcoded `/tmp/...` paths
- [ ] Test fixture: ~2 KB `.tar.bz2` built in-test via `tar::Builder` + `bzip2::write::BzEncoder`, containing stubs named after `SUPERTONIC_REQUIRED_FILES` — exercises the extractor without a 123 MB download
- [ ] `src/stores/appStore.test.ts` — **update**: it asserts `setEngine("offline")` and a flat `selectedVoices` map. Both break under the v2 shape
- [ ] `src-tauri/tests/supertonic_voices.rs` — the D-17 listen harness (manual, `#[ignore]`d)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Synthesis succeeds with the network physically off | ENG-03 / D-27 | Requires controlling the machine's network state | Airplane mode → Play on Supertonic → record outcome in `02-VERIFICATION.md` |
| GUI RSS across Kokoro → Supertonic → Kokoro | ENG-05 / D-28 | Requires running the Tauri app and observing process memory | Activity Monitor / Task Manager; record method + numbers. **Do this early, not at verification time** — research rates it MEDIUM confidence that releasing an engine returns RSS at all (ONNX Runtime arena allocator) |
| sid → Male/Female voice mapping | UI-02 / D-17 | Undocumented upstream; only resolvable by listening | `cd src-tauri && cargo test --test supertonic_voices listen_all_ten_sids -- --ignored --nocapture` |
| Full download e2e: download → progress → hide → resume → verify → extract → auto-switch → remove | DL-01..05 | A 123 MB fetch is not an automated test | Delete the AppData model dir first — it is pre-populated on the dev machine |
| Windows pass: download path, AppData resolution, engine switching, playback | D-31 | No Windows test CI exists; path handling is the likeliest breakage | Run the four flows above on the local Windows machine; record in `02-VERIFICATION.md` |
| Kokoro UI playback after the refactor | Phase 1 carry-forward | UI playback path cannot be exercised headlessly | Play Kokoro audio through the app UI; confirms the regression gate above the engine boundary |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies — verified by gsd-plan-checker across all 14 plans
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references — no `<automated>MISSING</automated>` exists in any plan
- [x] No watch-mode flags
- [x] Feedback latency < 30s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-07-25 (gsd-plan-checker: VERIFICATION PASSED, 14 plans / 7 waves)

**`wave_0_complete` stays `false`** — the nine Wave 0 gaps above are *assigned* (02-01 covers the jest-dom blocker, `engines.ts`, and `migrations.ts`; 02-03 adds `tempfile` + the manifest/store fixtures; 02-05 builds the `.tar.bz2` fixture and HTTP double; 02-04 adds the listen harness) but not yet *executed*. Flip it during execution once those land.
