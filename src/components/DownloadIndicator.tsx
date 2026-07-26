import { Download } from "lucide-react";

import { useAppStore } from "@/stores/appStore";
import { percentOf } from "@/lib/modelManager";
import { Button } from "@/components/ui/button";

/**
 * The background-download pill (D-02, UI-SPEC §3).
 *
 * D-02 makes the download a background activity: dismissing the Model Manager keeps it
 * running and the user keeps synthesizing on the current engine. This is the only thing
 * on screen that says so. It reads the same non-persisted store slice the dialog reads —
 * the download itself lives in `modelManager`, so unmounting this changes nothing.
 *
 * It must never persist after success or after removal, which falls out of the `active`
 * guard: `handleEvent`'s `done` arm and `modelManager.remove` both call `resetDownload()`,
 * returning the state to `"idle"`.
 */
export function DownloadIndicator() {
  const downloadState = useAppStore((s) => s.downloadState);
  const downloadedBytes = useAppStore((s) => s.downloadedBytes);
  const totalBytes = useAppStore((s) => s.totalBytes);
  const setShowModelManager = useAppStore((s) => s.setShowModelManager);

  const active =
    downloadState === "downloading" ||
    downloadState === "verifying" ||
    downloadState === "installing" ||
    downloadState === "paused";

  if (!active) return null;

  const pct = percentOf(downloadedBytes, totalBytes);

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => setShowModelManager(true)}
      aria-label={`Supertonic 3 download, ${pct} percent. Open download details.`}
      className="gap-1.5"
    >
      <Download className="size-3.5" />
      <span className="text-xs">{pct}%</span>
    </Button>
  );
}
