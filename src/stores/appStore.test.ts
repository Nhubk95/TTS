import { describe, it, expect, beforeEach } from "vitest";
import { useAppStore } from "./appStore";

/**
 * The full v2 default state, used to reset the store between tests.
 *
 * Written out longhand rather than derived from `DEFAULT_PERSISTED_V2` so a
 * regression in that constant cannot silently become the thing these tests
 * assert against.
 */
function resetStore() {
  useAppStore.setState({
    text: "",
    selectedLanguage: "en",
    playbackState: "idle",
    hasApiKey: false,
    showSettings: false,
    showApiKeyPrompt: false,
    speeds: {},
    selectedVoices: { google: {}, kokoro: {}, supertonic: {} },
    lastSupertonicVoice: undefined,
    cachedVoicesList: [],
    engine: "google",
    downloadState: "idle",
    downloadedBytes: 0,
    totalBytes: 0,
    downloadError: null,
    showModelManager: false,
  });
}

describe("appStore", () => {
  beforeEach(() => {
    resetStore();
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
    expect(state.selectedVoices).toEqual({ google: {}, kokoro: {}, supertonic: {} });
    expect(state.lastSupertonicVoice).toBeUndefined();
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

  it("setShowModelManager updates showModelManager", () => {
    useAppStore.getState().setShowModelManager(true);
    expect(useAppStore.getState().showModelManager).toBe(true);
    useAppStore.getState().setShowModelManager(false);
    expect(useAppStore.getState().showModelManager).toBe(false);
  });

  it("setSpeedForLanguage updates speed for a specific language", () => {
    useAppStore.getState().setSpeedForLanguage("en", 1.5);
    expect(useAppStore.getState().speeds["en"]).toBe(1.5);
    useAppStore.getState().setSpeedForLanguage("ja", 0.75);
    expect(useAppStore.getState().speeds["ja"]).toBe(0.75);
    expect(useAppStore.getState().speeds["en"]).toBe(1.5); // Ensure other language is unchanged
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

  it("setEngine switches to kokoro", () => {
    useAppStore.getState().setEngine("kokoro");
    expect(useAppStore.getState().engine).toBe("kokoro");
  });

  it("setEngine switches to supertonic", () => {
    useAppStore.getState().setEngine("supertonic");
    expect(useAppStore.getState().engine).toBe("supertonic");
  });

  it("setEngine switches back to google", () => {
    useAppStore.getState().setEngine("kokoro");
    useAppStore.getState().setEngine("google");
    expect(useAppStore.getState().engine).toBe("google");
  });
});

describe("appStore per-engine voice memory (UI-05, D-19, D-20)", () => {
  beforeEach(() => {
    resetStore();
  });

  it("setSelectedVoiceForLanguage writes into the active engine's bucket only", () => {
    useAppStore.getState().setEngine("kokoro");
    useAppStore.getState().setSelectedVoiceForLanguage("en", "37");

    const state = useAppStore.getState();
    expect(state.selectedVoices.kokoro.en).toBe("37");
    expect(state.selectedVoices.google).toEqual({});
    expect(state.selectedVoices.supertonic).toEqual({});
  });

  it("UI-05: a kokoro and a supertonic voice for the same language coexist", () => {
    useAppStore.getState().setEngine("kokoro");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "37");
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "2");

    const state = useAppStore.getState();
    expect(state.selectedVoices.kokoro.ja).toBe("37");
    expect(state.selectedVoices.supertonic.ja).toBe("2");
  });

  it("UI-05: switching back and forth does not overwrite either bucket", () => {
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "2");
    useAppStore.getState().setEngine("kokoro");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "37");
    useAppStore.getState().setEngine("supertonic");

    const state = useAppStore.getState();
    expect(state.selectedVoices.supertonic.ja).toBe("2");
    expect(state.selectedVoices.kokoro.ja).toBe("37");
  });

  it("D-20: writing a supertonic voice also records lastSupertonicVoice", () => {
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "2");
    expect(useAppStore.getState().lastSupertonicVoice).toBe("2");
  });

  it("D-20: writing a kokoro voice does not change lastSupertonicVoice", () => {
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "2");
    useAppStore.getState().setEngine("kokoro");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "37");
    expect(useAppStore.getState().lastSupertonicVoice).toBe("2");
  });

  it("D-20: writing a google voice does not change lastSupertonicVoice", () => {
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedVoiceForLanguage("en", "5");
    useAppStore.getState().setEngine("google");
    useAppStore.getState().setSelectedVoiceForLanguage("en", "en-US-Neural2-A");
    expect(useAppStore.getState().lastSupertonicVoice).toBe("5");
  });

  it("D-20: getVoiceFor(supertonic, lang) carries over the last supertonic voice", () => {
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "2");
    expect(useAppStore.getState().getVoiceFor("supertonic", "fr")).toBe("2");
  });

  it("D-20: getVoiceFor(supertonic, lang) is undefined with no supertonic history", () => {
    expect(useAppStore.getState().getVoiceFor("supertonic", "fr")).toBeUndefined();
  });

  it("D-20: getVoiceFor prefers the stored per-language value over the carry-over", () => {
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedVoiceForLanguage("fr", "9");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "2");
    expect(useAppStore.getState().lastSupertonicVoice).toBe("2");
    expect(useAppStore.getState().getVoiceFor("supertonic", "fr")).toBe("9");
  });

  it("the carry-over is supertonic-only: getVoiceFor(kokoro, lang) stays undefined", () => {
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "2");
    expect(useAppStore.getState().getVoiceFor("kokoro", "fr")).toBeUndefined();
  });

  it("getVoiceFor reads the requested engine's bucket, not the active one", () => {
    useAppStore.getState().setEngine("kokoro");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "37");
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedVoiceForLanguage("ja", "2");

    expect(useAppStore.getState().getVoiceFor("kokoro", "ja")).toBe("37");
    expect(useAppStore.getState().getVoiceFor("supertonic", "ja")).toBe("2");
    expect(useAppStore.getState().getVoiceFor("google", "ja")).toBeUndefined();
  });
});

