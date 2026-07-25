import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Voice } from "@/lib/tauri";
import type { EngineId } from "@/lib/engines";
import { clampSpeedForEngine } from "@/lib/engines";
import {
  migrateAppState,
  DEFAULT_PERSISTED_V2,
  type PersistedV2,
} from "@/stores/migrations";

export type PlaybackState = "idle" | "loading" | "playing";

/**
 * Model-download phases (DL-01..DL-04).
 *
 * Deliberately NOT persisted: a live download must not survive a restart as a
 * phantom. On relaunch the Model Manager re-derives the truth from disk via
 * `model_status`, which knows about partial `.part` files; a persisted
 * `"downloading"` would show a progress bar with nothing behind it.
 */
export type DownloadState =
  | "idle"
  | "downloading"
  | "verifying"
  | "installing"
  | "paused"
  | "error";

/** `kind` mirrors the Rust error prefixes from plan 02-05 (network/disk/integrity/extract/cancelled). */
export interface DownloadError {
  kind: string;
  message: string;
}

interface AppState {
  // --- ephemeral ---
  text: string;
  selectedLanguage: string;
  playbackState: PlaybackState;
  hasApiKey: boolean;
  showSettings: boolean;
  showApiKeyPrompt: boolean;

  // --- persisted (see partialize) ---
  speeds: Record<string, number>;
  /** UI-05 / D-19: voice memory nests per engine, then per language. */
  selectedVoices: Record<EngineId, Record<string, string>>;
  /** D-20: the carry-over seed for a language with no stored Supertonic voice yet. */
  lastSupertonicVoice?: string;
  cachedVoicesList: Voice[];
  engine: EngineId;

  // --- download slice (NOT persisted) ---
  downloadState: DownloadState;
  downloadedBytes: number;
  totalBytes: number;
  downloadError: DownloadError | null;
  showModelManager: boolean;

  // --- actions ---
  setText: (text: string) => void;
  setSelectedLanguage: (lang: string) => void;
  setPlaybackState: (state: PlaybackState) => void;
  setHasApiKey: (has: boolean) => void;
  setShowSettings: (show: boolean) => void;
  setShowApiKeyPrompt: (show: boolean) => void;
  setShowModelManager: (show: boolean) => void;

  setSpeedForLanguage: (lang: string, speed: number) => void;
  /**
   * Writes into the CURRENTLY ACTIVE engine's bucket, so a Kokoro and a
   * Supertonic choice for the same language coexist (UI-05). Also records
   * `lastSupertonicVoice` when the active engine is Supertonic (D-20).
   */
  setSelectedVoiceForLanguage: (lang: string, voiceName: string) => void;
  /**
   * D-20 read path. Returns `undefined` when nothing is remembered — the caller
   * supplies the first-in-list fallback, which keeps this store free of any
   * voice catalogue import.
   */
  getVoiceFor: (engine: EngineId, lang: string) => string | undefined;
  setCachedVoicesList: (voices: Voice[]) => void;
  setEngine: (engine: EngineId) => void;

  setDownloadState: (state: DownloadState) => void;
  setDownloadProgress: (downloaded: number, total: number) => void;
  setDownloadError: (error: DownloadError | null) => void;
  resetDownload: () => void;
}

/**
 * A fresh copy of the persisted defaults.
 *
 * The values live in exactly one place (`DEFAULT_PERSISTED_V2`) so they cannot
 * drift from the migrator's fallback, but the nested maps are copied: that
 * constant is a module-level singleton, and handing its objects to the store
 * would let any future mutating action corrupt the migrator's fallback for the
 * rest of the session.
 */
function freshPersistedDefaults(): PersistedV2 {
  return {
    ...DEFAULT_PERSISTED_V2,
    speeds: { ...DEFAULT_PERSISTED_V2.speeds },
    selectedVoices: {
      google: { ...DEFAULT_PERSISTED_V2.selectedVoices.google },
      kokoro: { ...DEFAULT_PERSISTED_V2.selectedVoices.kokoro },
      supertonic: { ...DEFAULT_PERSISTED_V2.selectedVoices.supertonic },
    },
    cachedVoicesList: [...DEFAULT_PERSISTED_V2.cachedVoicesList],
  };
}

