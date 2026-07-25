import offlineVoicesData from "./offline-voices.json";
import type { EngineId } from "@/lib/engines";
import {
  getSupertonicVoices,
  formatSupertonicVoiceName,
} from "@/lib/supertonicVoices";

export interface OfflineVoice {
  id: number;
  name: string;
  gender: string;
  accent?: string;
}

interface OfflineVoicesConfig {
  model: string;
  sampleRate: number;
  voices: Record<string, OfflineVoice[]>;
}

const config: OfflineVoicesConfig = offlineVoicesData as OfflineVoicesConfig;

/**
 * Get offline voices for a language code (e.g., "en", "ja").
 * Returns empty array if language not supported offline.
 */
export function getOfflineVoices(languageCode: string): OfflineVoice[] {
  return config.voices[languageCode] || [];
}

/**
 * Format voice for display in selector.
 * English: "Alice (Female, British)"
 * Japanese: "Alpha (Female)"
 */
export function formatOfflineVoiceName(voice: OfflineVoice): string {
  if (voice.accent) {
    return `${voice.name} (${voice.gender}, ${voice.accent})`;
  }
  return `${voice.name} (${voice.gender})`;
}

/**
 * Get the speaker ID string to send to the backend.
 */
export function getOfflineVoiceId(voice: OfflineVoice): string {
  return String(voice.id);
}

/**
 * The one accessor for offline voice lists (plan 02-09).
 *
 * Kokoro's catalogue is per-language — `offline-voices.json` holds only `en` (12)
 * and `ja` (5), so every other language legitimately returns `[]`.
 *
 * Supertonic's is language-independent (D-18): the same ten speakers serve all
 * seven supported languages, so there is deliberately no per-language map for it.
 * `zh`/`th` still return all ten here — the language gate is UI-04's concern, not
 * this module's.
 *
 * Google returns `[]`: its voices come from the store's `cachedVoicesList`, which
 * is fetched from the API rather than declared here.
 */
export function getVoicesFor(engine: EngineId, lang: string): OfflineVoice[] {
  switch (engine) {
    case "supertonic":
      return getSupertonicVoices(lang);
    case "kokoro":
      return getOfflineVoices(lang);
    default:
      return [];
  }
}

/**
 * UI-SPEC §5: Supertonic renders the BARE name (`Male 1`) because the gender is
 * already in the name and `Male 1 (Male)` is noise. Kokoro keeps its
 * `Name (Gender[, Accent])` shape.
 *
 * This is the branch 02-04 deliberately left for this module rather than
 * modifying `formatOfflineVoiceName`, which stays the single Kokoro formatter.
 */
export function formatVoiceName(engine: EngineId, voice: OfflineVoice): string {
  return engine === "supertonic"
    ? formatSupertonicVoiceName(voice)
    : formatOfflineVoiceName(voice);
}
