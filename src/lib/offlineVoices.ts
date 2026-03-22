import offlineVoicesData from "./offline-voices.json";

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
