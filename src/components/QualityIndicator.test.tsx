import { describe, it, expect, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  act,
} from "@testing-library/react";
import { QualityIndicator } from "@/components/QualityIndicator";
import { PlayButton } from "@/components/PlayButton";
import { useAppStore } from "@/stores/appStore";
import { ENGINE_IDS } from "@/lib/engines";
import { LANGUAGES } from "@/lib/languages";

/**
 * Render coverage for the two-variant warning strip (UI-04, D-21, D-22) and the
 * gap-aware Play button.
 *
 * Test mechanics (see also `VoiceSelector.test.tsx`, plan 02-09):
 *
 * - The store is driven with `useAppStore.setState`; the store module is never mocked.
 * - A `@base-ui/react` Tooltip renders nothing into the DOM until it opens. It opens on
 *   FOCUS, which is how a keyboard user reaches it, so the disabled-Play copy is asserted
 *   by focusing the tooltip trigger — a real DOM read, not a `title`-attribute stand-in.
 * - The disabled Play button is wrapped in a `<span>` trigger rather than the default
 *   `<button>` one: a disabled control emits no pointer events, and a button inside a
 *   button is invalid markup.
 */

const JA_NOTE = "Offline Japanese quality is limited";
const ZH_GAP = "Supertonic doesn't support Chinese";
const TH_GAP = "Supertonic doesn't support Thai";
const ZH_PLAY_TOOLTIP =
  "Supertonic doesn't support Chinese. Switch to Kokoro to play.";

type AppStateShape = ReturnType<typeof useAppStore.getState>;

function resetStore(overrides: Partial<AppStateShape> = {}) {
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
  });
}

afterEach(() => cleanup());

