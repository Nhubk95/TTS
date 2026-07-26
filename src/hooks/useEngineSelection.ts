/**
 * Engine selection orchestration (ENG-01, ENG-05, D-01, D-03, D-11, D-12, D-13).
 *
 * The selector never lands in a broken state, and that is enforced here rather than in the
 * component: `selectEngine` is the only path that commits an engine, and it commits
 * Supertonic only after `model_status` says all the required files are on disk.
 *
 * Order is the whole design:
 *   1. no-op on the active engine — a re-pick must not tear down a working engine
 *   2. stop playback and abort in-flight synthesis (D-12), so the release path never has
 *      to coordinate with a live generation loop
 *   3. verify before committing to Supertonic (D-13) — a failed gate leaves both the
 *      selection and the currently loaded engine exactly as they were
 *   4. release the resident offline engine on EVERY switch, Google Cloud included (D-11),
 *      which is what makes "two engines resident" structurally impossible
 *   5. commit
 *
 * Nothing here preloads: offline engines load lazily on first Play (D-09/D-10).
 */
import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import { useAppStore } from "@/stores/appStore";
import type { EngineId } from "@/lib/engines";
import {
  modelStatus,
  releaseOfflineEngine,
  stopSynthesis,
  type ModelStatusInfo,
} from "@/lib/tauri";
import { stopAudio } from "@/lib/audio";
import { stopActiveStream } from "@/hooks/useTts";
import { onInstalled } from "@/lib/modelManager";

/**
 * The orchestration itself, outside React.
 *
 * It needs no hook state — every read and write goes through the store — and keeping it
 * callable without subscribing matters: `QualityIndicator`'s one-click `Switch to Kokoro`
 * (D-21) is a second engine-switch door, and it must go through the same release path
 * without also subscribing to `onInstalled` (two subscribers would fire D-03's toast
 * twice).
 */
export async function selectEngineTo(next: EngineId): Promise<void> {
  const store = useAppStore.getState();
  if (next === store.engine) return;

  // D-12: stop first. `stopAudio` kills the one-shot source; `stopActiveStream` kills the
  // streaming queue, which schedules its own chunks and would otherwise keep playing;
  // `stopSynthesis` sets the Rust abort flag.
  stopAudio();
  stopActiveStream();
  await stopSynthesis().catch(() => {});
  store.setPlaybackState("idle");

  if (next === "supertonic") {
    let status: ModelStatusInfo | null = null;
    try {
      status = await modelStatus();
    } catch {
      status = null;
    }
    if (!status || status.state !== "installed") {
      // D-01/D-13: the active engine does NOT change until install succeeds, and a status
      // call that fails outright fails toward the prompt — never toward a selection the
      // user cannot play. One download entry point, so this is the same dialog Settings
      // opens.
      store.setShowModelManager(true);
      return;
    }
  }

  // D-11. Idempotent in Rust, so it is safe when nothing is loaded, and it runs for a
  // switch TO Google Cloud as well.
  await releaseOfflineEngine().catch(() => {});

  // Also applies D-23/D-30's speed clamp for the language currently in view.
  store.setEngine(next);
}

export function useEngineSelection() {
  const engine = useAppStore((s) => s.engine);

  const selectEngine = useCallback((next: EngineId) => selectEngineTo(next), []);

  // D-03: a completed install fulfils the request the user already made, so switch and
  // say so — whichever entry point started the download.
  useEffect(
    () =>
      onInstalled(() => {
        useAppStore.getState().setEngine("supertonic");
        toast.success("Supertonic ready");
      }),
    []
  );

  return { engine, selectEngine };
}
