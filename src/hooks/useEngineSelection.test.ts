/**
 * Orchestration tests for engine selection (plan 02-12, Task 2).
 *
 * The invariant this file exists to protect is "the selector never lands in a broken
 * state": the value only becomes `supertonic` once `model_status` reports the model
 * installed (D-01/D-13), and every switch stops playback, aborts in-flight synthesis and
 * releases the resident offline engine before committing (D-11/D-12).
 *
 * Call ORDER matters, so every side-effecting mock pushes its name into one shared array
 * rather than only being asserted for having been called.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { renderHook, act } from "@testing-library/react";

const calls: string[] = [];

vi.mock("@tauri-apps/api/core", () => {
  class Channel<T> {
    onmessage: (message: T) => void = () => {};
  }
  return { Channel, invoke: vi.fn() };
});

vi.mock("@/lib/tauri", () => ({
  modelStatus: vi.fn(async () => {
    calls.push("modelStatus");
    return { state: "installed", downloadedBytes: 0, archiveBytes: 0, extractedBytes: 0, bytesOnDisk: 0 };
  }),
  releaseOfflineEngine: vi.fn(async () => {
    calls.push("releaseOfflineEngine");
  }),
  stopSynthesis: vi.fn(async () => {
    calls.push("stopSynthesis");
  }),
  checkModelFreeSpace: vi.fn(),
  startModelDownload: vi.fn(),
  cancelModelDownload: vi.fn(),
  removeModel: vi.fn(),
}));

vi.mock("@/lib/audio", () => ({
  stopAudio: vi.fn(() => {
    calls.push("stopAudio");
  }),
  playAudio: vi.fn(),
  hasAudioCached: vi.fn(() => false),
}));

vi.mock("@/hooks/useTts", () => ({
  stopActiveStream: vi.fn(() => {
    calls.push("stopActiveStream");
  }),
  useTts: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { modelStatus, releaseOfflineEngine } from "@/lib/tauri";
import { toast } from "sonner";
import { useAppStore } from "@/stores/appStore";
import { modelManager, onInstalled } from "@/lib/modelManager";
import { useEngineSelection, selectEngineTo } from "@/hooks/useEngineSelection";
import type { EngineId } from "@/lib/engines";

const modelStatusMock = modelStatus as unknown as Mock;
const releaseMock = releaseOfflineEngine as unknown as Mock;
const toastSuccess = toast.success as unknown as Mock;

const installed = {
  state: "installed" as const,
  downloadedBytes: 0,
  archiveBytes: 128_774_318,
  extractedBytes: 145_316_356,
  bytesOnDisk: 145_316_356,
};

function setEngineState(engine: EngineId) {
  useAppStore.setState({
    engine,
    selectedLanguage: "en",
    speeds: {},
    playbackState: "playing",
    showModelManager: false,
  });
}

async function select(next: EngineId) {
  const { result } = renderHook(() => useEngineSelection());
  await act(async () => {
    await result.current.selectEngine(next);
  });
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  modelStatusMock.mockImplementation(async () => {
    calls.push("modelStatus");
    return installed;
  });
  releaseMock.mockImplementation(async () => {
    calls.push("releaseOfflineEngine");
  });
});

describe("D-11 / D-12 — every switch stops playback then releases", () => {
  it("stops audio, aborts synthesis, then releases, then commits — in that order", async () => {
    setEngineState("kokoro");
    await select("google");

    expect(calls).toEqual([
      "stopAudio",
      "stopActiveStream",
      "stopSynthesis",
      "releaseOfflineEngine",
    ]);
    expect(useAppStore.getState().engine).toBe("google");
  });

  it("releases when switching from Supertonic to Kokoro", async () => {
    setEngineState("supertonic");
    await select("kokoro");

    expect(releaseMock).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().engine).toBe("kokoro");
  });

  it("resets playback state to idle", async () => {
    setEngineState("kokoro");
    await select("google");

    expect(useAppStore.getState().playbackState).toBe("idle");
  });

  it("survives a release that rejects and still commits the switch", async () => {
    setEngineState("kokoro");
    releaseMock.mockRejectedValue(new Error("no engine loaded"));
    await select("google");

    expect(useAppStore.getState().engine).toBe("google");
  });

  it("runs the same stop-then-release sequence when called outside React", async () => {
    setEngineState("supertonic");
    await selectEngineTo("kokoro");

    expect(calls).toEqual([
      "stopAudio",
      "stopActiveStream",
      "stopSynthesis",
      "releaseOfflineEngine",
    ]);
    expect(useAppStore.getState().engine).toBe("kokoro");
  });

  it("is a no-op on the already-active engine: no status call, no release", async () => {
    setEngineState("kokoro");
    await select("kokoro");

    expect(calls).toEqual([]);
    expect(modelStatusMock).not.toHaveBeenCalled();
    expect(releaseMock).not.toHaveBeenCalled();
  });
});

describe("D-01 / D-13 — Supertonic commits only when the model is verified installed", () => {
  it("commits when model_status reports installed", async () => {
    setEngineState("kokoro");
    await select("supertonic");

    expect(useAppStore.getState().engine).toBe("supertonic");
    expect(useAppStore.getState().showModelManager).toBe(false);
  });

  it("verifies before releasing, so a failed gate leaves the current engine loaded", async () => {
    setEngineState("kokoro");
    await select("supertonic");

    expect(calls.indexOf("modelStatus")).toBeLessThan(
      calls.indexOf("releaseOfflineEngine")
    );
  });

  it("opens the Model Manager and does NOT switch when the model is missing", async () => {
    setEngineState("kokoro");
    modelStatusMock.mockResolvedValue({ ...installed, state: "missing", bytesOnDisk: 0 });
    await select("supertonic");

    expect(useAppStore.getState().engine).toBe("kokoro");
    expect(useAppStore.getState().showModelManager).toBe(true);
    expect(releaseMock).not.toHaveBeenCalled();
  });

  it("treats a partial download exactly like a missing model", async () => {
    setEngineState("google");
    modelStatusMock.mockResolvedValue({ ...installed, state: "partial", bytesOnDisk: 0 });
    await select("supertonic");

    expect(useAppStore.getState().engine).toBe("google");
    expect(useAppStore.getState().showModelManager).toBe(true);
  });

  it("fails toward the prompt when model_status itself rejects", async () => {
    setEngineState("kokoro");
    modelStatusMock.mockRejectedValue(new Error("AppData path unavailable"));
    await select("supertonic");

    expect(useAppStore.getState().engine).toBe("kokoro");
    expect(useAppStore.getState().showModelManager).toBe(true);
  });

  it("does not consult model_status when switching to Kokoro or Google", async () => {
    setEngineState("supertonic");
    await select("google");

    expect(modelStatusMock).not.toHaveBeenCalled();
  });
});

describe("D-03 — a completed install auto-switches and says so", () => {
  it("switches to Supertonic and toasts on the install event", async () => {
    setEngineState("google");
    renderHook(() => useEngineSelection());

    act(() => {
      modelManager.handleEvent({ event: "done", data: { bytesOnDisk: 145_316_356 } });
    });

    expect(useAppStore.getState().engine).toBe("supertonic");
    expect(toastSuccess).toHaveBeenCalledWith("Supertonic ready");
  });

  it("does not fire on a progress or failure event", async () => {
    setEngineState("google");
    renderHook(() => useEngineSelection());

    act(() => {
      modelManager.handleEvent({
        event: "progress",
        data: { downloadedBytes: 1, totalBytes: 2 },
      });
      modelManager.handleEvent({
        event: "failed",
        data: { kind: "network", message: "boom" },
      });
    });

    expect(useAppStore.getState().engine).toBe("google");
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("unsubscribes: a listener removed before the event is never invoked", () => {
    const listener = vi.fn();
    const unsubscribe = onInstalled(listener);
    unsubscribe();

    modelManager.handleEvent({ event: "done", data: { bytesOnDisk: 10 } });

    expect(listener).not.toHaveBeenCalled();
  });

  it("fires once per install even though a second switch door exists", async () => {
    // `QualityIndicator`'s `Switch to Kokoro` calls `selectEngineTo` directly rather than
    // mounting the hook, precisely so it does not add a second `onInstalled` subscriber —
    // two subscribers would switch twice and toast twice.
    setEngineState("google");
    renderHook(() => useEngineSelection());
    await act(async () => {
      await selectEngineTo("kokoro");
    });

    act(() => {
      modelManager.handleEvent({ event: "done", data: { bytesOnDisk: 1 } });
    });

    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("passes the installed size to the listener", () => {
    const listener = vi.fn();
    const unsubscribe = onInstalled(listener);

    modelManager.handleEvent({ event: "done", data: { bytesOnDisk: 145_316_356 } });
    unsubscribe();

    expect(listener).toHaveBeenCalledWith(145_316_356);
  });
});
