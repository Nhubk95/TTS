import { describe, it, expect, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { SpeedSelector } from "@/components/SpeedSelector";
import { useAppStore } from "@/stores/appStore";
import { SPEED_OPTIONS } from "@/lib/engines";

/**
 * Render coverage for the per-engine speed list (UI-03, D-23, UI-SPEC §6).
 *
 * Test mechanics (lifted from `VoiceSelector.test.tsx`, plan 02-09):
 *
 * - The store is driven with `useAppStore.setState`; the store module is never mocked.
 * - `@base-ui/react`'s `Select` keeps its options in a portal that only mounts while the
 *   list is open, and under jsdom the list opens on `keyDown ArrowDown` — a click does NOT
 *   open it. `openList()` encapsulates that.
 * - The clamp tooltip is a real `@base-ui/react` Tooltip whose content is not in the DOM
 *   until it opens. It opens on FOCUS (`useFocus`), which is also how a keyboard user
 *   reaches it — so `focusTrigger()` is a genuine DOM read, not a `title`-attribute
 *   substitute.
 * - Trigger text is read from the display `<span>`, never the button's `textContent`:
 *   the button also renders the chevron icon.
 */

const CLAMP_TOOLTIP = "Supertonic supports 0.7x to 2.0x";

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

function trigger(): HTMLButtonElement {
  return screen.getByLabelText("Select speed") as HTMLButtonElement;
}

function triggerText(): string {
  return trigger().querySelector("span")?.textContent ?? "";
}

function optionLabels(): string[] {
  return Array.from(
    document.querySelectorAll('[data-slot="select-item"]'),
  ).map((n) => n.textContent ?? "");
}

async function openList() {
  fireEvent.keyDown(trigger(), { key: "ArrowDown" });
  await waitFor(() => expect(optionLabels().length).toBeGreaterThan(0));
}

afterEach(() => cleanup());

describe("SpeedSelector — per-engine option list (UI-03, UI-SPEC §6)", () => {
  it("lists 0.5x through 2.0x for google", async () => {
    resetStore({ engine: "google", hasApiKey: true });
    render(<SpeedSelector />);
    await openList();

    expect(optionLabels()).toEqual([
      "0.5x",
      "0.75x",
      "1.0x",
      "1.25x",
      "1.5x",
      "1.75x",
      "2.0x",
    ]);
  });

  it("lists 0.7x through 2.0x for supertonic, with 0.5x absent (D-23)", async () => {
    resetStore({ engine: "supertonic" });
    render(<SpeedSelector />);
    await openList();

    expect(optionLabels()).toEqual([
      "0.7x",
      "0.75x",
      "1.0x",
      "1.25x",
      "1.5x",
      "1.75x",
      "2.0x",
    ]);
    expect(optionLabels()).not.toContain("0.5x");
  });

  it("keeps kokoro on the unchanged 0.5x floor", async () => {
    resetStore({ engine: "kokoro" });
    render(<SpeedSelector />);
    await openList();

    expect(optionLabels()).toHaveLength(7);
    expect(optionLabels()[0]).toBe("0.5x");
  });

  it("renders whole-number speeds as 1.0x / 2.0x, matching the v1.0 label style", async () => {
    // `(1.0).toString()` is `"1"`. A naive formatter would ship `1x` / `2x` and
    // silently change every user's speed label.
    resetStore({ engine: "google", hasApiKey: true });
    render(<SpeedSelector />);
    await openList();

    expect(optionLabels()).toContain("1.0x");
    expect(optionLabels()).toContain("2.0x");
    expect(optionLabels()).not.toContain("1x");
    expect(optionLabels()).not.toContain("2x");
  });

  it("renders exactly SPEED_OPTIONS[engine] for each of the three engines", async () => {
    for (const engine of ["google", "kokoro", "supertonic"] as const) {
      resetStore({ engine, hasApiKey: true });
      render(<SpeedSelector />);
      await openList();
      expect(optionLabels()).toHaveLength(SPEED_OPTIONS[engine].length);
      cleanup();
    }
  });
});

describe("SpeedSelector — disabled rule (UI-SPEC §6 bug fix)", () => {
  it("does NOT disable the control for kokoro without an API key", () => {
    // v1.0 shipped `disabled={!hasApiKey}`, which is meaningless for an engine
    // that never calls Google.
    resetStore({ engine: "kokoro", hasApiKey: false });
    render(<SpeedSelector />);
    expect(trigger().disabled).toBe(false);
  });

  it("does NOT disable the control for supertonic without an API key", () => {
    resetStore({ engine: "supertonic", hasApiKey: false });
    render(<SpeedSelector />);
    expect(trigger().disabled).toBe(false);
  });

  it("still disables the control for google without an API key", () => {
    resetStore({ engine: "google", hasApiKey: false });
    render(<SpeedSelector />);
    expect(trigger().disabled).toBe(true);
  });

  it("enables the control for google once an API key is present", () => {
    resetStore({ engine: "google", hasApiKey: true });
    render(<SpeedSelector />);
    expect(trigger().disabled).toBe(false);
  });
});

describe("SpeedSelector — clamp tooltip (D-23, UI-SPEC §Speed clamp)", () => {
  it("exposes the clamp copy while supertonic is active", async () => {
    resetStore({ engine: "supertonic" });
    render(<SpeedSelector />);

    fireEvent.focus(trigger());
    await waitFor(() =>
      expect(screen.queryByText(CLAMP_TOOLTIP)).not.toBeNull(),
    );
  });

  it("carries no clamp copy for kokoro", async () => {
    resetStore({ engine: "kokoro" });
    render(<SpeedSelector />);

    fireEvent.focus(trigger());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(CLAMP_TOOLTIP)).toBeNull();
  });

  it("carries no clamp copy for google", async () => {
    resetStore({ engine: "google", hasApiKey: true });
    render(<SpeedSelector />);

    fireEvent.focus(trigger());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(CLAMP_TOOLTIP)).toBeNull();
  });
});

