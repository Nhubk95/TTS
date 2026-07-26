/**
 * Play-path tests for `useTts` (plan 02-12, Task 1).
 *
 * Two things are pinned here that nothing else can pin:
 *
 * 1. **Which path Play takes**, per engine. The 100-char constant became
 *    `STREAMING_THRESHOLD_CHARS[engine]` (D-16), so Kokoro streams at 100 and Supertonic
 *    at 60, and Google never streams at any length.
 * 2. **Which toast a failure produces.** D-14 requires a present-but-unloadable Supertonic
 *    model to offer `Re-download` and to leave the selection on Supertonic — no silent
 *    fallback, because a different voice than the one chosen is confusing in a
 *    pronunciation app.
 *
 * The whole Tauri layer is mocked: `@/lib/tauri` for the commands, `@tauri-apps/api/core`
 * because `new Channel()` reaches for `window.__TAURI_INTERNALS__`, `@/lib/audio` and
 * `@/lib/audioQueue` because jsdom has no `AudioContext`.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@tauri-apps/api/core", () => {
  class Channel<T> {
    onmessage: (message: T) => void = () => {};
  }
  return { Channel, invoke: vi.fn() };
});

vi.mock("@/lib/tauri", () => ({
  synthesize: vi.fn(),
  synthesizeStreaming: vi.fn(),
  stopSynthesis: vi.fn(async () => {}),
  releaseOfflineEngine: vi.fn(async () => {}),
}));

vi.mock("@/lib/audio", () => ({
  playAudio: vi.fn(async () => {}),
  stopAudio: vi.fn(),
  hasAudioCached: vi.fn(() => false),
}));

vi.mock("@/lib/audioQueue", () => ({
  AudioStreamQueue: class {
    resume = vi.fn(async () => {});
    stop = vi.fn();
    isStopped = vi.fn(() => false);
    scheduleChunk = vi.fn(async () => {});
    markSynthesisDone = vi.fn();
    setOnFinished = vi.fn();
  },
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("@/hooks/useSettings", () => ({
  useSettings: () => ({
    getApiKey: async () => "test-api-key",
    saveApiKey: async () => {},
    deleteApiKey: async () => {},
    checkHasApiKey: async () => {},
  }),
}));

import { synthesize, synthesizeStreaming } from "@/lib/tauri";
import { toast } from "sonner";
import { useAppStore } from "@/stores/appStore";
import { useTts } from "@/hooks/useTts";
import type { EngineId } from "@/lib/engines";

const synthesizeMock = synthesize as unknown as Mock;
const streamingMock = synthesizeStreaming as unknown as Mock;
const toastError = toast.error as unknown as Mock;

const text = (n: number) => "a".repeat(n);

function setUp(overrides: Partial<ReturnType<typeof useAppStore.getState>>) {
  useAppStore.setState({
    text: "",
    selectedLanguage: "en",
    playbackState: "idle",
    hasApiKey: true,
    engine: "google",
    speeds: {},
    selectedVoices: { google: {}, kokoro: {}, supertonic: {} },
    lastSupertonicVoice: undefined,
    ...overrides,
  });
}

async function play() {
  const { result } = renderHook(() => useTts());
  await act(async () => {
    await result.current.handlePlay();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  synthesizeMock.mockResolvedValue(new ArrayBuffer(8));
  streamingMock.mockResolvedValue(undefined);
});

describe("streaming threshold is per engine (D-16)", () => {
  it("streams for Kokoro at 120 characters", async () => {
    setUp({ engine: "kokoro", text: text(120) });
    await play();

    expect(streamingMock).toHaveBeenCalledTimes(1);
    expect(synthesizeMock).not.toHaveBeenCalled();
  });

  it("does not stream for Kokoro at 80 characters (threshold 100)", async () => {
    setUp({ engine: "kokoro", text: text(80) });
    await play();

    expect(streamingMock).not.toHaveBeenCalled();
    expect(synthesizeMock).toHaveBeenCalledTimes(1);
  });

  it("streams for Supertonic in English at 80 characters (latin threshold 50)", async () => {
    setUp({ engine: "supertonic", text: text(80) });
    await play();

    expect(streamingMock).toHaveBeenCalledTimes(1);
    expect(synthesizeMock).not.toHaveBeenCalled();
  });

  it("does not stream for Supertonic in English at 40 characters", async () => {
    setUp({ engine: "supertonic", text: text(40) });
    await play();

    expect(streamingMock).not.toHaveBeenCalled();
    expect(synthesizeMock).toHaveBeenCalledTimes(1);
  });

  /**
   * The measurement's headline consequence: Japanese carries ~2.3x more audio
   * per character than Latin script (~44 ms/char against ~19), so 40 characters
   * of Japanese is ~1.7 s of one-shot synthesis where 40 characters of English
   * is well inside the budget. Same text length, opposite correct decision.
   */
  it("streams for Supertonic in Japanese at 40 characters (cjk threshold 22)", async () => {
    setUp({ engine: "supertonic", text: text(40), selectedLanguage: "ja" });
    await play();

    expect(streamingMock).toHaveBeenCalledTimes(1);
    expect(synthesizeMock).not.toHaveBeenCalled();
  });

  it("streams for Supertonic in Korean at 30 characters", async () => {
    setUp({ engine: "supertonic", text: text(30), selectedLanguage: "ko" });
    await play();

    expect(streamingMock).toHaveBeenCalledTimes(1);
    expect(synthesizeMock).not.toHaveBeenCalled();
  });

  it("does not stream for Supertonic in Japanese at 15 characters", async () => {
    setUp({ engine: "supertonic", text: text(15), selectedLanguage: "ja" });
    await play();

    expect(streamingMock).not.toHaveBeenCalled();
    expect(synthesizeMock).toHaveBeenCalledTimes(1);
  });

  /** Kokoro's 100 is not script-aware — the same length decides the same way. */
  it("does not stream for Kokoro in Japanese at 80 characters", async () => {
    setUp({ engine: "kokoro", text: text(80), selectedLanguage: "ja" });
    await play();

    expect(streamingMock).not.toHaveBeenCalled();
    expect(synthesizeMock).toHaveBeenCalledTimes(1);
  });

  it("never streams for Google, even at 500 characters", async () => {
    setUp({ engine: "google", text: text(500) });
    await play();

    expect(streamingMock).not.toHaveBeenCalled();
    expect(synthesizeMock).toHaveBeenCalledTimes(1);
  });
});

