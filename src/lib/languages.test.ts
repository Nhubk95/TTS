import { describe, it, expect } from "vitest";
import { LANGUAGES, getLanguage } from "./languages";

describe("languages", () => {
  it("has exactly 9 entries", () => {
    expect(LANGUAGES).toHaveLength(9);
  });

  it("exposes the nine app language codes", () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual([
      "en",
      "ja",
      "zh",
      "ko",
      "fr",
      "de",
      "es",
      "vi",
      "th",
    ]);
  });

  it("EN entry has correct googleLanguageCode and defaultVoice", () => {
    const en = LANGUAGES.find((l) => l.code === "en");
    expect(en).toBeDefined();
    expect(en!.googleLanguageCode).toBe("en-US");
    expect(en!.defaultVoice).toBe("en-US-Neural2-A");
  });

  it("JA entry has correct googleLanguageCode and defaultVoice", () => {
    const ja = LANGUAGES.find((l) => l.code === "ja");
    expect(ja).toBeDefined();
    expect(ja!.googleLanguageCode).toBe("ja-JP");
    expect(ja!.defaultVoice).toBe("ja-JP-Neural2-B");
  });

  it("getLanguage returns EN config for 'en'", () => {
    const lang = getLanguage("en");
    expect(lang).toBeDefined();
    expect(lang!.code).toBe("en");
    expect(lang!.displayName).toBe("English");
  });

  it("getLanguage returns JA config for 'ja'", () => {
    const lang = getLanguage("ja");
    expect(lang).toBeDefined();
    expect(lang!.code).toBe("ja");
    expect(lang!.nativeName).toBe("日本語");
  });

  it("getLanguage returns undefined for unknown code", () => {
    expect(getLanguage("xx")).toBeUndefined();
  });

  it("all entries have required non-empty fields", () => {
    for (const lang of LANGUAGES) {
      expect(lang.code).toBeTruthy();
      expect(lang.displayName).toBeTruthy();
      expect(lang.nativeName).toBeTruthy();
      expect(lang.googleLanguageCode).toBeTruthy();
      expect(lang.defaultVoice).toBeTruthy();
    }
  });
});
