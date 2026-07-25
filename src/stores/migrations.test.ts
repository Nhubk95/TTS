import { describe, it, expect } from "vitest";
import {
  DEFAULT_PERSISTED_V2,
  isFlatStringMap,
  migrateAppState,
  type PersistedV2,
} from "@/stores/migrations";

/** The exact payload a real v1.0 install has sitting in localStorage today. */
const V1_PAYLOAD = {
  selectedLanguage: "ja",
  speeds: { ja: 1.5 },
  selectedVoices: { en: "en-US-Neural2-A", ja: "37" },
  cachedVoicesList: [],
  engine: "offline",
};

describe("migrateAppState: the real v1.0 payload (STATE-01, D-19)", () => {
  it("renames engine 'offline' to 'kokoro'", () => {
    expect(migrateAppState(V1_PAYLOAD, 0).engine).toBe("kokoro");
  });

  it("copies the flat voice map into both google and kokoro, leaving supertonic empty", () => {
    const result = migrateAppState(V1_PAYLOAD, 0);
    expect(result.selectedVoices.google).toEqual({
      en: "en-US-Neural2-A",
      ja: "37",
    });
    expect(result.selectedVoices.kokoro).toEqual({
      en: "en-US-Neural2-A",
      ja: "37",
    });
    expect(result.selectedVoices.supertonic).toEqual({});
  });

  it("gives google and kokoro separate copies, not one shared reference", () => {
    const result = migrateAppState(V1_PAYLOAD, 0);
    result.selectedVoices.google.en = "MUTATED";
    expect(result.selectedVoices.kokoro.en).toBe("en-US-Neural2-A");
    expect(result.selectedVoices.google).not.toBe(result.selectedVoices.kokoro);
  });

  it("preserves selectedLanguage and speeds", () => {
    const result = migrateAppState(V1_PAYLOAD, 0);
    expect(result.selectedLanguage).toBe("ja");
    expect(result.speeds).toEqual({ ja: 1.5 });
  });

  it("does not alias the caller's speeds object", () => {
    const source = { ...V1_PAYLOAD, speeds: { ja: 1.5 } };
    const result = migrateAppState(source, 0);
    result.speeds.ja = 99;
    expect(source.speeds.ja).toBe(1.5);
  });
});

describe("migrateAppState: engine mapping", () => {
  const cases: Array<[unknown, string]> = [
    ["offline", "kokoro"],
    ["kokoro", "kokoro"],
    ["google", "google"],
    ["supertonic", "supertonic"],
    ["wat", "google"],
    [undefined, "google"],
    [null, "google"],
    [42, "google"],
    ["", "google"],
  ];

  it.each(cases)("maps engine %o to %s", (input, expected) => {
    expect(migrateAppState({ engine: input }, 0).engine).toBe(expected);
  });
});

describe("migrateAppState: totality on hostile input (never throws)", () => {
  const hostile: Array<[string, unknown]> = [
    ["an empty object", {}],
    ["undefined", undefined],
    ["null", null],
    ["a string", "not-state-at-all"],
    ["a number", 7],
    ["an array", [1, 2, 3]],
    ["a boolean", true],
  ];

  it.each(hostile)("returns the defaults for %s without throwing", (_label, input) => {
    expect(() => migrateAppState(input, 0)).not.toThrow();
    expect(migrateAppState(input, 0)).toEqual(DEFAULT_PERSISTED_V2);
  });

  it("survives a proxy whose getters throw", () => {
    const booby = new Proxy(
      {},
      {
        get() {
          throw new Error("boom");
        },
      },
    );
    expect(() => migrateAppState(booby, 0)).not.toThrow();
    expect(migrateAppState(booby, 0)).toEqual(DEFAULT_PERSISTED_V2);
    expect(() => migrateAppState(booby, 2)).not.toThrow();
    expect(migrateAppState(booby, 2)).toEqual(DEFAULT_PERSISTED_V2);
  });

  it("never hands back the module-level default by reference", () => {
    const result = migrateAppState(undefined, 0);
    expect(result).not.toBe(DEFAULT_PERSISTED_V2);
    expect(result.selectedVoices).not.toBe(DEFAULT_PERSISTED_V2.selectedVoices);
    result.selectedVoices.google.en = "MUTATED";
    result.speeds.en = 99;
    expect(DEFAULT_PERSISTED_V2.selectedVoices.google).toEqual({});
    expect(DEFAULT_PERSISTED_V2.speeds).toEqual({});
  });

  it("cannot be corrupted by mutating an earlier result", () => {
    const first = migrateAppState({}, 0);
    first.selectedVoices.kokoro.ja = "37";
    expect(migrateAppState({}, 0).selectedVoices.kokoro).toEqual({});
  });
});

