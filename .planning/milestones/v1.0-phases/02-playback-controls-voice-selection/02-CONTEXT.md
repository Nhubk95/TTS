# Phase 2: Playback Controls + Voice Selection - Context

**Gathered:** 2026-03-22
**Status:** Ready for planning

<domain>
## Phase Boundary

Users have full control over how audio is played back, including speed adjustment, replaying audio from cache without re-fetching, stopping playback mid-sentence, and selecting specific voices (including male/female options) per language.
</domain>

<decisions>
## Implementation Decisions

### Area 1: Speed Control UI
- **D-01:** UI Form: Dropdown select with 7 presets (0.5x, 0.75x, 1.0x, 1.25x, 1.5x, 1.75x, 2.0x).
- **D-02:** Application: New speed applies to the *next* playback (not real-time).
- **D-03:** Storage: Settings are persisted across app restarts.
- **D-04:** Scope: Speed settings are saved per-language.

### Area 2: Replay Behavior
- **D-05:** Trigger: Pressing 'Play' again acts as replay if parameters haven't changed (no separate 'Replay' button).
- **D-06:** Invalidation: Cache is invalidated when text, language, or voice changes.
- **D-07:** Storage Depth: Cache multiple audio results (keyed by text+lang+voice) to allow quick switching.
- **D-08:** Visual Indicator: No special visual indicator for cached vs. uncached states.

### Area 3: Voice Selector
- **D-09:** Data Source: Query `voices.list` API on first use to populate choices, with an option to refresh the list in Settings.
- **D-10:** UI Form: Dropdown select, consistent with Language Selector.
- **D-11:** Preview: No audio preview mechanism for voices.
- **D-12:** Storage: Selected voice is persisted per-language.

### Area 4: Controls Layout
- **D-13:** Speed Selector Location: Placed next to the Play button.
- **D-14:** Voice Selector Location: Placed on the same row, to the right of the Language Selector.
- **D-15:** Responsive Design: Stack controls vertically on small window widths (400-480px).
- **D-16:** Setup State: If no API key is present, show all controls but keep them disabled.
- **D-17:** Voice Metadata: Support filtering/identifying male/female voices in the UI (addresses user's specific request for gender options).

### the agent's Discretion
- Exact layout and spacing for stacked controls on small screens.
- How to structure the audio cache in memory (e.g., max size limits).
- How the Voice list refresh button is integrated into the Settings dialog.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project context
- `.planning/PROJECT.md` — Core value, constraints, key decisions
- `.planning/REQUIREMENTS.md` — v1 requirements TTS-05, PLAY-01, PLAY-02, PLAY-03
- `.planning/ROADMAP.md` — Phase 2 success criteria

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/components/LanguageSelector.tsx`: Dropdown pattern to be reused for Voice and Speed selectors.
- `src/lib/audio.ts`: Web Audio API integration, needs updates for speed control (`playbackRate`) and multiple buffer management.
- `src/hooks/useTts.ts`: Needs refactoring to support audio caching, skipping synthesize if cached.

### Integration Points
- Zustand store (`appStore.ts`): Needs to expand to store speed, selected voices, and potentially the audio cache.
- Tauri API (`tauri.ts`): May need a new wrapper for `voices.list` query if done via Rust backend.

</code_context>

<deferred>
## Deferred Ideas
None captured during this phase discussion.
</deferred>
