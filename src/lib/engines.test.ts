import { describe, it, expect } from "vitest";
import { LANGUAGES } from "@/lib/languages";
import {
  ENGINE_IDS,
  ENGINE_LABELS,
  ENGINE_LANGUAGES,
  SHORT_LANGUAGE_NAME,
  SPEED_OPTIONS,
  SPEED_RANGE,
  STREAMING_THRESHOLD_CHARS,
  SUPERTONIC_LANGUAGES,
  clampSpeedForEngine,
  engineSupportsLanguage,
  isOfflineEngine,
} from "@/lib/engines";

describe("engines: identity and labels (UI-01, D-24)", () => {
  it("exposes exactly the three engine ids", () => {
    expect([...ENGINE_IDS]).toEqual(["google", "kokoro", "supertonic"]);
  });

  it("labels each engine per D-24, with no comparative copy", () => {
    expect(ENGINE_LABELS).toEqual({
      google: "Google Cloud (Online)",
      kokoro: "Kokoro v1.0 (Offline)",
      supertonic: "Supertonic 3 (Offline)",
    });
  });

  it("classifies google as online and both others as offline", () => {
    expect(isOfflineEngine("google")).toBe(false);
    expect(isOfflineEngine("kokoro")).toBe(true);
    expect(isOfflineEngine("supertonic")).toBe(true);
  });
});

describe("engines: language coverage (ENG-02, UI-04)", () => {
  it("lists exactly the 7 Supertonic languages v1.1 exposes", () => {
    expect(SUPERTONIC_LANGUAGES).toHaveLength(7);
    expect([...SUPERTONIC_LANGUAGES]).toEqual([
      "en",
      "ja",
      "ko",
      "fr",
      "de",
      "es",
      "vi",
    ]);
  });

  it("reports Supertonic as not supporting zh", () => {
    expect(engineSupportsLanguage("supertonic", "zh")).toBe(false);
  });

  it("reports Supertonic as not supporting th", () => {
    expect(engineSupportsLanguage("supertonic", "th")).toBe(false);
  });

  it("reports Supertonic as supporting ja", () => {
    expect(engineSupportsLanguage("supertonic", "ja")).toBe(true);
  });

  it("supports every one of the 7 listed languages", () => {
    for (const code of SUPERTONIC_LANGUAGES) {
      expect(engineSupportsLanguage("supertonic", code)).toBe(true);
    }
  });

  it("treats google and kokoro as covering all nine app languages", () => {
    expect(engineSupportsLanguage("kokoro", "zh")).toBe(true);
    expect(engineSupportsLanguage("google", "th")).toBe(true);
    for (const lang of LANGUAGES) {
      expect(engineSupportsLanguage("google", lang.code)).toBe(true);
      expect(engineSupportsLanguage("kokoro", lang.code)).toBe(true);
    }
  });

  it("marks google and kokoro as 'all' in the coverage table", () => {
    expect(ENGINE_LANGUAGES.google).toBe("all");
    expect(ENGINE_LANGUAGES.kokoro).toBe("all");
    expect(ENGINE_LANGUAGES.supertonic).toBe(SUPERTONIC_LANGUAGES);
  });

  it("rejects a language code no engine knows about", () => {
    expect(engineSupportsLanguage("supertonic", "xx")).toBe(false);
  });

  it("keeps every SUPERTONIC_LANGUAGES code in sync with languages.ts", () => {
    const appCodes = LANGUAGES.map((l) => l.code);
    for (const code of SUPERTONIC_LANGUAGES) {
      expect(appCodes).toContain(code);
    }
  });
});

describe("engines: speed clamp (UI-03, D-23, D-30)", () => {
  it("raises a sub-floor speed to Supertonic's 0.7 floor", () => {
    expect(clampSpeedForEngine("supertonic", 0.5)).toBe(0.7);
  });

  it("leaves an in-range speed untouched on Supertonic", () => {
    expect(clampSpeedForEngine("supertonic", 1.5)).toBe(1.5);
  });

  it("does not raise 0.5 on kokoro or google", () => {
    expect(clampSpeedForEngine("kokoro", 0.5)).toBe(0.5);
    expect(clampSpeedForEngine("google", 0.5)).toBe(0.5);
  });

  it("clamps above the 2.0 ceiling for every engine", () => {
    expect(clampSpeedForEngine("supertonic", 3.0)).toBe(2.0);
    expect(clampSpeedForEngine("google", 3.0)).toBe(2.0);
    expect(clampSpeedForEngine("kokoro", 3.0)).toBe(2.0);
  });

  it("exposes 0.5-2.0 for google/kokoro and 0.7-2.0 for supertonic", () => {
    expect(SPEED_RANGE).toEqual({
      google: { min: 0.5, max: 2.0 },
      kokoro: { min: 0.5, max: 2.0 },
      supertonic: { min: 0.7, max: 2.0 },
    });
  });

  it("falls back to 1.0 for a non-finite stored speed", () => {
    expect(clampSpeedForEngine("supertonic", NaN)).toBe(1.0);
    expect(clampSpeedForEngine("google", Infinity)).toBe(1.0);
    expect(clampSpeedForEngine("kokoro", undefined as unknown as number)).toBe(
      1.0,
    );
  });

  it("offers the D-23 floor as a selectable Supertonic option", () => {
    expect([...SPEED_OPTIONS.supertonic]).toEqual([
      0.7, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0,
    ]);
  });

  it("leaves the google and kokoro option lists at 0.5-2.0", () => {
    expect([...SPEED_OPTIONS.google]).toEqual([
      0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0,
    ]);
    expect([...SPEED_OPTIONS.kokoro]).toEqual([
      0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0,
    ]);
  });

  it("keeps every listed option a fixed point of the clamp", () => {
    for (const engine of ENGINE_IDS) {
      for (const option of SPEED_OPTIONS[engine]) {
        expect(clampSpeedForEngine(engine, option)).toBe(option);
      }
    }
  });
});

describe("engines: streaming thresholds (D-16)", () => {
  it("keeps Kokoro at 100 and sets Supertonic to the provisional 60", () => {
    expect(STREAMING_THRESHOLD_CHARS).toEqual({ kokoro: 100, supertonic: 60 });
  });
});

describe("engines: short language names (UI-04, D-21)", () => {
  it("uses the strip copy names, not LANGUAGES[].displayName", () => {
    expect(SHORT_LANGUAGE_NAME.zh).toBe("Chinese");
    expect(SHORT_LANGUAGE_NAME.th).toBe("Thai");
  });

  it("does not reuse the long 'Chinese (Mandarin)' display name", () => {
    const zh = LANGUAGES.find((l) => l.code === "zh");
    expect(zh!.displayName).toBe("Chinese (Mandarin)");
    expect(SHORT_LANGUAGE_NAME.zh).not.toBe(zh!.displayName);
  });
});
