/**
 * Per-engine capability table.
 *
 * Single source of truth for what each TTS engine can do: which languages it
 * covers (ENG-02 / UI-04), what speeds it accepts (UI-03 / D-23), and when
 * streaming kicks in (D-16). Pure data plus pure predicates — no store, no
 * Tauri, no React, so every rule here is unit-testable in isolation.
 */

export type EngineId = "google" | "kokoro" | "supertonic";
export type OfflineEngineId = "kokoro" | "supertonic";

export const ENGINE_IDS: readonly EngineId[] = [
  "google",
  "kokoro",
  "supertonic",
] as const;

/** UI-01 / D-24. Relocated from EngineSelector.tsx; `offline` is renamed to `kokoro`. */
export const ENGINE_LABELS: Record<EngineId, string> = {
  google: "Google Cloud (Online)",
  kokoro: "Kokoro v1.0 (Offline)",
  supertonic: "Supertonic 3 (Offline)",
};

/**
 * ENG-02: the 7 languages v1.1 exposes for Supertonic. ZH and TH stay on Kokoro.
 *
 * The engine itself advertises 31 languages (Phase 1 finding); exposing 7 is a
 * product choice, not an engine limit. Codes must match `LANGUAGES[].code` in
 * `src/lib/languages.ts` — `engines.test.ts` asserts that cross-check.
 */
export const SUPERTONIC_LANGUAGES = [
  "en",
  "ja",
  "ko",
  "fr",
  "de",
  "es",
  "vi",
] as const;

/** `"all"` means every app language in `LANGUAGES`, so adding a language needs no edit here. */
export const ENGINE_LANGUAGES: Record<EngineId, readonly string[] | "all"> = {
  google: "all",
  kokoro: "all",
  supertonic: SUPERTONIC_LANGUAGES,
};

/**
 * UI-04 / D-21: the gap-strip copy needs "Chinese", not `LANGUAGES[].displayName`'s
 * "Chinese (Mandarin)" — too long for the strip and not D-21's mandated string.
 */
export const SHORT_LANGUAGE_NAME: Record<string, string> = {
  zh: "Chinese",
  th: "Thai",
};

export function isOfflineEngine(engine: EngineId): engine is OfflineEngineId {
  return engine !== "google";
}

export function engineSupportsLanguage(engine: EngineId, lang: string): boolean {
  const coverage = ENGINE_LANGUAGES[engine];
  if (coverage === "all") return true;
  return coverage.includes(lang);
}

/**
 * UI-04. True when the active engine cannot handle the selected language.
 *
 * The negation of `engineSupportsLanguage`, named for the UX it drives: D-21/D-22
 * keep both the language and the engine selectable, so "gap" is a state the app
 * explains and offers a one-click fix for — never a reason to disable a choice.
 */
export function hasLanguageGap(engine: EngineId, lang: string): boolean {
  return !engineSupportsLanguage(engine, lang);
}

/**
 * D-21's mandated strip copy. Returns `null` when there is no gap.
 *
 * The apostrophe is the ASCII U+0027 in `doesn't`, not a typographic `’` — the
 * decision text and every assertion use the ASCII form.
 *
 * Only Supertonic can produce a gap in v1.1 (google and kokoro are both `"all"`),
 * so the engine name is a literal rather than a lookup through `ENGINE_LABELS`,
 * whose `Supertonic 3 (Offline)` would not read as a sentence here.
 */
export function languageGapMessage(engine: EngineId, lang: string): string | null {
  if (!hasLanguageGap(engine, lang)) return null;
  const name = SHORT_LANGUAGE_NAME[lang] ?? lang;
  return `Supertonic doesn't support ${name}`;
}

/**
 * UI-SPEC §"Language gap": the copy for the disabled-Play tooltip. Returns `null`
 * when there is no gap, which is also the signal that Play should stay enabled.
 */
export function languageGapTooltip(engine: EngineId, lang: string): string | null {
  const message = languageGapMessage(engine, lang);
  return message ? `${message}. Switch to Kokoro to play.` : null;
}

/** UI-03 / D-23. Supertonic floor is 0.7; everything else 0.5. Ceiling is 2.0 for all. */
export const SPEED_RANGE: Record<EngineId, { min: number; max: number }> = {
  google: { min: 0.5, max: 2.0 },
  kokoro: { min: 0.5, max: 2.0 },
  supertonic: { min: 0.7, max: 2.0 },
};

/**
 * UI-SPEC §6: 0.7 is added to the Supertonic list so D-23's floor is a selectable
 * option. Without it a value rewritten to 0.7 would have no matching `Select` item.
 * The 0.7/0.75 adjacency is an accepted oddity, preferred over snapping to 0.75
 * (which would contradict D-23's literal floor).
 */
export const SPEED_OPTIONS: Record<EngineId, readonly number[]> = {
  google: [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0],
  kokoro: [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0],
  supertonic: [0.7, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0],
};

/**
 * Clamp a single stored speed into the active engine's range.
 *
 * D-23: a stored value below Supertonic's 0.7 floor is *rewritten* to 0.7 — the
 * original is not preserved. Does NOT snap to the nearest `SPEED_OPTIONS` entry;
 * the literal floor is mandated and is itself a selectable option.
 *
 * D-30 (scope of that rewrite): `speeds` is keyed by language, and this function
 * takes one value. Callers must apply it to **only the language currently in
 * view** — never sweep all nine languages. A language the user never visits under
 * Supertonic keeps its sub-0.7 value.
 *
 * A non-finite input (NaN, Infinity, or a missing `speeds[lang]` entry read as
 * `undefined`) falls back to 1.0 rather than propagating garbage into synthesis.
 */
export function clampSpeedForEngine(engine: EngineId, speed: number): number {
  if (!Number.isFinite(speed)) return 1.0;
  const { min, max } = SPEED_RANGE[engine];
  return Math.min(max, Math.max(min, speed));
}

/**
 * D-16. Text at or above this many characters streams sentence-by-sentence
 * instead of synthesizing in one shot.
 *
 * `kokoro: 100` carries over unchanged from v1.0.
 *
 * `supertonic: 60` is **PROVISIONAL**, derived from Phase 1's measured RTF of
 * 0.242: 1000 ms of compute yields ~4.13 s of audio, which is roughly 55-60
 * characters of Latin script (~21-23 for CJK) — i.e. the largest first chunk that
 * still starts audio inside the ~1 s budget. Plan **02-13** measures the real
 * per-sentence latency in the running app and updates this constant with the
 * evidence; 02-12 only wired the lookup (`STREAMING_THRESHOLD_CHARS[engine]` in
 * `useTts`) and deliberately did not change the number. `num_steps` carries no
 * duration signal, so there is nothing in the engine config to infer it from
 * (measured, 02-06).
 */
export const STREAMING_THRESHOLD_CHARS: Record<OfflineEngineId, number> = {
  kokoro: 100,
  supertonic: 60,
};
