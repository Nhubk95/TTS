/**
 * Zustand `persist` migration for the v1.0 → v1.1 store shape (STATE-01).
 *
 * Kept as a pure exported function rather than an inline lambda so it can be
 * unit-tested against hostile input without touching browser storage or calling
 * `persist.rehydrate()`. Plan 02-07 wires it into `appStore.ts`; this module
 * imports nothing from the store and reads no browser storage of its own.
 */
import { ENGINE_IDS, type EngineId } from "@/lib/engines";
import type { Voice } from "@/lib/tauri";

export interface PersistedV2 {
  selectedLanguage: string;
  speeds: Record<string, number>;
  /** UI-05 / D-19: voice memory nests per engine, then per language. */
  selectedVoices: Record<EngineId, Record<string, string>>;
  /** D-20: the carry-over seed for a language with no stored Supertonic voice yet. */
  lastSupertonicVoice?: string;
  cachedVoicesList: Voice[];
  engine: EngineId;
}

export const DEFAULT_PERSISTED_V2: PersistedV2 = {
  selectedLanguage: "en",
  speeds: {},
  selectedVoices: { google: {}, kokoro: {}, supertonic: {} },
  cachedVoicesList: [],
  engine: "google",
};

/** A fresh set of empty buckets. Never share `DEFAULT_PERSISTED_V2`'s nested maps. */
function emptyBuckets(): Record<EngineId, Record<string, string>> {
  return { google: {}, kokoro: {}, supertonic: {} };
}

/** A fresh copy of the defaults, safe for the caller to mutate. */
function freshDefaults(): PersistedV2 {
  return {
    selectedLanguage: DEFAULT_PERSISTED_V2.selectedLanguage,
    speeds: {},
    selectedVoices: emptyBuckets(),
    cachedVoicesList: [],
    engine: DEFAULT_PERSISTED_V2.engine,
  };
}

/**
 * True only for a plain, non-array object whose every value is a string.
 * Rejects arrays, `null`, primitives, and any nested/typed value — the shapes
 * that would otherwise be spread into a voice bucket and typed as a string map.
 */
export function isFlatStringMap(v: unknown): v is Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  return Object.values(v as Record<string, unknown>).every(
    (x) => typeof x === "string",
  );
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/**
 * v1.0 wrote `engine: "offline"`; STATE-01 renames it to `"kokoro"`.
 * Anything unrecognised — including `undefined` — lands on `"google"`, the
 * engine that always works without a model on disk.
 */
function toEngineId(v: unknown): EngineId {
  if (v === "offline") return "kokoro";
  return (ENGINE_IDS as readonly string[]).includes(v as string)
    ? (v as EngineId)
    : "google";
}

/** Copy only finite numeric entries — `PersistedV2.speeds` promises `number`. */
function toSpeeds(v: unknown): Record<string, number> {
  if (!isPlainObject(v)) return {};
  const out: Record<string, number> = {};
  for (const [lang, speed] of Object.entries(v)) {
    if (typeof speed === "number" && Number.isFinite(speed)) out[lang] = speed;
  }
  return out;
}

/**
 * Migrate a persisted payload of any vintage to `PersistedV2`.
 *
 * **Pure and TOTAL — this function must never throw.** Zustand's `hydrate()`
 * ends in `.catch()`: a throw here means `set()` is never reached, the store
 * silently keeps its defaults, and the next `set()` writes those defaults back
 * over the user's settings. Silent, total data loss with no error anywhere.
 * Hence the blanket try/catch and the defensive read of every field.
 *
 * **Note the version literal.** The v1.0 store never passed `version` to
 * `persist`, so zustand defaulted it and every write was
 * `{"state":…,"version":0}`. This is called with `0`, NOT `1` — so the legacy
 * path is gated on "anything below 2", never on an equality check against 1.
 */
export function migrateAppState(persisted: unknown, version: number): PersistedV2 {
  try {
    const p = isPlainObject(persisted) ? persisted : {};

    if (version >= 2) {
      // Already v2 (or newer): re-derive every field so the result is normalised
      // rather than trusted. This is what makes the function idempotent, and it
      // drops any stale slice a future version may have added.
      const source = isPlainObject(p.selectedVoices) ? p.selectedVoices : {};
      const buckets = emptyBuckets();
      for (const engine of ENGINE_IDS) {
        const bucket = source[engine];
        if (isFlatStringMap(bucket)) buckets[engine] = { ...bucket };
      }
      const result: PersistedV2 = {
        selectedLanguage:
          typeof p.selectedLanguage === "string" ? p.selectedLanguage : "en",
        speeds: toSpeeds(p.speeds),
        selectedVoices: buckets,
        cachedVoicesList: Array.isArray(p.cachedVoicesList)
          ? ([...p.cachedVoicesList] as Voice[])
          : [],
        engine: toEngineId(p.engine),
      };
      if (typeof p.lastSupertonicVoice === "string") {
        result.lastSupertonicVoice = p.lastSupertonicVoice;
      }
      return result;
    }

    // --- v0 / v1 -> v2 ---
    // D-19: the v1 flat voice map is copied into BOTH the google and kokoro
    // buckets. Supertonic starts empty; VoiceSelector's auto-select-a-valid-voice
    // effects correct any entry that is wrong for whichever engine ends up active,
    // so no user notices the migration.
    const flat = isFlatStringMap(p.selectedVoices) ? p.selectedVoices : {};
    const result: PersistedV2 = {
      selectedLanguage:
        typeof p.selectedLanguage === "string" ? p.selectedLanguage : "en",
      speeds: toSpeeds(p.speeds),
      selectedVoices: {
        google: { ...flat },
        kokoro: { ...flat },
        supertonic: {},
      },
      cachedVoicesList: Array.isArray(p.cachedVoicesList)
        ? ([...p.cachedVoicesList] as Voice[])
        : [],
      engine: toEngineId(p.engine),
    };
    if (typeof p.lastSupertonicVoice === "string") {
      result.lastSupertonicVoice = p.lastSupertonicVoice;
    }
    return result;
  } catch {
    return freshDefaults();
  }
}
