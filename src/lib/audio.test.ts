import { describe, it, expect } from "vitest";
import { stopAudio, isPlaying } from "./audio";

describe("audio", () => {
  it("stopAudio does not throw when no audio is playing", () => {
    expect(() => stopAudio()).not.toThrow();
  });

  it("isPlaying returns false initially", () => {
    expect(isPlaying()).toBe(false);
  });

  it("exports playAudio, stopAudio, isPlaying functions", async () => {
    const audio = await import("./audio");
    expect(typeof audio.playAudio).toBe("function");
    expect(typeof audio.stopAudio).toBe("function");
    expect(typeof audio.isPlaying).toBe("function");
  });
});
