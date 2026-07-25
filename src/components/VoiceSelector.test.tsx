import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { VoiceSelector } from "@/components/VoiceSelector";
import { useAppStore } from "@/stores/appStore";
import type { Voice } from "@/lib/tauri";

/**
 * Render coverage for the three-engine voice selector (UI-02, UI-05, D-18, D-20).
 *
 * Test mechanics worth knowing before editing this file:
 *
 * - The store is driven with `useAppStore.setState` — the store module is deliberately
 *   NOT mocked, so `getVoiceFor`'s D-20 carry-over is exercised for real.
 * - `@base-ui/react`'s `Select` keeps its options in a portal that only mounts while the
 *   list is open, and under jsdom the list opens on `keyDown ArrowDown` (a click does not
 *   open it — verified). `openList()` encapsulates that.
 * - A DISABLED base-ui `Select` cannot be opened at all, so a disabled control is asserted
 *   through its trigger text plus the `title` attribute the component sets — which is also
 *   the tooltip copy. base-ui's `TooltipContent` renders nothing until the tooltip opens,
 *   so `title` is the only DOM-reachable carrier of that string under jsdom.
 * - Trigger text is read from the display `<span>`, never from the button's `textContent`:
 *   the button also contains the chevron icon, and — more importantly — a substring match
 *   would let `Male 1 (Male)` satisfy an assertion for `Male 1`. Exact equality is the point.
 */

const KOKORO_JA_ALPHA = "37";
const KOKORO_JA_KUMO = "41";
/** Female 1. Its sid is 0 — the D-17 mapping is inverted (02-04). */
const SUPERTONIC_FEMALE_1 = "0";
/** Female 2 = sid 1. */
const SUPERTONIC_FEMALE_2 = "1";
/** Male 1 = sid **5**, not 0. `SUPERTONIC_VOICES` is in display order. */
const SUPERTONIC_MALE_1 = "5";

