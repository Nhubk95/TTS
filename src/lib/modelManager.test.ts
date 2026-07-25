/**
 * Tests for the module-level download controller (plan 02-11).
 *
 * Why a singleton and not a hook: D-02 requires the download to keep running when the
 * Model Manager dialog is dismissed. A Tauri `Channel` has exactly one `onmessage`
 * consumer and would die with the component that created it, so the Channel and the
 * long-lived invoke promise live at module scope and every event is written into the
 * store — which both the dialog and the header pill subscribe to.
 */
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { useAppStore } from "@/stores/appStore";

// `new Channel()` reaches for `window.__TAURI_INTERNALS__.transformCallback`, which
// jsdom does not provide. The mock keeps the one property the controller uses.
vi.mock("@tauri-apps/api/core", () => {
  class Channel<T> {
    onmessage: (message: T) => void = () => {};
  }
  return { Channel, invoke: vi.fn() };
});

vi.mock("@/lib/tauri", () => ({
  modelStatus: vi.fn(),
  checkModelFreeSpace: vi.fn(),
  startModelDownload: vi.fn(),
  cancelModelDownload: vi.fn(),
  removeModel: vi.fn(),
}));

import {
  modelStatus,
  checkModelFreeSpace,
  startModelDownload,
  cancelModelDownload,
  removeModel,
} from "@/lib/tauri";
import { modelManager, formatMb, percentOf } from "@/lib/modelManager";

const download = () => {
  const s = useAppStore.getState();
  return {
    downloadState: s.downloadState,
    downloadedBytes: s.downloadedBytes,
    totalBytes: s.totalBytes,
    downloadError: s.downloadError,
  };
};

/** Lets the controller's `.catch().finally()` chain settle so `inFlight` clears. */
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vi.clearAllMocks();
  useAppStore.getState().resetDownload();
});

afterEach(async () => {
  await flush();
});

describe("formatMb — the ONE formatter for every size the user sees (D-29)", () => {
  // Binary MB. Decimal 10^6 would render the manifest's two payloads as 129 and 145,
  // which contradicts every figure already written into the UI spec.
  it("renders the 128,774,318-byte tarball as the 123 MB transfer figure", () => {
    expect(formatMb(128_774_318)).toBe(123);
  });

  it("renders the 145,316,356-byte install as the 139 MB disk figure", () => {
    expect(formatMb(145_316_356)).toBe(139);
  });

  it("renders zero bytes as 0", () => {
    expect(formatMb(0)).toBe(0);
  });

  it("renders an exact binary megabyte count without drift", () => {
    expect(formatMb(55 * 1024 * 1024)).toBe(55);
  });
});

describe("percentOf", () => {
  it("rounds to an integer percent", () => {
    // 55/123 = 44.7% — rounded, never truncated, so the bar is not permanently behind.
    expect(percentOf(55_000_000, 123_000_000)).toBe(45);
  });

  it("returns 0 rather than NaN when the total is not known yet", () => {
    expect(percentOf(0, 0)).toBe(0);
  });

  it("reaches exactly 100 at completion", () => {
    expect(percentOf(123_000_000, 123_000_000)).toBe(100);
  });

  it("never exceeds 100", () => {
    expect(percentOf(200, 100)).toBe(100);
  });
});

