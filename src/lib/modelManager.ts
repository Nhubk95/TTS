/**
 * The model download controller (D-02, D-07, D-29).
 *
 * A module-level singleton — not a hook, not a component. D-02 requires the download to
 * keep running when the Model Manager dialog is dismissed, and a Tauri `Channel` has
 * exactly one `onmessage` consumer, so a Channel owned by a component would die with it.
 * Owning the Channel and the long-lived invoke promise here, and writing every event into
 * the store, gives the dialog and the header pill the same live view and lets a dismissed
 * dialog leave no unhandled rejection behind.
 *
 * This module imports no React and polls nothing — the Channel is push-based.
 */
import { Channel } from "@tauri-apps/api/core";
import {
  modelStatus,
  checkModelFreeSpace,
  startModelDownload,
  cancelModelDownload,
  removeModel,
  type DownloadEvent,
  type FreeSpaceInfo,
  type ModelStatusInfo,
} from "@/lib/tauri";
import { useAppStore } from "@/stores/appStore";

const BYTES_PER_MB = 1024 * 1024;

/**
 * The ONE formatter for every size the user sees.
 *
 * Binary MB, so the manifest's 128,774,318 bytes render as 123 and its 145,316,356 bytes
 * render as 139 — matching every figure already written into D-29 and the UI spec.
 * Decimal 10^6 would render 129 and 145 and break that parity everywhere at once.
 */
export function formatMb(bytes: number): number {
  return Math.round(bytes / BYTES_PER_MB);
}

/**
 * Integer percent, rounded and clamped. Rounded rather than truncated so a bar at 44.7%
 * reads 45% instead of sitting a point behind for the whole transfer; clamped so a
 * resumed download whose `.part` already exceeds a stale total cannot render 103%.
 */
export function percentOf(downloaded: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((downloaded / total) * 100)));
}

type InstalledListener = (bytesOnDisk: number) => void;
const installedListeners = new Set<InstalledListener>();

/**
 * Fires once per successful install. Returns an unsubscribe function.
 *
 * Lives here rather than in the store so D-03's auto-switch works no matter which entry
 * point started the download — the selector (D-01/D-13) or Settings (D-25). The store
 * would only carry the transition back to `idle`, which is indistinguishable from a reset.
 */
export function onInstalled(listener: InstalledListener): () => void {
  installedListeners.add(listener);
  return () => {
    installedListeners.delete(listener);
  };
}

/** The in-flight invoke. Non-null exactly while a download is running. */
let inFlight: Promise<number> | null = null;
/** Held so the Channel is not garbage-collected mid-download. */
let channel: Channel<DownloadEvent> | null = null;

export const modelManager = {
  /** Re-exported on the object so a caller holding only `modelManager` can subscribe. */
  onInstalled,

  /**
   * Whether this module currently owns a running download. The UI reads the store, not
   * this — the store is what re-renders. This exists for callers that need the fact
   * without subscribing, and it is the re-entrancy guard `start()` consults.
   */
  isRunning(): boolean {
    return inFlight !== null && channel !== null;
  },

  /** Callers hold the result in component state; this module keeps no status cache. */
  refreshStatus(): Promise<ModelStatusInfo> {
    return modelStatus();
  },

  checkFreeSpace(): Promise<FreeSpaceInfo> {
    return checkModelFreeSpace();
  },

  /**
   * Starts a download unless one is already running. The guard is `inFlight`, set
   * synchronously before any await, so two clicks in the same tick cannot both start.
   * (The backend carries its own `in_progress` guard as a second line of defence.)
   */
  async start(): Promise<void> {
    if (inFlight !== null) return;

    const store = useAppStore.getState();
    store.resetDownload();
    store.setDownloadProgress(0, 0);
    store.setDownloadState("downloading");

    const ch = new Channel<DownloadEvent>();
    ch.onmessage = (event) => modelManager.handleEvent(event);
    channel = ch;

    inFlight = startModelDownload(ch);
    // MANDATORY. This promise stays pending for the whole download, and a failure arrives
    // twice by design — once as a `failed` event (which already updated the store) and
    // once as this rejection. Swallowing it here is what stops a dismissed dialog from
    // logging an unhandled rejection on every cancel.
    inFlight
      .catch(() => {})
      .finally(() => {
        inFlight = null;
        channel = null;
      });
  },

  /**
   * D-07. Deliberately does not touch the store: the backend answers a cancel with a
   * `failed { kind: "cancelled" }` event, and that single path drives the move to "paused".
   */
  async cancel(): Promise<void> {
    await cancelModelDownload();
  },

  /** DL-05 / D-26. Returns bytes reclaimed. */
  async remove(): Promise<number> {
    const bytes = await removeModel();
    useAppStore.getState().resetDownload();
    return bytes;
  },

  /**
   * Applies one event to the store. Exported for tests, and the single place the wire
   * format is interpreted. Switches on `kind`, never on `message`.
   */
  handleEvent(event: DownloadEvent): void {
    const store = useAppStore.getState();

    switch (event.event) {
      case "progress":
        store.setDownloadProgress(
          event.data.downloadedBytes,
          event.data.totalBytes
        );
        return;

      case "verifying":
        store.setDownloadState("verifying");
        return;

      case "installing":
        store.setDownloadState("installing");
        return;

      case "done":
        // Back to idle first, so a listener that re-reads the store sees a settled slice.
        // The engine auto-switch and the "Supertonic ready" toast (D-03) live in
        // `useEngineSelection`, which subscribes through `onInstalled` — this module still
        // does not call `setEngine` itself.
        store.resetDownload();
        for (const listener of installedListeners) {
          listener(event.data.bytesOnDisk);
        }
        return;

      case "failed": {
        if (event.data.kind === "cancelled") {
          // D-07: a cancel is not an error. The `.part` survives, so the button
          // becomes "Resume". Clearing the error first, because setDownloadError(null)
          // also forces the state back to "idle".
          store.setDownloadError(null);
          store.setDownloadState("paused");
          return;
        }
        store.setDownloadError({
          kind: event.data.kind,
          message: event.data.message,
        });
        return;
      }
    }
  },
};
