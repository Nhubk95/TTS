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
 * Below the threshold a text is synthesized whole, so the threshold is precisely
 * *the length at which one-shot synthesis would breach the ~1 s first-audio
 * budget*. That is the quantity plan 02-13 measured.
 *
 * `kokoro: 100` — the v1.0 value, unchanged.
 *
 * `supertonic: 50` — **MEASURED 2026-07-26** on **Apple M2 Ultra / macOS 26.5.2**,
 * sherpa-onnx 1.13.4, `num_steps: 8`, `num_threads: 2`. This is the Latin-script
 * value; see {@link SUPERTONIC_CJK_THRESHOLD_CHARS} for Japanese and Korean, and
 * read both through {@link streamingThresholdFor}.
 *
 * The evidence is 35 first-sentence lengths across all seven Supertonic
 * languages, median of 3, run twice with agreement inside 2%:
 * `.planning/phases/02-engine-management-model-manager/02-13-latency.json`, with
 * the narrative in `02-13-SUMMARY.md` § "D-16 first-audio latency measurement".
 * Re-runnable via `cd src-tauri && cargo test --lib latency_probe -- --ignored
 * --nocapture --test-threads=1`.
 *
 * - Spanish, not English, sets the Latin bound: it is the slowest Latin language
 *   at ~20 ms per character against English's ~16. **es 48 chars → 964 ms**;
 *   es 56 → 1018 ms. So 49 characters is the longest one-shot still inside
 *   budget, and 50 is where chunking starts.
 * - Observed fixed per-call floor: **~500 ms**. Across 266 timed calls none came
 *   in under 497 ms, and the curve is flat at that floor up to ~22 Latin
 *   characters — so a Latin threshold below ~22 buys nothing.
 * - The previous **provisional 60** was wrong for six of the seven languages: at
 *   the ~60-character band only English (972 ms) and Korean (975 ms) were inside
 *   budget, while fr/de/es/vi/ja all measured 1146-1217 ms.
 * - `num_steps` carries no duration signal, so nothing in the engine config could
 *   have been used to infer this (measured, 02-06).
 *
 * **This is an upper bound.** Every figure is Apple Silicon; an Intel Windows
 * laptop will be materially slower. No safety margin was subtracted, deliberately:
 * the ~500 ms floor scales with the hardware too, so padding downward could not
 * make the budget reachable on a slow machine and would only cost Latin prosody
 * on a fast one. Plan 02-14's Windows pass (D-31) records the real figure there.
 */
export const STREAMING_THRESHOLD_CHARS: Record<OfflineEngineId, number> = {
  kokoro: 100,
  supertonic: 50,
};

/**
 * D-16, CJK half. Japanese and Korean carry roughly 2.3x more audio per
 * character than Latin script (~44 and ~36-50 ms/char against ~16-20), so one
 * constant cannot serve both.
 *
 * `22` — **MEASURED 2026-07-26**, same run and machine as
 * {@link STREAMING_THRESHOLD_CHARS}. Japanese is the denser of the two and sets
 * the bound: **ja 21 chars → 961 ms**; ja 26 → 1154 ms. Korean is more forgiving
 * (27 → 976 ms), so 22 is conservative for it by design — one CJK number, set by
 * the harder language.
 *
 * The measured cost of *not* doing this: at a single 50-character threshold a
 * 42-character Japanese text falls below it and goes one-shot at **1678 ms**,
 * where chunking opens it at ~760 ms. That is what rejected the simpler option.
 *
 * The CJK flat region ends around 11-14 characters, so 22 is above the ~500 ms
 * per-call floor and genuinely buys something.
 */
export const SUPERTONIC_CJK_THRESHOLD_CHARS = 22;

/**
 * Languages whose characters carry enough audio to need the CJK threshold.
 *
 * `zh` is included even though Supertonic cannot reach it — UI-04 blocks ZH/TH
 * before Play — so the set does not need revisiting if a future engine covers
 * Chinese. `vi` is deliberately absent: it is Latin script and measured as such
 * (51 chars → 963 ms, in line with the other Latin languages).
 */
const CJK_LANGS = new Set(["ja", "ko", "zh"]);

/**
 * D-16. The streaming threshold for an engine in a given language.
 *
 * The single entry point — `STREAMING_THRESHOLD_CHARS[engine]` alone is correct
 * only for Latin script under Supertonic. Kokoro's 100 is script-blind and stays
 * that way; it is a v1.0 carry-over that was never measured per script.
 */
export function streamingThresholdFor(
  engine: OfflineEngineId,
  lang: string
): number {
  if (engine === "supertonic" && CJK_LANGS.has(lang)) {
    return SUPERTONIC_CJK_THRESHOLD_CHARS;
  }
  return STREAMING_THRESHOLD_CHARS[engine];
}
