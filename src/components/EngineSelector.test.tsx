/**
 * Render coverage for the three-option engine selector (UI-01, D-24).
 *
 * `useEngineSelection` is mocked so this file never touches the Tauri layer: the selector's
 * whole job is to render `ENGINE_LABELS[engine]` and hand the chosen id to `selectEngine`.
 * The deferred commit (D-01/D-13) is a property of the hook, and it is visible here as the
 * fact that the trigger keeps showing the previous engine while `engine` is unchanged —
 * the `Select` is fully controlled, so it holds no divergent internal value.
 *
 * jsdom mechanics inherited from VoiceSelector.test.tsx: a base-ui `Select` opens on
 * `keyDown ArrowDown`, never on click, and its options live in a portal.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const selectEngine = vi.fn();
let currentEngine = "google";

vi.mock("@/hooks/useEngineSelection", () => ({
  useEngineSelection: () => ({ engine: currentEngine, selectEngine }),
}));

import { EngineSelector } from "@/components/EngineSelector";

function trigger(): HTMLButtonElement {
  return screen.getAllByRole("combobox")[0] as HTMLButtonElement;
}

/** The display span only — the button also contains the chevron icon. */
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

function highlighted(): Element | null {
  return document.querySelector('[data-slot="select-item"][data-highlighted]');
}

/**
 * Picks an option the way a user does. A base-ui `Select` ignores synthetic clicks under
 * jsdom (probed — `pointerDown`/`pointerUp`/`click` all leave `onValueChange` uncalled),
 * but keyboard navigation works: `data-highlighted` tracks the cursor and `Enter` commits.
 */
async function chooseOption(label: string) {
  await openList();
  for (let i = 0; i < optionNodes().length + 1; i++) {
    if (highlighted()?.textContent === label) break;
    fireEvent.keyDown(highlighted() ?? document.body, { key: "ArrowDown" });
  }
  expect(highlighted()?.textContent).toBe(label);
  fireEvent.keyDown(highlighted() as Element, { key: "Enter" });
}

beforeEach(() => {
  vi.clearAllMocks();
  currentEngine = "google";
});

afterEach(() => cleanup());

describe("EngineSelector — options (UI-01, D-24)", () => {
  it("renders exactly three options with the mandated labels", async () => {
    render(<EngineSelector />);
    await openList();

    expect(optionLabels()).toEqual([
      "Google Cloud (Online)",
      "Kokoro v1.0 (Offline)",
      "Supertonic 3 (Offline)",
    ]);
  });

  it("decorates no option with a badge, chip or download state", async () => {
    render(<EngineSelector />);
    await openList();

    for (const node of optionNodes()) {
      expect(node.textContent).not.toMatch(/Downloaded|Not downloaded|MB|recommended/i);
      // The only glyph any item may carry is base-ui's selected-value check indicator,
      // which the primitive renders on the active item alone. An unselected item holding
      // an svg would mean a per-engine icon was added.
      if (!node.hasAttribute("data-selected")) {
        expect(node.querySelector("svg")).toBeNull();
      }
    }
  });

  it("keeps the label as the whole option — no subtitle or description", async () => {
    render(<EngineSelector />);
    await openList();

    expect(optionLabels().every((l) => l.trim() === l && l.split("\n").length === 1)).toBe(
      true
    );
  });
});

describe("EngineSelector — trigger", () => {
  it("displays the label for each of the three engine values", () => {
    for (const [engine, label] of [
      ["google", "Google Cloud (Online)"],
      ["kokoro", "Kokoro v1.0 (Offline)"],
      ["supertonic", "Supertonic 3 (Offline)"],
    ] as const) {
      currentEngine = engine;
      render(<EngineSelector />);
      expect(triggerText()).toBe(label);
      cleanup();
    }
  });

  it("keeps the previous engine on screen when Supertonic is chosen and not committed", async () => {
    currentEngine = "kokoro";
    render(<EngineSelector />);
    await chooseOption("Supertonic 3 (Offline)");

    // The hook was asked; it did not commit (missing model), so the trigger is unchanged.
    // The `Select` is fully controlled by the store value, so it holds no divergent
    // internal selection to revert.
    expect(selectEngine).toHaveBeenCalledWith("supertonic");
    expect(triggerText()).toBe("Kokoro v1.0 (Offline)");
  });
});
