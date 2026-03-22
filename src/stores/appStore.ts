import { create } from "zustand";

export type PlaybackState = "idle" | "loading" | "playing";

interface AppState {
  text: string;
  selectedLanguage: string;
  playbackState: PlaybackState;
  hasApiKey: boolean;
  showSettings: boolean;
  showApiKeyPrompt: boolean;

  setText: (text: string) => void;
  setSelectedLanguage: (lang: string) => void;
  setPlaybackState: (state: PlaybackState) => void;
  setHasApiKey: (has: boolean) => void;
  setShowSettings: (show: boolean) => void;
  setShowApiKeyPrompt: (show: boolean) => void;
}

export const useAppStore = create<AppState>()((set) => ({
  text: "",
  selectedLanguage: "en",
  playbackState: "idle",
  hasApiKey: false,
  showSettings: false,
  showApiKeyPrompt: false,

  setText: (text) => set({ text }),
  setSelectedLanguage: (selectedLanguage) => set({ selectedLanguage }),
  setPlaybackState: (playbackState) => set({ playbackState }),
  setHasApiKey: (hasApiKey) => set({ hasApiKey }),
  setShowSettings: (show) => set({ showSettings: show }),
  setShowApiKeyPrompt: (show) => set({ showApiKeyPrompt: show }),
}));
