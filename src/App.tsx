import { Toaster } from "sonner";
import { LanguageSelector } from "@/components/LanguageSelector";
import { TextInput } from "@/components/TextInput";
import { PlayButton } from "@/components/PlayButton";
import { SettingsGear, SettingsDialog } from "@/components/SettingsDialog";
import { ApiKeyPrompt } from "@/components/ApiKeyPrompt";
import { SpeedSelector } from "@/components/SpeedSelector";
import { VoiceSelector } from "@/components/VoiceSelector";
import { EngineSelector } from "@/components/EngineSelector";
import { QualityIndicator } from "@/components/QualityIndicator";
import { DownloadIndicator } from "@/components/DownloadIndicator";
import { ModelManagerDialog } from "@/components/ModelManagerDialog";
import { useSettings } from "@/hooks/useSettings";

function App() {
  // Initialize settings check on mount
  useSettings();

  return (
    <div className="relative flex h-screen w-screen flex-col bg-white overflow-hidden">
      {/* Background download pill + settings gear - top right */}
      <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
        <DownloadIndicator />
        <SettingsGear />
      </div>

      {/* Content column */}
      <header className="px-6 md:px-8 pt-8 pb-4 shrink-0 flex flex-col gap-2 relative z-10 items-start">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl text-left bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent w-full">
          TTS Synthesizer
        </h1>
        <p className="text-muted-foreground text-sm font-medium w-full text-left">
          Convert text to lifelike speech instantly.
        </p>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 px-6 md:px-8 max-w-7xl mx-auto w-full mb-6 relative z-10">
        <EngineSelector />
        <LanguageSelector />
        <VoiceSelector />
      </section>
      <QualityIndicator />

      <main className="flex-1 flex flex-col px-6 md:px-8 pb-8 max-w-7xl mx-auto w-full relative z-10">
        <div className="flex-1 min-h-0 mb-4 flex flex-col">
          <TextInput />
        </div>
        
        <div className="flex flex-col sm:flex-row gap-2 justify-end items-center shrink-0">
          <PlayButton />
          <SpeedSelector />
        </div>
      </main>

      {/* Dialogs */}
      <SettingsDialog />
      <ModelManagerDialog />
      <ApiKeyPrompt />
      <Toaster position="top-center" richColors />
      
      {/* Decorative gradient background elements */}
      <div className="fixed inset-0 pointer-events-none z-0">
         <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-blue-100/50 blur-[120px]" />
         <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-indigo-100/50 blur-[120px]" />
      </div>
    </div>
  );
}

export default App;
