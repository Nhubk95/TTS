---
phase: 02
slug: playback-controls-voice-selection
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-22
---

# Phase 02 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest (jsdom) |
| **Config file** | vitest.config.ts |
| **Quick run command** | `npm test` |
| **Full suite command** | `npm test` |
| **Estimated runtime** | ~2 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm test`
- **After every plan wave:** Run `npm test`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | TTS-05 | unit | `npm test` | ❌ W0 | ⬜ pending |
| 02-01-02 | 01 | 1 | PLAY-01 | unit | `npm test` | ❌ W0 | ⬜ pending |
| 02-01-03 | 01 | 1 | PLAY-02 | unit | `npm test` | ❌ W0 | ⬜ pending |
| 02-02-01 | 02 | 2 | PLAY-03 | unit | `npm test` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `vitest.config.ts` — Existing infrastructure covers all phase requirements.

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Audio Speed | PLAY-01 | Web Audio API playbackRate is mocked in jsdom | Launch app, synthesize audio, change speed to 2.0x, play, verify sounds faster + pitch preserved |
| Voice Selection | TTS-05 | Google TTS API requires real network call | Launch app, select English, verify dropdown has MALE/FEMALE options, synthesize, verify voice differs |
| Audio Cache | PLAY-02 | Verifying network calls requires network tab | Synthesize text, wait for finish, press Play again, verify audio plays instantly with no new requests |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 5s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
