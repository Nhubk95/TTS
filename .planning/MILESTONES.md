# Milestones

## v1.0 MVP (Shipped: 2026-03-22)

**Phases completed:** 4 phases, 11 plans, 11 tasks

**Key accomplishments:**

- Tauri 2 + React 19 + TypeScript desktop app scaffolded with shadcn/ui components, Tailwind CSS 4, and Rust backend dependencies (reqwest, secure-storage)
- Google Cloud TTS integration via reqwest with synthesize and test_api_key Tauri commands returning binary audio through ipc::Response
- Complete React frontend with Zustand state, TTS hook, settings management, and 5 UI components wired to Rust backend
- 17 unit tests passing across 3 files, full TTS loop human-verified working
- sherpa-onnx Kokoro v1.0 engine replaces sine wave stub -- 53 voices across 9 languages with real neural speech synthesis on background thread
- Offline voice selection from bundled Kokoro config, quality warning for Japanese, engine persistence, and UI alignment fixes from verification

---