describe("migrateAppState: per-field guards", () => {
  it("rejects a non-object selectedVoices", () => {
    expect(migrateAppState({ selectedVoices: "not-an-object" }, 0).selectedVoices).toEqual(
      { google: {}, kokoro: {}, supertonic: {} },
    );
  });

  it("rejects an array selectedVoices", () => {
    expect(migrateAppState({ selectedVoices: [1, 2, 3] }, 0).selectedVoices.google).toEqual({});
  });

  it("rejects a selectedVoices holding non-string values", () => {
    expect(
      migrateAppState({ selectedVoices: { en: { nested: true } } }, 0).selectedVoices.google,
    ).toEqual({});
  });

  it("falls back to {} for a null speeds", () => {
    expect(migrateAppState({ speeds: null }, 0).speeds).toEqual({});
  });

  it("falls back to {} for an array speeds", () => {
    expect(migrateAppState({ speeds: [1, 2] }, 0).speeds).toEqual({});
  });

  it("drops non-numeric speed values rather than typing them as numbers", () => {
    expect(migrateAppState({ speeds: { en: "fast", ja: 1.25 } }, 0).speeds).toEqual({
      ja: 1.25,
    });
  });

  it("falls back to [] for a non-array cachedVoicesList", () => {
    expect(migrateAppState({ cachedVoicesList: "nope" }, 0).cachedVoicesList).toEqual([]);
  });

  it("preserves a real cachedVoicesList", () => {
    const voices = [{ languageCodes: ["en-US"], name: "en-US-Neural2-A", ssmlGender: "FEMALE" }];
    expect(migrateAppState({ cachedVoicesList: voices }, 0).cachedVoicesList).toEqual(voices);
  });

  it("falls back to 'en' for a non-string selectedLanguage", () => {
    expect(migrateAppState({ selectedLanguage: 42 }, 0).selectedLanguage).toBe("en");
    expect(migrateAppState({ selectedLanguage: null }, 0).selectedLanguage).toBe("en");
  });
});

describe("migrateAppState: version gating", () => {
  it("treats stored version 0 as the legacy path (the real v1.0 literal)", () => {
    expect(migrateAppState({ engine: "offline" }, 0).engine).toBe("kokoro");
  });

  it("treats version 1 identically to version 0", () => {
    expect(migrateAppState({ engine: "offline" }, 1).engine).toBe("kokoro");
    expect(migrateAppState(V1_PAYLOAD, 1)).toEqual(migrateAppState(V1_PAYLOAD, 0));
  });
});