const SUPERTONIC_LABELS = [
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

const GOOGLE_VOICES: Voice[] = [
  { languageCodes: ["en-US"], name: "en-US-Neural2-A", ssmlGender: "FEMALE" },
  { languageCodes: ["en-US"], name: "en-US-Neural2-D", ssmlGender: "MALE" },
];

type StoreOverrides = Parameters<typeof useAppStore.setState>[0];

function resetStore(overrides: Record<string, unknown> = {}) {
  useAppStore.setState({
    text: "",
    selectedLanguage: "en",
    playbackState: "idle",
    hasApiKey: false,
    showSettings: false,
    showApiKeyPrompt: false,
    speeds: {},
    selectedVoices: { google: {}, kokoro: {}, supertonic: {} },
    lastSupertonicVoice: undefined,
    cachedVoicesList: [],
    engine: "google",
    ...overrides,
  } as StoreOverrides);
}

function trigger(): HTMLButtonElement {
  return screen.getByLabelText("Select voice") as HTMLButtonElement;
}

/** The display span only — see the file header for why `textContent` is not used. */
function triggerText(): string {
  return trigger().querySelector("span")?.textContent ?? "";
}

function optionNodes(): Element[] {
  return Array.from(document.querySelectorAll('[data-slot="select-item"]'));
}

function optionLabels(): string[] {
  return optionNodes().map((n) => n.textContent ?? "");
}

async function openList() {
  fireEvent.keyDown(trigger(), { key: "ArrowDown" });
  await waitFor(() => expect(optionNodes().length).toBeGreaterThan(0));
}

afterEach(() => cleanup());

describe("VoiceSelector — Supertonic branch (UI-02, D-17, D-18)", () => {
  beforeEach(() => {
    resetStore({ engine: "supertonic", selectedLanguage: "en" });
  });

  it("preselects Male 1 and renders it as a BARE name, never `Male 1 (Male)`", () => {
    render(<VoiceSelector />);
    expect(triggerText()).toBe("Male 1");
    expect(triggerText()).not.toBe("Male 1 (Male)");
  });

  it("lists exactly the ten voices in UI-SPEC §5's fixed order", async () => {
    render(<VoiceSelector />);
    await openList();
    expect(optionLabels()).toEqual(SUPERTONIC_LABELS);
  });

  it("renders no gender parenthetical on any option", async () => {
    render(<VoiceSelector />);
    await openList();
    for (const label of optionLabels()) {
      expect(label).not.toContain("(");
    }
  });

  it("stores the speaker id from voice.id — sid 5 for the first entry, never the array index", () => {
    render(<VoiceSelector />);
    // D-20's "no Supertonic history at all -> first voice in the list" resolves to
    // sid 5 because the catalogue is in display order. A `0` here would mean the
    // array index leaked in as a speaker id, which would synthesize a female voice
    // under the label `Male 1`.
    expect(useAppStore.getState().selectedVoices.supertonic.en).toBe(SUPERTONIC_MALE_1);
    expect(useAppStore.getState().lastSupertonicVoice).toBe(SUPERTONIC_MALE_1);
  });

  it("keeps the same ten options in the same order when the language changes (D-18)", async () => {
    render(<VoiceSelector />);
    await openList();
    const enLabels = optionLabels();
    cleanup();

    act(() => {
      useAppStore.getState().setSelectedLanguage("vi");
    });
    render(<VoiceSelector />);
    await openList();

    expect(optionLabels()).toEqual(enLabels);
    expect(optionLabels()).toHaveLength(10);
  });

  it("seeds a language with no stored voice from lastSupertonicVoice (D-20)", () => {
    resetStore({
      engine: "supertonic",
      selectedLanguage: "fr",
      lastSupertonicVoice: SUPERTONIC_FEMALE_2,
    });
    render(<VoiceSelector />);

    expect(triggerText()).toBe("Female 2");
    // The carry-over is a READ-path fallback owned by the store; the component must
    // not write it through, or a later change of the carry-over would stop reaching
    // languages the user never explicitly chose for.
    expect(useAppStore.getState().selectedVoices.supertonic.fr).toBeUndefined();
    expect(useAppStore.getState().lastSupertonicVoice).toBe(SUPERTONIC_FEMALE_2);
  });

  it("falls back to the first list entry when there is no Supertonic history at all", () => {
    resetStore({ engine: "supertonic", selectedLanguage: "de" });
    expect(useAppStore.getState().lastSupertonicVoice).toBeUndefined();
    render(<VoiceSelector />);
    expect(triggerText()).toBe("Male 1");
  });

  it("shows `—`, disables the control, and carries the download copy when the model is absent", () => {
    render(<VoiceSelector modelInstalled={false} />);
    expect(triggerText()).toBe("—");
    expect(trigger().disabled).toBe(true);
    expect(trigger()).toHaveAttribute(
      "title",
      "Download Supertonic 3 to choose a voice."
    );
  });
});

describe("VoiceSelector — Kokoro branch (unchanged v1.0 behaviour)", () => {
  it("lists the five Japanese voices with the `Name (Gender)` parenthetical", async () => {
    resetStore({ engine: "kokoro", selectedLanguage: "ja" });
    render(<VoiceSelector />);

    expect(triggerText()).toBe("Alpha (Female)");
    expect(triggerText()).toContain("(");

    await openList();
    expect(optionLabels()).toHaveLength(5);
    expect(optionLabels()).toContain("Kumo (Male)");
  });

  it("disables the control with the unsupported-language copy when the list is empty", () => {
    resetStore({ engine: "kokoro", selectedLanguage: "fr" });
    render(<VoiceSelector />);

    expect(triggerText()).toBe("No offline voices");
    expect(trigger().disabled).toBe(true);
    expect(trigger()).toHaveAttribute(
      "title",
      "This language is not supported in offline mode. Switch to Google Cloud."
    );
  });
});

describe("VoiceSelector — per-engine memory (UI-05, D-19)", () => {
  it("keeps a Kokoro and a Supertonic choice for the same language from overwriting each other", () => {
    resetStore({ engine: "kokoro", selectedLanguage: "ja" });
    render(<VoiceSelector />);
    act(() => {
      useAppStore.getState().setSelectedVoiceForLanguage("ja", KOKORO_JA_KUMO);
    });
    expect(triggerText()).toBe("Kumo (Male)");
    cleanup();

    act(() => {
      useAppStore.getState().setEngine("supertonic");
    });
    render(<VoiceSelector />);
    act(() => {
      useAppStore.getState().setSelectedVoiceForLanguage("ja", SUPERTONIC_FEMALE_1);
    });
    expect(triggerText()).toBe("Female 1");
    cleanup();

    act(() => {
      useAppStore.getState().setEngine("kokoro");
    });
    render(<VoiceSelector />);

    expect(triggerText()).toBe("Kumo (Male)");
    const stored = useAppStore.getState().selectedVoices;
    expect(stored.kokoro.ja).toBe(KOKORO_JA_KUMO);
    expect(stored.supertonic.ja).toBe(SUPERTONIC_FEMALE_1);
  });

  it("auto-corrects a stored id that is not valid for the active engine", () => {
    // What the v1 -> v2 migration produces: the flat map copied into both buckets,
    // so Kokoro's bucket can hold an id that Supertonic's catalogue does not contain.
    resetStore({
      engine: "kokoro",
      selectedLanguage: "ja",
      selectedVoices: { google: {}, kokoro: { ja: "999" }, supertonic: {} },
    });
    render(<VoiceSelector />);

    expect(useAppStore.getState().selectedVoices.kokoro.ja).toBe(KOKORO_JA_ALPHA);
    expect(triggerText()).toBe("Alpha (Female)");
  });
});

describe("VoiceSelector — Google branch (unchanged v1.0 behaviour)", () => {
  it("shows the default-voice empty state and disables the control without an API key", () => {
    resetStore({ engine: "google", selectedLanguage: "en", hasApiKey: false });
    render(<VoiceSelector />);

    expect(triggerText()).toBe("Default Voice");
    expect(trigger().disabled).toBe(true);
  });

  it("lists the cached Google voices with the locale prefix stripped and the gender suffix", async () => {
    resetStore({
      engine: "google",
      selectedLanguage: "en",
      hasApiKey: true,
      cachedVoicesList: GOOGLE_VOICES,
    });
    render(<VoiceSelector />);

    expect(triggerText()).toBe("Neural2-A");
    await openList();
    expect(optionLabels()).toEqual(["Neural2-A (FEMALE)", "Neural2-D (MALE)"]);
    expect(useAppStore.getState().selectedVoices.google.en).toBe("en-US-Neural2-A");
  });
});
