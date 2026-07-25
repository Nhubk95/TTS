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

### `engine.rs` emits 5 `dead_code` warnings until the slot is wired

- **Observed:** `cargo build` warns that `EngineId`, `LoadedEngine`, `OfflineEngineSlot` and
  their methods are never used. The crate's `crate-type` includes `staticlib`/`cdylib`, so
  `pub` items are not automatically considered reachable.
- **Deliberately not suppressed:** an `#![allow(dead_code)]` would be a permanent lint hole in
  a file that is about to be fully used. The warnings are accurate — "this is not wired up
  yet" — and they disappear when 02-06 calls the slot from the dispatcher. If any survive
  02-06, that is a real signal worth reading.