describe("appStore speed clamp (UI-03, D-23, D-30)", () => {
  beforeEach(() => {
    resetStore();
  });

  it("D-30: selecting supertonic rewrites only the language in view", () => {
    useAppStore.setState({ selectedLanguage: "ja", speeds: { ja: 0.5, en: 0.5 } });
    useAppStore.getState().setEngine("supertonic");

    const speeds = useAppStore.getState().speeds;
    expect(speeds.ja).toBe(0.7);
    expect(speeds.en).toBe(0.5); // sibling language keeps its sub-0.7 value
  });

  it("D-30: switching language while supertonic is active clamps the new language", () => {
    useAppStore.setState({ selectedLanguage: "ja", speeds: { ja: 1.0, en: 0.5 } });
    useAppStore.getState().setEngine("supertonic");
    useAppStore.getState().setSelectedLanguage("en");

    expect(useAppStore.getState().speeds.en).toBe(0.7);
    expect(useAppStore.getState().speeds.ja).toBe(1.0);
  });

  it("D-23: setEngine('kokoro') never rewrites a stored speed", () => {
    useAppStore.setState({ selectedLanguage: "ja", speeds: { ja: 0.5 } });
    useAppStore.getState().setEngine("kokoro");
    expect(useAppStore.getState().speeds.ja).toBe(0.5);
  });

  it("D-23: switching language under a non-supertonic engine leaves 0.5 alone", () => {
    useAppStore.setState({ selectedLanguage: "ja", speeds: { ja: 1.0, en: 0.5 }, engine: "kokoro" });
    useAppStore.getState().setSelectedLanguage("en");
    expect(useAppStore.getState().speeds.en).toBe(0.5);
  });

  it("D-23: a stored speed inside supertonic's range is untouched", () => {
    useAppStore.setState({ selectedLanguage: "ja", speeds: { ja: 1.5 } });
    useAppStore.getState().setEngine("supertonic");
    expect(useAppStore.getState().speeds.ja).toBe(1.5);
  });

  it("D-23: selecting supertonic does not invent a speed entry for the current language", () => {
    useAppStore.setState({ selectedLanguage: "ja", speeds: {} });
    useAppStore.getState().setEngine("supertonic");
    expect(useAppStore.getState().speeds).toEqual({});
    expect(useAppStore.getState().engine).toBe("supertonic");
  });

  it("D-23: switching to a language with no stored speed does not invent one", () => {
    useAppStore.setState({ selectedLanguage: "ja", speeds: { ja: 1.0 }, engine: "supertonic" });
    useAppStore.getState().setSelectedLanguage("fr");
    expect(useAppStore.getState().speeds).toEqual({ ja: 1.0 });
    expect(useAppStore.getState().selectedLanguage).toBe("fr");
  });

  it("setSpeedForLanguage writes through without clamping", () => {
    useAppStore.setState({ selectedLanguage: "ja", engine: "supertonic" });
    useAppStore.getState().setSpeedForLanguage("ja", 0.5);
    // The option list handed to the Select is already engine-correct (02-11);
    // clamping on write would silently rewrite a legitimate Kokoro 0.5.
    expect(useAppStore.getState().speeds.ja).toBe(0.5);
  });
});

describe("appStore download slice", () => {
  beforeEach(() => {
    resetStore();
  });

  it("has idle defaults", () => {
    const state = useAppStore.getState();
    expect(state.downloadState).toBe("idle");
    expect(state.downloadedBytes).toBe(0);
    expect(state.totalBytes).toBe(0);
    expect(state.downloadError).toBeNull();
    expect(state.showModelManager).toBe(false);
  });

  it("setDownloadProgress sets both byte counts and moves to downloading", () => {
    useAppStore.getState().setDownloadProgress(55_000_000, 123_000_000);
    const state = useAppStore.getState();
    expect(state.downloadedBytes).toBe(55_000_000);
    expect(state.totalBytes).toBe(123_000_000);
    expect(state.downloadState).toBe("downloading");
  });

  it("setDownloadState sets the phase directly", () => {
    useAppStore.getState().setDownloadState("installing");
    expect(useAppStore.getState().downloadState).toBe("installing");
  });

  it("setDownloadError moves to the error phase, and clearing it returns to idle", () => {
    useAppStore.getState().setDownloadError({ kind: "integrity", message: "checksum mismatch" });
    expect(useAppStore.getState().downloadState).toBe("error");
    expect(useAppStore.getState().downloadError).toEqual({
      kind: "integrity",
      message: "checksum mismatch",
    });

    useAppStore.getState().setDownloadError(null);
    expect(useAppStore.getState().downloadState).toBe("idle");
    expect(useAppStore.getState().downloadError).toBeNull();
  });

  it("resetDownload returns the slice to its defaults", () => {
    useAppStore.getState().setDownloadProgress(1, 2);
    useAppStore.getState().setDownloadError({ kind: "network", message: "offline" });
    useAppStore.getState().resetDownload();

    const state = useAppStore.getState();
    expect(state.downloadState).toBe("idle");
    expect(state.downloadedBytes).toBe(0);
    expect(state.totalBytes).toBe(0);
    expect(state.downloadError).toBeNull();
  });
});