describe("migrateAppState: v2 pass-through and idempotence", () => {
  const V2_PAYLOAD = {
    selectedVoices: { google: { en: "a" }, kokoro: { ja: "37" } },
    engine: "supertonic",
    lastSupertonicVoice: "3",
  };

  it("preserves engine, lastSupertonicVoice and both buckets, defaulting supertonic", () => {
    const result = migrateAppState(V2_PAYLOAD, 2);
    expect(result.engine).toBe("supertonic");
    expect(result.lastSupertonicVoice).toBe("3");
    expect(result.selectedVoices.google).toEqual({ en: "a" });
    expect(result.selectedVoices.kokoro).toEqual({ ja: "37" });
    expect(result.selectedVoices.supertonic).toEqual({});
  });

  it("is idempotent: a v2 result fed back in at version 2 is unchanged", () => {
    const once = migrateAppState(V1_PAYLOAD, 0);
    const twice = migrateAppState(once, 2);
    expect(twice).toEqual(once);
    const thrice = migrateAppState(twice, 2);
    expect(thrice).toEqual(once);
  });

  it("keeps the three buckets intact across a round-trip", () => {
    const once: PersistedV2 = migrateAppState(V1_PAYLOAD, 0);
    const twice = migrateAppState(once, 2);
    expect(Object.keys(twice.selectedVoices).sort()).toEqual([
      "google",
      "kokoro",
      "supertonic",
    ]);
    expect(twice.selectedVoices.google).toEqual({ en: "en-US-Neural2-A", ja: "37" });
    expect(twice.selectedVoices.kokoro).toEqual({ en: "en-US-Neural2-A", ja: "37" });
  });

  it("drops a non-string lastSupertonicVoice", () => {
    expect(migrateAppState({ lastSupertonicVoice: 3 }, 2).lastSupertonicVoice).toBeUndefined();
    expect(migrateAppState({ lastSupertonicVoice: null }, 2).lastSupertonicVoice).toBeUndefined();
  });

  it("normalises a corrupt bucket at v2 instead of trusting it", () => {
    const result = migrateAppState(
      { selectedVoices: { google: "broken", kokoro: { ja: "37" }, supertonic: [1] } },
      2,
    );
    expect(result.selectedVoices.google).toEqual({});
    expect(result.selectedVoices.kokoro).toEqual({ ja: "37" });
    expect(result.selectedVoices.supertonic).toEqual({});
  });

  it("does not alias the caller's v2 buckets", () => {
    const source = { selectedVoices: { google: { en: "a" }, kokoro: {}, supertonic: {} } };
    const result = migrateAppState(source, 2);
    result.selectedVoices.google.en = "MUTATED";
    expect(source.selectedVoices.google.en).toBe("a");
  });

  it("still maps a legacy engine value found on a v2 payload", () => {
    expect(migrateAppState({ engine: "offline" }, 2).engine).toBe("kokoro");
  });

  it("does not carry unknown keys through", () => {
    const result = migrateAppState({ engine: "google", bogusDownloadSlice: { x: 1 } }, 2);
    expect(result).not.toHaveProperty("bogusDownloadSlice");
  });

  it("handles a future version above 2 on the pass-through path", () => {
    expect(migrateAppState({ engine: "supertonic" }, 3).engine).toBe("supertonic");
  });
});

describe("isFlatStringMap", () => {
  it("accepts a flat string map and an empty object", () => {
    expect(isFlatStringMap({ en: "a", ja: "37" })).toBe(true);
    expect(isFlatStringMap({})).toBe(true);
  });

  it("rejects arrays, primitives, null and nested objects", () => {
    expect(isFlatStringMap([])).toBe(false);
    expect(isFlatStringMap(["a"])).toBe(false);
    expect(isFlatStringMap(null)).toBe(false);
    expect(isFlatStringMap(undefined)).toBe(false);
    expect(isFlatStringMap("a")).toBe(false);
    expect(isFlatStringMap(1)).toBe(false);
    expect(isFlatStringMap({ en: 1 })).toBe(false);
    expect(isFlatStringMap({ en: { nested: "a" } })).toBe(false);
    expect(isFlatStringMap({ en: null })).toBe(false);
  });
});

describe("DEFAULT_PERSISTED_V2", () => {
  it("starts on google with three empty buckets", () => {
    expect(DEFAULT_PERSISTED_V2).toEqual({
      selectedLanguage: "en",
      speeds: {},
      selectedVoices: { google: {}, kokoro: {}, supertonic: {} },
      cachedVoicesList: [],
      engine: "google",
    });
  });
});
