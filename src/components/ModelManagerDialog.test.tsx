/**
 * Render tests for the Model Manager dialog (plan 02-11).
 *
 * The one thing these tests exist to prevent: a hardcoded size. D-29 splits the payload into
 * two figures with different jobs — 139 MB is what the model costs on disk, 123 MB is what
 * crosses the wire — and both must be interpolated from the bytes `model_status` returns.
 * The `210 MB` case at the bottom is the proof: feed the component a different manifest and
 * every disk figure moves with it.
 *
 * jsdom recipes reused from 02-09/02-10: base-ui portals render into document.body, so
 * `screen` queries reach them; the dialog's built-in close button carries
 * `data-slot="dialog-close"` and is the reliable way to drive open-change-to-false.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { useAppStore } from "@/stores/appStore";
import type { FreeSpaceInfo, ModelStatusInfo } from "@/lib/tauri";

vi.mock("@/lib/modelManager", async (importOriginal) => {
  // formatMb / percentOf stay real — they are the formatters under test, indirectly.
  const actual = await importOriginal<typeof import("@/lib/modelManager")>();
  return {
    ...actual,
    modelManager: {
      refreshStatus: vi.fn(),
      checkFreeSpace: vi.fn(),
      start: vi.fn(),
      cancel: vi.fn(),
      remove: vi.fn(),
      isRunning: vi.fn(() => false),
      handleEvent: vi.fn(),
    },
  };
});

import { modelManager } from "@/lib/modelManager";
import { ModelManagerDialog } from "@/components/ModelManagerDialog";

/** The real manifest figures: 128,774,318 -> 123 MB transfer, 145,316,356 -> 139 MB disk. */
const ARCHIVE_BYTES = 128_774_318;
const EXTRACTED_BYTES = 145_316_356;
/** 55 MiB, so the byte counter reads exactly 55 and 55/123 rounds to 45%. */
const FIFTY_FIVE_MB = 55 * 1024 * 1024;

const status = (over: Partial<ModelStatusInfo> = {}): ModelStatusInfo => ({
  state: "missing",
  downloadedBytes: 0,
  archiveBytes: ARCHIVE_BYTES,
  extractedBytes: EXTRACTED_BYTES,
  bytesOnDisk: 0,
  ...over,
});

const freeSpace = (over: Partial<FreeSpaceInfo> = {}): FreeSpaceInfo => ({
  ok: true,
  availableBytes: 10_000_000_000,
  requiredBytes: 300 * 1024 * 1024,
  ...over,
});

type DownloadOverrides = Partial<
  Pick<
    ReturnType<typeof useAppStore.getState>,
    "downloadState" | "downloadedBytes" | "totalBytes" | "downloadError"
  >
>;

async function setup(opts: {
  status?: ModelStatusInfo;
  freeSpace?: FreeSpaceInfo;
  download?: DownloadOverrides;
}) {
  (modelManager.refreshStatus as Mock).mockResolvedValue(opts.status ?? status());
  (modelManager.checkFreeSpace as Mock).mockResolvedValue(
    opts.freeSpace ?? freeSpace()
  );
  useAppStore.setState({
    showModelManager: true,
    downloadState: "idle",
    downloadedBytes: 0,
    totalBytes: 0,
    downloadError: null,
    ...opts.download,
  });
  render(<ModelManagerDialog />);
  // Everything downstream of the status fetch needs the promise to have landed.
  await screen.findByText("Download Supertonic 3");
}

/** The footer's action buttons, in DOM order. base-ui also renders focus guards and the
 *  dialog's own close control outside the footer, so the query is scoped to it. */
const footerButtons = () =>
  Array.from(
    document.querySelectorAll('[data-slot="dialog-footer"] button')
  ) as HTMLButtonElement[];

beforeEach(() => {
  vi.clearAllMocks();
  useAppStore.getState().resetDownload();
  useAppStore.setState({ showModelManager: false });
});

