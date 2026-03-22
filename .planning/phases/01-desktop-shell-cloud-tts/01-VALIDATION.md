---
phase: 1
slug: desktop-shell-cloud-tts
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-22
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest |
| **Config file** | vitest.config.ts (Wave 0 installs) |
| **Quick run command** | `npm run test` |
| **Full suite command** | `npm run test -- --run` |
| **Estimated runtime** | ~10 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm run test`
- **After every plan wave:** Run `npm run test -- --run`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 10 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 01-01-01 | 01 | 1 | TTS-01 | integration | `npm run test` | ❌ W0 | ⬜ pending |
| 01-01-02 | 01 | 1 | TTS-02 | integration | `npm run test` | ❌ W0 | ⬜ pending |
| 01-02-01 | 02 | 1 | UI-01 | unit | `npm run test` | ❌ W0 | ⬜ pending |
| 01-02-02 | 02 | 1 | UI-02 | unit | `npm run test` | ❌ W0 | ⬜ pending |
| 01-02-03 | 02 | 1 | UI-03 | unit | `npm run test` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `vitest.config.ts` — vitest configuration
- [ ] `src/__tests__/` — test directory structure
- [ ] `npm install -D vitest @testing-library/react` — test framework

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Desktop window launches on macOS | TTS-01 | Requires native OS interaction | Build with `npm run tauri build`, launch .app, verify window appears |
| Unicode text renders correctly | UI-03 | Visual verification of CJK/Arabic/Thai rendering | Enter multi-script text, visually confirm rendering |
| Audio plays through speakers | TTS-02 | Requires audio hardware | Click play, listen for spoken output |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 10s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
