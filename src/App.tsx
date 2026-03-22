import { Toaster } from "sonner";
import { LanguageSelector } from "@/components/LanguageSelector";
import { TextInput } from "@/components/TextInput";
import { PlayButton } from "@/components/PlayButton";
import { SettingsGear, SettingsDialog } from "@/components/SettingsDialog";
import { ApiKeyPrompt } from "@/components/ApiKeyPrompt";
import { SpeedSelector } from "@/components/SpeedSelector";
import { VoiceSelector } from "@/components/VoiceSelector";
import { useSettings } from "@/hooks/useSettings";

function App() {
  // Initialize settings check on mount
  useSettings();

  return (
    <div className="relative min-h-screen bg-white">
      {/* Settings gear - top right */}
      <div className="absolute right-4 top-4">
        <SettingsGear />
      </div>

      {/* Content column */}
      <div className="mx-auto flex max-w-[480px] flex-col gap-4 px-8 pt-12">
        <div className="flex flex-col sm:flex-row gap-2 justify-between">
          <LanguageSelector />
          <VoiceSelector />
        </div>
        <TextInput />
        <div className="flex flex-col sm:flex-row gap-2 justify-end items-center">
          <SpeedSelector />
          <PlayButton />
        </div>
      </div>

      {/* Dialogs */}
      <SettingsDialog />
      <ApiKeyPrompt />

      {/* Toast notifications */}
      <Toaster
        position="top-right"
        richColors
        closeButton
        duration={5000}
      />
    </div>
  );
}

export default App;