describe("language gap guard (UI-04)", () => {
  it("invokes nothing for Supertonic + Chinese", async () => {
    setUp({ engine: "supertonic", selectedLanguage: "zh", text: text(200) });
    await play();

    expect(streamingMock).not.toHaveBeenCalled();
    expect(synthesizeMock).not.toHaveBeenCalled();
  });

  it("invokes nothing for Supertonic + Thai", async () => {
    setUp({ engine: "supertonic", selectedLanguage: "th", text: text(20) });
    await play();

    expect(streamingMock).not.toHaveBeenCalled();
    expect(synthesizeMock).not.toHaveBeenCalled();
  });
});

describe("the voice and the two language codes that reach Rust", () => {
  it("sends the per-engine remembered voice, not a flat one", async () => {
    setUp({
      engine: "supertonic",
      selectedLanguage: "en",
      text: text(20),
      selectedVoices: { google: { en: "en-US-Neural2-Z" }, kokoro: { en: "af_alpha" }, supertonic: { en: "7" } },
    });
    await play();

    expect(synthesizeMock).toHaveBeenCalledWith(
      text(20),
      "en-US", // Google's code, still sent
      "en", // the bare app code Supertonic needs
      "7",
      "",
      "supertonic"
    );
  });

  it("falls back to the language default voice when nothing is remembered (google)", async () => {
    setUp({ engine: "google", selectedLanguage: "en", text: text(20) });
    await play();

    expect(synthesizeMock.mock.calls[0][3]).toBe("en-US-Neural2-A");
  });

  it("sends the bare language code and the engine on the streaming path", async () => {
    setUp({
      engine: "supertonic",
      selectedLanguage: "ja",
      text: text(80),
      selectedVoices: { google: {}, kokoro: {}, supertonic: { ja: "5" } },
    });
    await play();

    const [callText, voice, lang, engine] = streamingMock.mock.calls[0];
    expect(callText).toBe(text(80));
    expect(voice).toBe("5");
    expect(lang).toBe("ja");
    expect(engine).toBe("supertonic");
  });

  it("carries D-20's seed through getVoiceFor without writing it back", async () => {
    setUp({
      engine: "supertonic",
      selectedLanguage: "fr",
      text: text(20),
      lastSupertonicVoice: "3",
    });
    await play();

    expect(synthesizeMock.mock.calls[0][3]).toBe("3");
    // D-20's carry-over is read-only: nothing is written into the fr bucket.
    expect(useAppStore.getState().selectedVoices.supertonic.fr).toBeUndefined();
  });
});

