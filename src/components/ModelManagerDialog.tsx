import { useCallback, useEffect, useState } from "react";
import { Check, TriangleAlert, X } from "lucide-react";

import { useAppStore } from "@/stores/appStore";
import { modelManager, formatMb, percentOf } from "@/lib/modelManager";
import type { FreeSpaceInfo, ModelStatusInfo } from "@/lib/tauri";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";

const MODEL_NAME = "Supertonic 3";

/**
 * The single Model Manager dialog. Standalone rather than living inside `SettingsDialog`
 * because BOTH entry points must reach the identical surface: the first-run engine
 * selection (D-01/D-13, wired in plan 02-12) and Settings -> Offline models -> Download
 * (D-25). One download entry point, one set of states.
 *
 * D-29's two size figures both come from `model_status` and are formatted here:
 *   - `extractedBytes` -> the DISK cost. Body copy, detail row, and the CTA.
 *   - `archiveBytes`   -> the TRANSFER size. Progress denominator and the Resume label only.
 * There is no size literal anywhere in this file. Feed it a different manifest and every
 * figure moves.
 */
export function ModelManagerDialog() {
  const showModelManager = useAppStore((s) => s.showModelManager);
  const setShowModelManager = useAppStore((s) => s.setShowModelManager);
  const downloadState = useAppStore((s) => s.downloadState);
  const downloadedBytes = useAppStore((s) => s.downloadedBytes);
  const totalBytes = useAppStore((s) => s.totalBytes);
  const downloadError = useAppStore((s) => s.downloadError);

  const [status, setStatus] = useState<ModelStatusInfo | null>(null);
  const [freeSpace, setFreeSpace] = useState<FreeSpaceInfo | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [nextStatus, nextFreeSpace] = await Promise.all([
        modelManager.refreshStatus(),
        modelManager.checkFreeSpace(),
      ]);
      setStatus(nextStatus);
      setFreeSpace(nextFreeSpace);
    } catch (error) {
      // A failed probe must not blank the dialog: the last known figures stay on screen.
      console.error("[ModelManagerDialog] status refresh failed", error);
    }
  }, []);

  // Re-read on open and on every phase transition while open. Progress ticks do NOT
  // re-run this — `downloadState` stays "downloading" across them.
  useEffect(() => {
    if (!showModelManager) return;
    void refresh();
  }, [showModelManager, downloadState, refresh]);

  // --- Every figure below is derived from the manifest bytes, never written down. ---
  const diskMb = formatMb(status?.extractedBytes ?? 0);
  const transferMb = formatMb(status?.archiveBytes ?? 0);
  const requiredMb = formatMb(freeSpace?.requiredBytes ?? 0);

  // While a download runs the live counter wins; when it is stopped, the `.part` on disk is
  // the truth (the store's counter is reset between sessions, the file is not).
  const progressBytes =
    downloadedBytes > 0 ? downloadedBytes : status?.downloadedBytes ?? 0;
  const progressMb = formatMb(progressBytes);
  const percent = percentOf(
    downloadedBytes,
    totalBytes || status?.archiveBytes || 0
  );
  const pausedPercent = percentOf(progressBytes, status?.archiveBytes ?? 0);
  const resumeLabel = `Resume (${progressMb} MB of ${transferMb} MB)`;

  // Copy is held as whole strings rather than assembled in JSX so every sentence in the
  // UI-SPEC table can be grepped for verbatim, and so JSX line-wrapping cannot silently
  // change a space or a dash.
  const bodyCopy = `Supertonic 3 runs on your computer. The model is about ${diskMb} MB and is downloaded once.`;
  const lowDiskCopy = `Not enough free disk space. Supertonic 3 needs about ${requiredMb} MB free to download and install.`;
  const backgroundHint =
    "You can close this and keep using Google Cloud or Kokoro while it downloads.";

  const isIntegrityFailure = downloadError?.kind === "integrity";
  const hasPartial =
    status?.state === "partial" || progressBytes > 0 || downloadState === "paused";

  /**
   * Precedence is deliberate: an error outranks a phase, and a phase outranks disk state.
   * `paused` also covers the reopened-later case, where nothing is running but a `.part`
   * is on disk.
   */
  const view: ViewState = downloadError
    ? "error"
    : downloadState === "verifying"
      ? "verifying"
      : downloadState === "installing"
        ? "installing"
        : downloadState === "downloading"
          ? "downloading"
          : downloadState === "paused" ||
              (downloadState === "idle" && status?.state === "partial")
            ? "paused"
            : freeSpace?.ok === false
              ? "lowDisk"
              : "prompt";

  const showsProgressBar =
    view === "downloading" ||
    view === "verifying" ||
    view === "installing" ||
    view === "paused";

  const indeterminate = view === "verifying" || view === "installing";

  const metaLine =
    view === "downloading"
      ? `${progressMb} MB of ${transferMb} MB · ${percent}%`
      : view === "verifying"
        ? "Verifying download…"
        : view === "installing"
          ? "Extracting…"
          : view === "paused"
            ? `Paused · ${progressMb} MB of ${transferMb} MB`
            : null;

  const handleDismiss = useCallback(() => {
    // NEVER cancels. Dismissing must not destroy progress (D-02) — the download keeps
    // running in the module-level controller and the header pill keeps showing it.
    setShowModelManager(false);
  }, [setShowModelManager]);

  const handleStart = useCallback(() => {
    void modelManager.start();
  }, []);

  const handleCancelDownload = useCallback(() => {
    void modelManager.cancel();
  }, []);

  const secondary = ((): { label: string; onClick: () => void } | null => {
    switch (view) {
      case "downloading":
        return { label: "Cancel download", onClick: handleCancelDownload };
      case "verifying":
      case "installing":
        // Nothing to cancel: the bytes are already on disk and the cancel flag is only
        // read by the transfer loop.
        return null;
      case "lowDisk":
        return { label: "Check again", onClick: () => void refresh() };
      default:
        return { label: "Cancel", onClick: handleDismiss };
    }
  })();

  const primaryAction = ((): {
    label: string;
    onClick: () => void;
    disabled?: boolean;
  } => {
    switch (view) {
      case "downloading":
      case "verifying":
      case "installing":
        return { label: "Hide", onClick: handleDismiss };
      case "paused":
        return { label: resumeLabel, onClick: handleStart };
      case "error":
        return isIntegrityFailure
          ? { label: "Retry download", onClick: handleStart }
          : {
              label: hasPartial ? resumeLabel : `Download (${diskMb} MB)`,
              onClick: handleStart,
            };
      case "lowDisk":
        return {
          label: `Download (${diskMb} MB)`,
          onClick: handleStart,
          disabled: true,
        };
      default:
        return { label: `Download (${diskMb} MB)`, onClick: handleStart };
    }
  })();

  return (
    <Dialog
      open={showModelManager}
      onOpenChange={(open) => {
        if (!open) handleDismiss();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">
            Download Supertonic 3
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {bodyCopy}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between text-sm">
          <span>{MODEL_NAME}</span>
          <span className="text-muted-foreground">~{diskMb} MB</span>
        </div>

        {showsProgressBar && (
          <div>
            <Progress
              value={indeterminate ? null : view === "paused" ? pausedPercent : percent}
              aria-label={`${MODEL_NAME} download progress`}
            />
            {/*
              Deliberately NOT a live region: announcing every tick would flood a screen
              reader. Completion is announced by the sonner toast, which is already polite.
            */}
            <p className="mt-2 text-xs text-muted-foreground">{metaLine}</p>
            {view === "downloading" && (
              <p className="text-xs text-muted-foreground">{backgroundHint}</p>
            )}
          </div>
        )}

        {view === "lowDisk" && (
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <TriangleAlert
              className="size-4 shrink-0"
              style={{ color: "hsl(38 92% 50%)" }}
            />
            {lowDiskCopy}
          </div>
        )}

        {view === "installing" && (
          <div className="flex items-center gap-1.5 text-sm text-green-600">
            <Check className="size-4 shrink-0" />
            Download verified
          </div>
        )}

        {view === "error" && (
          <div className="flex items-center gap-1.5 text-sm text-destructive">
            <X className="size-4 shrink-0" />
            {isIntegrityFailure
              ? "Download was corrupted — check your connection and try again"
              : "Download stopped — check your internet connection."}
          </div>
        )}

        <DialogFooter className="flex items-center justify-end gap-2">
          {secondary && (
            <Button variant="outline" onClick={secondary.onClick}>
              {secondary.label}
            </Button>
          )}
          <Button
            autoFocus
            variant="default"
            disabled={primaryAction.disabled}
            onClick={primaryAction.onClick}
          >
            {primaryAction.label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type ViewState =
  | "prompt"
  | "lowDisk"
  | "downloading"
  | "verifying"
  | "installing"
  | "paused"
  | "error";