describe("prompt state (D-01)", () => {
  it("names the model and states the 139 MB disk cost in the body", async () => {
    await setup({});
    expect(
      await screen.findByText(
        "Supertonic 3 runs on your computer. The model is about 139 MB and is downloaded once."
      )
    ).toBeInTheDocument();
  });

  it("shows the detail row with the disk figure", async () => {
    await setup({});
    expect(await screen.findByText("Supertonic 3")).toBeInTheDocument();
    expect(await screen.findByText("~139 MB")).toBeInTheDocument();
  });

  it("puts the size in the primary CTA and offers Cancel", async () => {
    await setup({});
    expect(
      await screen.findByRole("button", { name: "Download (139 MB)" })
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("renders no progress bar before anything has started", async () => {
    await setup({});
    await screen.findByRole("button", { name: "Download (139 MB)" });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("starts the download when the primary is clicked", async () => {
    await setup({});
    fireEvent.click(await screen.findByRole("button", { name: "Download (139 MB)" }));
    expect(modelManager.start).toHaveBeenCalledTimes(1);
  });
});

describe("low disk space (D-06)", () => {
  it("explains the shortfall with the required figure interpolated", async () => {
    await setup({ freeSpace: freeSpace({ ok: false, availableBytes: 1000 }) });
    expect(
      await screen.findByText(
        "Not enough free disk space. Supertonic 3 needs about 300 MB free to download and install."
      )
    ).toBeInTheDocument();
  });

  it("disables the primary and offers Check again", async () => {
    await setup({ freeSpace: freeSpace({ ok: false, availableBytes: 1000 }) });
    expect(
      await screen.findByRole("button", { name: "Download (139 MB)" })
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Check again" })
    ).toBeInTheDocument();
  });

  it("re-runs the precheck when Check again is clicked", async () => {
    await setup({ freeSpace: freeSpace({ ok: false, availableBytes: 1000 }) });
    const calls = (modelManager.checkFreeSpace as Mock).mock.calls.length;
    fireEvent.click(await screen.findByRole("button", { name: "Check again" }));
    await waitFor(() =>
      expect(
        (modelManager.checkFreeSpace as Mock).mock.calls.length
      ).toBeGreaterThan(calls)
    );
  });
});

describe("downloading state (D-02, D-05)", () => {
  const downloading: DownloadOverrides = {
    downloadState: "downloading",
    downloadedBytes: FIFTY_FIVE_MB,
    totalBytes: ARCHIVE_BYTES,
  };

  it("exposes a determinate progressbar at the rounded percent", async () => {
    await setup({ download: downloading });
    const bar = await screen.findByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "45");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
  });

  it("counts bytes against the 123 MB TRANSFER figure, not the 139 MB disk figure", async () => {
    await setup({ download: downloading });
    expect(await screen.findByText("55 MB of 123 MB · 45%")).toBeInTheDocument();
  });

  it("tells the user the download survives dismissal", async () => {
    await setup({ download: downloading });
    expect(
      await screen.findByText(
        "You can close this and keep using Google Cloud or Kokoro while it downloads."
      )
    ).toBeInTheDocument();
  });

  it("offers Hide and Cancel download", async () => {
    await setup({ download: downloading });
    expect(await screen.findByRole("button", { name: "Hide" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cancel download" })
    ).toBeInTheDocument();
  });

  it("shows no time estimate anywhere (D-05)", async () => {
    await setup({ download: downloading });
    const meta = await screen.findByText("55 MB of 123 MB · 45%");
    expect(meta.textContent).not.toMatch(/ETA|remaining|time left|\d:\d/i);
  });

  it("cancels the download when Cancel download is clicked", async () => {
    await setup({ download: downloading });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel download" }));
    expect(modelManager.cancel).toHaveBeenCalledTimes(1);
  });

  it("Hide closes the dialog without cancelling (D-02)", async () => {
    await setup({ download: downloading });
    fireEvent.click(await screen.findByRole("button", { name: "Hide" }));
    expect(useAppStore.getState().showModelManager).toBe(false);
    expect(modelManager.cancel).not.toHaveBeenCalled();
  });

  it("dismissing via the dialog's close control never cancels (D-02)", async () => {
    await setup({ download: downloading });
    const close = document.querySelector('[data-slot="dialog-close"]');
    expect(close).not.toBeNull();
    fireEvent.click(close as Element);
    await waitFor(() =>
      expect(useAppStore.getState().showModelManager).toBe(false)
    );
    expect(modelManager.cancel).not.toHaveBeenCalled();
  });
});

describe("verifying and installing (D-08, D-29)", () => {
  it("shows Verifying download… on an indeterminate bar", async () => {
    await setup({ download: { downloadState: "verifying" } });
    expect(await screen.findByText("Verifying download…")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar");
    expect(bar).not.toHaveAttribute("aria-valuenow");
  });

  it("shows Extracting… on an indeterminate bar so the 123-to-139 gap reads as work", async () => {
    await setup({ download: { downloadState: "installing" } });
    expect(await screen.findByText("Extracting…")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar");
    expect(bar).not.toHaveAttribute("aria-valuenow");
  });

  it("confirms verification passed once extraction begins", async () => {
    await setup({ download: { downloadState: "installing" } });
    expect(await screen.findByText("Download verified")).toBeInTheDocument();
  });
});

describe("paused / resumable (D-07)", () => {
  const paused = {
    status: status({ state: "partial", downloadedBytes: FIFTY_FIVE_MB }),
    download: {
      downloadState: "paused" as const,
      downloadedBytes: FIFTY_FIVE_MB,
      totalBytes: ARCHIVE_BYTES,
    },
  };

  it("says where it stopped", async () => {
    await setup(paused);
    expect(await screen.findByText("Paused · 55 MB of 123 MB")).toBeInTheDocument();
  });

  it("puts the byte count in the Resume label so the resume is visible, not magic", async () => {
    await setup(paused);
    expect(
      await screen.findByRole("button", { name: "Resume (55 MB of 123 MB)" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("resumes through the same controller entry point", async () => {
    await setup(paused);
    fireEvent.click(
      await screen.findByRole("button", { name: "Resume (55 MB of 123 MB)" })
    );
    expect(modelManager.start).toHaveBeenCalledTimes(1);
  });
});

describe("failures", () => {
  it("a network failure names the connection and offers Resume", async () => {
    await setup({
      status: status({ state: "partial", downloadedBytes: FIFTY_FIVE_MB }),
      download: {
        downloadState: "error",
        downloadedBytes: FIFTY_FIVE_MB,
        totalBytes: ARCHIVE_BYTES,
        downloadError: { kind: "network", message: "network: boom" },
      },
    });
    expect(
      await screen.findByText("Download stopped — check your internet connection.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Resume (55 MB of 123 MB)" })
    ).toBeInTheDocument();
  });

  it("a second integrity failure asks for a clean retry, not a resume (D-08)", async () => {
    await setup({
      download: {
        downloadState: "error",
        downloadError: { kind: "integrity", message: "integrity: sha mismatch" },
      },
    });
    expect(
      await screen.findByText(
        "Download was corrupted — check your connection and try again"
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Retry download" })
    ).toBeInTheDocument();
  });

  it("renders one failure surface, not two", async () => {
    // A failure arrives twice by design (channel event + rejected promise). The store
    // holds one error, so exactly one error line may appear.
    await setup({
      download: {
        downloadState: "error",
        downloadError: { kind: "integrity", message: "integrity: sha mismatch" },
      },
    });
    expect(
      await screen.findAllByText(
        "Download was corrupted — check your connection and try again"
      )
    ).toHaveLength(1);
  });
});

describe("no size is hardcoded (D-29)", () => {
  it("moves every disk figure when the manifest says the model is 210 MB", async () => {
    await setup({
      status: status({ extractedBytes: 210 * 1024 * 1024 }),
    });
    expect(
      await screen.findByRole("button", { name: "Download (210 MB)" })
    ).toBeInTheDocument();
    expect(screen.getByText("~210 MB")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Supertonic 3 runs on your computer. The model is about 210 MB and is downloaded once."
      )
    ).toBeInTheDocument();
  });

  it("keeps the transfer denominator on archiveBytes when the two diverge", async () => {
    await setup({
      status: status({ archiveBytes: 90 * 1024 * 1024 }),
      download: {
        downloadState: "downloading",
        downloadedBytes: FIFTY_FIVE_MB,
        totalBytes: 90 * 1024 * 1024,
      },
    });
    expect(await screen.findByText("55 MB of 90 MB · 61%")).toBeInTheDocument();
  });
});

describe("dialog plumbing", () => {
  it("renders nothing when the store says the manager is closed", () => {
    (modelManager.refreshStatus as Mock).mockResolvedValue(status());
    (modelManager.checkFreeSpace as Mock).mockResolvedValue(freeSpace());
    useAppStore.setState({ showModelManager: false });
    render(<ModelManagerDialog />);
    expect(screen.queryByText("Download Supertonic 3")).not.toBeInTheDocument();
  });

  it("puts the secondary before the primary in the footer", async () => {
    await setup({});
    await screen.findByRole("button", { name: "Download (139 MB)" });
    const labels = footerButtons().map((b) => b.textContent);
    expect(labels).toEqual(["Cancel", "Download (139 MB)"]);
  });
});
