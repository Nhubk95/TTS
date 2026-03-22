import { useAppStore } from "@/stores/appStore";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export function ApiKeyPrompt() {
  const showApiKeyPrompt = useAppStore((s) => s.showApiKeyPrompt);
  const setShowApiKeyPrompt = useAppStore((s) => s.setShowApiKeyPrompt);
  const setShowSettings = useAppStore((s) => s.setShowSettings);

  const handleOpenSettings = () => {
    setShowApiKeyPrompt(false);
    setShowSettings(true);
  };

  return (
    <Dialog
      open={showApiKeyPrompt}
      onOpenChange={setShowApiKeyPrompt}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">
            API Key Required
          </DialogTitle>
          <DialogDescription>
            To use text-to-speech, you need a Google Cloud TTS API key. Go to
            Settings to add your key.
          </DialogDescription>
        </DialogHeader>
        <div>
          <Button onClick={handleOpenSettings}>Open Settings</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