describe("offline load failures (D-14)", () => {
  const loadFailure = "The offline speech model could not be loaded. Try restarting the app.";

  it("offers Re-download and stays on Supertonic", async () => {
    setUp({ engine: "supertonic", text: text(20) });
    synthesizeMock.mockRejectedValue(new Error(loadFailure));
    await play();

    expect(toastError).toHaveBeenCalledWith(
      "Supertonic failed to load — the model may be corrupted",
      expect.objectContaining({
        action: expect.objectContaining({ label: "Re-download" }),
      })
    );
    // No silent fallback to another engine.
    expect(useAppStore.getState().engine).toBe("supertonic");
  });

  it("opens the Model Manager when Re-download is pressed", async () => {
    setUp({ engine: "supertonic", text: text(20) });
    synthesizeMock.mockRejectedValue(new Error(loadFailure));
    await play();

    const options = toastError.mock.calls[0][1] as {
      action: { label: string; onClick: () => void };
    };
    act(() => options.action.onClick());

    expect(useAppStore.getState().showModelManager).toBe(true);
  });

  it("routes a missing Supertonic model file to the same D-14 toast", async () => {
    setUp({ engine: "supertonic", text: text(20) });
    synthesizeMock.mockRejectedValue(
      new Error("Missing Supertonic model file: /x/model.onnx")
    );
    await play();

    expect(toastError.mock.calls[0][0]).toBe(
      "Supertonic failed to load — the model may be corrupted"
    );
  });

  it("keeps the v1.0 copy for the same failure under Kokoro", async () => {
    setUp({ engine: "kokoro", text: text(20) });
    synthesizeMock.mockRejectedValue(new Error(loadFailure));
    await play();

    expect(toastError).toHaveBeenCalledWith(loadFailure);
  });

  it("routes a missing Kokoro model file to the reinstall copy, not the generic one", async () => {
    // Rust emits `Missing Kokoro model file: <path>` (offline.rs). The v1.0 matcher looked
    // for "model not found" / "reinstalled", which that string does not contain — so this
    // fell through to the generic copy the moment loading became lazy.
    setUp({ engine: "kokoro", text: text(20) });
    synthesizeMock.mockRejectedValue(
      new Error("Missing Kokoro model file: /x/kokoro.onnx")
    );
    await play();

    expect(toastError).toHaveBeenCalledWith(
      "Offline speech model not found. The app may need to be reinstalled."
    );
  });

  it("keeps the generic offline copy for anything else", async () => {
    setUp({ engine: "supertonic", text: text(20) });
    synthesizeMock.mockRejectedValue(new Error("something else went wrong"));
    await play();

    expect(toastError).toHaveBeenCalledWith(
      "Offline speech generation failed. Try again or switch to Google Cloud."
    );
  });
});

describe("the Google error branch is untouched", () => {
  it("still reports a connection failure", async () => {
    setUp({ engine: "google" as EngineId, text: text(20) });
    synthesizeMock.mockRejectedValue(new Error("Network error: connect"));
    await play();

    expect(toastError).toHaveBeenCalledWith(
      "Could not connect to the speech service. Check your internet connection and try again."
    );
  });
});
