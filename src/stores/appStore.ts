import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Voice } from "@/lib/tauri";

export type PlaybackState = "idle" | "loading" | "playing";

interface AppState {
  text: string;
  selectedLanguage: string;
  playbackState: PlaybackState;
  hasApiKey: boolean;
  showSettings: boolean;
  showApiKeyPrompt: boolean;

  speeds: Record<string, number>;
  selectedVoices: Record<string, string>;
  cachedVoicesList: Voice[];

  setText: (text: string) => void;
  setSelectedLanguage: (lang: string) => void;
  setPlaybackState: (state: PlaybackState) => void;
  setHasApiKey: (has: boolean) => void;
  setShowSettings: (show: boolean) => void;
  setShowApiKeyPrompt: (show: boolean) => void;

  setSpeedForLanguage: (lang: string, speed: number) => void;
  setSelectedVoiceForLanguage: (lang: string, voiceName: string) => void;
  setCachedVoicesList: (voices: Voice[]) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      text: "",
      selectedLanguage: "en",
      playbackState: "idle",
      hasApiKey: false,
      showSettings: false,
      showApiKeyPrompt: false,

      speeds: {},
      selectedVoices: {},
      cachedVoicesList: [],

      setText: (text) => set({ text }),
      setSelectedLanguage: (selectedLanguage) => set({ selectedLanguage }),
      setPlaybackState: (playbackState) => set({ playbackState }),
      setHasApiKey: (hasApiKey) => set({ hasApiKey }),
      setShowSettings: (show) => set({ showSettings: show }),
      setShowApiKeyPrompt: (show) => set({ showApiKeyPrompt: show }),

      setSpeedForLanguage: (lang, speed) => set((state) => ({ speeds: { ...state.speeds, [lang]: speed } })),
      setSelectedVoiceForLanguage: (lang, voiceName) => set((state) => ({ selectedVoices: { ...state.selectedVoices, [lang]: voiceName } })),
      setCachedVoicesList: (voices) => set({ cachedVoicesList: voices }),
    }),
    {
      name: "tts-app-storage",
      partialize: (state) => ({
        selectedLanguage: state.selectedLanguage,
        speeds: state.speeds,
        selectedVoices: state.selectedVoices,
        cachedVoicesList: state.cachedVoicesList,
      }),
    }
  )
);
