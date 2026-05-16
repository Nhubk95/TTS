# TTS Language Learning App

## What This Is

Ứng dụng desktop text-to-speech dành cho người học ngoại ngữ. Người dùng nhập từ, câu hoặc đoạn văn bản, chọn ngôn ngữ (9 ngôn ngữ) và giọng đọc, rồi nghe phát âm chuẩn qua Google Cloud TTS hoặc Kokoro offline engine. Hỗ trợ streaming playback cho đoạn văn dài với sentence-level chunking.

## Core Value

Người học ngoại ngữ có thể nghe chính xác cách phát âm của bất kỳ từ, câu hay đoạn văn bản nào — nhanh và đáng tin cậy.

## Current Milestone: v1.1 Supertonic Engine

**Goal:** Add Supertonic as a third offline TTS engine to improve Japanese pronunciation quality and inference speed.

**Target features:**
- Supertonic engine integration via ONNX Runtime (on-device, 9 languages)
- Engine selector extended: Cloud / Kokoro / Supertonic
- Japanese quality observably better than Kokoro (validates main driver)
- Existing UI flow unchanged (voice selection, speed control, streaming)
- Engine choice persists across restarts

## Requirements

### Validated

- ✓ Nhập text và nghe audio phát âm (từ, câu, đoạn văn) — v1.0
- ✓ Hỗ trợ đa ngôn ngữ — 9 ngôn ngữ (EN, JA, ZH, KO, FR, DE, ES, VI, TH) — v1.0
- ✓ Dual TTS engine: Google Cloud TTS (online) + Kokoro sherpa-onnx (offline) — v1.0
- ✓ Chọn giọng đọc (voice selection) — cloud voices + offline voices — v1.0
- ✓ Chỉnh tốc độ đọc (0.5x - 2.0x) — v1.0
- ✓ Streaming playback cho text dài với sentence chunking — v1.0

### Active

<!-- v1.1 milestone -->
- [ ] Supertonic offline TTS engine integration (ONNX Runtime, 9 languages)
- [ ] Engine selector: Cloud / Kokoro / Supertonic
- [ ] Japanese quality validation: Supertonic vs Kokoro

<!-- Deferred from v1.0 (not in v1.1) -->
- [ ] Audio caching — database mapping text → audio, phát lại từ cache nếu đã tồn tại
- [ ] Language detection local — validate text đúng ngôn ngữ đã setting, cảnh báo nếu sai
- [ ] Lưu lịch sử các từ/câu đã tra
- [ ] Xuất file audio (MP3)
- [ ] Hiển thị phiên âm IPA

### Out of Scope

- Mobile app — desktop first, mobile sau
- Web app — chỉ desktop
- Realtime translation — chỉ TTS, không dịch
- Học từ vựng / flashcard — focus vào phát âm, không phải học từ

## Context

Shipped v1.0 MVP with Tauri 2 + React 19 + TypeScript.
- **Tech stack:** Tauri 2.10, React 19, Zustand 5, shadcn/ui, Tailwind CSS 4, Rust backend
- **Cloud TTS:** Google Cloud TTS via reqwest (Neural2 voices)
- **Offline TTS:** sherpa-onnx Kokoro v1.0 (350MB model, 53 voices, 9 languages)
- **Streaming:** Sentence-level chunking with progress callback, punctuation-based silence gaps
- **Tests:** 32+ unit tests (vitest + cargo test)
- **Languages:** EN, JA, ZH, KO, FR, DE, ES, VI, TH
- **Known limitation:** Offline Japanese quality is C/C- grade (amber warning shown in UI)

## Constraints

- **Platform**: Desktop app via Tauri — cross-platform (macOS, Windows, Linux)
- **Offline**: Kokoro engine hoạt động không cần internet
- **Bundle size**: ~350MB for offline model (accepted)

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Tauri 2 over Electron | 10x smaller bundles, 5-8x less RAM | ✓ Good |
| Google Cloud TTS for cloud | Best multi-language quality, generous free tier | ✓ Good |
| sherpa-onnx Kokoro for offline | Node addon wraps Piper/VITS models, 80+ languages | ✓ Good |
| Zustand for state | Minimal API, persist middleware for settings | ✓ Good |
| shadcn/ui components | Copy-paste, accessible, customizable | ✓ Good |
| Kokoro v1.0 (not v1.1) | v1.1 dropped Japanese voices | ✓ Good |
| Progress callback for streaming | Avoids custom sentence splitting, sherpa-onnx handles internally | ✓ Good |
| Audio caching deferred to v1.1 | In-memory cache sufficient for MVP | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

---
*Last updated: 2026-05-16 after v1.1 milestone start*
