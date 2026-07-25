import { describe, it, expect } from "vitest";
import {
  SUPERTONIC_VOICES,
  formatSupertonicVoiceName,
  getSupertonicVoices,
} from "@/lib/supertonicVoices";

const EXPECTED_ORDER = [
  "Male 1",
  "Male 2",
  "Male 3",
  "Male 4",
  "Male 5",
  "Female 1",
  "Female 2",
  "Female 3",
  "Female 4",
  "Female 5",
];

describe("supertonicVoices: catalogue shape (UI-02)", () => {
  it("holds exactly ten voices", () => {
    expect(SUPERTONIC_VOICES).toHaveLength(10);
  });

  it("covers sids 0 through 9 exactly once each", () => {
    const ids = SUPERTONIC_VOICES.map((v) => v.id);
    expect([...ids].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(new Set(ids).size).toBe(10);
  });

  it("names the ten voices Male 1..5 and Female 1..5, each once", () => {
    const names = SUPERTONIC_VOICES.map((v) => v.name);
    expect([...names].sort()).toEqual([...EXPECTED_ORDER].sort());
    expect(new Set(names).size).toBe(10);
  });

  it("orders the list Male 1..5 then Female 1..5 (UI-SPEC section 5)", () => {
    expect(SUPERTONIC_VOICES.map((v) => v.name)).toEqual(EXPECTED_ORDER);
  });

  it("carries a gender field consistent with each name", () => {
    for (const voice of SUPERTONIC_VOICES) {
      expect(voice.gender).toBe(voice.name.startsWith("Male") ? "Male" : "Female");
    }
  });

  it("ascends by sid within the male block and within the female block", () => {
    const male = SUPERTONIC_VOICES.filter((v) => v.gender === "Male").map((v) => v.id);
    const female = SUPERTONIC_VOICES.filter((v) => v.gender === "Female").map((v) => v.id);
    expect(male).toEqual([...male].sort((a, b) => a - b));
    expect(female).toEqual([...female].sort((a, b) => a - b));
  });

  it("gives no entry an accent (Supertonic advertises none)", () => {
    for (const voice of SUPERTONIC_VOICES) {
      expect(voice.accent).toBeUndefined();
    }
  });
});

describe("supertonicVoices: the D-17 inversion is pinned", () => {
  // These two assertions are the whole point of plan 02-04. The listen check found the
  // mapping is the INVERSE of upstream's implied M1-M5/F1-F5 order. If a later refactor
  // "tidies" the catalogue back into the naive sid 0-4 = male order, these fail.
  it("pins sid 0 as Female and sid 5 as Male", () => {
    const byId = new Map(SUPERTONIC_VOICES.map((v) => [v.id, v]));
    expect(byId.get(0)?.gender).toBe("Female");
    expect(byId.get(0)?.name).toBe("Female 1");
    expect(byId.get(5)?.gender).toBe("Male");
    expect(byId.get(5)?.name).toBe("Male 1");
  });

  it("maps every sid to its listen-verified gender (02-04-SUMMARY.md)", () => {
    const byId = new Map(SUPERTONIC_VOICES.map((v) => [v.id, v.gender]));
    for (const sid of [0, 1, 2, 3, 4]) {
      expect(byId.get(sid)).toBe("Female");
    }
    for (const sid of [5, 6, 7, 8, 9]) {
      expect(byId.get(sid)).toBe("Male");
    }
  });
});

describe("supertonicVoices: display formatting (UI-SPEC section 5)", () => {
  it("renders the bare name, not Kokoro's Name (Gender) parenthetical", () => {
    expect(formatSupertonicVoiceName(SUPERTONIC_VOICES[0])).toBe("Male 1");
  });

  it("never emits a parenthetical for any voice", () => {
    for (const voice of SUPERTONIC_VOICES) {
      const label = formatSupertonicVoiceName(voice);
      expect(label).toBe(voice.name);
      expect(label).not.toContain("(");
    }
  });
});

describe("supertonicVoices: one list for every language (D-18)", () => {
  it("returns the same voices for en and vi", () => {
    expect(getSupertonicVoices("en")).toEqual(getSupertonicVoices("vi"));
    expect(getSupertonicVoices("en")).toEqual(SUPERTONIC_VOICES);
  });

  it("still returns all ten for zh — the language gate is UI-04's job, not this module's", () => {
    expect(getSupertonicVoices("zh")).toHaveLength(10);
    expect(getSupertonicVoices("zh")).toEqual(SUPERTONIC_VOICES);
  });

  it("returns the full list when called with no language at all", () => {
    expect(getSupertonicVoices()).toEqual(SUPERTONIC_VOICES);
  });
});
