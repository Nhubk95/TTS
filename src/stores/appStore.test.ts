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
});
