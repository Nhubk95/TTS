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
    <div className="relative flex h-screen w-screen flex-col bg-white overflow-hidden">
      {/* Settings gear - top right */}
      <div className="absolute right-4 top-4 z-10">
        <SettingsGear />
      </div>

      {/* Content column */}
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4 pt-14">
        <div className="flex flex-col sm:flex-row gap-2 justify-between shrink-0">
          <LanguageSelector />
          <VoiceSelector />
        </div>
        
        <div className="flex-1 min-h-0">
          <TextInput />
        </div>
        
        <div className="flex flex-col sm:flex-row gap-2 justify-end items-center shrink-0">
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
