import { useState, useRef, useCallback } from "react";
import { Settings, Check, X } from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/stores/appStore";
import { useSettings } from "@/hooks/useSettings";
import { testApiKey, tauriGetVoices } from "@/lib/tauri";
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

  const handleOpenChange = useCallback(
    async (open: boolean) => {
      if (open && !loaded) {
        const existing = await getApiKey();
        if (existing) {
          setKeyInput(existing);
        }
        setLoaded(true);
      }
      if (!open) {
        setTestStatus("idle");
        setRemoveState("idle");
        setLoaded(false);
        if (removeTimerRef.current) {
          clearTimeout(removeTimerRef.current);
          removeTimerRef.current = null;
        }
      }
      setShowSettings(open);
    },
    [getApiKey, loaded, setShowSettings]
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

  const handleUpdateVoices = useCallback(async () => {
    if (!keyInput.trim()) return;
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
  }, [keyInput, setCachedVoicesList]);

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
      </DialogContent>
    </Dialog>
  );
}