const DOWNLOAD_SLICE_DEFAULTS = {
  downloadState: "idle" as DownloadState,
  downloadedBytes: 0,
  totalBytes: 0,
  downloadError: null as DownloadError | null,
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      text: "",
      playbackState: "idle",
      hasApiKey: false,
      showSettings: false,
      showApiKeyPrompt: false,

      ...freshPersistedDefaults(),

      ...DOWNLOAD_SLICE_DEFAULTS,
      showModelManager: false,

      setText: (text) => set({ text }),
      setPlaybackState: (playbackState) => set({ playbackState }),
      setHasApiKey: (hasApiKey) => set({ hasApiKey }),
      setShowSettings: (show) => set({ showSettings: show }),
      setShowApiKeyPrompt: (showApiKeyPrompt) => set({ showApiKeyPrompt }),
      setShowModelManager: (show) => set({ showModelManager: show }),

      /**
       * D-23 + D-30: the speed rewrite also applies on language change while a
       * clamping engine is active. Only the newly-selected language is touched.
       */
      setSelectedLanguage: (lang) =>
        set((s) => {
          const stored = s.speeds[lang];
          if (stored === undefined) return { selectedLanguage: lang };
          const clamped = clampSpeedForEngine(s.engine, stored);
          return clamped === stored
            ? { selectedLanguage: lang }
            : { selectedLanguage: lang, speeds: { ...s.speeds, [lang]: clamped } };
        }),

      /**
       * Write-through, deliberately unclamped: the option list handed to the
       * Select is already engine-correct (plan 02-11), and clamping here would
       * silently rewrite a legitimate Kokoro 0.5.
       */
      setSpeedForLanguage: (lang, speed) =>
        set((s) => ({ speeds: { ...s.speeds, [lang]: speed } })),

      setSelectedVoiceForLanguage: (lang, voiceName) =>
        set((s) => {
          const engine = s.engine;
          const next = {
            ...s.selectedVoices,
            [engine]: { ...s.selectedVoices[engine], [lang]: voiceName },
          };
          return engine === "supertonic"
            ? { selectedVoices: next, lastSupertonicVoice: voiceName }
            : { selectedVoices: next };
        }),

      getVoiceFor: (engine, lang) => {
        const s = get();
        const stored = s.selectedVoices[engine]?.[lang];
        if (stored) return stored;
        // D-20: Supertonic's speakers are language-independent, so the most
        // recently picked one carries across to a language with no entry yet.
        if (engine === "supertonic") return s.lastSupertonicVoice;
        return undefined;
      },

      setCachedVoicesList: (voices) => set({ cachedVoicesList: voices }),

      /**
       * D-23 + D-30: a stored speed below the new engine's floor is rewritten.
       * `speeds` is keyed by language and `clampSpeedForEngine` takes one value,
       * so this touches ONLY the language currently in view — never a sweep over
       * all nine. A language the user does not visit under Supertonic keeps its
       * sub-0.7 value.
       */
      setEngine: (engine) =>
        set((s) => {
          const lang = s.selectedLanguage;
          const stored = s.speeds[lang];
          if (stored === undefined) return { engine };
          const clamped = clampSpeedForEngine(engine, stored);
          return clamped === stored
            ? { engine }
            : { engine, speeds: { ...s.speeds, [lang]: clamped } };
        }),

      setDownloadState: (downloadState) => set({ downloadState }),
      setDownloadProgress: (downloaded, total) =>
        set({
          downloadedBytes: downloaded,
          totalBytes: total,
          downloadState: "downloading",
        }),
      setDownloadError: (error) =>
        set({ downloadError: error, downloadState: error ? "error" : "idle" }),
      resetDownload: () => set({ ...DOWNLOAD_SLICE_DEFAULTS }),
    }),
    {
      name: "tts-app-storage",
      // STATE-01: the v1.0 store never passed `version`, so every stored payload
      // reads `"version":0` and `migrate` is called with 0 — not 1.
      version: 2,
      // `migrateAppState` is total by construction (see migrations.ts): zustand
      // swallows a throw here in a `.catch`, leaving the store at its defaults
      // and overwriting the user's storage with them on the next `set()`.
      migrate: migrateAppState,
      partialize: (s) => ({
        selectedLanguage: s.selectedLanguage,
        speeds: s.speeds,
        selectedVoices: s.selectedVoices,
        lastSupertonicVoice: s.lastSupertonicVoice, // omit this and D-20's seed never persists
        cachedVoicesList: s.cachedVoicesList,
        engine: s.engine,
        // The download slice is deliberately absent — see DownloadState.
      }),
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.error("[appStore] rehydration failed", error);
      },
    }
  )
);