describe("QualityIndicator — Kokoro Japanese note (v1.0, unchanged)", () => {
  it("renders the v1.0 copy as role=status with no action button", () => {
    resetStore({ engine: "kokoro", selectedLanguage: "ja" });
    render(<QualityIndicator />);

    const strip = screen.getByRole("status");
    expect(strip).toHaveTextContent(JA_NOTE);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders nothing for Kokoro with a non-Japanese language", () => {
    resetStore({ engine: "kokoro", selectedLanguage: "en" });
    const { container } = render(<QualityIndicator />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for Google with Japanese", () => {
    resetStore({ engine: "google", selectedLanguage: "ja" });
    const { container } = render(<QualityIndicator />);
    expect(container).toBeEmptyDOMElement();
  });

  it("does not show the Japanese note under Supertonic", () => {
    // The note is a statement about Kokoro's model, not about offline synthesis in
    // general. Removing it entirely is gated on Phase 3 (SUPER-FUTURE-02).
    resetStore({ engine: "supertonic", selectedLanguage: "ja" });
    const { container } = render(<QualityIndicator />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("QualityIndicator — language gap (UI-04, D-21, D-22)", () => {
  it("renders the Chinese gap as role=alert", () => {
    resetStore({ engine: "supertonic", selectedLanguage: "zh" });
    render(<QualityIndicator />);

    expect(screen.getByRole("alert")).toHaveTextContent(ZH_GAP);
    expect(screen.getByText(ZH_GAP)).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("renders the Thai gap with the substituted short language name", () => {
    resetStore({ engine: "supertonic", selectedLanguage: "th" });
    render(<QualityIndicator />);

    expect(screen.getByText(TH_GAP)).toBeInTheDocument();
  });

  it("uses the short name, never LANGUAGES[].displayName", () => {
    resetStore({ engine: "supertonic", selectedLanguage: "zh" });
    render(<QualityIndicator />);
    expect(screen.getByRole("alert")).not.toHaveTextContent("Chinese (Mandarin)");
  });

  it("offers exactly one action, reading Switch to Kokoro (D-21)", () => {
    resetStore({ engine: "supertonic", selectedLanguage: "zh" });
    render(<QualityIndicator />);

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveTextContent("Switch to Kokoro");
    // D-21 locks a SINGLE action; Google stays reachable through the engine selector.
    expect(screen.queryByText("Switch to Google")).toBeNull();
  });

  // The action routes through `selectEngineTo` (plan 02-12), so the commit lands after
  // D-12's stop-playback and D-11's release have been awaited — hence `waitFor` rather
  // than a synchronous read. The switch is still one click.
  it("switches the engine to kokoro when the action is clicked", async () => {
    resetStore({ engine: "supertonic", selectedLanguage: "zh" });
    render(<QualityIndicator />);

    fireEvent.click(screen.getByRole("button", { name: "Switch to Kokoro" }));
    await waitFor(() => expect(useAppStore.getState().engine).toBe("kokoro"));
  });

  it("clears itself after the switch, because Kokoro covers zh", async () => {
    resetStore({ engine: "supertonic", selectedLanguage: "zh" });
    const { container } = render(<QualityIndicator />);

    fireEvent.click(screen.getByRole("button", { name: "Switch to Kokoro" }));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("shows the same strip in the reverse direction — Supertonic chosen while on zh (D-22)", () => {
    resetStore({ engine: "kokoro", selectedLanguage: "zh" });
    render(<QualityIndicator />);
    expect(screen.queryByRole("alert")).toBeNull();

    act(() => {
      useAppStore.getState().setEngine("supertonic");
    });
    expect(screen.getByRole("alert")).toHaveTextContent(ZH_GAP);
  });

  it("shows the same strip when the language changes under Supertonic (D-21)", () => {
    resetStore({ engine: "supertonic", selectedLanguage: "en" });
    render(<QualityIndicator />);
    expect(screen.queryByRole("alert")).toBeNull();

    act(() => {
      useAppStore.getState().setSelectedLanguage("th");
    });
    expect(screen.getByRole("alert")).toHaveTextContent(TH_GAP);
  });
});

describe("QualityIndicator — the two variants are mutually exclusive", () => {
  it("never renders both role=status and role=alert for any engine/language pair", () => {
    for (const engine of ENGINE_IDS) {
      for (const lang of LANGUAGES) {
        resetStore({ engine, selectedLanguage: lang.code });
        render(<QualityIndicator />);
        const present = [
          screen.queryByRole("status"),
          screen.queryByRole("alert"),
        ].filter(Boolean);
        expect(
          present.length,
          `${engine} + ${lang.code} rendered ${present.length} strips`
        ).toBeLessThanOrEqual(1);
        cleanup();
      }
    }
  });
});

describe("PlayButton — language gap (UI-04, D-21)", () => {
  function playButton(): HTMLButtonElement {
    return screen.getByLabelText(/speech$/i) as HTMLButtonElement;
  }

  it("is disabled with the explanatory tooltip for Supertonic + zh", async () => {
    resetStore({ engine: "supertonic", selectedLanguage: "zh" });
    render(<PlayButton />);

    expect(playButton().disabled).toBe(true);

    const tooltipTrigger = document.querySelector(
      '[data-slot="tooltip-trigger"]'
    )!;
    fireEvent.focus(tooltipTrigger);
    await waitFor(() =>
      expect(screen.queryByText(ZH_PLAY_TOOLTIP)).not.toBeNull()
    );
  });

  it("is enabled for Supertonic with a supported language", () => {
    resetStore({ engine: "supertonic", selectedLanguage: "en" });
    render(<PlayButton />);
    expect(playButton().disabled).toBe(false);
    expect(document.querySelector('[data-slot="tooltip-trigger"]')).toBeNull();
  });

  it("is enabled for Kokoro with zh", () => {
    resetStore({ engine: "kokoro", selectedLanguage: "zh" });
    render(<PlayButton />);
    expect(playButton().disabled).toBe(false);
  });

  it("re-enables the instant the engine changes", () => {
    resetStore({ engine: "supertonic", selectedLanguage: "zh" });
    render(<PlayButton />);
    expect(playButton().disabled).toBe(true);

    act(() => {
      useAppStore.getState().setEngine("kokoro");
    });
    expect(playButton().disabled).toBe(false);
  });

  it("keeps the v1.0 loading state and its copy (D-10)", () => {
    resetStore({ engine: "kokoro", selectedLanguage: "en", playbackState: "loading" });
    render(<PlayButton />);

    expect(playButton().disabled).toBe(true);
    expect(playButton()).toHaveTextContent("Loading...");
  });
});
