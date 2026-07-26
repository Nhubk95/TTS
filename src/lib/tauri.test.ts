/**
 * Wire-contract tests for the synthesis command wrappers (plan 02-12, Task 1).
 *
 * These assert the *argument objects* handed to `invoke`, because plan 02-06 changed
 * both Rust signatures: `synthesize` gained a bare `lang` alongside Google's
 * `languageCode`, and `synthesize_streaming` gained `lang` and `engine`. A wrapper that
 * drops `lang` does not fail loudly — 02-06 measured that Supertonic silently
 * phonemizes as English when `extra.lang` is absent, which is worse than silence in a
 * pronunciation app. So the payload shape is pinned here.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@tauri-apps/api/core", () => {
  class Channel<T> {
    onmessage: (message: T) => void = () => {};
  }
  return { Channel, invoke: vi.fn() };
});

import { invoke, Channel } from "@tauri-apps/api/core";
import {
  synthesize,
  synthesizeStreaming,
  releaseOfflineEngine,
  stopSynthesis,
  type ChunkEvent,
} from "@/lib/tauri";

const invokeMock = invoke as unknown as Mock;

beforeEach(() => {
  vi.clearAllMocks();
  invokeMock.mockResolvedValue(undefined);
});

describe("synthesize", () => {
  it("sends languageCode and lang as two distinct keys", async () => {
    await synthesize("hello", "cmn-CN", "zh", "voice-1", "key", "google");

    expect(invokeMock).toHaveBeenCalledWith("synthesize", {
      text: "hello",
      languageCode: "cmn-CN",
      lang: "zh",
      voiceName: "voice-1",
      apiKey: "key",
      engine: "google",
    });
  });

  it("does not derive lang from languageCode", async () => {
    // "cmn-CN".split("-")[0] is "cmn", not "zh" — the two values are not interchangeable.
    await synthesize("hello", "cmn-CN", "zh", "v", "", "kokoro");

    const payload = invokeMock.mock.calls[0][1] as Record<string, unknown>;
    expect(payload.lang).toBe("zh");
    expect(payload.languageCode).toBe("cmn-CN");
  });
});

describe("synthesizeStreaming", () => {
  it("sends text, voice, lang, engine and the channel", async () => {
    const channel = new Channel<ChunkEvent>();
    await synthesizeStreaming("hello", "5", "ja", "supertonic", channel);

    expect(invokeMock).toHaveBeenCalledWith("synthesize_streaming", {
      text: "hello",
      voice: "5",
      lang: "ja",
      engine: "supertonic",
      onChunk: channel,
    });
  });
});

describe("releaseOfflineEngine", () => {
  it("invokes release_offline_engine with an empty argument object", async () => {
    await releaseOfflineEngine();
    expect(invokeMock).toHaveBeenCalledWith("release_offline_engine", {});
  });
});

describe("stopSynthesis", () => {
  it("still invokes stop_synthesis with an empty argument object", async () => {
    await stopSynthesis();
    expect(invokeMock).toHaveBeenCalledWith("stop_synthesis", {});
  });
});
