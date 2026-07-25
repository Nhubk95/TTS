import type { OfflineVoice } from "@/lib/offlineVoices";

/**
 * Supertonic 3's 10 preset voices (UI-02, D-17, D-18).
 *
 * The sid -> gender mapping is UNDOCUMENTED upstream. These labels are the output of the
 * D-17 listen check (`cargo test --test supertonic_voices listen_all_ten_sids -- --ignored`),
 * recorded in 02-04-SUMMARY.md on 2026-07-25. `sid 0-4 = male` was explicitly NOT assumed.
 *
 * !! DO NOT "TIDY" THIS ORDER. The listen-verified mapping is the INVERSE of the M1-M5 / F1-F5
 * ordering that upstream's naming implies: sid 0-4 are FEMALE and sid 5-9 are MALE. Deriving the
 * catalogue from the naive `sid 0-4 = male` assumption mislabels all ten voices. See
 * `.planning/phases/02-engine-management-model-manager/02-04-SUMMARY.md` for the human report;
 * `supertonicVoices.test.ts` pins sid 0 = Female 1 and sid 5 = Male 1 against exactly that regression.
 *
 * D-18: Supertonic's speakers are language-independent, so this ONE list serves all 7
 * supported languages. There is deliberately no per-language map.
 */
export const SUPERTONIC_VOICES: OfflineVoice[] = [
  // Male block: listen-verified sids 5-9, numbered in sid order.
  { id: 5, name: "Male 1", gender: "Male" },
  { id: 6, name: "Male 2", gender: "Male" },
  { id: 7, name: "Male 3", gender: "Male" },
  { id: 8, name: "Male 4", gender: "Male" },
  { id: 9, name: "Male 5", gender: "Male" },
  // Female block: listen-verified sids 0-4, numbered in sid order.
  { id: 0, name: "Female 1", gender: "Female" },
  { id: 1, name: "Female 2", gender: "Female" },
  { id: 2, name: "Female 3", gender: "Female" },
  { id: 3, name: "Female 4", gender: "Female" },
  { id: 4, name: "Female 5", gender: "Female" },
];

/** D-18: the same 10 voices for every language. The `lang` parameter exists so callers
 *  share one signature with Kokoro's `getOfflineVoices(lang)`. */
export function getSupertonicVoices(_lang?: string): OfflineVoice[] {
  return SUPERTONIC_VOICES;
}

/** UI-SPEC section 5: the display string is the BARE name. `Male 1 (Male)` is noise. */
export function formatSupertonicVoiceName(voice: OfflineVoice): string {
  return voice.name;
}
