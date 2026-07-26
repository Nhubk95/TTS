import { useState, useRef, useCallback } from "react";
import { Settings, Check, X } from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/stores/appStore";
import { useSettings } from "@/hooks/useSettings";
import { testApiKey, tauriGetVoices } from "@/lib/tauri";
import type { ModelStatusInfo } from "@/lib/tauri";
import { modelManager, formatMb, percentOf } from "@/lib/modelManager";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RefreshCw } from "lucide-react";

type TestStatus = "idle" | "testing" | "success" | "failure";

export function SettingsGear() {
  const setShowSettings = useAppStore((s) => s.setShowSettings);

  return (
    <button
      onClick={() => setShowSettings(true)}
      aria-label="Open settings"
      className="flex size-10 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 active:bg-zinc-200"
    >
      <Settings className="size-5" />
    </button>
  );
}

export function SettingsDialog() {
  const showSettings = useAppStore((s) => s.showSettings);
  const setShowSettings = useAppStore((s) => s.setShowSettings);
  const { getApiKey, saveApiKey, deleteApiKey } = useSettings();
  const setCachedVoicesList = useAppStore((s) => s.setCachedVoicesList);

  const [keyInput, setKeyInput] = useState("");
  const [testStatus, setTestStatus] = useState<TestStatus>("idle");
  const [fetchingVoices, setFetchingVoices] = useState(false);
  const [removeState, setRemoveState] = useState<"idle" | "confirming">("idle");
  const removeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [loaded, setLoaded] = useState(false);

  // --- Offline models (D-25, D-26) ---
  const [modelStatusInfo, setModelStatusInfo] = useState<ModelStatusInfo | null>(
    null
  );
  const [modelRemoveState, setModelRemoveState] = useState<"idle" | "confirming">(
    "idle"
  );
  const modelRemoveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const downloadState = useAppStore((s) => s.downloadState);
  const downloadedBytes = useAppStore((s) => s.downloadedBytes);
  const totalBytes = useAppStore((s) => s.totalBytes);
  const setShowModelManager = useAppStore((s) => s.setShowModelManager);

  const refreshModelStatus = useCallback(async () => {
    try {
      setModelStatusInfo(await modelManager.refreshStatus());
    } catch (error) {
      console.error("[SettingsDialog] model status failed", error);
    }
  }, []);

  const handleOpenChange = useCallback(
    async (open: boolean) => {
      if (open && !loaded) {
        const existing = await getApiKey();
        if (existing) {
          setKeyInput(existing);
        }
        setLoaded(true);
      }
      if (open) {
        // UI-SPEC: the size on disk is computed at open, not cached across sessions.
        void refreshModelStatus();
      }
      if (!open) {
        setTestStatus("idle");
        setRemoveState("idle");
        setModelRemoveState("idle");
        setLoaded(false);
        if (removeTimerRef.current) {
          clearTimeout(removeTimerRef.current);
          removeTimerRef.current = null;
        }
        if (modelRemoveTimerRef.current) {
          clearTimeout(modelRemoveTimerRef.current);
          modelRemoveTimerRef.current = null;
        }
      }
      setShowSettings(open);
    },
    [getApiKey, loaded, refreshModelStatus, setShowSettings]
  );

  const handleTest = useCallback(async () => {
    if (!keyInput.trim()) return;
    setTestStatus("testing");
    try {
      const valid = await testApiKey(keyInput.trim());
      setTestStatus(valid ? "success" : "failure");
    } catch {
      setTestStatus("failure");
    }
  }, [keyInput]);

  const handleSave = useCallback(async () => {
    if (!keyInput.trim()) return;
    await saveApiKey(keyInput.trim());
    toast.success("API key saved");
  }, [keyInput, saveApiKey]);

  const handleRemove = useCallback(() => {
    if (removeState === "idle") {
      setRemoveState("confirming");
      removeTimerRef.current = setTimeout(() => {
        setRemoveState("idle");
        removeTimerRef.current = null;
      }, 3000);
    } else {
      if (removeTimerRef.current) {
        clearTimeout(removeTimerRef.current);
        removeTimerRef.current = null;
      }
      deleteApiKey();
      setKeyInput("");
      setRemoveState("idle");
      setTestStatus("idle");
      setCachedVoicesList([]);
      toast.success("API key removed");
    }
  }, [removeState, deleteApiKey, setCachedVoicesList]);

  const downloadRunning =
    downloadState === "downloading" ||
    downloadState === "verifying" ||
    downloadState === "installing";
  const modelInstalled = modelStatusInfo?.state === "installed";
  const modelDiskBytes =
    modelStatusInfo?.bytesOnDisk || modelStatusInfo?.extractedBytes || 0;

  const modelSubLine = downloadRunning
    ? `Downloading · ${percentOf(downloadedBytes, totalBytes)}%`
    : modelInstalled
      ? `${formatMb(modelStatusInfo.bytesOnDisk)} MB on disk`
      : "Not downloaded";

  // D-26, verbatim. Held as one string so the sentence cannot be split by JSX wrapping.
  const modelRemoveCopy = `Remove Supertonic? Frees ~${formatMb(modelDiskBytes)} MB — you'll need to download it again`;

  /**
   * D-26's two-step confirm, reusing this file's existing `removeState` pattern rather
   * than introducing a modal confirm. The second press also moves the selector to Kokoro,
   * because removing the model the app is currently pointed at must not leave it pointed
   * at nothing.
   */
  const handleModelRemove = useCallback(async () => {
    if (modelRemoveState === "idle") {
      setModelRemoveState("confirming");
      modelRemoveTimerRef.current = setTimeout(() => {
        setModelRemoveState("idle");
        modelRemoveTimerRef.current = null;
      }, 3000);
      return;
    }

    if (modelRemoveTimerRef.current) {
      clearTimeout(modelRemoveTimerRef.current);
      modelRemoveTimerRef.current = null;
    }
    setModelRemoveState("idle");

    try {
      await modelManager.remove();
      useAppStore.getState().setEngine("kokoro");
      toast.success("Supertonic removed");
    } catch (error) {
      console.error("[SettingsDialog] model removal failed", error);
      toast.error("Could not remove Supertonic — try again");
    }
    await refreshModelStatus();
  }, [modelRemoveState, refreshModelStatus]);

  const handleUpdateVoices = async () => {
    setFetchingVoices(true);
    try {
      const voices = await tauriGetVoices(keyInput.trim());
      setCachedVoicesList(voices);
      toast.success(`Loaded ${voices.length} voices`);
    } catch (error) {
      toast.error("Failed to load voices. Check API key and internet.");
    } finally {
      setFetchingVoices(false);
    }
  };

  return (
    <Dialog open={showSettings} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">Settings</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <label className="text-sm" htmlFor="api-key-input">
            Google Cloud TTS API Key
          </label>
          <input
            id="api-key-input"
            type="password"
            value={keyInput}
            onChange={(e) => {
              setKeyInput(e.target.value);
              setTestStatus("idle");
            }}
            className="w-full rounded-md border border-zinc-200 bg-transparent px-3 py-2 font-mono text-sm outline-none focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900"
            placeholder="Paste your API key here"
          />

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={handleTest}
              disabled={!keyInput.trim() || testStatus === "testing"}
            >
              {testStatus === "testing" ? "Testing..." : "Test"}
            </Button>
            <Button onClick={handleSave} disabled={!keyInput.trim()}>
              Save Key
            </Button>
          </div>

          {testStatus === "success" && (
            <div className="mt-2 flex items-center gap-1.5 text-sm text-green-600">
              <Check className="size-4" />
              Key verified
            </div>
          )}
          {testStatus === "failure" && (
            <div className="mt-2 flex items-center gap-1.5 text-sm text-red-500">
              <X className="size-4" />
              Invalid key — check and try again
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleUpdateVoices}
              disabled={!keyInput || fetchingVoices}
              className="gap-2"
            >
              <RefreshCw className={`size-4 ${fetchingVoices ? "animate-spin" : ""}`} />
              Update Voices List
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleRemove}
              disabled={!keyInput}
            >
              {removeState === "idle" ? "Remove Key" : "Confirm Remove?"}
            </Button>
          </div>
        </div>

        {/*
          D-25. Kokoro is deliberately absent: it is bundled in v1.1, so it has nothing to
          download or remove. Its on-demand path is SUPER-FUTURE-04.
        */}
        <div className="border-t border-border pt-4 mt-4">
          <h3 className="text-sm font-medium">Offline models</h3>
          <div className="mt-3 flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-sm">Supertonic 3</span>
              <span className="text-xs text-muted-foreground">{modelSubLine}</span>
            </div>
            {modelInstalled ? (
              <Button
                variant="destructive"
                size="sm"
                disabled={downloadRunning}
                onClick={handleModelRemove}
              >
                {modelRemoveState === "idle" ? "Remove" : "Confirm remove?"}
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={downloadRunning}
                onClick={() => {
                  // One entry point: Settings hands off to the same Model Manager the
                  // first-run selection opens (D-13).
                  setShowSettings(false);
                  setShowModelManager(true);
                }}
              >
                Download
              </Button>
            )}
          </div>
          {modelRemoveState === "confirming" && (
            <p className="mt-2 text-sm text-destructive">{modelRemoveCopy}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