describe("handleEvent — one DownloadEvent applied to the store", () => {
  it("maps progress onto the byte counters and the downloading state", () => {
    modelManager.handleEvent({
      event: "progress",
      data: { downloadedBytes: 5, totalBytes: 10 },
    });
    expect(download()).toMatchObject({
      downloadState: "downloading",
      downloadedBytes: 5,
      totalBytes: 10,
    });
  });

  it("maps verifying onto its own state", () => {
    modelManager.handleEvent({ event: "verifying" });
    expect(download().downloadState).toBe("verifying");
  });

  it("maps installing onto its own state", () => {
    // D-29: this is the visible account of the gap between 123 MB transferred
    // and 139 MB written, so it never reads as a stall.
    modelManager.handleEvent({ event: "installing" });
    expect(download().downloadState).toBe("installing");
  });

  it("returns the slice to idle with no error on done", () => {
    modelManager.handleEvent({
      event: "progress",
      data: { downloadedBytes: 5, totalBytes: 10 },
    });
    modelManager.handleEvent({ event: "done", data: { bytesOnDisk: 145_316_356 } });
    expect(download().downloadState).toBe("idle");
    expect(download().downloadError).toBeNull();
  });

  it("treats a cancellation as paused, not as an error (D-07)", () => {
    // The `.part` file survives a cancel, so the next click reads "Resume", not "Retry".
    modelManager.handleEvent({
      event: "failed",
      data: { kind: "cancelled", message: "cancelled" },
    });
    expect(download().downloadState).toBe("paused");
    expect(download().downloadError).toBeNull();
  });

  it("records a network failure as an error carrying its kind", () => {
    modelManager.handleEvent({
      event: "failed",
      data: { kind: "network", message: "network: x" },
    });
    expect(download().downloadState).toBe("error");
    expect(download().downloadError?.kind).toBe("network");
  });

  it("records an integrity failure as an error carrying its kind", () => {
    modelManager.handleEvent({
      event: "failed",
      data: { kind: "integrity", message: "integrity: x" },
    });
    expect(download().downloadState).toBe("error");
    expect(download().downloadError?.kind).toBe("integrity");
  });

  it("switches on kind, never on the message text", () => {
    // A message that reads like a cancellation but is not one must still be an error.
    modelManager.handleEvent({
      event: "failed",
      data: { kind: "unknown", message: "cancelled by the remote host" },
    });
    expect(download().downloadState).toBe("error");
    expect(download().downloadError?.kind).toBe("unknown");
  });
});

describe("start", () => {
  it("invokes the command once even when called twice concurrently", async () => {
    let settle: (v: number) => void = () => {};
    (startModelDownload as Mock).mockReturnValue(
      new Promise<number>((resolve) => {
        settle = resolve;
      })
    );

    await modelManager.start();
    await modelManager.start();

    expect(startModelDownload).toHaveBeenCalledTimes(1);
    expect(download().downloadState).toBe("downloading");
    expect(modelManager.isRunning()).toBe(true);

    settle(145_316_356);
    await flush();
    expect(modelManager.isRunning()).toBe(false);
  });

  it("routes channel messages through handleEvent", async () => {
    let settle: (v: number) => void = () => {};
    (startModelDownload as Mock).mockImplementation((channel: { onmessage: (e: unknown) => void }) => {
      channel.onmessage({ event: "verifying" });
      return new Promise<number>((resolve) => {
        settle = resolve;
      });
    });

    await modelManager.start();
    expect(download().downloadState).toBe("verifying");

    settle(1);
    await flush();
  });

  it("catches the long-lived invoke rejection so a dismissed dialog leaves none unhandled", async () => {
    (startModelDownload as Mock).mockRejectedValue(new Error("network: boom"));
    await expect(modelManager.start()).resolves.toBeUndefined();
    await flush();

    // The rejection is swallowed here because the `failed` event already told the store.
    // Proof the guard released: a second start invokes again.
    (startModelDownload as Mock).mockResolvedValue(1);
    await modelManager.start();
    await flush();
    expect(startModelDownload).toHaveBeenCalledTimes(2);
  });
});

describe("cancel / remove / status pass-throughs", () => {
  it("cancel calls the command and leaves the store alone", async () => {
    (cancelModelDownload as Mock).mockResolvedValue(undefined);
    useAppStore.getState().setDownloadProgress(5, 10);

    await modelManager.cancel();

    expect(cancelModelDownload).toHaveBeenCalledTimes(1);
    // The failed{cancelled} event, not this call, drives the move to "paused".
    expect(download().downloadState).toBe("downloading");
  });

  it("remove returns the reclaimed bytes and clears the download slice", async () => {
    (removeModel as Mock).mockResolvedValue(145_316_356);
    useAppStore.getState().setDownloadError({ kind: "network", message: "x" });

    await expect(modelManager.remove()).resolves.toBe(145_316_356);
    expect(download().downloadState).toBe("idle");
    expect(download().downloadError).toBeNull();
  });

  it("refreshStatus returns the command's ModelStatusInfo untouched", async () => {
    const info = {
      state: "installed" as const,
      downloadedBytes: 0,
      archiveBytes: 128_774_318,
      extractedBytes: 145_316_356,
      bytesOnDisk: 145_316_356,
    };
    (modelStatus as Mock).mockResolvedValue(info);
    await expect(modelManager.refreshStatus()).resolves.toEqual(info);
  });

  it("checkFreeSpace returns the command's FreeSpaceInfo untouched", async () => {
    const info = { ok: false, availableBytes: 1, requiredBytes: 314_572_800 };
    (checkModelFreeSpace as Mock).mockResolvedValue(info);
    await expect(modelManager.checkFreeSpace()).resolves.toEqual(info);
  });
});
