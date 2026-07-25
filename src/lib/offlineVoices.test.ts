import { describe, it, expect } from "vitest";
import {
  getVoicesFor,
  formatVoiceName,
  getOfflineVoices,
  formatOfflineVoiceName,
  getOfflineVoiceId,
  type OfflineVoice,
} from "@/lib/offlineVoices";
import { SUPERTONIC_VOICES } from "@/lib/supertonicVoices";

/**
 * `getVoicesFor` / `formatVoiceName` are the unification point for the two offline
 * catalogues (plan 02-09). Two facts are load-bearing and are pinned here because
 * getting either wrong ships a user-visible defect:
 *
 *  1. Supertonic renders the BARE name (`Male 1`). Routing it through Kokoro's
 *     `formatOfflineVoiceName` would render `Male 1 (Male)` (UI-SPEC §5).
 *  2. `SUPERTONIC_VOICES` is in DISPLAY order, not sid order — the first entry is
 *     `Male 1` = sid **5** (D-17 listen check, 02-04). The array index is never a sid.
 */

describe("getVoicesFor", () => {
  describe("supertonic (D-18: language-independent)", () => {
    it("returns all 10 voices for en", () => {
      expect(getVoicesFor("supertonic", "en")).toHaveLength(10);
    });

    it("returns the identical list for vi as for en", () => {
      expect(getVoicesFor("supertonic", "vi")).toEqual(
        getVoicesFor("supertonic", "en")
      );
    });

    it("returns the identical list for every supported language", () => {
      const en = getVoicesFor("supertonic", "en");
      for (const lang of ["ja", "ko", "fr", "de", "es", "vi"]) {
        expect(getVoicesFor("supertonic", lang)).toEqual(en);
      }
    });

    it("still returns 10 for zh — the language gate is UI-04's job, not this module's", () => {
      expect(getVoicesFor("supertonic", "zh")).toHaveLength(10);
      expect(getVoicesFor("supertonic", "th")).toHaveLength(10);
    });

    it("preserves the display order, so voices[0] is `Male 1` and its id is sid 5", () => {
      const voices = getVoicesFor("supertonic", "en");
      expect(voices[0].name).toBe("Male 1");
      // DO NOT "fix" this to 0. The listen-verified mapping is INVERTED: sid 0-4
      // are Female and sid 5-9 are Male (02-04-SUMMARY.md). D-20's "fall back to
      // the first voice in the list" therefore resolves to sid 5, not sid 0.
      expect(voices[0].id).toBe(5);
      expect(String(voices[0].id)).toBe("5");
    });

    it("hands back the same catalogue SUPERTONIC_VOICES declares", () => {
      expect(getVoicesFor("supertonic", "en")).toEqual(SUPERTONIC_VOICES);
    });
  });

  describe("kokoro (per-language catalogue, unchanged from v1.0)", () => {
    it("returns 12 voices for en", () => {
      expect(getVoicesFor("kokoro", "en")).toHaveLength(12);
    });

    it("returns 5 voices for ja", () => {
      expect(getVoicesFor("kokoro", "ja")).toHaveLength(5);
    });

    it("returns [] for fr — Kokoro's JSON holds only en and ja", () => {
      expect(getVoicesFor("kokoro", "fr")).toEqual([]);
    });

    it("delegates to getOfflineVoices rather than keeping a second copy", () => {
      expect(getVoicesFor("kokoro", "en")).toEqual(getOfflineVoices("en"));
      expect(getVoicesFor("kokoro", "ja")).toEqual(getOfflineVoices("ja"));
    });
  });

  describe("google", () => {
    it("returns [] — Google voices come from the store's cachedVoicesList", () => {
      expect(getVoicesFor("google", "en")).toEqual([]);
      expect(getVoicesFor("google", "ja")).toEqual([]);
    });
  });
});

describe("formatVoiceName", () => {
  it("renders a Supertonic voice as the bare name", () => {
    expect(
      formatVoiceName("supertonic", { id: 0, name: "Male 1", gender: "Male" })
    ).toBe("Male 1");
  });

  it("never appends the gender parenthetical to a Supertonic voice", () => {
    for (const voice of SUPERTONIC_VOICES) {
      const label = formatVoiceName("supertonic", voice);
      expect(label).toBe(voice.name);
      expect(label).not.toContain("(");
    }
    // The specific defect this guards: `Male 1 (Male)`.
    expect(formatVoiceName("supertonic", SUPERTONIC_VOICES[0])).not.toBe(
      "Male 1 (Male)"
    );
  });

  it("renders a Kokoro voice with no accent as `Name (Gender)`", () => {
    expect(
      formatVoiceName("kokoro", { id: 37, name: "Alpha", gender: "Female" })
    ).toBe("Alpha (Female)");
  });

  it("renders a Kokoro voice with an accent as `Name (Gender, Accent)`", () => {
    expect(
      formatVoiceName("kokoro", {
        id: 20,
        name: "Alice",
        gender: "Female",
        accent: "British",
      })
    ).toBe("Alice (Female, British)");
  });

  it("uses Kokoro's formatter for google too (a defensive default, not a code path)", () => {
    expect(
      formatVoiceName("google", { id: 1, name: "Alpha", gender: "Female" })
    ).toBe("Alpha (Female)");
  });
});

describe("existing exports are retained unchanged (no regression)", () => {
  it("formatOfflineVoiceName still renders the no-accent Kokoro shape", () => {
    expect(
      formatOfflineVoiceName({ id: 37, name: "Alpha", gender: "Female" })
    ).toBe("Alpha (Female)");
  });

  it("formatOfflineVoiceName still renders the accent Kokoro shape", () => {
    expect(
      formatOfflineVoiceName({
        id: 20,
        name: "Alice",
        gender: "Female",
        accent: "British",
      })
    ).toBe("Alice (Female, British)");
  });

  it("getOfflineVoices keeps its per-language behaviour", () => {
    expect(getOfflineVoices("en")).toHaveLength(12);
    expect(getOfflineVoices("ja")).toHaveLength(5);
    expect(getOfflineVoices("fr")).toEqual([]);
  });

  it("getOfflineVoiceId still stringifies the id", () => {
    const voice: OfflineVoice = { id: 41, name: "Kumo", gender: "Male" };
    expect(getOfflineVoiceId(voice)).toBe("41");
  });
});
