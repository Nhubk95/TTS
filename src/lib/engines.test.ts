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
  SUPERTONIC_CJK_THRESHOLD_CHARS,
  SUPERTONIC_LANGUAGES,
  clampSpeedForEngine,
  streamingThresholdFor,
  engineSupportsLanguage,
  hasLanguageGap,
  isOfflineEngine,
  languageGapMessage,
  languageGapTooltip,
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
  it("keeps Kokoro at 100 and sets Supertonic to the measured 50", () => {
    expect(STREAMING_THRESHOLD_CHARS).toEqual({ kokoro: 100, supertonic: 50 });
  });

  it("sets the Supertonic CJK threshold to the measured 22", () => {
    expect(SUPERTONIC_CJK_THRESHOLD_CHARS).toBe(22);
  });

  /**
   * Plan 02-13 specified `>= 30`, derived from an assumed 400-450 ms fixed
   * per-call floor. The measurement replaced that premise: the floor is ~500 ms
   * (266 timed calls, none under 497 ms) and the curve is flat at it up to
   * ~22 Latin characters and ~11 CJK characters. Below those points a lower
   * threshold buys nothing — which is what the original `>= 30` was reaching
   * for. The assertion moved to the measured numbers; the values did not move
   * to fit the assertion. See 02-13-latency.json.
   */
  it("keeps both thresholds above the measured fixed per-call floor", () => {
    expect(STREAMING_THRESHOLD_CHARS.supertonic).toBeGreaterThanOrEqual(22);
    expect(SUPERTONIC_CJK_THRESHOLD_CHARS).toBeGreaterThanOrEqual(11);
  });

  it("gives Supertonic the CJK threshold for Japanese and Korean", () => {
    expect(streamingThresholdFor("supertonic", "ja")).toBe(22);
    expect(streamingThresholdFor("supertonic", "ko")).toBe(22);
  });

  it("gives Supertonic the Latin threshold everywhere else", () => {
    expect(streamingThresholdFor("supertonic", "en")).toBe(50);
    expect(streamingThresholdFor("supertonic", "es")).toBe(50);
    expect(streamingThresholdFor("supertonic", "vi")).toBe(50);
  });

  /** Kokoro's 100 is a v1.0 carry-over and was never script-aware. */
  it("never varies Kokoro's threshold by script", () => {
    expect(streamingThresholdFor("kokoro", "ja")).toBe(100);
    expect(streamingThresholdFor("kokoro", "ko")).toBe(100);
    expect(streamingThresholdFor("kokoro", "en")).toBe(100);
  });

  /**
   * `zh` is in the CJK set even though Supertonic cannot reach it (UI-04 blocks
   * ZH/TH before Play). It costs nothing and means the set does not have to be
   * revisited if a future engine covers Chinese.
   */
  it("classifies zh as CJK even though Supertonic cannot reach it", () => {
    expect(streamingThresholdFor("supertonic", "zh")).toBe(22);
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

describe("engines: language gap predicate (UI-04, D-21, D-22)", () => {
  it("reports a gap for Supertonic + zh", () => {
    expect(hasLanguageGap("supertonic", "zh")).toBe(true);
  });

  it("reports a gap for Supertonic + th", () => {
    expect(hasLanguageGap("supertonic", "th")).toBe(true);
  });

  it("reports no gap for Supertonic + ja", () => {
    expect(hasLanguageGap("supertonic", "ja")).toBe(false);
  });

  it("reports no gap for kokoro + zh", () => {
    expect(hasLanguageGap("kokoro", "zh")).toBe(false);
  });

  it("reports no gap for google + th", () => {
    expect(hasLanguageGap("google", "th")).toBe(false);
  });

  it("reports no gap for any of the 9 app languages on google or kokoro", () => {
    for (const lang of LANGUAGES) {
      expect(hasLanguageGap("google", lang.code)).toBe(false);
      expect(hasLanguageGap("kokoro", lang.code)).toBe(false);
    }
  });

  it("is the exact negation of engineSupportsLanguage across every pair", () => {
    for (const engine of ENGINE_IDS) {
      for (const lang of LANGUAGES) {
        expect(hasLanguageGap(engine, lang.code)).toBe(
          !engineSupportsLanguage(engine, lang.code),
        );
      }
    }
  });
});

describe("engines: language gap copy (UI-04, D-21, UI-SPEC §4)", () => {
  it("uses D-21's mandated Chinese string", () => {
    expect(languageGapMessage("supertonic", "zh")).toBe(
      "Supertonic doesn't support Chinese",
    );
  });

  it("uses D-21's mandated Thai string", () => {
    expect(languageGapMessage("supertonic", "th")).toBe(
      "Supertonic doesn't support Thai",
    );
  });

  it("returns null for a supported language", () => {
    expect(languageGapMessage("supertonic", "ja")).toBeNull();
  });

  it("returns null for every language on google and kokoro", () => {
    for (const lang of LANGUAGES) {
      expect(languageGapMessage("google", lang.code)).toBeNull();
      expect(languageGapMessage("kokoro", lang.code)).toBeNull();
    }
  });

  it("appends the Switch to Kokoro sentence for the disabled-Play tooltip", () => {
    expect(languageGapTooltip("supertonic", "zh")).toBe(
      "Supertonic doesn't support Chinese. Switch to Kokoro to play.",
    );
    expect(languageGapTooltip("supertonic", "th")).toBe(
      "Supertonic doesn't support Thai. Switch to Kokoro to play.",
    );
  });

  it("returns null from the tooltip helper when there is no gap", () => {
    expect(languageGapTooltip("supertonic", "en")).toBeNull();
    expect(languageGapTooltip("kokoro", "zh")).toBeNull();
    expect(languageGapTooltip("google", "th")).toBeNull();
  });

  it("uses the ASCII apostrophe, not a typographic one", () => {
    const msg = languageGapMessage("supertonic", "zh")!;
    expect(msg).toContain("doesn't"); // U+0027
    expect(msg).not.toContain("’");
  });

  it("falls back to the raw code for a language with no short name", () => {
    // Defensive: SHORT_LANGUAGE_NAME only covers the two gap languages today.
    // A future unsupported code must still produce a sentence, not "undefined".
    expect(languageGapMessage("supertonic", "xx")).toBe(
      "Supertonic doesn't support xx",
    );
  });
});