describe("SpeedSelector — clamp on read (D-23, D-30)", () => {
  it("renders a stored sub-floor 0.5 as 0.7x under supertonic", () => {
    // The store clamps on setEngine/setSelectedLanguage (02-07). This asserts the
    // component is also correct when handed a sub-floor value directly — otherwise
    // the trigger would display a value with no matching option.
    resetStore({ engine: "supertonic", selectedLanguage: "en", speeds: { en: 0.5 } });
    render(<SpeedSelector />);
    expect(triggerText()).toBe("0.7x");
  });

  it("leaves a stored 0.5 alone under kokoro", () => {
    resetStore({ engine: "kokoro", selectedLanguage: "en", speeds: { en: 0.5 } });
    render(<SpeedSelector />);
    expect(triggerText()).toBe("0.5x");
  });

  it("does NOT write the clamped value back into the store (D-30 owns the write)", () => {
    resetStore({ engine: "supertonic", selectedLanguage: "en", speeds: { en: 0.5 } });
    render(<SpeedSelector />);
    // A third clamp site here would sweep past the language in view on every render.
    expect(useAppStore.getState().speeds.en).toBe(0.5);
  });

  it("defaults to 1.0x when the language has no stored speed", () => {
    resetStore({ engine: "kokoro", selectedLanguage: "de", speeds: {} });
    render(<SpeedSelector />);
    expect(triggerText()).toBe("1.0x");
  });
});

describe("SpeedSelector — the option value matches the trigger value", () => {
  // Committing a selection cannot be simulated under jsdom (base-ui's Select does not
  // commit on click or on keyDown Enter — probed, see the summary). `aria-selected` is
  // the equivalent proof: the Select only marks an option selected when its `value`
  // equals the root's `value`, so this fails the moment the label and the value drift
  // apart (e.g. a value of `"1.0x"` against a trigger value of `"1.0"`).
  function selectedOptionLabel(): string | undefined {
    return Array.from(document.querySelectorAll('[data-slot="select-item"]'))
      .find((n) => n.getAttribute("aria-selected") === "true")
      ?.textContent ?? undefined;
  }

  it("marks the stored speed's own option as selected", async () => {
    resetStore({ engine: "kokoro", selectedLanguage: "ja", speeds: { ja: 1.5 } });
    render(<SpeedSelector />);
    await openList();
    expect(selectedOptionLabel()).toBe("1.5x");
  });

  it("marks the whole-number default as selected, proving 1.0 is not labelled 1x", async () => {
    resetStore({ engine: "kokoro", selectedLanguage: "ja", speeds: {} });
    render(<SpeedSelector />);
    await openList();
    expect(selectedOptionLabel()).toBe("1.0x");
  });

  it("marks 0.7x as selected for a stored sub-floor value under supertonic", async () => {
    // This is exactly why UI-SPEC added 0.7 to the Supertonic list: without it the
    // clamped read would have no matching option and nothing would be selected.
    resetStore({ engine: "supertonic", selectedLanguage: "en", speeds: { en: 0.5 } });
    render(<SpeedSelector />);
    await openList();
    expect(selectedOptionLabel()).toBe("0.7x");
  });
});
