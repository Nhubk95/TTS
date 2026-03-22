import { describe, it, expect, beforeEach } from "vitest";
import { useAppStore } from "./appStore";

describe("appStore", () => {
  beforeEach(() => {
    // Reset store to initial state
    useAppStore.setState({
      text: "",
      selectedLanguage: "en",
      playbackState: "idle",
      hasApiKey: false,
      showSettings: false,
      showApiKeyPrompt: false,
      speeds: {},
      selectedVoices: {},
      cachedVoicesList: [],
      engine: "google",
    });
  });

  it("has correct initial state", () => {
    const state = useAppStore.getState();
    expect(state.text).toBe("");
    expect(state.selectedLanguage).toBe("en");
    expect(state.playbackState).toBe("idle");
    expect(state.hasApiKey).toBe(false);
    expect(state.showSettings).toBe(false);
    expect(state.showApiKeyPrompt).toBe(false);
    expect(state.speeds).toEqual({});
    expect(state.selectedVoices).toEqual({});
    expect(state.cachedVoicesList).toEqual([]);
  });

  it("setText updates text", () => {
    useAppStore.getState().setText("hello");
    expect(useAppStore.getState().text).toBe("hello");
  });

  it("setSelectedLanguage updates selectedLanguage", () => {
    useAppStore.getState().setSelectedLanguage("ja");
    expect(useAppStore.getState().selectedLanguage).toBe("ja");
  });

  it("setPlaybackState transitions between states", () => {
    useAppStore.getState().setPlaybackState("loading");
    expect(useAppStore.getState().playbackState).toBe("loading");

    useAppStore.getState().setPlaybackState("playing");
    expect(useAppStore.getState().playbackState).toBe("playing");

    useAppStore.getState().setPlaybackState("idle");
    expect(useAppStore.getState().playbackState).toBe("idle");
  });

  it("setHasApiKey updates hasApiKey", () => {
    useAppStore.getState().setHasApiKey(true);
    expect(useAppStore.getState().hasApiKey).toBe(true);
  });

  it("setShowSettings updates showSettings", () => {
    useAppStore.getState().setShowSettings(true);
    expect(useAppStore.getState().showSettings).toBe(true);
  });

  it("setShowApiKeyPrompt updates showApiKeyPrompt", () => {
    useAppStore.getState().setShowApiKeyPrompt(true);
    expect(useAppStore.getState().showApiKeyPrompt).toBe(true);
  });

  it("setSpeedForLanguage updates speed for a specific language", () => {
    useAppStore.getState().setSpeedForLanguage("en", 1.5);
    expect(useAppStore.getState().speeds["en"]).toBe(1.5);
    useAppStore.getState().setSpeedForLanguage("ja", 0.75);
    expect(useAppStore.getState().speeds["ja"]).toBe(0.75);
    expect(useAppStore.getState().speeds["en"]).toBe(1.5); // Ensure other language is unchanged
  });

  it("setSelectedVoiceForLanguage updates voice for a specific language", () => {
    useAppStore.getState().setSelectedVoiceForLanguage("en", "en-US-Standard-A");
    expect(useAppStore.getState().selectedVoices["en"]).toBe("en-US-Standard-A");
  });

  it("setCachedVoicesList updates the cached voices list", () => {
    const mockVoice = { languageCodes: ["en"], name: "Voice-A", ssmlGender: "MALE" };
    useAppStore.getState().setCachedVoicesList([mockVoice]);
    expect(useAppStore.getState().cachedVoicesList).toHaveLength(1);
    expect(useAppStore.getState().cachedVoicesList[0]).toEqual(mockVoice);
  });

  it("engine defaults to google", () => {
    expect(useAppStore.getState().engine).toBe("google");
  });

  it("setEngine switches to offline", () => {
    useAppStore.getState().setEngine("offline");
    expect(useAppStore.getState().engine).toBe("offline");
  });

  it("setEngine switches back to google", () => {
    useAppStore.getState().setEngine("offline");
    useAppStore.getState().setEngine("google");
    expect(useAppStore.getState().engine).toBe("google");
  });
});
